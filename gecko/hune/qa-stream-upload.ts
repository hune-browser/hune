// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts: check `stream-upload`. In Firefox 162.0 and
// 162.0.1 an upload streamed by fetch() reaches the server empty when an
// extension reads request bodies (Mozilla bug 2106544). Streams need HTTP/2,
// so the page comes from a local HTTPS server with a certificate made for
// the run (openssl, part of Git for Windows).

import * as path from "@std/path";
import {
  type Finding,
  finding,
  poll,
  quit,
  type Session,
  start,
} from "./qa-core.ts";

const SIZE = 1000;

/** Asks whether the browser streams uploads, the way sites do, then sends
 * SIZE bytes: as a stream if it does, whole if not. */
const PAGE = `<!doctype html><title>sending</title><script>
(async () => {
  let asked = false;
  const typed = new Request("/", { method: "POST", body: new ReadableStream(),
    get duplex() { asked = true; return "half"; } }).headers.has("content-type");
  const streams = asked && !typed;
  const bytes = new Uint8Array(${SIZE});
  const body = streams
    ? new ReadableStream({ start(c) { c.enqueue(bytes); c.close(); } })
    : bytes;
  await fetch("/upload?streams=" + streams, { method: "POST", body, duplex: "half" });
  document.title = "sent";
})().catch((e) => { document.title = "failed: " + e; });
</script>`;

export function makeCertificate(dir: string): { cert: string; key: string } {
  const key = path.join(dir, "key.pem");
  const cert = path.join(dir, "cert.pem");
  const out = new Deno.Command("openssl", {
    // deno-fmt-ignore
    args: ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2",
      "-subj", "/CN=localhost", "-addext", "subjectAltName=DNS:localhost",
      "-keyout", key, "-out", cert],
    stderr: "piped",
  }).outputSync();
  if (!out.success) {
    throw new Error(`openssl: ${new TextDecoder().decode(out.stderr)}`);
  }
  return {
    cert: Deno.readTextFileSync(cert),
    key: Deno.readTextFileSync(key),
  };
}

/** An upload arrives whole with an extension that reads request bodies. */
export async function checkStreamUpload(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const dir = Deno.makeTempDirSync({ prefix: "hune-qa-upload-" });
  const extension = path.join(dir, "extension");
  Deno.mkdirSync(extension);
  Deno.writeTextFileSync(
    path.join(extension, "manifest.json"),
    JSON.stringify({
      manifest_version: 2,
      name: "Hune QA body reader",
      version: "1.0",
      browser_specific_settings: { gecko: { id: "qa-body-reader@hune.test" } },
      permissions: ["webRequest", "<all_urls>"],
      background: { scripts: ["background.js"] },
    }),
  );
  Deno.writeTextFileSync(
    path.join(extension, "background.js"),
    `browser.webRequest.onBeforeRequest.addListener(() => {},
       { urls: ["<all_urls>"] }, ["requestBody"]);`,
  );
  const uploads: Array<{ streams: boolean; bytes: number }> = [];
  const server = Deno.serve({
    hostname: "127.0.0.1",
    port: 0,
    onListen() {},
    ...makeCertificate(dir),
  }, async (request) => {
    if (request.method === "POST") {
      uploads.push({
        streams: request.url.endsWith("streams=true"),
        bytes: (await request.arrayBuffer()).byteLength,
      });
      return new Response("ok");
    }
    return new Response(PAGE, { headers: { "content-type": "text/html" } });
  });
  let s: Session | undefined;
  try {
    s = await start(bin, {
      prefs: {
        "browser.aboutwelcome.enabled": false,
        "hune.onboarding.done": true,
        "hune.onboarding.shown": true,
      },
    });
    const { m } = s;
    await m.setContext("chrome");
    const reader = await m.executeScript(
      `return (async () => {
         const { AddonManager } = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs");
         const { FileUtils } = ChromeUtils.importESModule("resource://gre/modules/FileUtils.sys.mjs");
         const addon = await AddonManager.installTemporaryAddon(new FileUtils.File(arguments[0]));
         const policy = WebExtensionPolicy.getByID(addon.id);
         await policy.extension.promiseBackgroundStarted?.();
         Cc["@mozilla.org/security/certoverride;1"].getService(Ci.nsICertOverrideService)
           .setDisableAllSecurityChecksAndLetAttackersInterceptMyData(true);
         return { active: addon.isActive, background: policy.extension.backgroundState };
       })();`,
      [extension],
    ) as { active: boolean; background: string };
    d.extension = reader;
    if (reader.background !== "running") {
      throw new Error("the extension that reads request bodies is not running");
    }
    await m.executeScript(
      `gBrowser.selectedTab = gBrowser.addTrustedTab(arguments[0]);`,
      [`https://localhost:${server.addr.port}/`],
    );
    d.page = await poll(
      () =>
        m.executeScript(
          "return gBrowser.selectedBrowser.contentTitle;",
        ) as Promise<string>,
      (title) => title === "sent" || title?.startsWith("failed"),
      30,
    );
    d.uploads = uploads;
    if (uploads.length !== 1 || uploads[0].bytes !== SIZE) {
      f.push(
        finding(
          "stream-upload",
          `an upload of ${SIZE} bytes did not arrive whole with an extension reading request bodies`,
          JSON.stringify({ page: d.page, uploads }),
          "blocks daily use",
          "hune/prefs/hune.js (dom.fetch.streaming_upload)",
        ),
      );
    }
  } finally {
    if (s) await quit(s);
    await server.shutdown();
    try {
      Deno.removeSync(dir, { recursive: true });
    } catch { /* the extension's files may still be open */ }
  }
}
