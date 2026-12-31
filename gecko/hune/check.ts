// SPDX-License-Identifier: MPL-2.0
//
// Every check of Hune's own TypeScript in one command (G13): format, lint,
// type check and unit tests of Hune's features and tools. Floorp's own code
// keeps Floorp's checks (`deno task test:host`). Works on Windows and Linux.
//
//   deno run -A hune/check.ts
//   deno task check:fast        (hune/check.ts --fast [--base <ref>])
//   deno run -A hune/check.ts --only format,lint,types   (named steps)
//
// --fast is for the edit loop, not a gate: format, lint and types of the
// files changed since <base> (default origin/main, plus the uncommitted
// ones), then only the test steps whose name matches a changed file (a
// change to qa-rc18.ts runs rc18_test.ts), four at a time. Commits and CI
// still need the full run.

const FEATURES = [
  "hune-theme",
  "hune-spaces",
  "hune-pages",
  "hune-mods",
  "hune-space-theme",
]
  .map((f) => `browser-features/chrome/common/${f}`);
const TOOLS = [...Deno.readDirSync("hune")]
  .filter((e) => e.isFile && e.name.endsWith(".ts"))
  .map((e) => `hune/${e.name}`)
  .sort();
const SLOPPY = "--unstable-sloppy-imports"; // Vite-style extensionless imports

