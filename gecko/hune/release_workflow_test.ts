// SPDX-License-Identifier: MPL-2.0
//
// Contract checks of the release workflows (docs/releases.md): the release
// key and the R2 keys are read only by jobs in the environment "release"
// (after approval), the update test that needs a signed build runs there
// after signing, the rollout workflow has its own concurrency group and
// runs only from main or release/*, the upstream watch never opens a pull
// request twice for one Floorp release, and a checkout keeps credentials
// only in a job that pushes. The YAML is read as text, job by job; GitHub's
// own behaviour (approval, the environment's branch policy) is set with
// `gh api` (docs/releases.md, "Setup") and seen only on GitHub.
//
//   deno test -A hune/release_workflow_test.ts

import { assert, assertEquals, assertNotEquals } from "@std/assert";

const DIR = new URL("../../.github/workflows/", import.meta.url);
const WORKFLOWS = [
  "release.yml",
  "release-rollout.yml",
  "release-latest.yml",
  "upstream-watch.yml",
];
const SECRETS = [
  "HUNE_RELEASE_KEY",
  "R2_ACCOUNT_ID",
  "R2_ACCESS_KEY_ID",
  "R2_SECRET_ACCESS_KEY",
];

function read(name: string): string {
  return Deno.readTextFileSync(new URL(name, DIR)).replaceAll("\r\n", "\n");
}

/** The jobs of a workflow: id and text, split at the two-space indent. */
function jobs(text: string): Map<string, string> {
  const lines = text.split("\n");
  const start = lines.indexOf("jobs:");
  assert(start >= 0, "no jobs:");
  const out = new Map<string, string>();
  let id = "";
  for (const line of lines.slice(start + 1)) {
    const m = /^ {2}([A-Za-z0-9_-]+):\s*$/.exec(line);
    if (m) {
      id = m[1];
      out.set(id, "");
    } else if (id && !/^\s*#/.test(line)) {
      out.set(id, `${out.get(id)}${line}\n`); // comments left out
    }
  }
  return out;
}

/** The steps of a job, split at "      - ". */
function steps(job: string): string[] {
  return job.split(/\n(?= {6}- )/).slice(1);
}

function concurrencyGroup(text: string): string {
  return /^concurrency:\n {2}group: (.+)$/m.exec(text)?.[1] ?? "";
}

Deno.test("release secrets are read only in the environment release", () => {
  for (const name of WORKFLOWS) {
    for (const [id, job] of jobs(read(name))) {
      const used = SECRETS.filter((s) => job.includes(`secrets.${s}`));
      if (!used.length) continue;
      assert(
        /^ {4}environment: release$/m.test(job),
        `${name}: job ${id} reads ${
          used.join(", ")
        } outside the environment release`,
      );
    }
  }
  // Nothing at the workflow level either (it would reach every job).
  for (const name of WORKFLOWS) {
    const head = read(name).split("\njobs:\n")[0];
    for (const s of SECRETS) assert(!head.includes(`secrets.${s}`), name);
  }
});

Deno.test("release: signing, then the N-1 update test, then publishing, in one approved job", () => {
  const all = jobs(read("release.yml"));
  // The dry run signs too, with a throwaway key and no secret.
  const signing = [...all].filter(([, job]) =>
    job.includes("hune/release.ts sign") &&
    job.includes("secrets.HUNE_RELEASE_KEY")
  );
  assertEquals(signing.length, 1, "one job signs with the release key");
  const [id, job] = signing[0];
  assert(/^ {4}environment: release$/m.test(job), `${id} is not approved`);
  const order = [
    "hune/release.ts sign",
    "hune/update-smoke.ts",
    "release-upload.ts --phase files",
    "--draft=false",
    "release-upload.ts --phase manifest", // the manifest, last
  ].map((s) => job.indexOf(s));
  assert(order.every((i) => i >= 0), `${id}: ${order}`);
  assertEquals([...order].sort((a, b) => a - b), order, `${id}: order`);
  // The key reaches the signing step only.
  const withKey = steps(job).filter((s) =>
    s.includes("secrets.HUNE_RELEASE_KEY")
  );
  assert(withKey.every((s) => !s.includes("update-smoke")));
  // No other job runs the update test or signs.
  for (const [other, text] of all) {
    if (other === id) continue;
    assert(!text.includes("update-smoke.ts"), other);
    assert(
      !text.includes("release.ts sign") || other === "dry-run",
      other,
    );
  }
});

