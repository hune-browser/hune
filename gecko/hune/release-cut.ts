// SPDX-License-Identifier: MPL-2.0
//
// Ships a Hune version in one command (docs/releases.md, "How to ship
// 1.0.1"): checks, version bump, changelog, commit, then the annotated tag
// the release workflow starts from.
//
//   deno task release <x.y.z | patch | minor | major> [--dry-run] [--yes]
//       [--rollout <0-100>] [--security] [--notes <file>] [--no-wait]
//
// From gecko/, on the default branch or a release/* branch, clean, at the
// remote's tip. Run it again after any stop: it picks up where it was.
//
//   1. Refuses: a dirty tree, a branch that is not the default one or
//      release/*, a tip that is not the remote's, a version not above the
//      last tag, a tag that already exists, a red or running check on the
//      tip (the GitHub checks of the commit).
//   2. Bump: hune/version.json, TESTER.md's version line, a dated entry in
//      JOURNAL.md and a section in CHANGELOG.md (repository root) from the
//      commit subjects since the last tag (hune/notes.ts, grouped by area)
//      and the pull requests merged since; --notes <file> puts your own
//      paragraph first. Then check.ts and test:host on that tree: never a
//      commit, never a tag, without them passing here.
//   3. Commit "release: <version>" (those four files only) and, with
//      --yes, push it. A protected branch refuses the push: open a pull
//      request with that commit, merge it, run the same command again.
//   4. Waits for the checks of the pushed commit (CI), green, then runs
//      check.ts and test:host again on the exact commit (unless step 2 just
//      did), then creates the annotated tag v<version> with "rollout: N"
//      (--rollout, else the share release.ts initial-rollout gives: 100 for
//      a patch, 10 for a minor or major; --security: 100 and
//      "security: true") and, with --yes, pushes it. The tag starts
//      .github/workflows/release.yml.
//
// --dry-run changes nothing: it prints every check, the files as they
// would be, the commit and the tag message (it still runs the tests unless
// --skip-tests, accepted only with --dry-run). Without --yes nothing is
// pushed: the commit stays local and the tag is not created.

import * as path from "@std/path";
import { existsSync } from "@std/fs/exists";
import { compareVersions } from "./chrome/modules/HuneUpdateCore.mjs";
import { embeddedNotesModule, initialRollout } from "./release.ts";
import { collect, renderMarkdown } from "./notes.ts";

export const VERSION_RE = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/;

/** The version a bump word gives from the last release ("" for none). */
export function nextVersion(spec: string, last: string): string {
  if (VERSION_RE.test(spec)) return spec;
  if (!["patch", "minor", "major"].includes(spec)) {
    throw new Error(
      `"${spec}" is not a version (x.y.z) nor patch, minor, major`,
    );
  }
  const m = VERSION_RE.exec(last);
  if (!m) {
    throw new Error(
      `no release tag to bump from: give the version (deno task release 1.0.0)`,
    );
  }
  const [maj, min, pat] = [Number(m[1]), Number(m[2]), Number(m[3])];
  // A pre-release (1.1.0-rc.1) bumps to its own release first.
  if (m[4] && spec === "patch") return `${maj}.${min}.${pat}`;
  if (spec === "patch") return `${maj}.${min}.${pat + 1}`;
  if (spec === "minor") return `${maj}.${min + 1}.0`;
  return `${maj + 1}.0.0`;
}

export interface CheckRun {
  name: string;
  status: string;
  conclusion: string | null;
}

/** Whether the checks of a commit let it ship. */
export function checksVerdict(
  runs: CheckRun[],
): { state: "green" | "pending" | "red" | "none"; detail: string[] } {
  if (!runs.length) return { state: "none", detail: [] };
  const ok = new Set(["success", "skipped", "neutral"]);
  const red = runs.filter((r) =>
    r.status === "completed" && !ok.has(r.conclusion ?? "")
  );
  const pending = runs.filter((r) => r.status !== "completed");
  const line = (r: CheckRun) => `${r.name}: ${r.conclusion ?? r.status}`;
  if (red.length) return { state: "red", detail: red.map(line) };
  if (pending.length) return { state: "pending", detail: pending.map(line) };
  return { state: "green", detail: runs.map(line) };
}

export interface MergedPr {
  number: number;
  title: string;
}

