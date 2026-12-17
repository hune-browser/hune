// SPDX-License-Identifier: MPL-2.0
// @ts-nocheck: plain JavaScript for Gecko and the reports Worker; tested by hune/feedback_test.ts
//
// The parts of Hune's Report a problem page (hune/chrome/pages/feedback.js)
// and of the reports Worker (hune/report-worker/worker.js) that need no
// browser: categories, the OS label, active extensions, the payload sent to
// the relay and the GitHub issue body it builds. Hune sends nothing until the
// user presses Send, and the data goes to hunebrowser.app's Worker, not GitHub.

export const REPORT_ENDPOINT = "https://report.hunebrowser.app/report";
export const MAX_TITLE = 120;
export const MAX_DESCRIPTION = 5000;
export const MAX_PSEUDO = 80;
export const MAX_CONTACT = 200;
export const REPORT_LABEL = "hune-report";
export const MAX_FIELD = 300;
export const MAX_ADDONS = 2000;
export const MAX_SCREENSHOT = 4 * 1024 * 1024;

/** Bug categories: the chip label on the page and the GitHub labels it opens with. */
export const CATEGORIES = [
  { id: "bug", label: "Bug", labels: ["bug"] },
  { id: "performance", label: "Performance", labels: ["performance"] },
  { id: "visual", label: "Visual", labels: ["bug", "ui"] },
  { id: "idea", label: "Idea", labels: ["feature"] },
  { id: "other", label: "Other", labels: ["question"] },
];

/** The OS version kept in the user agent, when appinfo.OSVersion is empty. */
export function platformVersionFromUA(ua) {
  const text = String(ua ?? "");
  const win = /Windows NT ([0-9.]+)/.exec(text);
  if (win) return win[1];
  const mac = /Mac OS X ([0-9_.]+)/.exec(text);
  if (mac) return mac[1].replaceAll("_", ".");
  return "";
}

/** "Windows 10.0", "macOS 14.5", "Linux 6.8": the OS name and version. */
export function platformLabel(os, version) {
  const name = os === "WINNT"
    ? "Windows"
    : os === "Darwin"
    ? "macOS"
    : os === "Linux"
    ? "Linux"
    : String(os ?? "").trim() || "Unknown";
  const v = String(version ?? "").trim();
  return v ? `${name} ${v}` : name;
}

/** Enabled user extensions (built-in ones and themes are left out), as "Name 1.2.3". */
export function activeAddons(addons) {
  if (!Array.isArray(addons)) return [];
  return addons
    .filter((a) =>
      a && a.type === "extension" && !a.hidden && !a.isSystem &&
      !a.isBuiltin && !a.userDisabled && !a.appDisabled &&
      a.isActive !== false
    )
    .map((a) => {
      const name = String(a.name ?? a.id ?? "").trim();
      const version = String(a.version ?? "").trim();
      return name ? (version ? `${name} ${version}` : name) : "";
    })
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b));
}

/** Lines of the editable add-ons field, without blank lines. */
export function addonList(addons) {
  const list = Array.isArray(addons)
    ? addons
    : String(addons ?? "").split(/\r?\n/);
  return list.map((line) => String(line).trim()).filter(Boolean);
}

export function categoryOf(id) {
  return CATEGORIES.find((c) => c.id === id) ??
    CATEGORIES[CATEGORIES.length - 1];
}

function cleanText(value, max, multiline = false) {
  let text = String(value ?? "").replace(/\r\n?/g, "\n");
  text = multiline
    ? text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    : text.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ");
  return text.trim().slice(0, max);
}

/**
 * What the page sends to the relay: only the visible fields, the optional
 * contact and the technical information when the user left the box ticked.
 * Returns null when the title or description is empty.
 */
