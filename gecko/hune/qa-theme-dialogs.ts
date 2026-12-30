// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts: `theme-dialogs`, the dialogs Firefox draws in
// the window wear Hune's design (hune/chrome/theme/dialogs.css and the
// "Dialogs" block of pages.css), day and night. A local page opens each
// one: a site's alert, confirm and prompt, a page that asks before it is
// left (its tab closed), the sign-in a site asks for (HTTP auth),
// the print settings, then clear data (window-modal, so last). Each one is
// read where it is drawn: the card's radius and surface, the veil, the
// type, the main button in ink by day and sand at night, 32 px fields with
// Hune's radius. Shots in shots/theme-dialogs-<surface>-<theme>.png.

import * as path from "@std/path";
import {
  type Finding,
  finding,
  OUT,
  quit,
  type Session,
  sleep,
  start,
} from "./qa-core.ts";

/** Hune's values, as getComputedStyle writes them. */
export const DIALOG_LOOK = {
  day: {
    panel: "rgb(255, 250, 243)",
    accent: "rgb(31, 26, 23)",
    // --hune-frame (frame.css), drawn at 62 %.
    veil: [241, 228, 209],
  },
  night: {
    panel: "rgb(26, 23, 32)",
    accent: "rgb(243, 234, 223)",
    veil: [18, 16, 22],
  },
} as const;

/** The measures of one dialog, read in the browser window. */
export interface DialogMeasure {
  uri: string;
  boxRadius: string;
  boxBg: string;
  overlayBg: string;
  font: string;
  primaryBg: string;
  primaryFont: string;
  primaryRadius: string;
  primaryHeight: number;
  field?: { radius: string; height: number; font: string };
}

/** Chrome script: the dialog whose document matches arguments[0], measured. */
export const MEASURE_DIALOG = `
  const [match] = arguments;
  const frame = [...document.querySelectorAll("browser.dialogFrame")]
    .find((f) => (f.contentDocument?.documentURI ?? "").includes(match));
  const d = frame?.contentDocument;
  if (!d || d.readyState !== "complete") return null;
  const cs = (e) => getComputedStyle(e);
  const box = frame.closest(".dialogBox");
  const overlay = frame.closest(".dialogOverlay");
  const dlg = d.querySelector("dialog");
  const primary = dlg?.getButton?.("accept") ?? d.querySelector("button.primary, #print-button");
  if (!primary) return null;
  const field = d.querySelector("input:not([type=checkbox], [type=radio], [hidden])");
  const text = d.getElementById("infoBody") ?? d.getElementById("titleText") ?? d.body ?? d.documentElement;
  const fieldRect = field?.getBoundingClientRect();
  return {
    uri: d.documentURI,
    boxRadius: cs(box).borderTopLeftRadius,
    boxBg: cs(box).backgroundColor,
    overlayBg: cs(overlay).backgroundColor,
    font: cs(text).fontFamily,
    primaryBg: cs(primary).backgroundColor,
    primaryFont: cs(primary).fontFamily,
    primaryRadius: cs(primary).borderTopLeftRadius,
    primaryHeight: Math.round(primary.getBoundingClientRect().height),
    field: field && fieldRect.height ? {
      radius: cs(field).borderTopLeftRadius,
      height: Math.round(fieldRect.height),
      font: cs(field).fontFamily,
    } : undefined,
  };`;

/**
 * A computed colour as [r, g, b, alpha] (r, g, b 0 to 255): the rgb() or
 * rgba() form, or the color(srgb ...) a relative colour computes to.
 */
export function colourOf(css: string): number[] | null {
  const rgb = css.match(/^rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?\)$/);
  if (rgb) {
    return [+rgb[1], +rgb[2], +rgb[3], rgb[4] === undefined ? 1 : +rgb[4]];
  }
  const srgb = css.match(
    /^color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)(?: \/ ([\d.]+))?\)$/,
  );
  if (!srgb) return null;
  return [
    Math.round(+srgb[1] * 255),
    Math.round(+srgb[2] * 255),
    Math.round(+srgb[3] * 255),
    srgb[4] === undefined ? 1 : +srgb[4],
  ];
}

