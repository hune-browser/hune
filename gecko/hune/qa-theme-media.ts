// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts: `theme-media`, a page's video controls, the
// picture-in-picture player and the PDF viewer wear Hune's colours
// (hune/chrome/theme/videocontrols.css, pdfviewer.css and the "Media" block
// of pages.css), day and night, and a page's own elements with the controls'
// classes or the viewer's root attribute stay untouched.
//   - Video controls: a video of a made-up sound, sought to half its length.
//     Their shadow tree is closed to a test's script, so the window's
//     capture is read: the played part of the bar is dusk (orange by day,
//     violet at night), not Firefox's blue.
//   - Picture-in-picture: the player's document, opened in a tab; its close
//     button and font are read there.
//   - PDF viewer: a one-page PDF made by hand; the toolbar's background and
//     the page's surroundings are read in pdf.js.
// Shots in shots/theme-media-<surface>-<theme>.png.

import * as path from "@std/path";
import type { MarionetteClient } from "../tools/src/browser_connector.ts";
import {
  type Finding,
  finding,
  openTab,
  OUT,
  poll,
  quit,
  sleep,
  start,
} from "./qa-core.ts";
import { decodePng, type Image } from "./visual-diff.ts";

/** A few seconds of a quiet tone, 8-bit mono WAV. */
export function toneWav(seconds = 4): Uint8Array {
  const rate = 8000;
  const n = rate * seconds;
  const b = new Uint8Array(44 + n);
  const v = new DataView(b.buffer);
  const tag = (o: number, s: string) =>
    [...s].forEach((c, i) => b[o + i] = c.charCodeAt(0));
  tag(0, "RIFF");
  v.setUint32(4, 36 + n, true);
  tag(8, "WAVEfmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate, true);
  v.setUint16(32, 1, true);
  v.setUint16(34, 8, true);
  tag(36, "data");
  v.setUint32(40, n, true);
  for (let i = 0; i < n; i++) {
    b[44 + i] = 128 + Math.round(20 * Math.sin(i / 8));
  }
  return b;
}

/** A one-page PDF made by hand. */
export function onePagePdf(): Uint8Array {
  const text =
    "BT /F1 28 Tf 72 760 Td (Singing dunes) Tj 0 -40 Td /F1 14 Tf (A test page made by hand.) Tj ET";
  const objs = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${text.length} >>\nstream\n${text}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let out = "%PDF-1.4\n";
  const offs: number[] = [];
  objs.forEach((o, i) => {
    offs.push(out.length);
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const x = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` +
    offs.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("") +
    `trailer\n<< /Size ${
      objs.length + 1
    } /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`;
  return new TextEncoder().encode(out);
}

/** Dusk, orange by day (#E0763A) and violet at night (#A99BE6), and
 * Firefox's progress blue (#00B6F0). */
const DUSK = { day: [224, 118, 58], night: [169, 155, 230] };
const BLUE = [0, 182, 240];

/**
 * Pixels of the strip at y in [x0, x1) of the capture that are near a
 * colour (each channel within 24).
 */
export function countNear(
  img: Image,
  y: number,
  x0: number,
  x1: number,
  rgb: number[],
): number {
  let n = 0;
  for (let x = Math.max(0, x0); x < Math.min(img.width, x1); x++) {
    const i = (y * img.width + x) * 4;
    if (rgb.every((c, k) => Math.abs(img.data[i + k] - c) <= 24)) n++;
  }
  return n;
}

const PAGE = (body: string, js = "") =>
  new Response(
    `<!doctype html><meta charset="utf-8"><title>Media</title><body style="margin:24px">${body}<script>${js}</script>`,
    { headers: { "content-type": "text/html; charset=utf-8" } },
  );

/** A page's own elements that wear the controls' classes and role. */
const MIMIC =
  `<div class="videocontrols" role="none"><div class="controlBar">mine</div></div>`;

/** The background of the mimics' bar, in the page and in its shadow tree. */
const MIMIC_BARS = `return [document, document.getElementById("own").shadowRoot]
  .map((r) => getComputedStyle(r.querySelector(".controlBar")).backgroundColor);`;

/** What the page, which wears the viewer's root attribute, got of its rules. */
const MIMIC_VIEWER = `return {
  toolbar: getComputedStyle(document.documentElement)
    .getPropertyValue("--toolbar-bg-color").trim(),
  radius: getComputedStyle(document.getElementById("sel")).borderTopLeftRadius,
};`;

const ROUTES: Record<string, () => Response> = {
  "/tone.wav": () =>
    new Response(toneWav().slice().buffer as ArrayBuffer, {
      headers: { "content-type": "audio/wav" },
    }),
  "/dunes.pdf": () =>
    new Response(onePagePdf().slice().buffer as ArrayBuffer, {
      headers: { "content-type": "application/pdf" },
    }),
  "/controls": () =>
    PAGE(
      `<video id="v" controls src="/tone.wav" style="width:640px;height:360px;background:#333"></video>${MIMIC}<div id="own"></div><select id="sel"><option>mine</option></select>`,
      `document.documentElement.setAttribute("mozdisallowselectionprint", "");
       document.getElementById("own").attachShadow({ mode: "open" }).innerHTML = '${MIMIC}';
       const v = document.getElementById("v");
       v.addEventListener("loadedmetadata", () => { v.currentTime = v.duration / 2; });`,
    ),
};

/**
 * Opens url in a new tab and follows it into the process that shows it
 * (the PDF viewer can load in another one, which discards the browsing
 * context Marionette was on: the tab's new handle is the last one).
 */
async function openSettled(
  m: MarionetteClient,
  url: string,
): Promise<string | null> {
  await openTab(m, url);
  let last: string | null = null;
  for (let i = 0; i < 20; i++) {
    await sleep(500);
    try {
      if (await m.executeScript("return document.readyState;") === "complete") {
        return null;
      }
    } catch (e) {
      // Kept for the report if the page never settles.
      last = String(e);
      const handles: string[] = await m.send("WebDriver:GetWindowHandles");
      await m.send("WebDriver:SwitchToWindow", {
        handle: handles[handles.length - 1],
      });
    }
  }
  return last ?? "the page never reached readyState complete";
}

/** theme-media: video controls, picture-in-picture and PDF, day and night. */
export async function checkThemeMedia(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const server = Deno.serve(
    { hostname: "127.0.0.1", port: 0, onListen() {} },
    (req) => (ROUTES[new URL(req.url).pathname] ?? ROUTES["/controls"])(),
  );
  const base = `http://127.0.0.1:${server.addr.port}`;
  Deno.mkdirSync(path.join(OUT, "shots"), { recursive: true });
  const fault = (theme: string, what: string, error: string) =>
    f.push(finding(
      "theme-media",
      `${what} (${theme}) is not in Hune's colours`,
      error,
      "visible bug",
      "hune/chrome/theme/{videocontrols,pdfviewer,pages}.css",
    ));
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
        // Video controls: the played half of the bar, read in the capture.
        await openTab(s.m, base + "/controls");
        const box = await poll(
          () =>
            s.m.executeScript(
              `const v = document.getElementById("v");
               if (!v || v.readyState < 1 || v.currentTime < 0.5) return null;
               const r = v.getBoundingClientRect();
               return { left: r.left, right: r.right, bottom: r.bottom };`,
            ) as Promise<
              { left: number; right: number; bottom: number } | null
            >,
          Boolean,
          15,
        );
        await sleep(800);
        const mimic = await s.m.executeScript(MIMIC_BARS) as string[];
        rows.mimic = mimic;
        if (mimic.some((c) => c !== "rgba(0, 0, 0, 0)")) {
          fault(
            theme,
            "a page's own .videocontrols",
            `restyled by the browser: ${mimic.join(", ")}`,
          );
        }
        const viewer = await s.m.executeScript(MIMIC_VIEWER) as {
          toolbar: string;
          radius: string;
        };
        rows.mimicViewer = viewer;
        if (viewer.toolbar || viewer.radius === "8px") {
          fault(
            theme,
            "a page with the PDF viewer's root attribute",
            `restyled by the browser: toolbar "${viewer.toolbar}", select radius ${viewer.radius}`,
          );
        }
        await s.m.setContext("chrome");
        const page = await s.m.executeScript(
          `const r = gBrowser.selectedBrowser.getBoundingClientRect();
           return { x: r.x, y: r.y, scale: window.devicePixelRatio };`,
        ) as { x: number; y: number; scale: number };
        const png = await s.m.takeScreenshot({ full: false });
        await Deno.writeFile(
          path.join(OUT, "shots", `theme-media-controls-${theme}.png`),
          png,
        );
        if (!box) {
          fault(theme, "video controls", "the video did not load");
        } else {
          const img = await decodePng(png);
          let dusk = 0;
          let other = 0;
          let blue = 0;
          // The bar is the video's last 40 px; its track runs through the
          // middle of it.
          for (let dy = 14; dy <= 26; dy++) {
            const y = Math.round((page.y + box.bottom - dy) * page.scale);
            const x0 = Math.round((page.x + box.left) * page.scale);
            const x1 = Math.round((page.x + box.right) * page.scale);
            dusk += countNear(img, y, x0, x1, DUSK[theme]);
            other += countNear(
              img,
              y,
              x0,
              x1,
              DUSK[theme === "day" ? "night" : "day"],
            );
            blue += countNear(img, y, x0, x1, BLUE);
          }
          rows.controls = { dusk, other, blue };
          if (dusk < 20 || other > 0 || blue > 0) {
            fault(
              theme,
              "video controls",
              `played part of the bar: ${dusk} px of the ${theme} dusk, ${other} px of the other theme's, ${blue} px of Firefox's blue`,
            );
          }
        }

        // Picture-in-picture: the player's document, opened in a tab of
        // the main process (a real player window is its own top window,
        // which headless runs close unreliably).
        await s.m.setContext("chrome");
        await s.m.executeScript(
          `const t = gBrowser.addTrustedTab("chrome://global/content/pictureinpicture/player.xhtml");
           gBrowser.selectedTab = t;`,
        );
        const pip = await poll(
          () =>
            s.m.executeScript(
              `const doc = gBrowser.selectedBrowser.contentDocument;
               const b = doc?.getElementById("close");
               if (!b || doc.readyState !== "complete") return null;
               const w = doc.defaultView;
               const cs = w.getComputedStyle(b);
               return { close: cs.backgroundColor, radius: cs.borderTopLeftRadius,
                 font: w.getComputedStyle(doc.body).fontFamily };`,
            ) as Promise<
              { close: string; radius: string; font: string } | null
            >,
          Boolean,
          10,
        );
        rows.pip = pip ?? "not shown";
        if (!pip) {
          fault(theme, "picture-in-picture", "no player window opened");
        } else {
          const out: string[] = [];
          if (pip.close !== "rgba(251, 246, 238, 0.85)") {
            out.push(`close button ${pip.close}`);
          }
          if (pip.radius !== "12px") out.push(`close radius ${pip.radius}`);
          if (!/^"?Red Hat Display/.test(pip.font)) {
            out.push(`type ${pip.font}`);
          }
          if (out.length) fault(theme, "picture-in-picture", out.join("; "));
        }

        // The PDF viewer.
        const opened = await openSettled(s.m, base + "/dunes.pdf");
        const pdf = await poll(
          () =>
            s.m.executeScript(
              `const bar = document.getElementById("toolbarContainer");
               const main = document.getElementById("viewerContainer");
               if (!bar || !main || !document.querySelector(".page")) return null;
               return { bar: getComputedStyle(bar).backgroundColor,
                 body: getComputedStyle(document.body).backgroundColor };`,
            ) as Promise<{ bar: string; body: string } | null>,
          Boolean,
          15,
        );
        await sleep(500);
        await s.m.setContext("chrome");
        await Deno.writeFile(
          path.join(OUT, "shots", `theme-media-pdf-${theme}.png`),
          await s.m.takeScreenshot({ full: false }),
        );
        rows.pdf = pdf ?? "not shown";
        const want = theme === "day"
          ? { bar: "rgb(255, 250, 243)", body: "rgb(243, 231, 214)" }
          : { bar: "rgb(26, 23, 32)", body: "rgb(14, 12, 17)" };
        if (!pdf) {
          fault(
            theme,
            "PDF viewer",
            `the PDF was never shown in the viewer${
              opened ? `: ${opened}` : ""
            }`,
          );
        } else if (pdf.bar !== want.bar || pdf.body !== want.body) {
          fault(
            theme,
            "PDF viewer",
            `toolbar ${pdf.bar} (not ${want.bar}), around the page ${pdf.body} (not ${want.body})`,
          );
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
