// SPDX-License-Identifier: MPL-2.0
// @ts-nocheck: Cloudflare Worker for Hune's Report a problem form; tested by hune/report_worker_test.ts
//
// Receives the quick form from Hune (title, category, description, optional
// screenshot, optional technical details) and queues it in KV. A GitHub
// Actions workflow (hune-reports.yml) polls /queue with the QUEUE_TOKEN
// secret and opens the public issue as the hune-reports GitHub App, so
// users need no GitHub account. The screenshot stays at /image/<id> for
// SHOT_TTL, then Cloudflare deletes it.

import {
  buildIssueBody,
  buildReport,
  categoryOf,
  MAX_SCREENSHOT,
  neutralizeTitle,
  REPORT_LABEL,
} from "../chrome/modules/HuneFeedbackCore.mjs";

// Soft limits only: KV is read then written, not atomic, so parallel posts
// can pass them. The workflow opens at most 30 issues a day
// (hune/report-queue.ts MAX_PER_DAY): DAILY_LIMIT matches it, and PENDING_MAX
// stops reports piling up (and expiring unseen after PENDING_TTL) if the
// workflow is down. Past a cap the Worker answers 429 so the form tells the
// user instead of losing the report.
const IP_DAILY_LIMIT = 5;
const DAILY_LIMIT = 30;
const PENDING_MAX = 60;
const PENDING_TTL = 14 * 24 * 3600;
const SHOT_TTL = 30 * 24 * 3600;
const DAY_TTL = 2 * 24 * 3600;
const MAX_BODY = MAX_SCREENSHOT + 128 * 1024;
const IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);

function startsWith(bytes, at, values) {
  return values.every((v, i) => bytes[at + i] === v);
}

function matchesType(type, bytes) {
  if (type === "image/png") return startsWith(bytes, 0, [137, 80, 78, 71]);
  if (type === "image/jpeg") return startsWith(bytes, 0, [255, 216, 255]);
  if (type === "image/webp") {
    return startsWith(bytes, 0, [82, 73, 70, 70]) &&
      startsWith(bytes, 8, [87, 69, 66, 80]);
  }
  return false;
}

function cors() {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Cache-Control": "no-store",
  };
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...cors() },
  });
}

function authorized(request, env) {
  const expected = String(env.QUEUE_TOKEN || "");
  const header = request.headers.get("Authorization") || "";
  const got = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!expected || got.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) {
    diff |= expected.charCodeAt(i) ^ got.charCodeAt(i);
  }
  return diff === 0;
}

