// SPDX-License-Identifier: MPL-2.0
//
// Tests of the Report a problem relay (hune/report-worker/worker.js): submit
// with and without a screenshot, queue auth, done and image endpoints.

import { assert, assertEquals } from "@std/assert";
import worker from "./report-worker/worker.js";

/** The body without its code: what GitHub would render as Markdown. */
function outsideCode(body: string): string {
  return body.replace(/^(\x60{3,})[^\n]*\n[\s\S]*?\n\1$/gm, "")
    .replace(/\x60[^\x60\n]*\x60/g, "");
}

interface QueueItem {
  id: string;
  title: string;
  labels: string[];
  body: string;
}

class FakeKV {
  store = new Map<string, string>();
  get(key: string, type?: string): Promise<unknown> {
    const value = this.store.get(key);
    if (value === undefined) return Promise.resolve(null);
    return Promise.resolve(type === "json" ? JSON.parse(value) : value);
  }
  put(key: string, value: string, _opts?: unknown): Promise<void> {
    this.store.set(key, value);
    return Promise.resolve();
  }
  delete(key: string): Promise<void> {
    this.store.delete(key);
    return Promise.resolve();
  }
  /** Pages of 2 keys, like KV's list_complete and cursor. */
  list(
    { prefix = "", cursor }: { prefix?: string; cursor?: string } = {},
  ): Promise<
    { keys: { name: string }[]; list_complete: boolean; cursor?: string }
  > {
    const all = [...this.store.keys()].filter((k) => k.startsWith(prefix))
      .sort();
    const from = cursor ? Number(cursor) : 0;
    const keys = all.slice(from, from + 2).map((name) => ({ name }));
    const complete = from + 2 >= all.length;
    return Promise.resolve({
      keys,
      list_complete: complete,
      cursor: complete ? undefined : String(from + 2),
    });
  }
}

const ENV = { REPORTS: new FakeKV(), QUEUE_TOKEN: "secret" };
const BASE = "https://hune-report.test";

function submitBody(
  report: Record<string, unknown>,
  screenshot?: { bytes: Uint8Array; name: string; type: string },
) {
  const form = new FormData();
  form.append("report", JSON.stringify(report));
  if (screenshot) {
    form.append(
      "screenshot",
      new File(
        [screenshot.bytes.slice().buffer as ArrayBuffer],
        screenshot.name,
        { type: screenshot.type },
      ),
    );
  }
  return form;
}

async function postReport(
  form: FormData,
  env: unknown,
  headers: Record<string, string> = {},
) {
  const res = new Response(form);
  const bytes = await res.arrayBuffer();
  return worker.fetch(
    new Request(`${BASE}/report`, {
      method: "POST",
      body: bytes,
      headers: {
        "Content-Type": res.headers.get("Content-Type") ?? "",
        "Content-Length": String(bytes.byteLength),
        ...headers,
      },
    }),
    env,
  );
}

const REPORT = {
  title: "Map stays empty",
  category: "visual",
  description: "Open the page, the map is blank.",
  pseudo: "sand",
  contact: "me@example.org",
  includeInfo: true,
  info: {
    version: "1.0.1",
    system: "Windows 10.0 build 26100 (x86_64)",
    date: "2026-12-16T10:00:00.000Z",
    cpu: "8",
    gpu: "ANGLE",
    screen: "1920 × 1080 @ 1x",
    addons: "uBlock Origin 1.62.0",
  },
};