const STEPS: [string, string[]][] = [
  ["format", ["fmt", "--check", ...FEATURES, ...TOOLS]],
  ["lint", ["lint", ...FEATURES, ...TOOLS]],
  [
    "types",
    ["check", SLOPPY, ...FEATURES.map((f) => `${f}/index.ts`), ...TOOLS],
  ],
  ["feature tests", ["test", "-A", SLOPPY, "hune/features_test.ts"]],
  ["sign-in notes tests", [
    "test",
    "-A",
    SLOPPY,
    "hune/signin_notes_test.ts",
  ]],
  ["main menu tests", ["test", "-A", SLOPPY, "hune/appmenu_test.ts"]],
  ["small fixes 1.0.4 tests", [
    "test",
    "-A",
    SLOPPY,
    "hune/qa_small104_test.ts",
  ]],
  ["1.0.5 bugs tests", ["test", "-A", SLOPPY, "hune/bugs105_test.ts"]],
  ["translation tests", [
    "test",
    "-A",
    SLOPPY,
    "hune/translations_test.ts",
  ]],
  ["backup tests", ["test", "-A", SLOPPY, "hune/backups_test.ts"]],
  ["qa shard tests", [
    "test",
    "-A",
    SLOPPY,
    "hune/qa-shard_test.ts",
    "hune/qa-presets_test.ts",
    "hune/qa-glow_test.ts",
    "hune/qa-tabctl_test.ts",
    "hune/qa-uxside_test.ts",
    "hune/qa-uxspaces_test.ts",
    "hune/qa-navoverlap_test.ts",
  ]],
  ["chrome and popups tests", [
    "test",
    "-A",
    SLOPPY,
    "hune/chrome_popups_test.ts",
    "hune/shortcuts_test.ts",
  ]],
  ["apply tests", [
    "test",
    "-A",
    "hune/apply_test.ts",
    "hune/branding_residue_test.ts",
  ]],
  ["route tests", ["test", "-A", "hune/routes_test.ts"]],
  ["release tests", [
    "test",
    "-A",
    "hune/release_test.ts",
    "hune/release-cut_test.ts",
    "hune/release-publish_test.ts",
  ]],
  ["update tests", ["test", "-A", "hune/update_test.ts"]],
  ["update check tests", ["test", "-A", "hune/update_check_test.ts"]],
  ["update card tests", ["test", "-A", "hune/update_ui_test.ts"]],
  ["release workflow tests", ["test", "-A", "hune/release_workflow_test.ts"]],
  ["workflow tests", ["test", "-A", "hune/workflows_test.ts"]],
  ["flaky ledger tests", ["test", "-A", "hune/flaky-ledger_test.ts"]],
  ["finishing tests", ["test", "-A", "hune/finitions_test.ts"]],
  ["fluent text tests", ["test", "-A", "hune/fluent_text_test.ts"]],
  ["key name tests", ["test", "-A", "hune/key_names_test.ts"]],
  ["settings coverage tests", [
    "test",
    "-A",
    "hune/settings_coverage_test.ts",
  ]],
  ["shortcut page data tests", [
    "test",
    "-A",
    "hune/shortcut_page_data_test.ts",
  ]],
  ["release notes tests", ["test", "-A", "hune/notes_test.ts"]],
  ["site release tests", ["test", "-A", "hune/site-release_test.ts"]],
  ["split selection tests", [
    "test",
    "-A",
    "--no-check",
    SLOPPY,
    "hune/split_select_test.ts",
  ]],
  ["element window tests", [
    "test",
    "-A",
    "--no-check",
    "hune/webscraper_window_test.ts",
  ]],
  ["upstream tests", ["test", "-A", "hune/upstream_test.ts"]],
  ["language tests", ["test", "-A", "hune/locales_test.ts"]],
  ["page locale tests", ["test", "-A", "hune/locales_pages_test.ts"]],
  ["page tests", ["test", "-A", "hune/pages_test.ts"]],
  ["library page tests", ["test", "-A", "hune/library_test.ts"]],
  ["passwords sign-in tests", ["test", "-A", "hune/passwords_test.ts"]],
  ["password lock tests", ["test", "-A", "hune/password_lock_test.ts"]],
  ["memory tests", ["test", "-A", "hune/memory_test.ts"]],
  ["feedback tests", ["test", "-A", "hune/feedback_test.ts"]],
  ["report relay tests", ["test", "-A", "hune/report_worker_test.ts"]],
  ["report queue tests", ["test", "-A", "hune/report_queue_test.ts"]],
  ["speed prefs tests", ["test", "-A", "hune/speed_prefs_test.ts"]],
  ["upstream prefs tests", ["test", "-A", "hune/upstream_prefs_test.ts"]],
  ["idle tests", ["test", "-A", "hune/idle_test.ts"]],
  ["never sleep tests", ["test", "-A", SLOPPY, "hune/never_sleep_test.ts"]],
  ["spaces windows tests", [
    "test",
    "-A",
    SLOPPY,
    "hune/spaces_windows_test.ts",
  ]],
  ["what's new tests", ["test", "-A", "hune/whats_new_test.ts"]],
  ["perfmon tests", ["test", "-A", "hune/perfmon_test.ts"]],
  ["migration tests", ["test", "-A", "hune/migrate-profile_test.ts"]],
  ["wallpaper tests", ["test", "-A", "hune/wallpaper_test.ts"]],
  ["new tab tests", ["test", "-A", "hune/newtab_test.ts"]],
  ["settings tests", ["test", "-A", "hune/settings_test.ts"]],
  ["installer tests", ["test", "-A", "hune/installer_test.ts"]],
  ["icon tests", ["test", "-A", "hune/icon_test.ts"]],
  ["space keys tests", ["test", "-A", "hune/space_keys_test.ts"]],
  ["default reminder tests", ["test", "-A", "hune/default_reminder_test.ts"]],
  ["default browser tests", ["test", "-A", "hune/default_browser_test.ts"]],
  ["omni tests", ["test", "-A", "hune/omni_test.ts"]],
  ["linux tests", ["test", "-A", "hune/linux_test.ts"]],
  ["dialog theme tests", ["test", "-A", "hune/theme_dialogs_test.ts"]],
  ["panel theme tests", ["test", "-A", "hune/theme_panels_test.ts"]],
  ["notice theme tests", ["test", "-A", "hune/theme_notices_test.ts"]],
  ["error page theme tests", ["test", "-A", "hune/theme_errors_test.ts"]],
  ["error page tests", ["test", "-A", "hune/error_pages_test.ts"]],
  ["media theme tests", ["test", "-A", "hune/theme_media_test.ts"]],
  ["size tests", ["test", "-A", "hune/sizes_test.ts"]],
  ["qa tests", [
    "test",
    "-A",
    "hune/qa_test.ts",
    "hune/qa_sandbox_test.ts",
    "hune/devurls_test.ts",
  ]],
  ["autotest tests", ["test", "-A", "hune/autotest_test.ts"]],
  ["deep sweep tests", ["test", "-A", "hune/sweep_test.ts"]],
  ["code map tests", ["test", "-A", "hune/codemap_test.ts"]],
  ["affected QA tests", ["test", "-A", "hune/qa-affected_test.ts"]],
  ["health gate tests", ["test", "-A", "hune/health-gate_test.ts"]],
  ["browser bench tests", ["test", "-A", "hune/bench-browsers_test.ts"]],
  ["user style sheet tests", ["test", "-A", "hune/chrome_css_test.ts"]],
  ["aged profile tests", ["test", "-A", "hune/perf-aged-profile_test.ts"]],
  ["start-up measure tests", ["test", "-A", "hune/perf-start_test.ts"]],
  ["endurance tests", ["test", "-A", "hune/perf-endurance_test.ts"]],
  ["visual tests", [
    "test",
    "-A",
    "hune/visual_test.ts",
    "hune/visual_expect_test.ts",
    "hune/testpage_test.ts",
  ]],
  ["ad blocker tests", [
    "test",
    "-A",
    "hune/adblock_test.ts",
    "hune/blocker_test.ts",
    "hune/video_rules_test.ts",
  ]],
  ["minify tests", ["test", "-A", "hune/minify_test.ts"]],
  ["startup loader tests", ["test", "-A", "hune/startup-loader_test.ts"]],
  ["pack tests", ["test", "-A", "hune/packs_test.ts"]],
  ["rename tests", ["test", "-A", "hune/rename_test.ts"]],
  ["pref migration tests", ["test", "-A", "hune/pref_migration_test.ts"]],
  ["extensions tests", ["test", "-A", "hune/extensions_test.ts"]],
  ["import tests", [
    "test",
    "-A",
    "hune/import_test.ts",
    "hune/leveldb_test.ts",
    "hune/engine_icons_test.ts",
    "hune/source_icons_test.ts",
    "hune/favicons_test.ts",
  ]],
  ["first paint tests", ["test", "-A", SLOPPY, "hune/first_paint_test.ts"]],
  ["layout rc6 tests", ["test", "-A", SLOPPY, "hune/layout_rc6_test.ts"]],
  ["top site icon tests", [
    "test",
    "-A",
    SLOPPY,
    "hune/top_site_icons_test.ts",
  ]],
  ["icon plate tests", ["test", "-A", SLOPPY, "hune/icon_plate_test.ts"]],
  ["first launch tests", ["test", "-A", "hune/firstrun_test.ts"]],
  ["rename check", ["run", "-A", "hune/rename.ts", "--check"]],
  ["sidebar tests", ["test", "-A", SLOPPY, "hune/sidebar_test.ts"]],
  ["folder tests", ["test", "-A", SLOPPY, "hune/folders_test.ts"]],
  ["rc13 tests", ["test", "-A", SLOPPY, "hune/rc13_test.ts"]],
  ["rc14 tests", ["test", "-A", SLOPPY, "hune/rc14_test.ts"]],
  ["rc14 pages tests", ["test", "-A", SLOPPY, "hune/rc14pages_test.ts"]],
  ["rc15 tests", ["test", "-A", SLOPPY, "hune/rc15_test.ts"]],
  ["rc16 tests", ["test", "-A", SLOPPY, "hune/rc16_test.ts"]],
  ["rc16 misc tests", ["test", "-A", SLOPPY, "hune/rc16misc_test.ts"]],
  ["rc17 spacing tests", ["test", "-A", SLOPPY, "hune/rc17spacing_test.ts"]],
  ["rc16 pages tests", ["test", "-A", SLOPPY, "hune/rc16pages_test.ts"]],
  ["rc17 urlbar tests", ["test", "-A", SLOPPY, "hune/rc17urlbar_test.ts"]],
  ["rc17 pages tests", ["test", "-A", SLOPPY, "hune/rc17pages_test.ts"]],
  ["rc18 tests", ["test", "-A", SLOPPY, "hune/rc18_test.ts"]],
  ["rc19 tests", ["test", "-A", SLOPPY, "hune/rc19_test.ts"]],
  ["upgrade tests", ["test", "-A", SLOPPY, "hune/upgrade_test.ts"]],
  ["scale tests", ["test", "-A", SLOPPY, "hune/scale_test.ts"]],
  ["notices tests", ["test", "-A", SLOPPY, "hune/notices_test.ts"]],
  ["full-screen notice tests", [
    "test",
    "-A",
    SLOPPY,
    "hune/fullscreen_test.ts",
  ]],
  ["ux top bar tests", ["test", "-A", SLOPPY, "hune/ux_topbar_test.ts"]],
];

