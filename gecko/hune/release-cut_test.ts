// SPDX-License-Identifier: MPL-2.0
//
// `deno task release` (hune/release-cut.ts): the pure parts, then whole
// runs on a throwaway repository with a bare "remote", real git, and gh
// and deno replaced by stubs (no network, no GitHub, no real tests run).

import { assert, assertEquals, assertRejects, assertThrows } from "@std/assert";
import * as path from "@std/path";
import { missingNoteLanguages, releaseNotesFromTag } from "./release.ts";
import {
  bumpTester,
  changelogEntry,
  changelogSection,
  checksVerdict,
  type Deps,
  insertChangelog,
  nextVersion,
  parseArgs,
  realShell,
  release,
  releaseMessage,
  type Result,
  type Shell,
  Stop,
  tagMessage,
  tagNotes,
} from "./release-cut.ts";

Deno.test("release: next version from the last tag", () => {
  assertEquals(nextVersion("patch", "1.0.0"), "1.0.1");
  assertEquals(nextVersion("minor", "1.0.3"), "1.1.0");
  assertEquals(nextVersion("major", "1.4.2"), "2.0.0");
  assertEquals(nextVersion("patch", "1.1.0-rc.1"), "1.1.0");
  assertEquals(nextVersion("1.0.0", ""), "1.0.0");
  assertThrows(() => nextVersion("patch", ""), Error, "give the version");
  assertThrows(() => nextVersion("1.0", "1.0.0"), Error, "not a version");
});

Deno.test("release: only green checks let a commit ship", () => {
  const run = (status: string, conclusion: string | null) => ({
    name: "x",
    status,
    conclusion,
  });
  assertEquals(checksVerdict([]).state, "none");
  assertEquals(
    checksVerdict([run("completed", "success"), run("completed", "skipped")])
      .state,
    "green",
  );
  assertEquals(
    checksVerdict([run("completed", "success"), run("in_progress", null)])
      .state,
    "pending",
  );
  assertEquals(
    checksVerdict([run("completed", "failure"), run("queued", null)]).state,
    "red",
  );
  assertEquals(checksVerdict([run("completed", "cancelled")]).state, "red");
});

Deno.test("release: typed notes go under headings, the developer changelog is folded (#377)", () => {
  const s = changelogSection(
    "1.0.3",
    "2026-12-21",
    "### Tabs\n\n- One",
    [{ number: 7, title: "tabs: one" }],
    [
      "Intro.",
      "",
      "note: removed: Gone.",
      "note: added: New. (#2)",
      "note: fixed: A (#1)",
      "note.fr: fixed: B (#1)",
      "note: A plain line.",
      "note: security: Safe.",
      "note: fixed: C",
    ].join("\r\n"),
  );
  assertEquals(
    s,
    `## 1.0.3 (2026-12-21)

Intro.

### Security

- Safe.

### Fixed

- A (#1)
- C

### Added

- New. (#2)

### Changed

- A plain line.

### Removed

- Gone.

<details>
<summary>Developer changelog</summary>

### Tabs

- One

### Pull requests

- tabs: one (#7)

</details>
`,
  );
});

Deno.test("release: CHANGELOG.md gets the new section first, once", () => {
  const s1 = changelogSection(
    "1.0.0",
    "2026-12-14",
    "### Spaces\n\n- One",
    [],
    "First.",
  );
  const one = insertChangelog(null, s1, "1.0.0");
  assert(one.startsWith("# Changelog"));
  const s2 = changelogSection("1.0.1", "2026-12-20", "### Tabs\n\n- Two", [
    { number: 120, title: "tabs: two" },
  ]);
  const two = insertChangelog(one, s2, "1.0.1");
  assert(two.indexOf("## 1.0.1") < two.indexOf("## 1.0.0"));
  assertEquals(
    changelogEntry(two, "1.0.1"),
    "### Tabs\n\n- Two\n\n### Pull requests\n\n- tabs: two (#120)",
  );
  assertEquals(changelogEntry(two, "1.0.0"), "First.\n\n### Spaces\n\n- One");
  assertThrows(() => insertChangelog(two, s2, "1.0.1"), Error, "already has");
});