/** What is not Hune's in one measure; empty when it is. */
export function dialogFaults(
  m: DialogMeasure,
  theme: "day" | "night",
  veiled: boolean,
): string[] {
  const want = DIALOG_LOOK[theme];
  const out: string[] = [];
  const hune = (font: string) => /^"?Red Hat Display/.test(font);
  if (m.boxRadius !== "24px") out.push(`card radius ${m.boxRadius}, not 24px`);
  if (m.boxBg !== want.panel) out.push(`card ${m.boxBg}, not ${want.panel}`);
  const veil = colourOf(m.overlayBg);
  if (
    veiled &&
    (!veil || veil.slice(0, 3).join() !== want.veil.join() ||
      veil[3] !== 0.62)
  ) {
    out.push(
      `veil ${m.overlayBg}, not the window's colour (${want.veil}) at 62 %`,
    );
  }
  if (!hune(m.font)) out.push(`text in ${m.font}`);
  if (m.primaryBg !== want.accent) {
    out.push(`main button ${m.primaryBg}, not ${want.accent}`);
  }
  if (!hune(m.primaryFont)) out.push(`main button in ${m.primaryFont}`);
  if (m.primaryRadius !== "12px") {
    out.push(`main button radius ${m.primaryRadius}, not 12px`);
  }
  if (m.primaryHeight !== 32) {
    out.push(`main button ${m.primaryHeight} px high, not 32`);
  }
  if (m.field) {
    if (m.field.radius !== "12px") {
      out.push(`field radius ${m.field.radius}, not 12px`);
    }
    if (m.field.height !== 32) out.push(`field ${m.field.height} px high`);
    if (!hune(m.field.font)) out.push(`field in ${m.field.font}`);
  }
  return out;
}

const PAGE = (js: string) =>
  new Response(
    `<!doctype html><meta charset="utf-8"><title>Dunes</title><h1>Singing dunes</h1><p>A test page made by hand.</p><script>${js}</script>`,
    { headers: { "content-type": "text/html; charset=utf-8" } },
  );
const ROUTES: Record<string, () => Response> = {
  "/alert": () =>
    PAGE(`setTimeout(() => alert("The wind rises over the erg."), 300)`),
  "/confirm": () =>
    PAGE(`setTimeout(() => confirm("Cross the erg tonight?"), 300)`),
  "/prompt": () =>
    PAGE(`setTimeout(() => prompt("Name of the dune:", "Erg Chebbi"), 300)`),
  "/leave": () =>
    PAGE(
      `addEventListener("beforeunload", (e) => { e.preventDefault(); e.returnValue = ""; })`,
    ),
  "/print": () => PAGE(`setTimeout(() => print(), 300)`),
  "/plain": () => PAGE(""),
  "/auth": () =>
    new Response("sign in", {
      status: 401,
      headers: { "www-authenticate": 'Basic realm="Dunes"' },
    }),
};

/** The surfaces, in order: clear data is window-modal, so it comes last. */
const SURFACES: Array<
  {
    id: string;
    route: string;
    match: string;
    veiled: boolean;
    open?: string;
    after?: string;
  }
> = [
  { id: "alert", route: "/alert", match: "commonDialog", veiled: true },
  { id: "confirm", route: "/confirm", match: "commonDialog", veiled: true },
  { id: "prompt", route: "/prompt", match: "commonDialog", veiled: true },
  {
    // Leaving a page that asks first: closing its tab shows the question.
    // Answered by closing the dialog (stay), then the tab goes without it.
    id: "leave",
    route: "/leave",
    match: "commonDialog",
    veiled: true,
    open:
      `const t = gBrowser.selectedTab; setTimeout(() => gBrowser.removeTab(t), 0);`,
    after:
      `gBrowser.removeTab(gBrowser.selectedTab, { skipPermitUnload: true });`,
  },
  { id: "auth", route: "/auth", match: "commonDialog", veiled: false },
  { id: "print", route: "/print", match: "print.html", veiled: false },
  {
    id: "clear",
    route: "/plain",
    match: "sanitize",
    veiled: false,
    open:
      `const { Sanitizer } = ChromeUtils.importESModule("resource:///modules/Sanitizer.sys.mjs");
      setTimeout(() => Sanitizer.showUI(window), 0);`,
  },
];

