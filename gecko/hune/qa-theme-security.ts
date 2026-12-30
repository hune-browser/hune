// SPDX-License-Identifier: MPL-2.0
//
// QA module of hune/qa.ts: `theme-security-dialogs`, the windows behind the
// certificates and the primary password wear Hune's design (the "Dialogs"
// blocks of hune/chrome/theme/pages.css), day and night: the certificate
// manager opened from Settings, the windows it opens (edit trust, delete,
// add an exception, download an authority, the backup password) and Gecko's
// question for the primary password, and an alert of the manager. Each is read where it is drawn: the
// surface, the type, the main button in ink by day and sand at night, 12 px
// buttons and lists. The machine's own certificate stores are left out.
// Shots in shots/theme-security-<window>-<theme>.png.

import * as path from "@std/path";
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
import { DIALOG_LOOK } from "./qa-theme-dialogs.ts";

export interface SecurityMeasure {
  surface: string;
  font: string;
  /** The window's main button, when it has one that can be pressed. */
  primary?: { bg: string; radius: string; height: number; font: string };
  /** Radii of the other buttons shown. */
  buttons: string[];
  /** Radii of the lists shown. */
  lists: string[];
  /** The least room between the window's edges and what is in it. */
  padding?: number;
  /** A tab's dialog that starts above the page it covers. */
  cut?: boolean;
}

/** What is not Hune's in one measure; empty when it is. */
export function securityFaults(
  m: SecurityMeasure,
  theme: "day" | "night",
): string[] {
  const want = DIALOG_LOOK[theme];
  const out: string[] = [];
  const hune = (font: string) => /^"?Red Hat Display/.test(font);
  if (m.surface !== want.panel) {
    out.push(`surface ${m.surface}, not ${want.panel}`);
  }
  if (!hune(m.font)) out.push(`text in ${m.font}`);
  if (m.primary) {
    const p = m.primary;
    if (p.bg !== want.accent) {
      out.push(`main button ${p.bg}, not ${want.accent}`);
    }
    if (!hune(p.font)) out.push(`main button in ${p.font}`);
    if (p.radius !== "12px") out.push(`main button radius ${p.radius}`);
    if (p.height !== 32) out.push(`main button ${p.height} px high`);
  }
  for (const r of m.buttons) if (r !== "12px") out.push(`button radius ${r}`);
  if (m.padding !== undefined && m.padding < 16) {
    out.push(`${m.padding} px around the content`);
  }
  if (m.cut) out.push("the card's top is cut");
  for (const r of m.lists) if (r !== "12px") out.push(`list radius ${r}`);
  return out;
}

/**
 * Chrome script body: the window or tab dialog showing `match` is measured
 * and drawn to `png`. Also run from a timer while a modal prompt is open.
 */
const PROBE = `
  const find = (w) => {
    if (w.location.href.includes(match)) return w;
    for (const f of w.document.querySelectorAll("browser.dialogFrame")) {
      const r = f.contentWindow && find(f.contentWindow);
      if (r) return r;
    }
    return null;
  };
  let win = null;
  for (const w of Services.wm.getEnumerator(null)) win ??= find(w);
  if (!win || win.document.readyState !== "complete") return null;
  const d = win.document;
  const cs = (e) => win.getComputedStyle(e);
  const shown = (e) => e && !e.hidden && e.getBoundingClientRect().height > 0;
  const dlg = d.querySelector("dialog");
  const frame = win.browsingContext.embedderElement;
  const box = frame?.closest(".dialogBox");
  const accept = dlg?.getButton?.("accept");
  const own = [...d.querySelectorAll("button")];
  const dialogs = ["cancel", "extra1"].map((n) => dlg?.getButton?.(n));
  const text = [...d.querySelectorAll("description, label, #infoBody")].find(shown) ?? d.documentElement;
  const measure = {
    surface: box ? getComputedStyle(box).backgroundColor : cs(d.documentElement).backgroundColor,
    font: cs(text).fontFamily,
    primary: shown(accept) && !accept.disabled ? {
      bg: cs(accept).backgroundColor,
      radius: cs(accept).borderTopLeftRadius,
      height: Math.round(accept.getBoundingClientRect().height),
      font: cs(accept).fontFamily,
    } : undefined,
    buttons: [...own, ...dialogs].filter((b) => shown(b) && !b.classList.contains("tree-columnpicker-button"))
      .map((b) => cs(b).borderTopLeftRadius),
    lists: [...d.querySelectorAll("tree, richlistbox")].filter(shown).map((e) => cs(e).borderTopLeftRadius),
  };
  if (dlg && match !== "commonDialog.xhtml") {
    const s = cs(dlg);
    measure.padding = Math.min(...["Top", "Right", "Bottom", "Left"].map((n) => parseFloat(s["padding" + n])));
  }
  const stack = box?.closest(".dialogStack");
  if (stack) measure.cut = box.getBoundingClientRect().top < stack.getBoundingClientRect().top;
  // A tab's dialog is drawn with the whole window, to see its card.
  const drawn = box ? window : win;
  const bmp = await drawn.browsingContext.currentWindowGlobal.drawSnapshot(
    new DOMRect(0, 0, drawn.innerWidth, drawn.innerHeight), 1, "white");
  const canvas = window.document.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
  canvas.width = bmp.width;
  canvas.height = bmp.height;
  canvas.getContext("2d").drawImage(bmp, 0, 0);
  const blob = await new Promise((r) => canvas.toBlob(r));
  await IOUtils.write(png, new Uint8Array(await blob.arrayBuffer()));
  return measure;`;