Deno.test("release: TESTER.md's version line and the tag message", () => {
  assertEquals(
    bumpTester(
      '   - [ ] "Hune", "Flukx Studio", version `0.1.0-gecko.N`, icon.',
      "1.0.1",
    ),
    '   - [ ] "Hune", "Flukx Studio", version `1.0.1`, icon.',
  );
  const m = tagMessage("1.0.1", 100, true, "### Fixes\n\n- A");
  assert(m.startsWith("Hune 1.0.1\n\nrollout: 100\nsecurity: true\n"));
  // The lines release.yml reads (release.ts initialRollout).
  assert(/^rollout:\s*100\s*$/m.test(m));
});

Deno.test("release: arguments; tests are never skipped outside a dry run", () => {
  const o = parseArgs(["patch", "--dry-run", "--rollout", "50"]);
  assertEquals([o.spec, o.dryRun, o.yes, o.rollout], [
    "patch",
    true,
    false,
    50,
  ]);
  assertThrows(
    () => parseArgs(["patch", "--skip-tests"]),
    Error,
    "only with --dry-run",
  );
  assertThrows(
    () => parseArgs(["patch", "--rollout", "101"]),
    Error,
    "0 to 100",
  );
  assertThrows(
    () => parseArgs(["patch", "--security", "--rollout", "10"]),
    Error,
    "starts at 100",
  );
  assertThrows(() => parseArgs([]), Error, "usage");
});

// --- Whole runs on a throwaway repository

interface Fake {
  root: string;
  remote: string;
  deps: Deps;
  lines: string[];
  denoCalls: string[][];
  checks: string[]; // queue of check-run states: green, pending, red, none
  testsFail: boolean;
}

function git(cwd: string, ...args: string[]): string {
  const r = realShell(cwd).run("git", args);
  if (r.code !== 0) throw new Error(`git ${args.join(" ")}: ${r.err}`);
  return r.out.trim();
}

function setup(): Fake {
  const base = Deno.makeTempDirSync({ prefix: "hune-release-" });
  const remote = path.join(base, "remote.git");
  const root = path.join(base, "work");
  git(base, "init", "-q", "--bare", "-b", "main", remote);
  git(base, "init", "-q", "-b", "main", root);
  git(root, "config", "user.email", "test@example.org");
  git(root, "config", "user.name", "Test");
  git(root, "config", "core.autocrlf", "false");
  Deno.mkdirSync(path.join(root, "gecko", "hune"), { recursive: true });
  Deno.writeTextFileSync(
    path.join(root, "gecko", "hune", "version.json"),
    '{ "version": "1.0.0" }\n',
  );
  Deno.writeTextFileSync(
    path.join(root, "gecko", "TESTER.md"),
    '"Hune", "Flukx Studio", version `1.0.0`, icon\n',
  );
  Deno.writeTextFileSync(path.join(root, "gecko", "JOURNAL.md"), "# Journal\n");
  Deno.writeTextFileSync(
    path.join(root, "CHANGELOG.md"),
    "# Changelog\n\n## 1.0.0 (2026-12-14)\n\nFirst.\n",
  );
  git(root, "add", "-A");
  git(root, "commit", "-q", "-m", "release: 1.0.0");
  git(root, "tag", "-a", "v1.0.0", "-m", "Hune 1.0.0");
  Deno.writeTextFileSync(path.join(root, "gecko", "a.txt"), "fix\n");
  git(root, "add", "-A");
  git(root, "commit", "-q", "-m", "tabs: a fix (#5)");
  git(root, "remote", "add", "origin", remote);
  git(root, "push", "-q", "origin", "main", "--tags");
  const fake: Fake = {
    root,
    remote,
    lines: [],
    denoCalls: [],
    checks: [],
    testsFail: false,
    deps: undefined as unknown as Deps,
  };
  const real = realShell(path.join(root, "gecko"));
  const ok = (out = ""): Result => ({ code: 0, out, err: "" });
  const sh: Shell = {
    run(cmd, args, opts) {
      if (cmd === "git") return real.run(cmd, args, opts);
      if (cmd === "deno") {
        fake.denoCalls.push(args);
        return fake.testsFail ? { code: 1, out: "", err: "FAIL" } : ok();
      }
      if (cmd === "gh" && args[0] === "repo") {
        return ok(
          JSON.stringify({
            nameWithOwner: "hune-browser/hune",
            defaultBranchRef: { name: "main" },
          }),
        );
      }
      if (cmd === "gh" && args[0] === "pr") return ok("[]");
      if (cmd === "gh" && args[0] === "api") {
        const state = fake.checks.length > 1
          ? fake.checks.shift()!
          : fake.checks[0] ?? "green";
        const line = (status: string, conclusion: string | null) =>
          JSON.stringify({ name: "checks (windows)", status, conclusion });
        return ok(
          state === "none"
            ? ""
            : state === "pending"
            ? line("in_progress", null)
            : line("completed", state === "green" ? "success" : "failure"),
        );
      }
      throw new Error(`unexpected ${cmd} ${args.join(" ")}`);
    },
  };
  fake.deps = {
    sh,
    root,
    log: (l) => fake.lines.push(l),
    now: () => new Date("2026-12-20T10:00:00Z"),
    sleep: () => Promise.resolve(),
    notes: () => ({ subjects: ["tabs: a fix (#5)"], runtime: "" }),
  };
  return fake;
}