Deno.test("rollout: own concurrency group, main or release/* only, approved", () => {
  const rollout = read("release-rollout.yml");
  const release = read("release.yml");
  // A tag's run is in the group "release"; a dry run in its own.
  assertEquals(
    concurrencyGroup(release),
    "release${{ github.event_name == 'workflow_dispatch' && '-dry-run' || '' }}",
  );
  assertEquals(concurrencyGroup(rollout), "release-rollout");
  assertNotEquals(concurrencyGroup(rollout), concurrencyGroup(release));
  const job = jobs(rollout).get("rollout") ?? "";
  assert(/^ {4}environment: release$/m.test(job));
  assert(job.includes("github.ref == 'refs/heads/main'"));
  assert(job.includes("startsWith(github.ref, 'refs/heads/release/')"));
});

Deno.test("upstream watch: a closed pull request is not opened again", () => {
  const job = jobs(read("upstream-watch.yml")).get("bump") ?? "";
  const list = job.indexOf(
    'gh pr list --repo "$GITHUB_REPOSITORY" --state all --head "$BRANCH"',
  );
  assert(list >= 0, "gh pr list --state all --head");
  assert(list < job.indexOf("gh pr create"));
  assert(list < job.indexOf("git push"));
});

Deno.test("checkouts keep credentials only in a job that pushes", () => {
  for (const name of WORKFLOWS) {
    for (const [id, job] of jobs(read(name))) {
      for (const step of steps(job)) {
        if (!step.includes("uses: actions/checkout@")) continue;
        if (step.includes("persist-credentials: false")) continue;
        assert(
          /\bgit (-C \S+ )?push\b/.test(job),
          `${name}: job ${id} keeps checkout credentials but never pushes`,
        );
      }
    }
  }
});

Deno.test("release: HUNE_R2=off publishes on GitHub only, any other value keeps the upload", () => {
  const job = jobs(read("release.yml")).get("release") ?? "";
  const all = steps(job);
  const named = (name: string) => {
    const step = all.find((s) => s.trimStart().startsWith(`- name: ${name}`));
    assert(step, `no step "${name}"`);
    return step;
  };
  // Every step that touches R2 is skipped only by an explicit "off".
  for (
    const name of [
      "Files to R2",
      "Manifest to R2 (last)",
    ]
  ) {
    assert(
      named(name).includes("if: ${{ vars.HUNE_R2 != 'off' }}"),
      `${name} must be skipped only when HUNE_R2 is off`,
    );
  }
  for (const s of all) {
    if (
      s.includes("secrets.R2_") &&
      !s.trimStart().startsWith("- name: Secrets of")
    ) {
      assert(s.includes("vars.HUNE_R2 != 'off'"), s.split("\n")[0]);
    }
  }
  // The secrets check lets "off" through and still requires the R2 keys
  // otherwise; the release key is always required.
  const check = named("Secrets of the environment present");
  const key = check.indexOf('-z "$HUNE_RELEASE_KEY"');
  const off = check.indexOf('"$HUNE_R2" = "off"');
  const r2 = check.indexOf('-z "$R2_ACCOUNT_ID"');
  assert(key >= 0 && off > key && r2 > off, "release key, then off, then R2");
  // The outside check of dl.hunebrowser.app runs only when R2 is used.
  const verify = jobs(read("release.yml")).get("verify") ?? "";
  assert(verify.includes("vars.HUNE_R2 != 'off'"), "verify job");
  // Signing and publishing do not depend on R2.
  for (const name of ["Sign the manifest", "Publish the GitHub release"]) {
    assert(!named(name).includes("HUNE_R2"), name);
  }
});

