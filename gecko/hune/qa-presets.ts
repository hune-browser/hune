// SPDX-License-Identifier: MPL-2.0
//
// The QA checks of hune/qa.ts by name, the presets of a fast CI run (one
// area of the interface instead of every check) and the shard plan of the
// Windows test workflow. No browser here: the workflow's build job runs it
// to size the QA matrix before any runner installs Hune.
//
//   deno run -A hune/qa-presets.ts list [--preset ui] [--only a,b]
//   deno run -A hune/qa-presets.ts plan [--preset ui] [--only a,b] [--max 8]
//                                       [--repeat n]
//       prints {"only":"a,b,...","shards":[0,1,...],"repeat":1} for the
//       workflow; --repeat n: n copies of the chosen checks (a flake measure)
//
// A preset is a set of name patterns, so a check added later with a
// matching name joins it by itself. `--only` and `--preset` together run
// the union.

import { DEFAULT_SECONDS, shardChecks } from "./qa-shard.ts";

/** Every check of a full run, in the order qa.ts runs them. */
export const ALL_CHECKS = [
  "pages",
  "onboarding",
  "bookmarks",
  "features",
  "sleeping-titles",
  "routes",
  "offline",
  "reminder",
  "network",
  "prefs",
  "migration",
  "newtab",
  "newtab-url",
  "newtab-page",
  "no-dev-urls",
  "adblock-unpinned",
  "sandbox-dirs",
  "media",
  "prelaunch",
  "urlbar-focus",
  "popup-tint",
  "popup-window",
  "select-popup",
  "closed-windows",
  "caption-corner",
  "private",
  "zoom-pill",
  "shortcuts",
  "edge-distance",
  "compact-reveal",
  "icons-only-geometry",
  "sidebar-resize",
  "tab-menu-context",
  "content-menu",
  "newtab-row",
  "space-menu",
  "menu-hover",
  "extensions-empty",
  "link-start",
  "shift-tab",
  "palette-language",
  "language-shots",
  "small-faults",
  "settings-spaces",
  "space-colour",
  "mica",
  "loading-clean",
  "global-tint",
  "pages-glow",
  "neterror",
  "ux-pages",
  "folders",
  "onboarding-fit",
  "import-progress",
  "import-autofill",
  "import-zen-spaces",
  "import-chromium-tabs",
  "import-vivaldi-spaces",
  "import-opera-bookmarks",
  "import-chromium-history",
  "import-favicons",
  "engines-logos",
  "engines-brands",
  "onboarding-spaces",
  "onboarding-language",
  "selects",
  "newtab-background",
  "tab-sleep",
  "tab-sleep-draft",
  "never-sleep",
  "never-sleep-ring",
  "settings-dialogs",
  "password-lock",
  "passwords-page",
  "mods-two-windows",
  "space-delete-data",
  "sleeping-tabs",
  "pages-awake",
  "spaces-locale",
  "spaces-windows",
  "space-signin",
  "space-signin-clear",
  "space-signin-private",
  "site-panel-http",
  "site-tools",
  "nav-overlap",
  "sidebar-hits",
  "compact-stays-hidden",
  "stream-upload",
  "compact-key",
  "rtl-chrome",
  "chrome-align",
  "sidebar-right",
  "spaces-switcher",
  "spaces-button",
  "space-tint",
  "newtab-links",
  "layout-menu",
  "frame-seamless",
  "startup-theme",
  "bookmarks-layout",
  "budget",
  "folders-rc5",
  "folder-kept",
  "sleep-icon",
  "tab-favicons",
  "launcher-search",
  "overlays",
  "reduce-transparency",
  "ctrlb-cycle",
  "icons-only-return",
  "compact-topbar",
  "sidebar-urlbar",
  "window-default",
  "resize-gaps",
  "rdm-close",
  "newtab-icon-plate",
  "favicons-auto",
  "popup-hover",
  "sites-theme",
  "startup-frames",
  "sidebar-rc6",
  "space-editor",
  "tabs-rc6",
  "undo-toast",
  "import-icons-budget",
  "import-extensions",
  "logo-plates",
  "urlbar-loader",
  "translations-name",
  "translate-page",
  "translate-offer",
  "memory-parts",
  "launcher-links",
  "launcher-still",
  "launcher-loading",
  "extensions-icons",
  "private-extensions",
  "private-favicon",
  "test-page",
  "compact-margins",
  "split-symmetry",
  "split-fullscreen",
  "folder-corners",
  "import-card-ring",
  "private-surfaces",
  "private-allow",
  "ext-site-access",
  "blocker",
  "consent",
  "blocker-launch",
  "blocker-lists",
  "blocker-tour",
  "blocker-ublock",
  "blocker-video",
  "onboarding-rings",
  "import-names",
  "import-signins",
  "import-providers",
  "import-containers",
  "long-address",
  "split-handles",
  "ext-empty-card",
  "rc10-import",
  "spaces-rc10",
  "private-spaces",
  "tab-search-space",
  "urlbar-outline",
  "compact-start",
  "compact-restore",
  "reload-place",
  "icons-motion",
  "compact-quick-switch",
  "tab-icon-plate",
  "extensions-unpinned",
  "bookmark-icons",
  "folder-tab-close",
  "folder-selected",
  "split-layouts",
  "split-tabs",
  "labels-after-toggle",
  "space-arrow",
  "narrow-sidebar",
  "compact-rings",
  "compact-float",
  "rule-field-gap",
  "rule-hover-status",
  "rule-motion-settles",
  "rc13-import-icons",
  "rc13-field-gaps",
  "rc13-space-editor",
  "rc13-settings-search",
  "rc13-history-menu",
  "rc13-zoom",
  "labels-reveal",
  "tab-close-delay",
  "tab-close-linger",
  "signin-kept",
  "folder-plate",
  "folder-band",
  "topbar-push",
  "folder-drop",
  "history-rule",
  "rc14-import-icons",
  "rc14-space-wheel",
  "rc14-settings-column",
  "icons-peek",
  "glow-edge",
  "tab-controls",
  "sidebar-ux-icons",
  "sidebar-ux-contrast",
  "sidebar-ux-targets",
  "sidebar-ux-spaces",
  "compact-ux-peek",
  "ctrltab-ring",
  "zoom-pan",
  "urlbar-panel",
  "folder-pill",
  "folder-fold",
  "folder-whole",
  "sidebar-drag",
  "narrow-state",
  "rc16-tour-close",
  "rc16-import-back",
  "sidebar-drag-live",
  "zoom-pan-select",
  "rc17-spacing",
  "urlbar-typed",
  "urlbar-icons",
  "urlbar-rest",
  "backup-thin",
  "backup-kill",
  "fullscreen-keys",
  "zoom-pill-shown",
  "zoom-relaunch",
  "icon-fade",
  "interface-scale",
  "scale-warning",
  "panel-shortcuts",
  "rc17-space-picker",
  "rc17-history-panel",
  "rc17-default-bookmarks",
  "rc17-site-panel",
  "rc18-zoom-free",
  "zoom-site-owns",
  "zoom-default",
  "rc18-star-panel",
  "rc18-fades",
  "rc18-default-bookmarks",
  "rc18-site-panel",
  "rc19-folder-fold",
  "rc19-site-panel",
  "rc19-private-icon",
  "theme-dialogs",
  "theme-panels",
  "theme-notices",
  "theme-errors",
  "secure-failed",
  "theme-media",
  "theme-security-dialogs",
  "newtab-click",
  "video-click",
  "update-popup",
  "notices",
  "fullscreen-notice",
  "update-check-button",
  "upgrade",
  "upgrade-variants",
  "docs-media",
  "docs-matrix",
  "docs-video",
];