const opts = (args: string[]) => {
  const o = parseArgs(args);
  o.poll = 0;
  return o;
};

function cleanup(f: Fake) {
  Deno.removeSync(path.dirname(f.root), { recursive: true });
}

Deno.test("release: a dry run prints the plan and changes nothing", async () => {
  const f = setup();
  try {
    const head = git(f.root, "rev-parse", "HEAD");
    assertEquals(await release(opts(["patch", "--dry-run"]), f.deps), 0);
    const out = f.lines.join("\n");
    assert(out.includes("version to ship: 1.0.1"), out);
    assert(out.includes("## 1.0.1 (2026-12-20)"), out);
    assert(out.includes("- A fix (#5)"), out);
    assert(out.includes("rollout: 100"), out);
    assertEquals(git(f.root, "rev-parse", "HEAD"), head);
    assertEquals(git(f.root, "status", "--porcelain"), "");
    assertEquals(f.denoCalls.length, 2, "the tests run in a dry run too");
    assertEquals(git(f.root, "ls-remote", "--tags", "origin", "v1.0.1"), "");
  } finally {
    cleanup(f);
  }
});

Deno.test("release: refuses a dirty tree, a red or running tip, an existing tag", async () => {
  const f = setup();
  try {
    Deno.writeTextFileSync(path.join(f.root, "gecko", "a.txt"), "dirty\n");
    await assertRejects(
      () => release(opts(["patch"]), f.deps),
      Stop,
      "uncommitted",
    );
    git(f.root, "checkout", "--", ".");
    f.checks = ["red"];
    await assertRejects(() => release(opts(["patch"]), f.deps), Stop, "red");
    f.checks = ["pending"];
    await assertRejects(
      () => release(opts(["patch"]), f.deps),
      Stop,
      "pending",
    );
    f.checks = ["green"];
    await assertRejects(
      () => release(opts(["1.0.0"]), f.deps),
      Stop,
      "not above",
    );
    git(f.root, "switch", "-q", "-c", "feature");
    await assertRejects(
      () => release(opts(["patch"]), f.deps),
      Stop,
      "release from main",
    );
  } finally {
    cleanup(f);
  }
});

Deno.test("release: failing tests leave the tree as it was, nothing committed", async () => {
  const f = setup();
  try {
    const head = git(f.root, "rev-parse", "HEAD");
    f.testsFail = true;
    await assertRejects(
      () => release(opts(["patch", "--yes"]), f.deps),
      Stop,
      "nothing is committed",
    );
    assertEquals(git(f.root, "rev-parse", "HEAD"), head);
    assertEquals(git(f.root, "status", "--porcelain"), "");
  } finally {
    cleanup(f);
  }
});

