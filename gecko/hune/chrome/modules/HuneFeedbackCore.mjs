// SPDX-License-Identifier: MPL-2.0
// @ts-nocheck: plain JavaScript for Gecko; tested by hune/feedback_test.ts
//
// The parts of Hune's Report a problem page (hune/chrome/pages/feedback.js)
// that need no browser: the OS label, active extensions, the text of the
// report and the pre-filled GitHub issue URL. Hune sends nothing itself.

export const ISSUE_BASE = "https://github.com/hune-browser/hune/issues/new";
const MAX_TITLE = 80;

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

/** Enabled extensions the user installed or Hune ships, as "Name 1.2.3". */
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

function oneLine(text) {
  return String(text ?? "").replace(/\s+/g, " ").trim();
}

/** The first line of what the user wrote, shortened for the issue title. */
export function issueTitle(what, fallback = "Report a problem") {
  const line = String(what ?? "").split(/\r?\n/).map((l) => l.trim()).find(
    Boolean,
  ) ?? "";
  const title = oneLine(line) || oneLine(fallback) || "Report a problem";
  return title.length > MAX_TITLE
    ? `${title.slice(0, MAX_TITLE - 1).trimEnd()}…`
    : title;
}

/**
 * The Markdown body of the report, exactly as the page shows it.
 * @param {{ what?: string, version?: string, system?: string,
 *   addons?: string | string[], labels?: Record<string, string> }} opts
 */
export function formatReport(opts = {}) {
  const { what, version, system, addons, labels = {} } = opts;
  const L = {
    what: labels.what ?? "What happened?",
    details: labels.details ?? "Details in the report",
    version: labels.version ?? "Hune version",
    system: labels.system ?? "System version",
    addons: labels.addons ?? "Active add-ons",
    none: labels.none ?? "None",
  };
  const list = addonList(addons);
  const lines = [
    `## ${L.what}`,
    "",
    String(what ?? "").trim(),
    "",
    `## ${L.details}`,
    "",
    `- **${L.version}:** ${oneLine(version)}`,
    `- **${L.system}:** ${oneLine(system)}`,
  ];
  if (list.length) {
    lines.push(`- **${L.addons}:**`);
    for (const addon of list) lines.push(`  - ${oneLine(addon)}`);
  } else {
    lines.push(`- **${L.addons}:** ${L.none}`);
  }
  return lines.join("\n").trimEnd() + "\n";
}

/**
 * The GitHub new-issue URL carrying the title and body; Hune makes no request.
 * @param {{ what?: string, version?: string, system?: string,
 *   addons?: string | string[], labels?: Record<string, string> }} opts
 */
export function issueUrl(opts = {}) {
  const { what, version, system, addons, labels = {} } = opts;
  const url = new URL(ISSUE_BASE);
  url.searchParams.set("title", issueTitle(what, labels.fallback));
  url.searchParams.set(
    "body",
    formatReport({ what, version, system, addons, labels }),
  );
  url.searchParams.set("labels", "bug");
  return url.href;
}