/**
 * Checks that run only when named (qa.ts): the optional packs, and the
 * session smoke test (every Windows run has its own session smoke step; as a
 * check it can be repeated to measure a flake, ci-rules.md).
 */
export const NAMED_ONLY = ["packs", "packs-download", "session-smoke"];

/**
 * Presets of a fast run, by area. Name patterns, so new checks join their
 * area by name. `smoke` is a short sanity pass of the main surfaces.
 */
export const PRESETS: Record<string, RegExp[]> = {
  smoke: [
    /^(pages|features|routes|newtab|prefs|bookmarks|onboarding|urlbar-focus|folders|private|network)$/,
  ],
  zoom: [/zoom/],
  import: [
    /import|^onboarding|^engines-|^logo-plates$|tour|^bookmark-icons$|^favicons-auto$/,
  ],
  pages: [
    /pages|^newtab|^routes$|^neterror$|^selects$|settings|history|^ext(ensions)?-|^test-page$|^translations-name$|^translate-page$|^translate-offer$|^extensions-icons$|^memory-parts$|^shortcuts$|bookmarks|^mods-/,
  ],
  urlbar: [
    /urlbar|address|site-panel|site-tools|star-panel|^reload-place$|^launcher-|^nav-overlap$/,
  ],
  folders: [/folder/],
  sidebar: [
    /sidebar|compact|^icons-|labels|narrow|^ctrlb|^ctrltab|topbar|^tab|^undo-toast$|^sleep|^split-|^layout-menu$|^newtab-click$|^space|spaces|^rdm-close$/,
  ],
  private: [/private/],
  theme: [
    /tint|^mica$|glow|seamless|theme|caption|^frame|^overlays$|^popup-|^select-popup$|^menu-hover$|transparency|fades|^icon-fade$|^interface-scale$|^rule-|^rtl-chrome$|^chrome-align$|^edge-distance$|gaps|spacing|^window-default$|^loading-clean$/,
  ],
  system: [
    /^(network|prefs|offline|reminder|prelaunch|sandbox-dirs|migration|no-dev-urls|adblock-unpinned|budget|closed-windows|media|newtab-click|video-click|tab-sleep|tab-sleep-draft|never-sleep|never-sleep-ring|sleeping-tabs|pages-awake|signin-kept|startup-theme|stream-upload|upgrade|upgrade-variants)$/,
    /^blocker/,
  ],
  // The checks seen failing once and passing on a re-run (issue #49 and the
  // RC17 to RC19 runs): a quick way to see whether they are still flaky.
  flaky: [
    /^(rc14-import-icons|onboarding-spaces|import-extensions|engines-brands|logo-plates|urlbar-typed|rc18-fades)$/,
  ],
};