async function chrome<T>(
  s: Session,
  script: string,
  args: unknown[] = [],
): Promise<T> {
  await s.m.setContext("chrome");
  return await s.m.executeScript(script, args) as T;
}

/** theme-dialogs: each dialog wears Hune's design, day and night. */
export async function checkThemeDialogs(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const server = Deno.serve(
    { hostname: "127.0.0.1", port: 0, onListen() {} },
    (req) => (ROUTES[new URL(req.url).pathname] ?? ROUTES["/plain"])(),
  );
  const base = `http://127.0.0.1:${server.addr.port}`;
  Deno.mkdirSync(path.join(OUT, "shots"), { recursive: true });
  try {
    for (const theme of ["day", "night"] as const) {
      const s = await start(bin, {
        prefs: {
          "hune.theme.mode": theme,
          "browser.aboutwelcome.enabled": false,
          "hune.onboarding.done": true,
          // Firefox's own print settings, not the system's dialog.
          "print.prefer_system_dialog": false,
          // A page may ask before it is left without a click in it first.
          "dom.require_user_interaction_for_beforeunload": false,
        },
      });
      const rows: Record<string, unknown> = {};
      try {
        for (const sf of SURFACES) {
          await chrome(
            s,
            `const t = gBrowser.addTrustedTab(arguments[0]); gBrowser.selectedTab = t;`,
            [base + sf.route],
          );
          if (sf.open) {
            await sleep(1500);
            await chrome(s, sf.open);
          }
          let m: DialogMeasure | null = null;
          for (let i = 0; i < 60 && !m; i++) {
            await sleep(250);
            m = await chrome<DialogMeasure | null>(s, MEASURE_DIALOG, [
              sf.match,
            ]);
          }
          if (!m) {
            rows[sf.id] = "not shown";
            f.push(finding(
              "theme-dialogs",
              `${sf.id} (${theme}): the dialog did not open`,
              `no dialog frame showing ${sf.match} within 15 s`,
              "visible bug",
            ));
            continue;
          }
          await sleep(400);
          // Measured again once settled (the box sizes itself to the text).
          m =
            await chrome<DialogMeasure | null>(s, MEASURE_DIALOG, [sf.match]) ??
              m;
          await Deno.writeFile(
            path.join(OUT, "shots", `theme-dialogs-${sf.id}-${theme}.png`),
            await s.m.takeScreenshot({ full: false }),
          );
          const faults = dialogFaults(m, theme, sf.veiled);
          rows[sf.id] = { ...m, faults };
          if (faults.length) {
            f.push(finding(
              "theme-dialogs",
              `${sf.id} (${theme}) is not drawn in Hune's design`,
              faults.join("; "),
              "visible bug",
              "hune/chrome/theme/dialogs.css, pages.css",
            ));
          }
          // Closed without its buttons: the dialog's own window goes.
          await chrome(
            s,
            `
            for (const fr of document.querySelectorAll("browser.dialogFrame")) {
              const w = fr.contentWindow;
              // A dialog that is already gone throws here; nothing to close then.
              if (w && w.location.href !== "about:blank") setTimeout(() => { try { w.close(); } catch {} }, 0);
            }`,
          );
          await sleep(600);
          if (sf.after) {
            await chrome(s, sf.after);
            await sleep(600);
          }
        }
      } finally {
        d[theme] = rows;
        await quit(s);
      }
    }
  } finally {
    await server.shutdown();
  }
}
