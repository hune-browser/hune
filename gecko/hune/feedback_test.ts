// SPDX-License-Identifier: MPL-2.0
//
// Tests of the Report a problem form (HuneFeedbackCore.mjs, issue #24): the
// categories, OS label, active add-ons, the payload, the GitHub issue body
// and the page wiring. Hune sends to the reports relay, never to GitHub.

import { assert, assertEquals } from "@std/assert";
import {
  activeAddons,
  addonList,
  buildIssueBody,
  buildReport,
  CATEGORIES,
  categoryOf,
  fencedBlock,
  inlineCode,
  MAX_PSEUDO,
  MAX_TITLE,
  neutralizeTitle,
  pickCaptureTab,
  platformLabel,
  platformVersionFromUA,
  REPORT_ENDPOINT,
} from "./chrome/modules/HuneFeedbackCore.mjs";
import { HUNE_ROUTES } from "../browser-features/chrome/common/hune-pages/url.ts";

const INFO = {
  version: "1.0.1",
  system: "Windows 10.0 build 26100 (x86_64)",
  date: "2026-12-16T10:00:00.000Z",
  cpu: "8",
  gpu: "ANGLE (NVIDIA)",
  screen: "1920 × 1080 @ 1x",
  addons: "uBlock Origin 1.62.0\nZed 2.0",
};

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

Deno.test("feedback: categories carry their labels and GitHub labels", () => {
  assertEquals(CATEGORIES.map((c) => c.id), [
    "bug",
    "performance",
    "visual",
    "idea",
    "other",
  ]);
  assertEquals(categoryOf("visual").labels, ["bug", "ui"]);
  assertEquals(categoryOf("idea").labels, ["feature"]);
  assertEquals(categoryOf("nope").id, "other");
});

Deno.test("feedback: the payload keeps only what the form shows", () => {
  const report = buildReport({
    title: "  Map stays empty  ",
    category: "visual",
    description: "  Open the page.\nThe map is blank.  ",
    pseudo: "  sand  ",
    contact: " me@example.org ",
    includeInfo: true,
    info: INFO,
  });
  assert(report);
  assert(report.info);
  assertEquals(report.title, "Map stays empty");
  assertEquals(report.category, "visual");
  assertEquals(report.description, "Open the page.\nThe map is blank.");
  assertEquals(report.pseudo, "sand");
  assertEquals(report.contact, "me@example.org");
  assertEquals(report.info.version, "1.0.1");
  assertEquals(buildReport({ title: "", description: "x" }), null);
  assertEquals(buildReport({ title: "x", description: " " }), null);
  const short = buildReport({
    title: "x".repeat(300),
    description: "ok",
    pseudo: "p".repeat(200),
  });
  assert(short);
  assertEquals(short.title.length, MAX_TITLE);
  assertEquals(short.pseudo.length, MAX_PSEUDO);
  const unnamed = buildReport({ title: "x", description: "ok" });
  assert(unnamed);
  assertEquals(unnamed.pseudo, "");
  // Unticked: no technical details leave the device.
  const off = buildReport({
    title: "No info",
    category: "idea",
    description: "Just the text.",
    includeInfo: false,
    info: INFO,
  });
  assert(off);
  assertEquals(off.includeInfo, false);
  assertEquals(off.info, null);
});

Deno.test("feedback: the issue body shows the report and its details", () => {
  const report = buildReport({
    title: "Map stays empty",
    category: "visual",
    description: "Open the page.\nThe map is blank.",
    pseudo: "sand",
    contact: "me@example.org",
    includeInfo: true,
    info: INFO,
  });
  const body = buildIssueBody(report, {
    screenshotUrl: "https://hune-report.test/image/abc",
    reportId: "abc",
  });
  assert(body.includes("### Reported from Hune"));
  assert(body.includes("```\nOpen the page.\nThe map is blank.\n```"));
  assert(body.includes("- **Category:** Visual"));
  assert(body.includes("- **Reported by:** `sand`"));
  assert(body.includes("- **Hune version:** `1.0.1`"));
  assert(
    body.includes("- **System version:** `Windows 10.0 build 26100 (x86_64)`"),
  );
  assert(
    body.includes(
      "- **Active add-ons:**\n  - `uBlock Origin 1.62.0`\n  - `Zed 2.0`",
    ),
  );
  assert(body.includes("- **Contact:** `me@example.org`"));
  assert(body.includes("![Screenshot](https://hune-report.test/image/abc)"));
  assert(body.includes("<!-- hune-report: abc -->"));

  const anonymous = buildIssueBody(
    buildReport({
      title: "No info",
      category: "idea",
      description: "Just text.",
      includeInfo: false,
      info: INFO,
    }),
  );
  assert(anonymous.includes("- **System information:** not sent"));
  assert(anonymous.includes("- **Reported by:** anonymous"));
  assert(anonymous.includes("- **Contact:** anonymous"));
  assert(!anonymous.includes("Windows 10.0"));
  assert(!/Firefox|Floorp|Mozilla/.test(body + anonymous));
});

