// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts: `secure-failed` (#432). A local server refuses
// every cipher. The error page says there is no way on and offers "Try
// again", its buttons start where its text does, "Go back" returns to the
// page before, closes a tab a link opened, or gives a New Tab; the address
// bar's "Not secure" label has room. Shots in shots/secure-failed-*.png.

import * as path from "@std/path";
import type { MarionetteClient } from "../tools/src/browser_connector.ts";
import {
  type Finding,
  finding,
  openTab,
  OUT,
  poll,
  quit,
  type Session,
  sleep,
  start,
} from "./qa-core.ts";

/** A TLS alert "handshake_failure" to a ClientHello, a page to anything else. */
function serve(): { port: number; refused(): number; close(): void } {
  let refused = 0;
  const listener = Deno.listen({ hostname: "127.0.0.1", port: 0 });
  const port = (listener.addr as Deno.NetAddr).port;
  const page = `<!doctype html><title>start</title><a id="link" target="_blank"
    href="https://127.0.0.1:${port}/">Open the site</a>`;
  const answer = async (conn: Deno.Conn) => {
    const buffer = new Uint8Array(4096);
    const read = await conn.read(buffer);
    if (read && buffer[0] === 0x16) {
      refused++;
      await conn.write(new Uint8Array([0x15, 3, 3, 0, 2, 2, 0x28]));
    } else if (read) {
      await conn.write(new TextEncoder().encode(
        "HTTP/1.1 200 OK\r\nContent-Type: text/html\r\n" +
          `Content-Length: ${page.length}\r\nConnection: close\r\n\r\n${page}`,
      ));
    }
    conn.close();
  };
  (async () => {
    for await (const conn of listener) answer(conn).catch(() => {});
  })();
  return { port, refused: () => refused, close: () => listener.close() };
}

/** Content script: the card's buttons and sentence, against its text. */
const MEASURE = `
  const root = document.querySelector("net-error-card")?.shadowRoot;
  const back = root?.querySelector("#returnButton");
  if (!back?.getBoundingClientRect().width) return null;
  // The drawn button: moz-button's own background, not its host.
  const box = (e) => {
    const r = (e.shadowRoot?.querySelector(".button-background") ?? e)
      .getBoundingClientRect();
    return { id: e.id, x: Math.round(r.left), y: Math.round(r.top),
      w: Math.round(r.width), h: Math.round(r.height) };
  };
  const buttons = [...back.parentElement.children]
    .filter((b) => b.getBoundingClientRect().width)
    .map(box).sort((a, b) => a.x - b.x);
  return {
    title: box(root.querySelector("h1")).x,
    note: root.querySelector("#hune-no-way-on")?.textContent ?? "",
    retry: !!root.querySelector("#tryAgainButton")?.getBoundingClientRect().width,
    buttons,
  };`;

/** Chrome script: the "Not secure" pill and what it holds. */
const LABEL = `
  const [box, icon, label] = ["trust-icon-container", "trust-icon", "trust-label"]
    .map((id) => document.getElementById(id));
  const b = box.getBoundingClientRect(), i = icon.getBoundingClientRect(),
    t = label.getBoundingClientRect();
  if (!t.width) return null;
  const round = Math.round;
  return { text: label.value || label.textContent,
    before: round(i.left - b.left), after: round(b.right - t.right),
    above: round(Math.min(i.top, t.top) - b.top),
    below: round(b.bottom - Math.max(i.bottom, t.bottom)) };`;

interface Measure {
  title: number;
  note: string;
  retry: boolean;
  buttons: { id: string; x: number; y: number; w: number; h: number }[];
}

interface Label {
  text: string;
  before: number;
  after: number;
  above: number;
  below: number;
}

/** The selected tab once it shows the error page, and Marionette on it. */
async function onErrorPage(m: MarionetteClient): Promise<Measure | null> {
  await m.setContext("chrome");
  await poll(
    () =>
      m.executeScript(
        "return gBrowser.selectedBrowser.documentURI?.spec ?? '';",
      ) as Promise<string>,
    (u) => u.startsWith("about:neterror"),
    20,
  );
  const id = String(
    await m.executeScript(
      "return gBrowser.selectedBrowser.browsingContext.id;",
    ),
  );
  const handles: string[] = await m.send("WebDriver:GetWindowHandles");
  await m.send("WebDriver:SwitchToWindow", {
    handle: handles.includes(id) ? id : handles[handles.length - 1],
  });
  await m.setContext("content");
  const measure = await poll(
    () => m.executeScript(MEASURE) as Promise<Measure | null>,
    Boolean,
    15,
  );
  await sleep(600);
  await m.setContext("chrome");
  return measure;
}

/** Presses the card's "Go back" and says what the window then shows. */
async function goBack(m: MarionetteClient): Promise<string> {
  await m.setContext("content");
  await m.executeScript(
    "document.querySelector('net-error-card').shadowRoot" +
      ".querySelector('#returnButton').click();",
  ).catch(() => {}); // the tab may close under the script
  await m.setContext("chrome");
  await sleep(2500);
  return String(
    await m.executeScript(
      "return gBrowser.tabs.length + ' ' + gBrowser.selectedBrowser.currentURI.spec;",
    ),
  );
}