function bytesToBase64(bytes) {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToBytes(text) {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** The per-IP key holds a salted hash, never the address (kept 2 days). The
 * salt is the IP_SALT secret, else the queue token. */
async function ipDigest(env, ip) {
  const salt = String(env.IP_SALT || env.QUEUE_TOKEN || "");
  const data = new TextEncoder().encode(`${salt}:${ip}`);
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", data));
  return [...hash.subarray(0, 16)].map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function submit(request, env) {
  const header = request.headers.get("Content-Length");
  if (header === null || !/^\d+$/.test(header)) {
    return json({ ok: false, error: "length-required" }, 411);
  }
  if (Number(header) > MAX_BODY) {
    return json({ ok: false, error: "too-large" }, 413);
  }
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const today = new Date().toISOString().slice(0, 10);
  const ipKey = `ipday:${today}:${await ipDigest(env, ip)}`;
  const ipCount = Number(await env.REPORTS.get(ipKey) || "0");
  if (ipCount >= IP_DAILY_LIMIT) {
    return json({ ok: false, error: "ip-limit" }, 429);
  }

  const dayKey = "day:" + today;
  const dayCount = Number(await env.REPORTS.get(dayKey) || "0");
  if (dayCount >= DAILY_LIMIT) {
    return json({ ok: false, error: "daily-limit" }, 429);
  }
  const pendingCount = Number(await env.REPORTS.get("pending-count") || "0");
  if (pendingCount >= PENDING_MAX) {
    return json({ ok: false, error: "queue-full" }, 429);
  }

  let form;
  try {
    form = await request.formData();
  } catch (_) {
    return json({ ok: false, error: "invalid" }, 400);
  }
  const raw = form.get("report");
  if (typeof raw !== "string" || raw.length > 64 * 1024) {
    return json({ ok: false, error: "invalid" }, 400);
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (_) {
    return json({ ok: false, error: "invalid" }, 400);
  }
  const report = buildReport(parsed);
  if (!report) return json({ ok: false, error: "invalid" }, 400);

  let shot = null;
  const file = form.get("screenshot");
  if (file && typeof file !== "string" && file.size > 0) {
    if (!IMAGE_TYPES.has(file.type) || file.size > MAX_SCREENSHOT) {
      return json({ ok: false, error: "screenshot" }, 400);
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!matchesType(file.type, bytes)) {
      return json({ ok: false, error: "screenshot" }, 400);
    }
    shot = { type: file.type, data: bytesToBase64(bytes) };
  }

  const id = crypto.randomUUID();
  await env.REPORTS.put(
    `pending:${id}`,
    JSON.stringify({ ...report, id, receivedAt: new Date().toISOString() }),
    { expirationTtl: PENDING_TTL },
  );
  if (shot) {
    await env.REPORTS.put(`shot:${id}`, JSON.stringify(shot), {
      expirationTtl: SHOT_TTL,
    });
  }
  await env.REPORTS.put(dayKey, String(dayCount + 1), {
    expirationTtl: DAY_TTL,
  });
  await env.REPORTS.put(ipKey, String(ipCount + 1), {
    expirationTtl: DAY_TTL,
  });
  await env.REPORTS.put("pending-count", String(pendingCount + 1), {
    expirationTtl: PENDING_TTL,
  });
  return json({ ok: true, id });
}

async function queue(request, env, url) {
  if (!authorized(request, env)) {
    return json({ ok: false, error: "unauthorized" }, 401);
  }
  const keys = [];
  let cursor;
  do {
    const page = await env.REPORTS.list({ prefix: "pending:", cursor });
    keys.push(...page.keys);
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
  const items = [];
  for (const key of keys) {
    const report = await env.REPORTS.get(key.name, "json");
    if (!report) continue;
    const id = String(report.id || key.name.slice("pending:".length));
    const shot = await env.REPORTS.get(`shot:${id}`);
    const body = buildIssueBody(report, {
      screenshotUrl: shot ? `${url.origin}/image/${id}` : "",
      reportId: id,
    });
    items.push({
      id,
      receivedAt: String(report.receivedAt || ""),
      title: neutralizeTitle(report.title),
      labels: [...categoryOf(report.category).labels, REPORT_LABEL],
      body,
    });
  }
  items.sort((a, b) => a.receivedAt.localeCompare(b.receivedAt));
  await env.REPORTS.put("pending-count", String(items.length), {
    expirationTtl: PENDING_TTL,
  });
  return json(items);
}

async function done(request, env, id) {
  if (!authorized(request, env)) {
    return json({ ok: false, error: "unauthorized" }, 401);
  }
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    return json({ ok: false, error: "invalid" }, 400);
  }
  await env.REPORTS.delete(`pending:${id}`);
  return json({ ok: true });
}

async function image(env, id) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    return new Response("not found", { status: 404 });
  }
  const shot = await env.REPORTS.get(`shot:${id}`, "json");
  if (!shot?.data) return new Response("not found", { status: 404 });
  return new Response(base64ToBytes(shot.data), {
    headers: {
      "Content-Type": shot.type || "image/png",
      "Cache-Control": "public, max-age=86400",
      "X-Content-Type-Options": "nosniff",
      "Access-Control-Allow-Origin": "*",
    },
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: cors() });
    }
    if (request.method === "GET" && url.pathname === "/health") {
      return json({ ok: true });
    }
    if (request.method === "POST" && url.pathname === "/report") {
      return submit(request, env);
    }
    if (request.method === "GET" && url.pathname === "/queue") {
      return queue(request, env, url);
    }
    if (request.method === "GET" && url.pathname.startsWith("/image/")) {
      return image(env, url.pathname.slice("/image/".length));
    }
    if (request.method === "POST" && url.pathname.startsWith("/queue/")) {
      const m = /^\/queue\/([^/]+)\/done$/.exec(url.pathname);
      if (m) return done(request, env, m[1]);
    }
    return new Response("Hune reports", { status: 404 });
  },
};