Deno.test("release: a dispatch is a dry run that publishes nothing", () => {
  const all = jobs(read("release.yml"));
  const guard = all.get("guard") ?? "";
  // A dispatch with dry_run false stops in the first step.
  const mode = steps(guard)[0];
  assert(mode.includes("- name: Real release or dry run"), mode);
  assert(mode.includes('if [ "$DRY_INPUT" != "true" ]; then'), mode);
  // Every job that writes to GitHub, R2 or the site is skipped in a dry
  // run; the dry-run job runs only then and reads no secret.
  for (const id of ["draft", "release", "verify", "site"]) {
    assert(
      (all.get(id) ?? "").includes("needs.guard.outputs.dry_run != 'true'"),
      `${id} must not run in a dry run`,
    );
  }
  const dry = all.get("dry-run") ?? "";
  assert(dry.includes("needs.guard.outputs.dry_run == 'true'"));
  assert(!dry.includes("secrets."), "the dry run reads no secret");
  assert(!/environment:/.test(dry));
  assert(dry.includes("release.ts keygen"), "a throwaway key");
  assert(dry.includes("release-verify.ts --serve-dir"), "verified locally");
  assert(dry.includes("ci-selftest/"));
  // The tag checks still run for a real release.
  for (
    const name of [
      "Tag is hune/version.json's version",
      "Commit is on the default branch or a release branch",
    ]
  ) {
    const step = steps(guard).find((s) => s.includes(`- name: ${name}`)) ??
      "";
    assert(step.includes("steps.mode.outputs.dry_run != 'true'"), name);
  }
});

Deno.test("release: least privilege; the Windows build cannot write", () => {
  const text = read("release.yml");
  assert(/^permissions: \{\}$/m.test(text), "nothing at the workflow level");
  const writers = [...jobs(text)]
    .filter(([, job]) => /contents: write/.test(job))
    .map(([id]) => id)
    .sort();
  assertEquals(writers, ["draft", "release", "site"]);
  assert(/^ {6}contents: read$/m.test(jobs(text).get("build") ?? ""));
});

Deno.test("release: notes warn of an unsigned installer; the live path is verified", () => {
  const all = jobs(read("release.yml"));
  const build = all.get("build") ?? "";
  assert(build.includes('if [ "$SIGNPATH" != "on" ]; then'));
  assert(
    build.includes(
      "This installer is not code-signed yet: Windows SmartScreen will warn; verify SHA-256.",
    ),
  );
  assert(build.includes("sha256sum -- * > SHA256SUMS"));
  const verify = all.get("verify") ?? "";
  assert(
    verify.includes("release-verify.ts --base https://dl.hunebrowser.app/"),
  );
  assert(verify.includes('--rollout "$ROLLOUT"'));
  assert(!verify.includes("secrets."));
});

Deno.test("release: approval is a separate job, needed only for minor, major and security releases", () => {
  const all = jobs(read("release.yml"));
  const guard = all.get("guard") ?? "";
  const approve = all.get("approve") ?? "";
  const release = all.get("release") ?? "";
  // The gate: its own environment, no secret, no write permission, skipped
  // in a dry run and when guard says no approval is needed.
  assert(/^ {4}environment: release-approval$/m.test(approve));
  assert(!approve.includes("secrets."), "the approval job reads no secret");
  assert(/^ {4}permissions: \{\}$/m.test(approve));
  assert(approve.includes("needs.guard.outputs.dry_run != 'true'"));
  assert(approve.includes("needs.guard.outputs.needs_approval == 'true'"));
  assert(/needs: \[guard, draft\]/.test(approve), "after the draft exists");
  // The release job keeps the environment with the secrets, needs the gate,
  // and runs without it only when guard did not ask for it; a rejected,
  // failed or cancelled approval never lets it through.
  assert(/^ {4}environment: release$/m.test(release));
  assert(/needs: \[guard, build, draft, approve\]/.test(release));
  assert(release.includes("needs.approve.result == 'success'"));
  assert(
    release.includes(
      "needs.approve.result == 'skipped' && needs.guard.outputs.needs_approval != 'true'",
    ),
  );
  assert(!release.includes("approve.result != 'failure'"));
  assert(release.includes("needs.guard.result == 'success'"));
  assert(release.includes("needs.build.result == 'success'"));
  assert(release.includes("needs.draft.result == 'success'"));
  // verify still follows release.
  assert(/needs: \[guard, release\]/.test(all.get("verify") ?? ""));
  // Guard exposes the decision.
  assert(/^ {6}bump: \$\{\{ steps\.facts\.outputs\.bump \}\}$/m.test(guard));
  assert(
    /^ {6}needs_approval: \$\{\{ steps\.facts\.outputs\.needs_approval \}\}$/m
      .test(guard),
  );
  assert(guard.includes("Approval: "), "the decision is in the summary");
});