async function oneTab(m: MarionetteClient, url: string): Promise<void> {
  await m.setContext("chrome");
  await m.executeScript(
    "const t = gBrowser.addTrustedTab('about:blank'); gBrowser.selectedTab = t; " +
      "for (const o of [...gBrowser.tabs]) if (o !== t) gBrowser.removeTab(o);",
  );
  await openTab(m, url);
  await m.setContext("chrome");
  await m.executeScript(
    "for (const o of [...gBrowser.tabs]) if (o !== gBrowser.selectedTab) gBrowser.removeTab(o);",
  );
  await sleep(1500);
}

export async function checkSecureFailed(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  Deno.mkdirSync(path.join(OUT, "shots"), { recursive: true });
  const server = serve();
  const site = `http://127.0.0.1:${server.port}/`;
  const secure = `https://127.0.0.1:${server.port}/`;
  const fail = (title: string, evidence: string) =>
    f.push(finding(
      "secure-failed",
      title,
      evidence,
      "visible bug",
      "hune/chrome/modules/HuneErrorPages.sys.mjs",
    ));
  try {
    for (const theme of ["day", "night"] as const) {
      for (const position of ["top", "sidebar"] as const) {
        const name = `${theme}-${position}`;
        const s: Session = await start(bin, {
          prefs: {
            "hune.theme.mode": theme,
            "hune.urlbar.position": position,
            "browser.aboutwelcome.enabled": false,
            "hune.onboarding.done": true,
          },
        });
        const rows: Record<string, unknown> = {};
        d[name] = rows;
        try {
          // A link that opens in its own tab.
          await oneTab(s.m, site);
          await s.m.setContext("content");
          const link = await s.m.send("WebDriver:FindElement", {
            using: "css selector",
            value: "#link",
          });
          await s.m.send("WebDriver:ElementClick", {
            id: Object.values(link.value as Record<string, string>)[0],
          });
          await sleep(1500);
          const page = await onErrorPage(s.m);
          rows.page = page;
          const label = await s.m.executeScript(LABEL) as Label | null;
          rows.label = label;
          await Deno.writeFile(
            path.join(OUT, "shots", `secure-failed-${name}.png`),
            await s.m.takeScreenshot({ full: false }),
          );
          if (!page) {
            fail(`no error card (${name})`, `${secure} showed none`);
            continue;
          }
          if (!page.note || !page.retry) {
            fail(
              `the page offers no way on (${name})`,
              `sentence "${page.note}", Try again ${page.retry}`,
            );
          }
          const [first, ...others] = page.buttons;
          if (Math.abs(first.x - page.title) > 2) {
            fail(
              `buttons not in line with the text (${name})`,
              `first button at ${first.x}, title at ${page.title}`,
            );
          }
          let right = first.x + first.w;
          for (const b of others) {
            if (b.y === first.y && b.x - right > 9) {
              fail(
                `buttons too far apart (${name})`,
                `${b.x - right} px between them`,
              );
            }
            right = b.x + b.w;
          }
          if (
            !label || label.before < 9 ||
            Math.abs(label.after - label.before) > 1
          ) {
            fail(
              `"${label?.text}" is tight in its box (${name})`,
              JSON.stringify(label),
            );
          }
          // "Try again" asks the server once more.
          const before = server.refused();
          await s.m.setContext("content");
          await s.m.executeScript(
            "document.querySelector('net-error-card').shadowRoot" +
              ".querySelector('#tryAgainButton')?.click();",
          );
          await s.m.setContext("chrome");
          await sleep(1500);
          if (server.refused() === before) {
            fail(`"Try again" does nothing (${name})`, "no new handshake");
          }
          await onErrorPage(s.m);
          rows.link = await goBack(s.m);
          if (rows.link !== `1 ${site}`) {
            fail(`Go back from a link's tab (${name})`, String(rows.link));
          }

          // The same tab, after a visited page.
          await oneTab(s.m, site);
          await s.m.executeScript(
            "gBrowser.selectedBrowser.fixupAndLoadURIString(arguments[0], " +
              "{ triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });",
            [secure],
          );
          await onErrorPage(s.m);
          rows.visited = await goBack(s.m);
          if (rows.visited !== `1 ${site}`) {
            fail(`Go back after a page (${name})`, String(rows.visited));
          }

          // A tab of its own, nothing before and nobody who opened it.
          await oneTab(s.m, secure);
          await onErrorPage(s.m);
          rows.alone = await goBack(s.m);
          if (!/^1 about:(newtab|home)/.test(String(rows.alone))) {
            fail(`Go back with nothing before (${name})`, String(rows.alone));
          }
        } finally {
          await quit(s);
        }
      }
    }
  } finally {
    server.close();
  }
}