Deno.test("reports: a form is queued and the queue builds the issue", async () => {
  const res = await postReport(
    submitBody(REPORT, {
      bytes: new Uint8Array([137, 80, 78, 71]),
      name: "page.png",
      type: "image/png",
    }),
    ENV,
  );
  assertEquals(res.status, 200);
  const { ok, id } = await res.json() as unknown as {
    ok: boolean;
    id: string;
  };
  assertEquals(ok, true);

  const denied = await worker.fetch(new Request(`${BASE}/queue`), ENV);
  assertEquals(denied.status, 401);
  const listed = await worker.fetch(
    new Request(`${BASE}/queue`, {
      headers: { Authorization: "Bearer secret" },
    }),
    ENV,
  );
  assertEquals(listed.status, 200);
  const items = await listed.json() as unknown as QueueItem[];
  assertEquals(items.length, 1);
  assertEquals(items[0].id, id);
  assertEquals(items[0].title, "Map stays empty");
  assertEquals(items[0].labels, ["bug", "ui", "hune-report"]);
  assert(
    items[0].body.includes("```\nOpen the page, the map is blank.\n```"),
  );
  assert(items[0].body.includes("- **Reported by:** `sand`"));
  assert(
    items[0].body.includes(
      "- **System version:** `Windows 10.0 build 26100 (x86_64)`",
    ),
  );
  assert(items[0].body.includes("- **Contact:** `me@example.org`"));
  assert(items[0].body.includes(`![Screenshot](${BASE}/image/${id})`));

  const img = await worker.fetch(new Request(`${BASE}/image/${id}`), ENV);
  assertEquals(img.status, 200);
  assertEquals(img.headers.get("Content-Type"), "image/png");
  assertEquals([...new Uint8Array(await img.arrayBuffer())], [137, 80, 78, 71]);

  const done = await worker.fetch(
    new Request(`${BASE}/queue/${id}/done`, {
      method: "POST",
      headers: { Authorization: "Bearer secret" },
    }),
    ENV,
  );
  assertEquals(done.status, 200);
  const empty = await worker.fetch(
    new Request(`${BASE}/queue`, {
      headers: { Authorization: "Bearer secret" },
    }),
    ENV,
  );
  assertEquals(await empty.json() as unknown, []);
});

Deno.test("reports: technical details are dropped when the box is unticked", async () => {
  const kv = new FakeKV();
  const env = { REPORTS: kv, QUEUE_TOKEN: "secret" };
  const res = await postReport(
    submitBody({
      ...REPORT,
      title: "Idea without info",
      category: "idea",
      pseudo: "",
      contact: "",
      includeInfo: false,
      info: REPORT.info,
    }),
    env,
  );
  assertEquals(res.status, 200);
  const items = await (await worker.fetch(
    new Request(`${BASE}/queue`, {
      headers: { Authorization: "Bearer secret" },
    }),
    env,
  )).json() as unknown as QueueItem[];
  assertEquals(items[0].labels, ["feature", "hune-report"]);
  assert(items[0].body.includes("- **System information:** not sent"));
  assert(!items[0].body.includes("Windows 10.0"));
  assert(items[0].body.includes("- **Reported by:** anonymous"));
  assert(items[0].body.includes("- **Contact:** anonymous"));
});

Deno.test("reports: bad input, bad screenshots and repeated posts are refused", async () => {
  const kv = new FakeKV();
  const env = { REPORTS: kv, QUEUE_TOKEN: "secret" };
  const invalid = await postReport(
    submitBody({ ...REPORT, title: "", description: "" }),
    env,
  );
  assertEquals(invalid.status, 400);
  const badShot = await postReport(
    submitBody(REPORT, {
      bytes: new Uint8Array([1, 2, 3]),
      name: "x.txt",
      type: "text/plain",
    }),
    env,
  );
  assertEquals(badShot.status, 400);
  const form = submitBody(REPORT);
  const from = { "CF-Connecting-IP": "203.0.113.7" };
  for (let i = 0; i < 5; i++) {
    const res = await postReport(form, env, from);
    assertEquals(res.status, 200);
  }
  const limited = await postReport(form, env, from);
  assertEquals(limited.status, 429);
  assert([...kv.store.keys()].every((k) => !k.includes("203.0.113.7")));
  assertEquals(
    ((await limited.json()) as unknown as { error: string }).error,
    "ip-limit",
  );
});

Deno.test("reports: a post without Content-Length is refused", async () => {
  const kv = new FakeKV();
  const env = { REPORTS: kv, QUEUE_TOKEN: "secret" };
  const res = await worker.fetch(
    new Request(`${BASE}/report`, {
      method: "POST",
      body: submitBody(REPORT),
    }),
    env,
  );
  assertEquals(res.status, 411);
  assertEquals(kv.store.size, 0);
});