const CERT_MANAGER = `[...document.querySelectorAll("browser.dialogFrame")]
  .find((f) => f.contentWindow?.location.href.includes("certManager")).contentWindow`;

/** Closes every dialog showing arguments[0], by its own Cancel. */
const CLOSE = `const [match] = arguments;
  const close = (w) => {
    for (const f of w.document.querySelectorAll("browser.dialogFrame")) {
      if (f.contentWindow) close(f.contentWindow);
    }
    if (w.location.href.includes(match)) {
      w.setTimeout(() => w.document.querySelector("dialog").cancelDialog(), 0);
    }
  };
  for (const w of Services.wm.getEnumerator(null)) close(w);`;

const TABS = [
  "mine_tab",
  "remembered_tab",
  "others_tab",
  "websites_tab",
  "ca_tab",
];

/** A row of the authorities selected, so that the row's buttons are live. */
const SELECT = `const d = ${CERT_MANAGER}.document;
  d.getElementById("certmanagertabs").selectedTab = d.getElementById("ca_tab");
  const tree = d.getElementById("ca-tree");
  if (!tree.view.isContainerOpen(0)) tree.view.toggleOpenState(0);
  tree.view.selection.select(1);`;

/** The windows the manager opens, by the page each shows. */
const CHILDREN: Array<{ id: string; match: string; open: string }> = [
  {
    id: "edit-trust",
    match: "editcacert.xhtml",
    open: `w.document.getElementById("ca_editButton").click()`,
  },
  {
    id: "delete",
    match: "deletecert.xhtml",
    open: `w.document.getElementById("ca_deleteButton").click()`,
  },
  {
    id: "exception",
    match: "exceptionDialog.xhtml",
    open: `w.document.getElementById("websites_exceptionButton").click()`,
  },
  {
    // What importing an authority's file asks, here for one already known.
    id: "download",
    match: "downloadcert.xhtml",
    open:
      `const db = Cc["@mozilla.org/security/x509certdb;1"].getService(Ci.nsIX509CertDB);
      db.asPKCS11DB; db.getCerts().then((all) => w.openDialog(
        "chrome://pippki/content/downloadcert.xhtml", "", "chrome,centerscreen,modal",
        all.find((c) => c.isBuiltInRoot), {}))`,
  },
  {
    // What backing up your own certificates asks.
    id: "backup-password",
    match: "setp12password.xhtml",
    open:
      `w.openDialog("chrome://pippki/content/setp12password.xhtml", "", "chrome,centerscreen,modal", {})`,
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

/** A saved login behind a primary password, locked again. */
const LOCK = `return (async () => {
  const o = "https://qa.example.org";
  const i = Cc["@mozilla.org/login-manager/loginInfo;1"].createInstance(Ci.nsILoginInfo);
  i.init(o, o, null, "qa-user", "qa-pass", "", "");
  await Services.logins.addLoginAsync(i);
  const token = Cc["@mozilla.org/security/internalkeytoken;1"].createInstance(Ci.nsIPKCS11Token);
  await token.changePassword("", "qa-first");
  token.logout();
})();`;

/**
 * Runs `open`, then reads and closes the question it raises from a timer of
 * the browser's: Marionette takes no command while a prompt is open, and a
 * modal window holds back the window's own timers.
 */
const asked = (open: string) =>
  `const [png, json] = arguments;
  window.setTimeout(() => { ${open}; }, 0);
  window.huneQaTimer = Cc["@mozilla.org/timer;1"].createInstance(Ci.nsITimer);
  window.huneQaTimer.initWithCallback({ notify: async () => {
    const match = "commonDialog.xhtml";
    const read = async () => { ${PROBE} };
    let out = null;
    try { out = await read(); } catch (e) { out = { error: String(e) }; }
    await IOUtils.writeJSON(json, out);
    (() => { ${CLOSE.replace("const [match] = arguments;", "")} })();
  } }, 3000, Ci.nsITimer.TYPE_ONE_SHOT);`;

/** The two questions read from a timer. */
const ALERT =
  `Services.prompt.alert(${CERT_MANAGER}, "Certificate Manager", "This file could not be read as a certificate.")`;
const UNLOCK = "Services.logins.getAllLogins().then(() => {}, () => {})";

/** theme-security-dialogs: each of those windows wears Hune's design. */
export async function checkThemeSecurityDialogs(
  bin: string,
  d: Record<string, unknown>,
  f: Finding[],
): Promise<void> {
  const shots = path.join(OUT, "shots");
  Deno.mkdirSync(shots, { recursive: true });
  for (const theme of ["day", "night"] as const) {
    const png = (id: string) =>
      path.join(shots, `theme-security-${id}-${theme}.png`);
    const rows: Record<string, unknown> = {};
    const s = await start(bin, {
      prefs: {
        "hune.theme.mode": theme,
        // A headless window of its own takes the system's scheme, not the
        // toolbar theme's: the machine's is made the theme's.
        "ui.systemUsesDarkTheme": theme === "day" ? 0 : 1,
        // Nothing of the machine's own certificates.
        "security.osclientcerts.autoload": false,
        "security.enterprise_roots.enabled": false,
        "browser.aboutwelcome.enabled": false,
        "hune.onboarding.done": true,
        "intl.locale.requested": "en-US",
      },
    });
    const judge = (id: string, m: SecurityMeasure | null) => {
      if (!m || !m.surface) {
        rows[id] = m ?? "not shown";
        f.push(finding(
          "theme-security-dialogs",
          `${id} (${theme}): the window did not open`,
          JSON.stringify(m),
          "visible bug",
        ));
        return;
      }
      const faults = securityFaults(m, theme);
      rows[id] = { ...m, buttons: m.buttons.length, faults };
      if (faults.length) {
        f.push(finding(
          "theme-security-dialogs",
          `${id} (${theme}) is not drawn in Hune's design`,
          faults.join("; "),
          "visible bug",
          "hune/chrome/theme/pages.css",
        ));
      }
    };
    const probe = async (id: string, match: string) => {
      const read = () =>
        chrome<SecurityMeasure | null>(
          s,
          `const [match, png] = arguments; return (async () => { ${PROBE} })();`,
          [match, png(id)],
        );
      await poll(read, Boolean, 10);
      await sleep(600);
      judge(id, await read());
    };
    const question = async (id: string, open: string) => {
      const json = path.join(OUT, `theme-security-${id}-${theme}.json`);
      await chrome(s, asked(open), [png(id), json]);
      await sleep(6000);
      let read: SecurityMeasure | null = null;
      try {
        read = JSON.parse(Deno.readTextFileSync(json));
      } catch { /* the timer did not run: reported below */ }
      judge(id, read);
    };
    try {
      await openTab(s.m, "about:settings#passwords");
      const show =
        `const row = [...document.querySelectorAll("#sections .srow")]
          .find((r) => r.querySelector(".t")?.textContent === "Certificates");
         row?.querySelector("button")?.click(); return !!row;`;
      await poll(
        async () => {
          await s.m.setContext("content");
          return await s.m.executeScript(show) as boolean;
        },
        Boolean,
        20,
      );
      await poll(
        () => chrome<boolean>(s, `return !!${CERT_MANAGER};`),
        Boolean,
        10,
      );
      await sleep(1500);
      for (const tab of TABS) {
        await chrome(
          s,
          `const d = ${CERT_MANAGER}.document;
           d.getElementById("certmanagertabs").selectedTab = d.getElementById(arguments[0]);`,
          [tab],
        );
        await probe(`manager-${tab.replace("_tab", "")}`, "certManager.xhtml");
      }
      for (const child of CHILDREN) {
        await chrome(s, SELECT);
        await sleep(400);
        await chrome(
          s,
          `const w = ${CERT_MANAGER}; setTimeout(() => { ${child.open}; }, 0);`,
        );
        await probe(child.id, child.match);
        await chrome(s, CLOSE, [child.match]);
        await sleep(700);
      }
      // What the manager says when a file is not one it reads.
      await question("alert", ALERT);
      await chrome(s, CLOSE, ["certManager.xhtml"]);
      await chrome(s, LOCK);
      await sleep(800);
      await question("unlock", UNLOCK);
    } finally {
      d[theme] = rows;
      await quit(s);
    }
  }
}