Deno.test("release: without --yes the commit stays local; with --yes it is pushed, checked, tagged", async () => {
  const f = setup();
  try {
    assertEquals(await release(opts(["patch"]), f.deps), 0);
    assertEquals(git(f.root, "log", "-1", "--format=%s"), "release: 1.0.1");
    assertEquals(
      git(f.root, "rev-parse", "HEAD~1"),
      git(f.root, "rev-parse", "origin/main"),
    );
    assertEquals(git(f.root, "tag", "--list", "v1.0.1"), "");
    const version = JSON.parse(
      Deno.readTextFileSync(path.join(f.root, "gecko", "hune", "version.json")),
    );
    assertEquals(version.version, "1.0.1");
    assert(
      Deno.readTextFileSync(path.join(f.root, "gecko", "TESTER.md")).includes(
        "version `1.0.1`",
      ),
    );
    assert(
      Deno.readTextFileSync(path.join(f.root, "gecko", "JOURNAL.md")).includes(
        "release: 1.0.1",
      ),
    );

    // Again with --yes: push, wait while the checks run, then tag.
    f.denoCalls = [];
    f.checks = ["pending", "pending", "green"];
    assertEquals(await release(opts(["patch", "--yes"]), f.deps), 0);
    const tip = git(f.root, "rev-parse", "HEAD");
    assertEquals(
      git(f.root, "ls-remote", "origin", "refs/heads/main").split("\t")[0],
      tip,
    );
    const tagged = git(f.remote, "rev-parse", "v1.0.1^{commit}");
    assertEquals(tagged, tip);
    const message = git(
      f.remote,
      "tag",
      "-l",
      "--format=%(contents)",
      "v1.0.1",
    );
    assert(/^rollout: 100$/m.test(message), message);
    assert(message.includes("- A fix (#5)"), message);
    assertEquals(
      f.denoCalls.length,
      2,
      "the tests ran on the commit before the tag",
    );
    assert(f.lines.some((l) => l.includes("looking again")));
  } finally {
    cleanup(f);
  }
});

Deno.test("release: a red check on the release commit stops before the tag", async () => {
  const f = setup();
  try {
    f.checks = ["green", "red"];
    await assertRejects(
      () => release(opts(["minor", "--yes"]), f.deps),
      Stop,
      "no tag",
    );
    assertEquals(git(f.remote, "tag", "--list", "v1.1.0"), "");
    // The commit was pushed; the minor's first rollout is 10 %.
    assertEquals(git(f.root, "log", "-1", "--format=%s"), "release: 1.1.0");
  } finally {
    cleanup(f);
  }
});

Deno.test("release: --notes writes the build's own notes (lines and links) next to version.json", async () => {
  const f = setup();
  try {
    const notes = commitNotes(
      f,
      "1.0.1",
      "Intro.\n\nnote: fixed: A tab closes again (#217)\nnote: added: A new page (#186)\n",
    );
    assertEquals(
      await release(opts(["patch", "--notes", notes]), f.deps),
      0,
    );
    const text = Deno.readTextFileSync(
      path.join(
        f.root,
        "gecko",
        "hune",
        "chrome",
        "modules",
        "HuneReleaseNotes.mjs",
      ),
    );
    assert(text.includes('"version": "1.0.1"'));
    assert(text.includes('"text": "A tab closes again"'));
    assert(text.includes('"issue": 186'));
    assert(text.includes("/releases/tag/v1.0.1"));
    assert(text.includes("/compare/v1.0.0...v1.0.1"));
    assertEquals(
      git(f.root, "show", "--stat", "--format=", "HEAD").includes(
        "HuneReleaseNotes.mjs",
      ),
      true,
    );
  } finally {
    cleanup(f);
  }
});

Deno.test("release: the tag carries every language of the notes file, the CHANGELOG stays English", () => {
  const file = [
    "Intro.",
    "",
    "note: fixed: A tab closes again (#217)",
    "note.fr: fixed: Un onglet se ferme a nouveau (#217)",
    "note.de: fixed: Ein Tab schliesst wieder (#217)",
    "",
  ].join("\n");
  const section = changelogSection(
    "1.0.3",
    "2026-12-21",
    "### Fixes",
    [],
    file,
  );
  assert(!section.includes("note.fr"));
  const entry = changelogEntry(section, "1.0.3");
  const message = tagMessage("1.0.3", 100, false, tagNotes(entry, file));
  const { changes } = releaseNotesFromTag(message);
  assertEquals(Object.keys(changes!.lines!).sort(), ["de", "en", "fr"]);
  assertEquals(changes!.lines!.en.length, 1);
});