/** The interface areas: every check of `ui` is in one of them. */
PRESETS.ui = [
  ...PRESETS.urlbar,
  ...PRESETS.folders,
  ...PRESETS.sidebar,
  ...PRESETS.private,
  ...PRESETS.theme,
  ...PRESETS.zoom,
];

/** The checks of a preset, in run order. */
export function presetChecks(name: string, all = ALL_CHECKS): string[] {
  const patterns = PRESETS[name];
  if (!patterns) {
    throw new Error(
      `unknown QA preset "${name}" (known: ${Object.keys(PRESETS).join(", ")})`,
    );
  }
  return all.filter((c) => patterns.some((p) => p.test(c)));
}

/**
 * The checks to run: `only` (comma separated names) and `preset` (comma
 * separated preset names) together, in run order; both empty: every check.
 * An unknown name is an error, so a typo never runs nothing quietly.
 */
export function selectChecks(
  only = "",
  preset = "",
  all = ALL_CHECKS,
  extra: string[] = [],
): string[] {
  const names = only.split(",").map((s) => s.trim()).filter(Boolean);
  const presets = preset.split(",").map((s) => s.trim()).filter(Boolean);
  if (!names.length && !presets.length) return [...all];
  const known = new Set([...all, ...extra]);
  const unknown = names.filter((n) => !known.has(n));
  if (unknown.length) {
    throw new Error(`unknown QA check(s): ${unknown.join(", ")}`);
  }
  const chosen = new Set(names);
  for (const p of presets) for (const c of presetChecks(p, all)) chosen.add(c);
  return [
    ...all.filter((c) => chosen.has(c)),
    ...extra.filter((c) => chosen.has(c) && !all.includes(c)),
  ];
}

/** Seconds a shard aims at, about; checks are not split below it. */
export const SHARD_TARGET_SECONDS = 600;

/**
 * How many runners the QA needs: enough for about SHARD_TARGET_SECONDS of
 * checks each, at most `max`, at least one. A run of three checks takes one
 * runner, not eight that each pay the install for nothing.
 */
export function shardCount(
  checks: string[],
  weights: Record<string, number>,
  max: number,
): number {
  const total = checks.reduce((s, c) => s + (weights[c] ?? DEFAULT_SECONDS), 0);
  const longest = Math.max(
    0,
    ...checks.map((c) => weights[c] ?? DEFAULT_SECONDS),
  );
  const target = Math.max(SHARD_TARGET_SECONDS, longest);
  return Math.max(1, Math.min(max, Math.ceil(total / target)));
}

export function loadWeights(): Record<string, number> {
  return JSON.parse(
    Deno.readTextFileSync(new URL("./qa-weights.json", import.meta.url)),
  );
}

/** The checks of shard k of n among `checks` (balanced by the weights). */
export function shardOf(
  checks: string[],
  k: number,
  n: number,
  weights = loadWeights(),
): string[] {
  return shardChecks(checks, weights, k, n);
}

/**
 * The QA matrix: shards balanced by weight; with repeat > 1 (measuring a
 * flake), that many copies, each running every chosen check.
 */
export function plan(
  checks: string[],
  max: number,
  repeat = 1,
  weights = loadWeights(),
): { only: string; shards: number[]; repeat: number } {
  if (!Number.isInteger(repeat) || repeat < 1 || repeat > max) {
    throw new Error(`repeat must be 1 to ${max}, not ${repeat}`);
  }
  const n = repeat > 1 ? repeat : shardCount(checks, weights, max);
  return {
    only: checks.join(","),
    shards: Array.from({ length: n }, (_, i) => i),
    repeat,
  };
}

function flag(args: string[], name: string, fallback = ""): string {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] ?? fallback : fallback;
}

if (import.meta.main) {
  const [cmd, ...rest] = Deno.args;
  const checks = selectChecks(
    flag(rest, "--only"),
    flag(rest, "--preset"),
    ALL_CHECKS,
    NAMED_ONLY,
  );
  if (cmd === "list") {
    console.log(checks.join("\n"));
  } else if (cmd === "plan") {
    console.log(JSON.stringify(plan(
      checks,
      Number(flag(rest, "--max", "8")),
      Number(flag(rest, "--repeat", "1")),
    )));
  } else {
    console.error(
      "usage: qa-presets.ts list|plan [--preset <names>] [--only <checks>] [--max <n>] [--repeat <n>]",
    );
    Deno.exit(2);
  }
}