/** The headings of the typed notes, in their order. */
const HEADINGS = ["security", "fixed", "added", "changed", "removed"];
const NOTE = new RegExp(
  String.raw`^note:\s*(?:(${HEADINGS.join("|")})\s*:\s*)?(.*?)\s*$`,
  "i",
);

/** Marks a section whose developer changelog is folded under typed notes. */
const FOLDED = "<summary>Developer changelog</summary>";

/**
 * The CHANGELOG.md section of a release, also the body of its GitHub
 * release. The `note:` lines of the intro go under their headings (a line
 * with no type is "Changed") and the commits and pull requests are folded.
 */
export function changelogSection(
  version: string,
  date: string,
  notes: string,
  prs: MergedPr[] = [],
  intro = "",
): string {
  // Only the English "note:" lines: the other languages live in the signed
  // manifest and HuneReleaseNotes.mjs, not in the changelog.
  const prose: string[] = [];
  const typed = new Map(HEADINGS.map((h) => [h, [] as string[]]));
  for (const line of intro.split(/\r?\n/)) {
    if (/^note\.[a-z]{2}:/i.test(line)) continue;
    const m = NOTE.exec(line);
    if (!m) prose.push(line);
    else if (m[2]) {
      typed.get((m[1] ?? "changed").toLowerCase())!.push(`- ${m[2]}`);
    }
  }
  const headed = [...typed].filter(([, lines]) => lines.length).flatMap(
    ([type, lines]) => [
      `### ${type[0].toUpperCase()}${type.slice(1)}`,
      "",
      ...lines,
      "",
    ],
  );
  // notes.ts headings are "###": one level under the version.
  const developer = [notes.trim(), ""];
  if (prs.length) {
    developer.push("### Pull requests", "");
    for (const p of prs) developer.push(`- ${p.title} (#${p.number})`);
    developer.push("");
  }
  const out = [`## ${version} (${date})`, ""];
  const text = prose.join("\n").trim();
  if (text) out.push(text, "");
  if (headed.length) {
    out.push(
      ...headed,
      "<details>",
      FOLDED,
      "",
      ...developer,
      "</details>",
      "",
    );
  } else out.push(...developer);
  return out.join("\n");
}

export const CHANGELOG_HEAD = `# Changelog

What changed in each Hune release, newest first. Written by
\`deno task release\` (gecko/hune/release-cut.ts) from the commit subjects and
the merged pull requests, then reworded by hand where it helps people. The
GitHub release and the site's release notes are made from the same text.
`;