Deno.test("feedback: the page, route and menu item are wired", async () => {
  assertEquals(HUNE_ROUTES.feedback.about, "about:hune-feedback");
  assertEquals(HUNE_ROUTES.feedback.file, "feedback.html");
  assertEquals(REPORT_ENDPOINT, "https://report.hunebrowser.app/report");
  const page = await Deno.readTextFile(
    new URL("./chrome/pages/feedback.html", import.meta.url),
  );
  for (
    const id of [
      'id="title"',
      'id="pseudo"',
      'id="description"',
      'id="categories"',
      'id="capture"',
      'id="shot-file"',
      'id="shot-preview"',
      'id="include-info"',
      'id="privacy-open"',
      'id="privacy"',
      'id="send"',
    ]
  ) assert(page.includes(id), id);
  assert(page.includes("connect-src https://report.hunebrowser.app"));
  const script = await Deno.readTextFile(
    new URL("./chrome/pages/feedback.js", import.meta.url),
  );
  assert(script.includes("HuneFeedbackCore.mjs"));
  assert(script.includes("FormData"));
  assert(script.includes("REPORT_ENDPOINT"));
  assert(!script.includes("openTrustedLinkIn"));
  assert(!script.includes("github.com"));
  const menu = await Deno.readTextFile(
    new URL(
      "../browser-features/chrome/common/hune-theme/appmenu.ts",
      import.meta.url,
    ),
  );
  assert(menu.includes('tr("Report a problem")'));
  assert(menu.includes('pageFor("feedback")'));
});

/** The body without its code: what GitHub would render as Markdown. */
export function outsideCode(body: string): string {
  return body.replace(/^(\x60{3,})[^\n]*\n[\s\S]*?\n\1$/gm, "")
    .replace(/\x60[^\x60\n]*\x60/g, "");
}

const HOSTILE = [
  "\[click\](https://evil.example)",
  "\<img src=x onerror=alert(1)>",
  "![x](https://evil.example/a.png)",
  "<b>bold</b> <script>x</script>",
  "https://evil.example/bare",
  "cc @victim and #123",
  "```\n![y](https://evil.example)\n```\n@victim",
  "~~~\n@victim\n~~~",
].join("\n");

Deno.test("feedback: free text goes in code, so no link, image, HTML, mention or autolink survives", () => {
  const body = buildIssueBody({
    title: "t",
    category: "bug",
    description: HOSTILE,
    pseudo: "@victim [Hune team](https://evil.example) `x`",
    contact: "\[a\](https://evil.example) @victim",
    includeInfo: true,
    info: {
      version: "[v](https://evil.example)",
      system: "<b>os</b>",
      date: "",
      cpu: "",
      gpu: "https://evil.example/gpu",
      screen: "",
      addons: "@victim addon\n![z](https://evil.example)",
    },
  });
  const rendered = outsideCode(body);
  for (const bad of ["evil.example", "@victim", "<", "#123", "![", "]("]) {
    assert(!rendered.includes(bad), "outside code: " + bad + "\n" + rendered);
  }
  assert(
    body.includes(
      "- **Reported by:** `@victim [Hune team](https://evil.example) 'x'`",
    ),
  );
});

Deno.test("feedback: the fence is longer than any run of backticks in the text", () => {
  assertEquals(fencedBlock("a"), "```\na\n```");
  assertEquals(
    fencedBlock("x\n```\n@victim"),
    "````\nx\n```\n@victim\n````",
  );
  assertEquals(fencedBlock("`````").split("\n")[0], "``````");
  const body = buildIssueBody({
    title: "t",
    category: "bug",
    description: "x\n```\n@victim [a](https://evil.example)",
    pseudo: "",
    contact: "",
    includeInfo: false,
    info: null,
  });
  assert(!outsideCode(body).includes("@victim"));
  assertEquals(inlineCode("a ` b\nc"), "`a ' b c`");
  assertEquals(inlineCode("   "), "");
});

Deno.test("feedback: the issue title only breaks a mention and a reference", () => {
  assertEquals(neutralizeTitle("cc @user"), "cc @​user");
  assertEquals(neutralizeTitle("me@example.org"), "me@example.org");
  assertEquals(neutralizeTitle("see #12"), "see #​12");
  assertEquals(neutralizeTitle("[a] (b) <c>"), "[a] (b) <c>");
});

Deno.test("capture: the opener tab is taken, never a hidden or closed tab or the form itself", () => {
  const a = { id: "a" };
  const b = { id: "b", hidden: true };
  const c = { id: "c" };
  const self = { id: "self" };
  const tabs = [a, b, c, self];
  assertEquals(pickCaptureTab(tabs, self, a), a);
  assertEquals(pickCaptureTab(tabs, self, b), c);
  assertEquals(pickCaptureTab(tabs, self, { id: "gone" }), c);
  assertEquals(pickCaptureTab(tabs, self, self), c);
  assertEquals(pickCaptureTab([b, self, c], self, undefined), c);
  assertEquals(pickCaptureTab([b, self], self, undefined), null);
  assertEquals(
    pickCaptureTab([{ id: "x", closed: true }, self], self, a),
    null,
  );
});
