// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts: `theme-panels`, the inside of Firefox's panels
// wears Hune's design (hune/chrome/theme/panels.css), day and night. A
// local page asks for the location (the sites' requests share one popup
// notification with saving a password and installing an extension), then
// the bookmark panel opens on it. The open panels are read, not captured:
// headless Gecko draws no popup in a window capture (hune/visual.ts
// captures them from the screen on the Windows CI, screens
// panel-permission and panel-bookmark).

import {
  type Finding,
  finding,
  quit,
  type Session,
  sleep,
  start,
} from "./qa-core.ts";

export const THEME_PANEL_LOOK = {
  day: { accent: "rgb(31, 26, 23)" },
  night: { accent: "rgb(243, 234, 223)" },
} as const;

/** One open panel, read in the browser window. */
export interface ThemePanelMeasure {
  text: { font: string; size: string };
  primary: { font: string; bg: string; radius: string; height: number };
  secondary?: { font: string; bg: string; radius: string };
  field?: { font: string; bg: string; radius: string; height: number };
}

/** Chrome script: the open panel arguments[0] (notification or bookmark), measured. */
export const MEASURE_THEME_PANEL = `
  const [which] = arguments;
  const panel = document.getElementById(which === "bookmark" ? "editBookmarkPanel" : "notification-popup");
  if (panel?.state !== "open") return null;
  const root = which === "bookmark" ? panel : panel.querySelector("popupnotification:not([hidden])");
  if (!root) return null;
  const cs = (e) => getComputedStyle(e);
  const part = (b) => b?.shadowRoot?.querySelector("[part~=button]") ?? b;
  const text = which === "bookmark"
    ? root.querySelector(".panel-header h1")
    : root.querySelector(".popup-notification-description > span");
  const primary = part(root.querySelector(which === "bookmark" ? "#editBookmarkPanelDoneButton" : ".popup-notification-primary-button"));
  const secondary = part(root.querySelector(which === "bookmark" ? "#editBookmarkPanelRemoveButton" : ".popup-notification-secondary-button"));
  const field = which === "bookmark" ? root.querySelector("#editBMPanel_namePicker") : null;
  if (!text || !primary) return null;
  const font = (e) => cs(e).fontFamily;
  return {
    text: { font: font(text), size: cs(text).fontSize },
    primary: { font: font(primary), bg: cs(primary).backgroundColor, radius: cs(primary).borderTopLeftRadius, height: Math.round(primary.getBoundingClientRect().height) },
    secondary: secondary ? { font: font(secondary), bg: cs(secondary).backgroundColor, radius: cs(secondary).borderTopLeftRadius } : undefined,
    field: field ? { font: font(field), bg: cs(field).backgroundColor, radius: cs(field).borderTopLeftRadius, height: Math.round(field.getBoundingClientRect().height) } : undefined,
  };`;

/** What is not Hune's in one panel; empty when it is. */
export function themePanelFaults(
  m: ThemePanelMeasure,
  theme: "day" | "night",
): string[] {
  const out: string[] = [];
  const hune = (font: string) => /^"?Red Hat Display/.test(font);
  if (!hune(m.text.font)) out.push(`text in ${m.text.font}`);
  if (parseFloat(m.text.size) < 14) out.push(`text ${m.text.size}, not 14px`);
  if (!hune(m.primary.font)) out.push(`main button in ${m.primary.font}`);
  if (m.primary.bg !== THEME_PANEL_LOOK[theme].accent) {
    out.push(
      `main button ${m.primary.bg}, not ${THEME_PANEL_LOOK[theme].accent}`,
    );
  }
  if (m.primary.radius !== "12px") {
    out.push(`main button radius ${m.primary.radius}, not 12px`);
  }
  if (m.primary.height !== 32) {
    out.push(`main button ${m.primary.height} px high, not 32`);
  }
  if (m.secondary) {
    if (!hune(m.secondary.font)) {
      out.push(`other button in ${m.secondary.font}`);
    }
    if (m.secondary.radius !== "12px") {
      out.push(`other button radius ${m.secondary.radius}, not 12px`);
    }
  }
  if (m.field) {
    if (!hune(m.field.font)) out.push(`field in ${m.field.font}`);
    if (m.field.bg === "rgb(255, 255, 255)") out.push("field white");
    if (m.field.radius !== "12px") {
      out.push(`field radius ${m.field.radius}, not 12px`);
    }
    if (m.field.height !== 32) out.push(`field ${m.field.height} px high`);
  }
  return out;
}

const PAGE = (js: string) =>
  new Response(
    `<!doctype html><meta charset="utf-8"><title>Dunes</title><h1>Singing dunes</h1><p>A test page made by hand.</p><script>${js}</script>`,
    { headers: { "content-type": "text/html; charset=utf-8" } },
  );

async function chrome<T>(
  s: Session,
  script: string,
  args: unknown[] = [],
): Promise<T> {
  await s.m.setContext("chrome");
  return await s.m.executeScript(script, args) as T;
}

/** theme-panels: the panels' inside wears Hune's design, day and night. */
export async function checkThemePanels(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const server = Deno.serve(
    { hostname: "127.0.0.1", port: 0, onListen() {} },
    (req) =>
      new URL(req.url).pathname === "/geo"
        ? PAGE(
          `setTimeout(() => navigator.geolocation.getCurrentPosition(() => {}, () => {}), 300)`,
        )
        : PAGE(""),
  );
  const base = `http://127.0.0.1:${server.addr.port}`;
  try {
    for (const theme of ["day", "night"] as const) {
      const s = await start(bin, {
        prefs: {
          "hune.theme.mode": theme,
          "browser.aboutwelcome.enabled": false,
          "hune.onboarding.done": true,
        },
      });
      const rows: Record<string, unknown> = {};
      try {
        for (const which of ["permission", "bookmark"] as const) {
          await chrome(
            s,
            `window.focus(); const t = gBrowser.addTrustedTab(arguments[0]); gBrowser.selectedTab = t;`,
            [base + (which === "permission" ? "/geo" : "/plain")],
          );
          if (which === "bookmark") {
            await sleep(1500);
            await chrome(s, `PlacesCommandHook.bookmarkPage();`);
          }
          let m: ThemePanelMeasure | null = null;
          for (let i = 0; i < 60 && !m; i++) {
            await sleep(250);
            m = await chrome<ThemePanelMeasure | null>(s, MEASURE_THEME_PANEL, [
              which,
            ]);
          }
          if (!m) {
            rows[which] = "not shown";
            f.push(finding(
              "theme-panels",
              `${which} panel (${theme}) did not open`,
              "no open panel within 15 s",
              "visible bug",
            ));
            continue;
          }
          const faults = themePanelFaults(m, theme);
          rows[which] = { ...m, faults };
          if (faults.length) {
            f.push(finding(
              "theme-panels",
              `${which} panel (${theme}) is not drawn in Hune's design`,
              faults.join("; "),
              "visible bug",
              "hune/chrome/theme/panels.css",
            ));
          }
          await chrome(
            s,
            `for (const p of document.querySelectorAll("panel")) { try { if (p.state === "open") p.hidePopup(); } catch {} }`,
          );
          await sleep(500);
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