/** CHANGELOG.md with the section first. Throws if the version is there. */
export function insertChangelog(
  existing: string | null,
  section: string,
  version: string,
): string {
  const text = (existing ?? CHANGELOG_HEAD).replaceAll("\r\n", "\n");
  if (new RegExp(`^## ${version.replaceAll(".", "\\.")} `, "m").test(text)) {
    throw new Error(`CHANGELOG.md already has ${version}`);
  }
  const at = text.search(/^## /m);
  const body = section.trimEnd() + "\n";
  return at < 0
    ? `${text.trimEnd()}\n\n${body}`
    : `${text.slice(0, at)}${body}\n${text.slice(at)}`;
}

/** The section of a version in CHANGELOG.md, without its heading; "" if absent. */
export function changelogEntry(text: string, version: string): string {
  const lines = text.replaceAll("\r\n", "\n").split("\n");
  const start = lines.findIndex((l) => l.startsWith(`## ${version} `));
  if (start < 0) return "";
  const end = lines.findIndex((l, i) => i > start && l.startsWith("## "));
  return lines.slice(start + 1, end < 0 ? undefined : end).join("\n").trim();
}

/** TESTER.md's "version `x`" of the installed app, set to the new one. */
export function bumpTester(text: string, version: string): string {
  return text.replace(
    /("Flukx Studio", version `)[^`]+(`)/,
    `$1${version}$2`,
  );
}

export function journalEntry(
  version: string,
  when: Date,
  rollout: number,
): string {
  const stamp = when.toISOString().slice(0, 16).replace("T", " ");
  return `\n## ${stamp} — release: ${version}\n\n- \`deno task release\`: hune/version.json ${version}, CHANGELOG.md, tag \`v${version}\` (first rollout ${rollout} %).\n`;
}

/**
 * The tag's notes: the CHANGELOG entry plus every `note:` and `note.<lang>:`
 * line of the release's notes file, which the signed manifest is built from
 * (release.ts).
 */
export function tagNotes(entry: string, notesFile: string): string {
  const lines = notesFile.split(/\r?\n/).map((l) => l.trim()).filter((l) =>
    /^note(\.[a-z]{2})?:/i.test(l)
  );
  return lines.length ? `${entry.trim()}\n\n${lines.join("\n")}` : entry;
}

/** The annotated tag's message: release.yml reads "rollout:" and "security:". */
export function tagMessage(
  version: string,
  rollout: number,
  security: boolean,
  notes: string,
): string {
  return [
    `Hune ${version}`,
    "",
    `rollout: ${rollout}`,
    ...(security ? ["security: true"] : []),
    "",
    notes.trim(),
    "",
  ].join("\n");
}

/**
 * The message `deno task release` puts on a version's tag, from the tree at
 * `root`: its CHANGELOG.md entry and the note lines of its notes file. The
 * release rehearsal (release.yml without a tag) signs with the same one.
 */
export function releaseMessage(
  root: string,
  version: string,
  rollout: number,
  security: boolean,
): string {
  let notes = "";
  try {
    notes = changelogEntry(
      Deno.readTextFileSync(path.join(root, "CHANGELOG.md")),
      version,
    );
  } catch { /* no changelog */ }
  const notesPath = path.join(root, "gecko", "docs", `notes-${version}.md`);
  if (existsSync(notesPath)) {
    notes = tagNotes(notes, Deno.readTextFileSync(notesPath));
  } else if (notes.includes(FOLDED)) {
    throw new Stop(
      `${notesPath} is missing: the signed manifest would carry no notes. Commit the notes file (gecko/docs/releases.md) and run this again.`,
    );
  }
  return tagMessage(version, rollout, security, notes);
}

// ---------------------------------------------------------------------------
// Commands

export interface Result {
  code: number;
  out: string;
  err: string;
}

export interface Shell {
  run(cmd: string, args: string[], opts?: { inherit?: boolean }): Result;
}

export const realShell = (cwd: string): Shell => ({
  run(cmd, args, opts) {
    const out = new Deno.Command(cmd, {
      args,
      cwd,
      stdout: opts?.inherit ? "inherit" : "piped",
      stderr: opts?.inherit ? "inherit" : "piped",
    }).outputSync();
    // An inherited stream has no captured bytes: reading it throws.
    if (opts?.inherit) return { code: out.code, out: "", err: "" };
    const dec = (b: Uint8Array | null) => b ? new TextDecoder().decode(b) : "";
    return { code: out.code, out: dec(out.stdout), err: dec(out.stderr) };
  },
});

export interface Options {
  spec: string;
  dryRun: boolean;
  yes: boolean;
  rollout?: number;
  security: boolean;
  notesFile?: string;
  wait: boolean;
  skipTests: boolean;
  remote: string;
  /** Seconds between two looks at the checks, and the longest wait. */
  poll: number;
  timeout: number;
}

export function parseArgs(args: string[]): Options {
  const flag = (n: string) => args.includes(n);
  const value = (n: string) => {
    const i = args.indexOf(n);
    return i >= 0 ? args[i + 1] : undefined;
  };
  const spec = args.find((a, i) =>
    !a.startsWith("--") &&
    !["--rollout", "--notes", "--remote"].includes(args[i - 1])
  );
  if (!spec) {
    throw new Error(
      "usage: deno task release <x.y.z|patch|minor|major> [--dry-run] [--yes] [--rollout N] [--security] [--notes file] [--no-wait]",
    );
  }
  const rolloutText = value("--rollout");
  const rollout = rolloutText === undefined ? undefined : Number(rolloutText);
  if (
    rollout !== undefined &&
    !(Number.isInteger(rollout) && rollout >= 0 && rollout <= 100)
  ) {
    throw new Error(`--rollout ${rolloutText}: 0 to 100`);
  }
  const o: Options = {
    spec,
    dryRun: flag("--dry-run"),
    yes: flag("--yes"),
    rollout,
    security: flag("--security"),
    notesFile: value("--notes"),
    wait: !flag("--no-wait"),
    skipTests: flag("--skip-tests"),
    remote: value("--remote") ?? "origin",
    poll: 30,
    timeout: 90 * 60,
  };
  if (o.skipTests && !o.dryRun) {
    throw new Error(
      "--skip-tests only with --dry-run: a release never skips its tests",
    );
  }
  if (o.security && o.rollout !== undefined && o.rollout !== 100) {
    throw new Error("a security release starts at 100: drop --rollout");
  }
  return o;
}

export class Stop extends Error {}

export interface Deps {
  /** Runs git, gh and deno in the repository (cwd: gecko/). */
  sh: Shell;
  /** The repository root, where CHANGELOG.md is. */
  root: string;
  log: (line: string) => void;
  now: () => Date;
  sleep: (seconds: number) => Promise<void>;
  /** Commit subjects and runtime line since a tag ("-": none), notes.ts. */
  notes?: (since: string) => { subjects: string[] | null; runtime: string };
}

function must(r: Result, what: string): string {
  if (r.code !== 0) {
    throw new Stop(`${what} failed: ${(r.err || r.out).trim()}`);
  }
  return r.out.trim();
}

export async function release(o: Options, d: Deps): Promise<number> {
  const { sh, log } = d;
  const git = (...a: string[]) => sh.run("git", a);
  const gh = (...a: string[]) => sh.run("gh", a);
  const say = (s: string) => log(s);
  const mode = o.dryRun
    ? " (dry run: nothing is changed)"
    : o.yes
    ? ""
    : " (no --yes: nothing is pushed)";
  say(`Hune release${mode}`);

  // --- Where we are
  const repo = JSON.parse(
    must(
      gh("repo", "view", "--json", "nameWithOwner,defaultBranchRef"),
      "gh repo view",
    ),
  );
  const slug: string = repo.nameWithOwner;
  const defaultBranch: string = repo.defaultBranchRef.name;
  const branch = must(
    git("rev-parse", "--abbrev-ref", "HEAD"),
    "git rev-parse",
  );
  if (branch !== defaultBranch && !branch.startsWith("release/")) {
    throw new Stop(
      `on ${branch}: release from ${defaultBranch} (the default branch) or a release/* branch`,
    );
  }
  if (
    must(git("status", "--porcelain", "--untracked-files=no"), "git status")
  ) {
    throw new Stop(
      "the working tree has uncommitted changes: commit or stash them first",
    );
  }
  must(git("fetch", "--quiet", "--tags", o.remote, branch), "git fetch");
  const head = must(git("rev-parse", "HEAD"), "git rev-parse HEAD");
  const remoteTip = must(
    git("rev-parse", `${o.remote}/${branch}`),
    "git rev-parse remote",
  );
  const versionFile = path.join(d.root, "gecko", "hune", "version.json");
  const current = JSON.parse(Deno.readTextFileSync(versionFile))
    .version as string;
  const tags = must(git("tag", "--list", "v*", "--merged", "HEAD"), "git tag")
    .split("\n").map((t) => t.trim().slice(1)).filter((v) => VERSION_RE.test(v))
    .sort(compareVersions);
  const last = tags.at(-1) ?? "";
  const version = nextVersion(o.spec, last);
  const tag = `v${version}`;
  say(
    `  branch ${branch} (${slug}), HEAD ${head.slice(0, 9)}, last release ${
      last || "none"
    }, version.json ${current}`,
  );
  say(`  version to ship: ${version}`);
  if (last && compareVersions(version, last) <= 0) {
    throw new Stop(`${version} is not above the last release ${last}`);
  }
  if (git("rev-parse", "-q", "--verify", `refs/tags/${tag}`).code === 0) {
    throw new Stop(
      `the tag ${tag} already exists (tags cannot be moved or deleted): ship the next version`,
    );
  }
  if (
    must(
      git("ls-remote", "--tags", o.remote, `refs/tags/${tag}`),
      "git ls-remote",
    )
  ) {
    throw new Stop(
      `${o.remote} already has the tag ${tag}: ship the next version`,
    );
  }

  // A local "release: x" commit not pushed yet is the only allowed lead.
  const ahead = must(
    git("rev-list", "--count", `${remoteTip}..HEAD`),
    "git rev-list",
  );
  const behind = must(
    git("rev-list", "--count", `HEAD..${remoteTip}`),
    "git rev-list",
  );
  const subject = must(git("log", "-1", "--format=%s"), "git log");
  const ownCommit = ahead === "1" && subject === `release: ${version}`;
  if (behind !== "0") {
    throw new Stop(
      `${branch} is ${behind} commit(s) behind ${o.remote}: pull first`,
    );
  }
  if (ahead !== "0" && !ownCommit) {
    throw new Stop(
      `${branch} has ${ahead} commit(s) not on ${o.remote}: push them and let the checks run first`,
    );
  }

  const rollout = o.security ? 100 : o.rollout ?? initialRollout(version);
  let tested = false;
  const runTests = () => {
    if (o.skipTests) {
      say("  tests: skipped (--skip-tests, dry run only)");
      return;
    }
    say("  tests: deno run -A hune/check.ts, then deno task test:host");
    for (
      const args of [["run", "-A", "hune/check.ts"], ["task", "test:host"]]
    ) {
      const r = sh.run("deno", args, { inherit: true });
      if (r.code !== 0) {
        throw new Stop(
          `deno ${args.join(" ")} failed: nothing is committed or tagged`,
        );
      }
    }
    tested = true;
  };

  // --- Bump (version.json is not the version yet)
  if (current !== version) {
    if (ownCommit) {
      throw new Stop("internal: release commit without the version");
    }
    const verdict = checksOf(sh, slug, head);
    say(`  checks on ${head.slice(0, 9)}: ${verdict.state}`);
    for (const l of verdict.detail) say(`    ${l}`);
    if (verdict.state === "red" || verdict.state === "pending") {
      throw new Stop(
        `the tip's checks are ${verdict.state}: ${
          verdict.state === "red" ? "fix them" : "wait for them"
        }, then run this again`,
      );
    }
    if (verdict.state === "none") {
      say(
        "    (no check ran on this commit: the release commit's checks are awaited before the tag)",
      );
    }

    const notes = buildNotes(sh, slug, branch, last, d);
    const intro = o.notesFile ? Deno.readTextFileSync(o.notesFile) : "";
    if (/^note:/m.test(intro)) {
      const wanted = path.join(d.root, "gecko", "docs", `notes-${version}.md`);
      if (!existsSync(wanted)) {
        throw new Stop(
          `${wanted} is missing: commit the notes file there (gecko/docs/releases.md); the tag takes every language from it.`,
        );
      }
    }
    const date = d.now().toISOString().slice(0, 10);
    const changelogPath = path.join(d.root, "CHANGELOG.md");
    let existing: string | null = null;
    try {
      existing = Deno.readTextFileSync(changelogPath);
    } catch { /* first release */ }
    const section = changelogSection(
      version,
      date,
      notes.markdown,
      notes.prs,
      intro,
    );
    const files: Record<string, string> = {
      [versionFile]: `{ "version": "${version}" }\n`,
      [changelogPath]: insertChangelog(existing, section, version),
      [
        path.join(
          d.root,
          "gecko",
          "hune",
          "chrome",
          "modules",
          "HuneReleaseNotes.mjs",
        )
      ]: embeddedNotesModule(version, date, intro, slug, last),
    };
    const tester = path.join(d.root, "gecko", "TESTER.md");
    const journal = path.join(d.root, "gecko", "JOURNAL.md");
    try {
      const t = Deno.readTextFileSync(tester);
      const next = bumpTester(t, version);
      if (next !== t) files[tester] = next;
      else say("  TESTER.md: no 'version `x`' line found, left as is");
    } catch { /* no TESTER.md */ }
    try {
      files[journal] = Deno.readTextFileSync(journal).trimEnd() + "\n" +
        journalEntry(version, d.now(), rollout);
    } catch { /* no JOURNAL.md */ }

    say("");
    say(`CHANGELOG.md, new section:\n\n${section}`);
    say(
      `Files: ${
        Object.keys(files).map((f) => path.relative(d.root, f)).join(", ")
      }`,
    );
    say(`Commit: "release: ${version}"`);
    say(
      `Tag ${tag} (annotated, after the commit's checks are green):\n${
        indent(tagMessage(version, rollout, o.security, ""))
      }`,
    );
    if (o.dryRun) {
      runTests();
      say(
        "Dry run: nothing written. Run without --dry-run to commit, with --yes to push.",
      );
      return 0;
    }
    const before = new Map<string, string | null>();
    for (const f of Object.keys(files)) {
      try {
        before.set(f, Deno.readTextFileSync(f));
      } catch {
        before.set(f, null);
      }
      Deno.mkdirSync(path.dirname(f), { recursive: true });
      Deno.writeTextFileSync(f, files[f]);
    }
    try {
      runTests();
    } catch (e) {
      // Leave the tree as it was: nothing half-done to clean by hand.
      for (const [f, text] of before) {
        if (text === null) Deno.removeSync(f);
        else Deno.writeTextFileSync(f, text);
      }
      throw e;
    }
    must(git("add", "--", ...Object.keys(files)), "git add");
    must(
      git(
        "commit",
        "-m",
        `release: ${version}`,
        "-m",
        `Version ${version}, CHANGELOG.md, TESTER.md, JOURNAL.md (deno task release).`,
      ),
      "git commit",
    );
    say(`Committed "release: ${version}".`);
    return await pushAndTag(o, d, {
      slug,
      branch,
      version,
      tag,
      rollout,
      tested,
      runTests,
    });
  }

  // --- version.json already says it: the release commit is there.
  if (o.dryRun) {
    say(
      `version.json is ${version}: the next steps are ${
        ownCommit ? "the push, then " : ""
      }the checks, the tests and the tag.`,
    );
    say(`Tag ${tag}:\n${indent(tagMessage(version, rollout, o.security, ""))}`);
    runTests();
    say("Dry run: nothing pushed or tagged.");
    return 0;
  }
  return await pushAndTag(o, d, {
    slug,
    branch,
    version,
    tag,
    rollout,
    tested,
    runTests,
  });
}

function indent(text: string): string {
  return text.trimEnd().split("\n").map((l) => `    ${l}`).join("\n");
}

function checksOf(sh: Shell, slug: string, sha: string) {
  const r = sh.run("gh", [
    "api",
    "--paginate",
    `repos/${slug}/commits/${sha}/check-runs?per_page=100`,
    "--jq",
    ".check_runs[] | {name, status, conclusion}",
  ]);
  if (r.code !== 0) throw new Stop(`gh api check-runs failed: ${r.err.trim()}`);
  const runs = r.out.split("\n").filter((l) => l.trim()).map((l) =>
    JSON.parse(l) as CheckRun
  );
  return checksVerdict(runs);
}

function buildNotes(
  sh: Shell,
  slug: string,
  branch: string,
  last: string,
  d: Deps,
): { markdown: string; prs: MergedPr[] } {
  const since = last ? `v${last}` : "-";
  const { subjects, runtime } = d.notes
    ? d.notes(since)
    : collect(since, "HEAD");
  let prs: MergedPr[] = [];
  if (last) {
    const tagged = sh.run("git", ["log", "-1", "--format=%cI", `v${last}`]).out
      .trim();
    const r = sh.run("gh", [
      "pr",
      "list",
      "--repo",
      slug,
      "--state",
      "merged",
      "--base",
      branch,
      "--search",
      `merged:>=${tagged.slice(0, 10)}`,
      "--limit",
      "200",
      "--json",
      "number,title,mergedAt",
    ]);
    if (r.code === 0) {
      prs = (JSON.parse(r.out || "[]") as (MergedPr & { mergedAt: string })[])
        .filter((p) => Date.parse(p.mergedAt) >= Date.parse(tagged))
        .sort((a, b) => a.number - b.number)
        .map(({ number, title }) => ({ number, title }));
    } else d.log(`  merged pull requests not listed (gh: ${r.err.trim()})`);
  }
  return { markdown: renderMarkdown(subjects, runtime), prs };
}

async function pushAndTag(
  o: Options,
  d: Deps,
  s: {
    slug: string;
    branch: string;
    version: string;
    tag: string;
    rollout: number;
    tested: boolean;
    runTests: () => void;
  },
): Promise<number> {
  const { sh, log: say } = d;
  const git = (...a: string[]) => sh.run("git", a);
  if (!o.yes) {
    say(`Not pushed (no --yes). Next: deno task release ${s.version} --yes`);
    return 0;
  }
  const head = must(git("rev-parse", "HEAD"), "git rev-parse");
  const onRemote = must(
    git("rev-parse", `${o.remote}/${s.branch}`),
    "git rev-parse remote",
  );
  if (head !== onRemote) {
    const p = git("push", o.remote, `HEAD:refs/heads/${s.branch}`);
    if (p.code !== 0) {
      say(p.err.trim());
      say(
        `The push to ${s.branch} was refused (a protected branch?). Open a pull request with this commit:`,
      );
      say(
        `  git switch -c release-${s.version} && git push -u ${o.remote} release-${s.version} && gh pr create --base ${s.branch} --fill`,
      );
      say(
        `merge it, then on ${s.branch}: git pull && deno task release ${s.version} --yes`,
      );
      return 1;
    }
    say(`Pushed ${head.slice(0, 9)} to ${o.remote}/${s.branch}.`);
  }

  // The tag only on green checks of this exact commit.
  const deadline = Date.now() + o.timeout * 1000;
  for (;;) {
    const v = checksOf(sh, s.slug, head);
    if (v.state === "green") {
      say(`Checks on ${head.slice(0, 9)}: green (${v.detail.length}).`);
      break;
    }
    if (v.state === "red") {
      for (const l of v.detail) say(`  ${l}`);
      throw new Stop(
        `a check failed on ${
          head.slice(0, 9)
        }: no tag. Fix forward (a new commit), then run this again.`,
      );
    }
    if (!o.wait) {
      throw new Stop(
        `checks on ${
          head.slice(0, 9)
        } are ${v.state}: run this again when they are green (or without --no-wait)`,
      );
    }
    if (Date.now() > deadline) {
      throw new Stop(
        `checks still ${v.state} after ${
          o.timeout / 60
        } min: run this again later`,
      );
    }
    say(
      `Checks on ${head.slice(0, 9)}: ${v.state}${
        v.detail.length ? ` (${v.detail.join("; ")})` : ""
      }; looking again in ${o.poll} s`,
    );
    await d.sleep(o.poll);
  }
  if (!s.tested) s.runTests();

  const message = releaseMessage(d.root, s.version, s.rollout, o.security);
  const file = Deno.makeTempFileSync({ prefix: "hune-tag-", suffix: ".txt" });
  try {
    Deno.writeTextFileSync(file, message);
    must(git("tag", "-a", s.tag, "-F", file, head), "git tag");
  } finally {
    Deno.removeSync(file);
  }
  const p = git("push", o.remote, `refs/tags/${s.tag}`);
  if (p.code !== 0) {
    throw new Stop(
      `the tag ${s.tag} is made here but its push failed: ${p.err.trim()}\nPush it with: git push ${o.remote} refs/tags/${s.tag}`,
    );
  }
  say(
    `Tagged ${s.tag} (rollout ${s.rollout} %) and pushed: the release workflow starts.`,
  );
  say(
    `Next: https://github.com/${s.slug}/actions/workflows/release.yml — download the draft, test it (TESTER.md short list), approve the "release" environment.`,
  );
  return 0;
}

if (import.meta.main && Deno.args[0] === "notes") {
  // The release workflow's notes: CHANGELOG.md's section of a version, the
  // text Thomas may have reworded. Exit 3 when it has none.
  const root = realShell(Deno.cwd()).run("git", [
    "rev-parse",
    "--show-toplevel",
  ])
    .out.trim();
  let text = "";
  try {
    text = changelogEntry(
      Deno.readTextFileSync(path.join(root, "CHANGELOG.md")),
      Deno.args[1] ?? "",
    );
  } catch { /* no CHANGELOG.md */ }
  if (text) console.log(text);
  Deno.exit(text ? 0 : 3);
} else if (import.meta.main && Deno.args[0] === "tag-message") {
  // The rehearsal's tag message (release.yml: a dispatch has no tag).
  const root = realShell(Deno.cwd()).run("git", [
    "rev-parse",
    "--show-toplevel",
  ])
    .out.trim();
  const version = Deno.args[1] ?? "";
  console.log(releaseMessage(root, version, initialRollout(version), false));
} else if (import.meta.main) {
  let code = 1;
  try {
    const sh = realShell(Deno.cwd());
    const root = sh.run("git", ["rev-parse", "--show-toplevel"]).out.trim();
    code = await release(parseArgs(Deno.args), {
      sh,
      root,
      log: (l) => console.log(l),
      now: () => new Date(),
      sleep: (s) => new Promise((r) => setTimeout(r, s * 1000)),
    });
  } catch (e) {
    console.error(`release: ${e instanceof Error ? e.message : e}`);
    code = e instanceof Stop ? 1 : 2;
  }
  Deno.exit(code);
}
