// SPDX-License-Identifier: MPL-2.0
//
// Tests of the Report a problem page logic (HuneFeedbackCore.mjs, issue #24):
// OS label, active add-ons, editable report text and the pre-filled GitHub
// issue URL. Hune itself makes no request.

import { assert, assertEquals } from "@std/assert";
import {
  activeAddons,
  addonList,
  formatReport,
  ISSUE_BASE,
  issueTitle,
  issueUrl,
  platformLabel,
  platformVersionFromUA,
} from "./chrome/modules/HuneFeedbackCore.mjs";
import { HUNE_ROUTES } from "../browser-features/chrome/common/hune-pages/url.ts";

Deno.test("feedback: the system label names the OS and version", () => {
  assertEquals(platformLabel("WINNT", "10.0"), "Windows 10.0");
  assertEquals(platformLabel("Darwin", "14.5.1"), "macOS 14.5.1");
  assertEquals(platformLabel("Linux", "6.8.0"), "Linux 6.8.0");
  assertEquals(platformLabel("Linux", ""), "Linux");
  assertEquals(platformLabel("Plan9", "4e"), "Plan9 4e");
  assertEquals(
    platformVersionFromUA(
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:162.0) Gecko/20100101 Firefox/162.0",
    ),
    "10.0",
  );
  assertEquals(
    platformVersionFromUA(
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Gecko/20100101 Firefox/162.0",
    ),
    "10.15.7",
  );
  assertEquals(platformVersionFromUA("Mozilla/5.0 (X11; Linux x86_64)"), "");
});

Deno.test("feedback: active add-ons lists enabled user extensions only", () => {
  const addons = activeAddons([
    { type: "extension", name: "Zed", version: "2.0" },
    { type: "extension", name: "uBlock Origin", version: "1.62.0" },
    { type: "extension", name: "Off", version: "1", userDisabled: true },
    { type: "extension", name: "Blocked", version: "1", appDisabled: true },
    { type: "extension", name: "Hidden", version: "1", hidden: true },
    { type: "extension", name: "System", version: "1", isSystem: true },
    { type: "extension", name: "Builtin", version: "1", isBuiltin: true },
    { type: "theme", name: "Theme", version: "1" },
  ]);
  assertEquals(addons, ["uBlock Origin 1.62.0", "Zed 2.0"]);
  assertEquals(activeAddons(null), []);
  assertEquals(addonList(" uBlock Origin 1.62.0\n\nZed 2.0 "), [
    "uBlock Origin 1.62.0",
    "Zed 2.0",
  ]);
});

Deno.test("feedback: the title comes from the first line, shortened at 80", () => {
  assertEquals(issueTitle("Map is blank\nOn google.com"), "Map is blank");
  assertEquals(
    issueTitle("   \n ", "Signaler un problème"),
    "Signaler un problème",
  );
  const long = "x".repeat(120);
  const title = issueTitle(long);
  assertEquals(title.length, 80);
  assert(title.endsWith("…"));
});

Deno.test("feedback: the report shows what the user sees, nothing hidden", () => {
  const body = formatReport({
    what: "  The map stays empty.\nSteps: open the page.  ",
    version: "1.0.1",
    system: "Windows 10.0",
    addons: "uBlock Origin 1.62.0\nZed 2.0",
  });
  assert(
    body.includes(
      "## What happened?\n\nThe map stays empty.\nSteps: open the page.",
    ),
  );
  assert(body.includes("- **Hune version:** 1.0.1"));
  assert(body.includes("- **System version:** Windows 10.0"));
  assert(
    body.includes(
      "- **Active add-ons:**\n  - uBlock Origin 1.62.0\n  - Zed 2.0",
    ),
  );
  const none = formatReport({
    what: "No add-on",
    version: "1.0.1",
    system: "Windows 10.0",
    addons: "",
  });
  assert(none.includes("- **Active add-ons:** None"));
  // Labels follow the page language.
  const fr = formatReport({
    what: "Rien",
    version: "1.0.1",
    system: "Windows 10.0",
    addons: [],
    labels: {
      what: "Que s'est-il passé ?",
      details: "Détails du rapport",
      version: "Version de Hune",
      system: "Version du système",
      addons: "Modules complémentaires actifs",
      none: "Aucun",
    },
  });
  assert(fr.includes("## Que s'est-il passé ?"));
  assert(fr.includes("- **Modules complémentaires actifs:** Aucun"));
  assert(!/Firefox|Floorp|Mozilla/.test(body + none + fr));
});

Deno.test("feedback: Send opens a pre-filled GitHub issue URL", () => {
  const labels = {
    what: "What happened?",
    details: "Details in the report",
    version: "Hune version",
    system: "System version",
    addons: "Active add-ons",
    none: "None",
    fallback: "Report a problem",
  };
  const url = new URL(issueUrl({
    what: "Video does not play\nOn https://example.org/",
    version: "1.0.1",
    system: "Windows 10.0",
    addons: "uBlock Origin 1.62.0",
    labels,
  }));
  assertEquals(`${url.origin}${url.pathname}`, ISSUE_BASE);
  assertEquals(url.searchParams.get("title"), "Video does not play");
  assertEquals(url.searchParams.get("labels"), "bug");
  const body = url.searchParams.get("body") ?? "";
  assert(body.includes("On https://example.org/"));
  assert(body.includes("- **Hune version:** 1.0.1"));
  assert(body.includes("  - uBlock Origin 1.62.0"));
  const empty = new URL(issueUrl({ what: " ", labels }));
  assertEquals(empty.searchParams.get("title"), "Report a problem");
});

Deno.test("feedback: the page, route and menu item are wired", async () => {
  assertEquals(HUNE_ROUTES.feedback.about, "about:hune-feedback");
  assertEquals(HUNE_ROUTES.feedback.file, "feedback.html");
  const page = await Deno.readTextFile(
    new URL("./chrome/pages/feedback.html", import.meta.url),
  );
  for (
    const id of [
      'id="what"',
      'id="version"',
      'id="system"',
      'id="addons"',
      'id="send"',
      'id="copy"',
    ]
  ) assert(page.includes(id), id);
  const script = await Deno.readTextFile(
    new URL("./chrome/pages/feedback.js", import.meta.url),
  );
  assert(script.includes("HuneFeedbackCore.mjs"));
  assert(script.includes("openTrustedLinkIn"));
  assert(!/\bfetch\s*\(|XMLHttpRequest/.test(script));
  const menu = await Deno.readTextFile(
    new URL(
      "../browser-features/chrome/common/hune-theme/appmenu.ts",
      import.meta.url,
    ),
  );
  assert(menu.includes('tr("Report a problem")'));
  assert(menu.includes('pageFor("feedback")'));
});
