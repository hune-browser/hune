// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts for v0.9 behaviour test, defect 8: the site panel
// said "Connection secure" with a lock on http://127.0.0.8. Firefox calls a
// local address "potentially trustworthy"; Hune says "not secure" for any
// page loaded over http (browser-features/chrome/common/hune-site).

import {
  type Finding,
  finding,
  poll,
  quit,
  type Session,
  sleep,
  start,
} from "./qa-core.ts";

/** The site panel of a local http page says "not secure". */
export async function checkSitePanelHttp(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const server = Deno.serve(
    { hostname: "127.0.0.1", port: 0, onListen() {} },
    () =>
      new Response("<!doctype html><title>qa http</title><p>plain http</p>", {
        headers: { "content-type": "text/html" },
      }),
  );
  const url = `http://127.0.0.1:${server.addr.port}/`;
  const fail = (what: string, got: unknown) =>
    f.push(
      finding("site-panel-http", what, JSON.stringify(got), "visible bug"),
    );
  const s: Session = await start(bin, {
    prefs: {
      "browser.aboutwelcome.enabled": false,
      "hune.onboarding.done": true,
      "hune.onboarding.shown": true,
      "intl.locale.requested": "en-US",
    },
  });
  const { m } = s;
  const run = async <T>(script: string, args: unknown[] = []) => {
    await m.setContext("chrome");
    return await m.executeScript(script, args) as T;
  };
  try {
    await sleep(3000);
    await run(`gBrowser.selectedTab = gBrowser.addTrustedTab(arguments[0]);`, [
      url,
    ]);
    await poll(
      () => run<string>("return gBrowser.currentURI.spec;"),
      (v) => v === url,
      20,
    );
    await sleep(1500);
    await run(`gTrustPanelHandler.showPopup({});`);
    const panel = await poll(
      () =>
        run<
          {
            state: string;
            id: string | null;
            text: string;
            connection: string | null;
          }
        >(
          `const p = document.getElementById("trustpanel-popup");
           const l = document.getElementById("trustpanel-connection-label");
           return { state: p?.state ?? "none", id: l?.getAttribute("data-l10n-id") ?? null,
             text: l?.textContent?.trim() ?? "", connection: p?.getAttribute("connection") ?? null };`,
        ),
      (v) => v?.state === "open" && !!v.text,
      15,
    );
    await sleep(800);
    const after = await run<
      { id: string | null; text: string; connection: string | null }
    >(
      `const p = document.getElementById("trustpanel-popup");
       const l = document.getElementById("trustpanel-connection-label");
       return { id: l?.getAttribute("data-l10n-id") ?? null, text: l?.textContent?.trim() ?? "",
         connection: p?.getAttribute("connection") ?? null };`,
    );
    d.panel = panel;
    d.after = after;
    if (after.id !== "trustpanel-connection-label-insecure") {
      fail('the site panel of an http page does not say "not secure"', after);
    }
    if (/\bsecure\b/i.test(after.text) && !/not secure/i.test(after.text)) {
      fail('the site panel\'s text says "secure" over http', after);
    }
    if (after.connection === "file" || after.connection === "secure") {
      fail("the site panel keeps a lock over http", after);
    }
    // RC2 test, defect E: the card under the lock is calm over plain http:
    // no "suspicious", no "be careful" (Firefox's text for a certificate
    // problem). What the card shows is read from the cards shown for the
    // panel's state (the popup itself is not drawn without a window).
    const card = await run<{ shown: string[]; state: string | null }>(
      `const p = document.getElementById("trustpanel-popup");
       const state = p?.getAttribute("connection") ?? null;
       const shown = [...p.querySelectorAll("[when-connection]")]
         .filter((e) => e.getAttribute("when-connection").split(" ").includes(state) && !e.hidden
           && e.closest("#trustpanel-graphic-section-text"))
         .map((e) => e.textContent.trim());
       return { shown, state };`,
    );
    d.card = card;
    const said = card.shown.join(" | ");
    if (
      !card.shown.length || /suspicious|careful|suspect|attention/i.test(said)
    ) {
      fail("the site panel of a local http page alarms or says nothing", card);
    }
  } finally {
    await quit(s);
    await server.shutdown();
  }
}