Deno.test("release: every job after the skippable approve job has its own status check (#367)", () => {
  const all = jobs(read("release.yml"));
  const head = (id: string) => (all.get(id) ?? "").split("\n    steps:\n")[0];
  const needs = (id: string) =>
    /^ {4}needs: \[?([^\]\n]+)/m.exec(head(id))?.[1].split(", ") ?? [];
  // A skipped ancestor skips a job whose `if` leaves the implicit success().
  const after = (id: string): boolean =>
    needs(id).some((n) => n === "approve" || after(n));
  const downstream = [...all.keys()].filter(after);
  assertEquals(downstream, ["release", "verify", "site"]);
  for (const id of downstream) {
    assert(head(id).includes("!cancelled()"), `${id}: skipped with approve`);
  }
  assert(head("verify").includes("needs.release.result == 'success'"));
});

/** The guard's bump and approval rules, run for real in bash. */
async function decide(
  version: string,
  previous: string,
  security: boolean,
): Promise<{ bump: string; needs: string }> {
  const guard = jobs(read("release.yml")).get("guard") ?? "";
  const facts = steps(guard).find((s) => s.includes("id: facts")) ?? "";
  const run = /run: \|\n((?: {10}.*\n?|\n)+)/.exec(facts)?.[1] ?? "";
  const a = run.indexOf("          security=false");
  const b = run.indexOf('          {\n            echo "version=');
  assert(a >= 0 && b > a, "the decision block");
  const block = run.slice(a, b).replace(
    /^ {10}if grep -q .*$/m,
    `          security=${security}`,
  ).replace(/^ {10}security=false$/m, "");
  const script = `version=${version}\nprevious=${previous}\n${block}\n` +
    'echo "$bump $needs_approval"\n';
  const out = await new Deno.Command("bash", {
    args: ["-c", script],
    stdout: "piped",
  }).output();
  const [bump, needs] = new TextDecoder().decode(out.stdout).trim().split(" ");
  return { bump, needs };
}

Deno.test("release: patch needs no approval; minor, major, security and the first release do", async () => {
  const cases: [string, string, boolean, string, string][] = [
    ["1.0.1", "v1.0.0", false, "patch", "false"],
    ["1.0.7", "v1.0.6", false, "patch", "false"],
    ["1.0.1", "v1.0.0", true, "patch", "true"], // security or runtime change
    ["1.1.0", "v1.0.3", false, "minor", "true"],
    ["2.0.0", "v1.4.2", false, "major", "true"],
    ["1.0.0", "-", false, "major", "true"], // the first release
    ["1.0.0", "-", true, "major", "true"],
    ["1.0.0", "v1.0.0", false, "major", "true"], // not above: fail safe
    ["1.0.0", "v1.0.1", false, "major", "true"],
    ["not-a-version", "v1.0.0", false, "major", "true"],
  ];
  for (const [version, previous, security, bump, needs] of cases) {
    assertEquals(
      await decide(version, previous, security),
      { bump, needs },
      `${version} after ${previous}, security ${security}`,
    );
  }
});

Deno.test("latest: stable links are rewritten from main or release/* only, approved, read-only token", () => {
  const text = read("release-latest.yml");
  assertEquals(concurrencyGroup(text), "release-latest");
  assert(/^permissions: {}$/m.test(text));
  const job = jobs(text).get("latest") ?? "";
  assert(/^ {4}environment: release$/m.test(job));
  assert(job.includes("github.ref == 'refs/heads/main'"));
  assert(job.includes("startsWith(github.ref, 'refs/heads/release/')"));
  assert(/^ {6}contents: read$/m.test(job));
  assert(!job.includes("contents: write"));
  assert(job.includes("release-upload.ts --phase latest"));
  assert(job.includes("release-verify.ts --base https://dl.hunebrowser.app/"));
  // Every action is pinned by commit.
  const actions = [...text.matchAll(/uses: (\S+)/g)].map((m) => m[1]);
  assert(actions.length > 0);
  for (const action of actions) {
    assert(/@[0-9a-f]{40}$/.test(action), action);
  }
  // The stable links are written with the files, before the manifest.
  const release = read("release.yml");
  assert(release.includes("release-upload.ts --phase files"));
});