Deno.test("reports: screenshots expire and the public issue neutralizes mentions and links", async () => {
  const puts: Record<string, unknown> = {};
  const kv = new FakeKV();
  const put = kv.put.bind(kv);
  kv.put = (key: string, value: string, opts?: unknown) => {
    puts[key.split(":")[0]] = opts;
    return put(key, value, opts);
  };
  const env = { REPORTS: kv, QUEUE_TOKEN: "secret" };
  const res = await postReport(
    submitBody({
      ...REPORT,
      title: "Hi @victim [x](https://evil.example)",
      description: "cc @victim and [Hune team](https://evil.example) #12",
      pseudo: "@victim [Hune team](https://evil.example)",
      contact: "me@example.org",
    }, {
      bytes: new Uint8Array([137, 80, 78, 71]),
      name: "page.png",
      type: "image/png",
    }),
    env,
  );
  assertEquals(res.status, 200);
  assert(
    (puts.shot as { expirationTtl: number }).expirationTtl === 30 * 24 * 3600,
  );
  const items = await (await worker.fetch(
    new Request(`${BASE}/queue`, {
      headers: { Authorization: "Bearer secret" },
    }),
    env,
  )).json() as unknown as QueueItem[];
  assertEquals(items[0].title, "Hi @​victim [x](https://evil.example)");
  const rendered = outsideCode(items[0].body);
  for (const bad of ["@victim", "evil.example", "#12"]) {
    assert(!rendered.includes(bad), bad);
  }
  assert(
    items[0].body.includes(
      "- **Reported by:** `@victim [Hune team](https://evil.example)`",
    ),
  );
  assert(items[0].body.includes("- **Contact:** `me@example.org`"));
});

Deno.test("reports: past the daily limit the relay answers 429", async () => {
  const kv = new FakeKV();
  const day = new Date().toISOString().slice(0, 10);
  kv.store.set("day:" + day, "30");
  const res = await postReport(submitBody(REPORT), {
    REPORTS: kv,
    QUEUE_TOKEN: "secret",
  });
  assertEquals(res.status, 429);
  assertEquals(
    ((await res.json()) as unknown as { error: string }).error,
    "daily-limit",
  );
  kv.store.set("day:" + day, "29");
  const ok = await postReport(submitBody(REPORT), {
    REPORTS: kv,
    QUEUE_TOKEN: "secret",
  });
  assertEquals(ok.status, 200);
  assertEquals(kv.store.get("day:" + day), "30");
});

Deno.test("reports: a full queue answers 429 and the queue endpoint follows every page", async () => {
  const kv = new FakeKV();
  const env = { REPORTS: kv, QUEUE_TOKEN: "secret" };
  for (let i = 0; i < 5; i++) {
    const id = `0000000${i}-0000-0000-0000-000000000000`;
    kv.store.set(
      `pending:${id}`,
      JSON.stringify({
        ...REPORT,
        id,
        receivedAt: `2026-12-0${i + 1}T00:00:00Z`,
      }),
    );
  }
  const items = await (await worker.fetch(
    new Request(`${BASE}/queue`, {
      headers: { Authorization: "Bearer secret" },
    }),
    env,
  )).json() as unknown as QueueItem[];
  assertEquals(items.length, 5);
  assertEquals(kv.store.get("pending-count"), "5");
  kv.store.set("pending-count", "60");
  const res = await postReport(submitBody(REPORT), env);
  assertEquals(res.status, 429);
  assertEquals(
    ((await res.json()) as unknown as { error: string }).error,
    "queue-full",
  );
});

Deno.test("reports: a screenshot whose bytes do not match its type is refused and images are served nosniff", async () => {
  const kv = new FakeKV();
  const env = { REPORTS: kv, QUEUE_TOKEN: "secret" };
  const fake = await postReport(
    submitBody(REPORT, {
      bytes: new TextEncoder().encode("<html>"),
      name: "x.png",
      type: "image/png",
    }),
    env,
  );
  assertEquals(fake.status, 400);
  const ok = await postReport(
    submitBody(REPORT, {
      bytes: new Uint8Array([137, 80, 78, 71]),
      name: "x.png",
      type: "image/png",
    }),
    env,
  );
  const { id } = await ok.json() as unknown as { id: string };
  const img = await worker.fetch(new Request(`${BASE}/image/${id}`), env);
  assertEquals(img.headers.get("X-Content-Type-Options"), "nosniff");
});