export function buildReport(raw = {}) {
  const title = cleanText(raw.title, MAX_TITLE);
  const description = cleanText(raw.description, MAX_DESCRIPTION, true);
  if (!title || !description) return null;
  const category = categoryOf(raw.category).id;
  const pseudo = cleanText(raw.pseudo, MAX_PSEUDO);
  const contact = cleanText(raw.contact, MAX_CONTACT);
  const includeInfo = raw.includeInfo !== false;
  let info = null;
  if (includeInfo && raw.info && typeof raw.info === "object") {
    info = {
      version: cleanText(raw.info.version, 80),
      system: cleanText(raw.info.system, MAX_FIELD),
      date: cleanText(raw.info.date, 64),
      cpu: cleanText(raw.info.cpu, MAX_FIELD),
      gpu: cleanText(raw.info.gpu, MAX_FIELD),
      screen: cleanText(raw.info.screen, 80),
      addons: cleanText(raw.info.addons, MAX_ADDONS, true),
    };
  }
  return { title, category, description, pseudo, contact, includeInfo, info };
}

/** The tab to capture: the one the user came from (the opener recorded when
 * the menu opened the page) while it is still open and visible, else the
 * nearest visible tab to the left of the form, else the first visible one.
 * Hidden tabs (other workspaces) and the form's own tab are never taken. */
export function pickCaptureTab(tabs, selfTab, opener) {
  const usable = (tab) => tab && tab !== selfTab && !tab.hidden && !tab.closed;
  if (usable(opener) && tabs.includes(opener)) return opener;
  const index = tabs.indexOf(selfTab);
  for (let i = index - 1; i >= 0; i--) if (usable(tabs[i])) return tabs[i];
  return tabs.find(usable) ?? null;
}

/**
 * The title of the public issue is plain text (GitHub renders no Markdown in
 * it): only a mention and a "#123" reference are broken, with a zero-width
 * space.
 */
export function neutralizeTitle(value) {
  return String(value ?? "")
    .replace(/(^|[^\p{L}\p{N}_])@/gu, "$1@​")
    .replace(/#(?=\d)/g, "#​");
}

/**
 * Free text from an anonymous sender goes into code, where GitHub renders
 * no link, image, HTML or mention and links no bare URL; nothing is
 * escaped, so no backslash trick can undo it. Inline: one line in a code
 * span (backticks cannot close it). Block: a fenced block whose fence is
 * longer than any run of backticks in the text.
 */
export function inlineCode(value) {
  const text = String(value ?? "").replace(/\s+/g, " ").replaceAll("`", "'")
    .trim();
  return text ? "`" + text + "`" : "";
}

export function fencedBlock(value) {
  const text = String(value ?? "");
  const runs = text.match(/`+/g) ?? [];
  const fence = "`".repeat(Math.max(3, ...runs.map((r) => r.length + 1)));
  return fence + "\n" + text + "\n" + fence;
}

/** The Markdown GitHub issue body for a sanitized report. */
export function buildIssueBody(report, opts = {}) {
  const cat = categoryOf(report.category);
  const out = [
    "### Reported from Hune",
    "",
    fencedBlock(report.description),
    "",
    "### Details",
    "",
    "- **Category:** " + cat.label,
    "- **Reported by:** " + (inlineCode(report.pseudo) || "anonymous"),
  ];
  if (report.includeInfo && report.info) {
    const info = report.info;
    const rows = [
      ["Hune version", info.version],
      ["System version", info.system],
      ["Date", info.date],
      ["CPU", info.cpu],
      ["GPU", info.gpu],
      ["Screen", info.screen],
    ];
    for (const [label, value] of rows) {
      if (inlineCode(value)) {
        out.push("- **" + label + ":** " + inlineCode(value));
      }
    }
    const addons = addonList(info.addons).map(inlineCode).filter(Boolean);
    if (addons.length) {
      out.push("- **Active add-ons:**");
      for (const addon of addons) out.push("  - " + addon);
    } else {
      out.push("- **Active add-ons:** None");
    }
  } else {
    out.push("- **System information:** not sent");
  }
  out.push("- **Contact:** " + (inlineCode(report.contact) || "anonymous"));
  if (opts.screenshotUrl) {
    out.push("", "![Screenshot](" + opts.screenshotUrl + ")");
  }
  if (opts.reportId) {
    out.push("", "<!-- hune-report: " + opts.reportId + " -->");
  }
  return out.join("\n").trimEnd() + "\n";
}