/** Files changed since `base` and not committed, relative to gecko/. */
function changedFiles(base: string): string[] {
  const git = (args: string[]) =>
    new TextDecoder().decode(
      new Deno.Command("git", { args, stdout: "piped", stderr: "null" })
        .outputSync().stdout,
    );
  const prefix = git(["rev-parse", "--show-prefix"]).trim();
  const names = [
    ...git(["diff", "--name-only", `${base}...HEAD`]).split("\n"),
    ...git(["diff", "--name-only", "HEAD"]).split("\n"),
    ...git(["ls-files", "--others", "--exclude-standard"]).split("\n")
      .map((f) => f && `${prefix}${f}`),
  ];
  return [...new Set(names.map((f) => f.trim()).filter(Boolean))]
    .filter((f) => f.startsWith(prefix))
    .map((f) => f.slice(prefix.length));
}

/** The fast plan: checks of the changed files, tests that match them. */
export function fastSteps(
  changed: string[],
  steps: [string, string[]][],
): [string, string[]][] {
  const ts = changed.filter((f) =>
    /\.(ts|tsx|mts)$/.test(f) && (f.startsWith("hune/") ||
      FEATURES.some((d) => f.startsWith(`${d}/`))) &&
    (() => {
      try {
        return Deno.statSync(f).isFile;
      } catch {
        return false;
      }
    })()
  );
  const out: [string, string[]][] = [];
  if (ts.length) {
    out.push(["format (changed)", ["fmt", "--check", ...ts]]);
    out.push(["lint (changed)", ["lint", ...ts]]);
    out.push(["types (changed)", ["check", SLOPPY, ...ts]]);
  }
  const stems = (args: string[]) =>
    args.filter((a) => a.endsWith("_test.ts")).map((a) =>
      a.replace(/^hune\//, "").replace(/_test\.ts$/, "")
    );
  for (const step of steps) {
    if (step[1][0] !== "test") continue;
    const s = stems(step[1]);
    const hit = changed.some((f) => {
      const base = f.split("/").pop()!.replace(/\.[^.]+$/, "");
      return s.some((stem) =>
        f === `hune/${stem}_test.ts` || base === stem ||
        base.replace(/^qa-/, "") === stem ||
        (stem.length > 3 && f.includes(stem))
      );
    });
    if (hit) out.push(step);
  }
  return out;
}

async function runStep(
  [name, args]: [string, string[]],
): Promise<boolean> {
  const started = Date.now();
  const out = await new Deno.Command(Deno.execPath(), {
    args,
    stdout: "piped",
    stderr: "piped",
  }).output();
  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  console.log(`${out.success ? "ok  " : "FAIL"} ${name} (${seconds} s)`);
  if (!out.success) {
    const text = new TextDecoder().decode(out.stdout) +
      new TextDecoder().decode(out.stderr);
    console.log(text.split("\n").slice(-30).join("\n"));
  }
  return out.success;
}

if (import.meta.main) {
  let failed = 0;
  if (Deno.args.includes("--fast")) {
    const i = Deno.args.indexOf("--base");
    const base = i >= 0 ? Deno.args[i + 1] : "origin/main";
    const changed = changedFiles(base);
    const plan = fastSteps(changed, STEPS);
    console.log(
      `fast check: ${changed.length} changed file(s) since ${base}, ${plan.length} step(s)`,
    );
    const queue = [...plan];
    await Promise.all(
      Array.from({ length: 4 }, async () => {
        while (queue.length) if (!(await runStep(queue.shift()!))) failed++;
      }),
    );
    console.log(
      failed
        ? `${failed} step(s) failed`
        : "fast checks passed (before a commit: deno run -A hune/check.ts)",
    );
  } else {
    // --only a,b: the named steps (the CI build job runs format, lint and
    // types before it builds); an unknown name is an error.
    const i = Deno.args.indexOf("--only");
    const names = i >= 0 ? Deno.args[i + 1].split(",") : [];
    const unknown = names.filter((n) => !STEPS.some(([s]) => s === n));
    if (unknown.length) {
      throw new Error(`unknown step(s): ${unknown.join(", ")}`);
    }
    const plan = names.length
      ? STEPS.filter(([s]) => names.includes(s))
      : STEPS;
    for (const step of plan) if (!(await runStep(step))) failed++;
    console.log(failed ? `${failed} step(s) failed` : "all checks passed");
  }
  Deno.exit(failed ? 1 : 0);
}