Deno.test("release: signing refuses a manifest with fewer languages than the build's notes", () => {
  assertEquals(missingNoteLanguages(["en", "fr", "de"], ["en"]), ["fr", "de"]);
  assertEquals(missingNoteLanguages(["en", "fr"], ["en", "fr", "de"]), []);
});

Deno.test("release: the rehearsal's tag message is the one the tag would carry (#448)", async () => {
  const root = Deno.makeTempDirSync();
  try {
    const file =
      "Intro.\n\nnote: fixed: A fix (#1)\nnote.fr: fixed: Un correctif (#1)\n";
    Deno.mkdirSync(path.join(root, "gecko", "docs"), { recursive: true });
    Deno.writeTextFileSync(
      path.join(root, "gecko", "docs", "notes-1.0.1.md"),
      file,
    );
    Deno.writeTextFileSync(
      path.join(root, "CHANGELOG.md"),
      `# Changelog\n\n${
        changelogSection("1.0.1", "2026-01-01", "### Fixes", [], file)
      }`,
    );
    git(root, "init", "-q");
    const run = await new Deno.Command(Deno.execPath(), {
      args: [
        "run",
        "-A",
        path.fromFileUrl(new URL("./release-cut.ts", import.meta.url)),
        "tag-message",
        "1.0.1",
      ],
      cwd: root,
    }).output();
    assertEquals(run.code, 0, new TextDecoder().decode(run.stderr));
    const message = releaseMessage(root, "1.0.1", 100, false);
    assertEquals(
      new TextDecoder().decode(run.stdout).replaceAll("\r\n", "\n").trimEnd(),
      message.trimEnd(),
    );
    assertEquals(
      Object.keys(releaseNotesFromTag(message).changes!.lines!).sort(),
      ["en", "fr"],
    );
  } finally {
    Deno.removeSync(root, { recursive: true });
  }
});

/** Commits and pushes gecko/docs/notes-<v>.md, as the release flow asks. */
function commitNotes(f: Fake, version: string, text: string): string {
  const file = path.join(f.root, "gecko", "docs", `notes-${version}.md`);
  Deno.mkdirSync(path.dirname(file), { recursive: true });
  Deno.writeTextFileSync(file, text);
  git(f.root, "add", file);
  git(f.root, "commit", "-m", "docs: notes");
  git(f.root, "push", "origin", "HEAD:main");
  return file;
}

Deno.test("release: the notes file must be committed at gecko/docs/notes-<v>.md before the release commit (#249)", async () => {
  const f = setup();
  try {
    const stray = path.join(path.dirname(f.root), "notes.md");
    Deno.writeTextFileSync(stray, "Intro.\n\nnote: fixed: A fix (#1)\n");
    await assertRejects(
      () => release(opts(["patch", "--notes", stray]), f.deps),
      Stop,
      "notes-1.0.1.md is missing",
    );
  } finally {
    cleanup(f);
  }
});

Deno.test("release: the pushed tag carries the notes of every language (#249)", async () => {
  const f = setup();
  try {
    const notes = commitNotes(
      f,
      "1.0.1",
      "Intro.\n\nnote: fixed: A fix (#1)\nnote.fr: fixed: Un correctif (#1)\nnote.de: fixed: Eine Korrektur (#1)\n",
    );
    assertEquals(await release(opts(["patch", "--notes", notes]), f.deps), 0);
    f.checks = ["green"];
    assertEquals(
      await release(opts(["patch", "--notes", notes, "--yes"]), f.deps),
      0,
    );
    const message = git(
      f.remote,
      "tag",
      "-l",
      "--format=%(contents)",
      "v1.0.1",
    );
    assert(
      /^note: /m.test(message) && /^note\.fr: /m.test(message) &&
        /^note\.de: /m.test(message),
      message,
    );
    const changelog = Deno.readTextFileSync(path.join(f.root, "CHANGELOG.md"));
    assert(changelog.includes("### Fixed\n\n- A fix (#1)\n"), changelog);
    assert(!/^note/m.test(changelog), changelog);
  } finally {
    cleanup(f);
  }
});
