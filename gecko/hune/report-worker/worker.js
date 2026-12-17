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
// can pass them. The hard cap is in hune-reports.yml (hune/report-queue.ts:
// at most 5 issues per run and 30 per day).
const RATE_LIMIT = 8;
const RATE_TTL = 3600;
const PENDING_TTL = 14 * 24 * 3600;
const SHOT_TTL = 30 * 24 * 3600;
const DAILY_LIMIT = 200;
const MAX_BODY = MAX_SCREENSHOT + 128 * 1024;
const IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);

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

async function submit(request, env) {
  const header = request.headers.get("Content-Length");
  if (header === null || !/^\d+$/.test(header)) {
    return json({ ok: false, error: "length-required" }, 411);
  }
  if (Number(header) > MAX_BODY) {
    return json({ ok: false, error: "too-large" }, 413);
  }
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const rateKey = `rate:${ip}`;
  const count = Number(await env.REPORTS.get(rateKey) || "0");
  if (count >= RATE_LIMIT) return json({ ok: false, error: "rate" }, 429);

  const dayKey = "day:" + new Date().toISOString().slice(0, 10);
  const dayCount = Number(await env.REPORTS.get(dayKey) || "0");
  if (dayCount >= DAILY_LIMIT) {
    return json({ ok: false, error: "daily-limit" }, 429);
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
    expirationTtl: 2 * 24 * 3600,
  });
  await env.REPORTS.put(rateKey, String(count + 1), {
    expirationTtl: RATE_TTL,
  });
  return json({ ok: true, id });
}

async function queue(request, env, url) {
  if (!authorized(request, env)) {
    return json({ ok: false, error: "unauthorized" }, 401);
  }
  const list = await env.REPORTS.list({ prefix: "pending:" });
  const items = [];
  for (const key of list.keys) {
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
