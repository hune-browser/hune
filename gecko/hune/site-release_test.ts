import { assert, assertEquals, assertThrows } from "@std/assert";
import {
  bumpBuiltOn,
  bumpPin,
  insertRelease,
  insertRoadmap,
  parseNotes,
  releaseEntry,
  roadmapEntry,
} from "./site-release.ts";

const NOTES = `Hune 9.9.9 brings a thing.

note: security: The engine moves to Firefox 1. (#173)
note: fixed: Tabs sleep on time. (#259)
note: changed: A line without an issue.
note.fr: fixed: Une ligne française. (#1)
`;

Deno.test("site-release: parseNotes keeps the English note lines and their issues (#278)", () => {
  const n = parseNotes(NOTES);
  assertEquals(n.summary, "Hune 9.9.9 brings a thing.");
  assertEquals(n.lines, [
    { type: "security", text: "The engine moves to Firefox 1.", issue: 173 },
    { type: "fixed", text: "Tabs sleep on time.", issue: 259 },
    { type: "changed", text: "A line without an issue." },
  ]);
  assertThrows(
    () => parseNotes("Summary.\n\nnote: wrong: x"),
    Error,
    "unknown",
  );
  assertThrows(() => parseNotes("Summary.\n"), Error, "no note:");
});

Deno.test("site-release: the releases.json entry has the links and goes first, once (#278)", () => {
  const e = releaseEntry(
    "9.9.9",
    "2027-01-02",
    "v9.9.8",
    "123",
    parseNotes(NOTES),
  );
  assertEquals(e.links, {
    release: "https://github.com/hune-browser/hune/releases/tag/v9.9.9",
    run: "https://github.com/hune-browser/hune/actions/runs/123",
    compare: "https://github.com/hune-browser/hune/compare/v9.9.8...v9.9.9",
  });
  const old = JSON.stringify([{ version: "9.9.8", lines: [] }], null, 2) + "\n";
  const out = insertRelease(old, e)!;
  assertEquals(JSON.parse(out).map((r: { version: string }) => r.version), [
    "9.9.9",
    "9.9.8",
  ]);
  assert(out.endsWith("]\n"));
  assertEquals(insertRelease(out, e), null);
});

Deno.test("site-release: the roadmap.js entry comes from the notes, not from commits (#278)", () => {
  const entry = roadmapEntry(
    "9.9.9",
    "2027-01-02",
    "abcdef1",
    parseNotes(NOTES),
  );
  const roadmap = "export const releases = [\n  { title: 'Hune 9.9.8' },\n];\n";
  const out = insertRoadmap(roadmap, entry, "9.9.9")!;
  assert(out.indexOf("Hune 9.9.9") < out.indexOf("Hune 9.9.8"));
  assert(out.includes("'Tabs sleep on time. (#259)',"));
  assert(out.includes("summary: 'Hune 9.9.9 brings a thing.'"));
  assertEquals(insertRoadmap(out, entry, "9.9.9"), null);
});

const SITE =
  "export const builtOn = { hune: '1.0.2', firefox: '161.0', floorp: '12.0.0' };\nexport const onFirefox = 1;\n";
const DOCS = "const PIN = 'v1.0.2';\nconst g = 1;\n";

Deno.test("site-release: the version shown by site.js and the docs page follows, never back (#278)", () => {
  assertEquals(
    bumpBuiltOn(SITE, "1.0.3", "162.0.1", "12.21.6"),
    "export const builtOn = { hune: '1.0.3', firefox: '162.0.1', floorp: '12.21.6' };\nexport const onFirefox = 1;\n",
  );
  assertEquals(bumpPin(DOCS, "1.0.3"), "const PIN = 'v1.0.3';\nconst g = 1;\n");
  // A re-run of an older release's job changes nothing.
  assertEquals(bumpBuiltOn(SITE, "1.0.1", "162.0.1", "12.21.6"), SITE);
  assertEquals(bumpPin(DOCS, "1.0.1"), DOCS);
  assertThrows(() => bumpBuiltOn(DOCS, "1.0.3", "1", "1"), Error, "builtOn");
  assertThrows(() => bumpPin(SITE, "1.0.3"), Error, "PIN");
});

Deno.test("site-release: the real notes file updates the site's pages, a second run and other files change nothing (#278)", async () => {
  const root = Deno.makeTempDirSync();
  const dir = `${root}/content`;
  try {
    Deno.mkdirSync(dir);
    Deno.mkdirSync(`${root}/app/docs`, { recursive: true });
    Deno.writeTextFileSync(`${dir}/site.js`, SITE);
    Deno.writeTextFileSync(`${root}/app/docs/page.js`, DOCS);
    Deno.writeTextFileSync(`${dir}/releases.json`, "[]\n");
    Deno.writeTextFileSync(
      `${dir}/roadmap.js`,
      "export const releases = [\n  { title: 'Hune 1.0.2' },\n];\n",
    );
    Deno.writeTextFileSync(`${dir}/compare.js`, "compare page\n");
    const run = async () => {
      const r = await new Deno.Command(Deno.execPath(), {
        args: [
          "run",
          "-A",
          new URL("./site-release.ts", import.meta.url).pathname.replace(
            /^\/([A-Za-z]:)/,
            "$1",
          ),
          dir,
          "1.0.3",
          "2026-12-21",
          "v1.0.2",
          "abcdef1",
          "123",
          new URL("../docs/notes-1.0.3.md", import.meta.url).pathname.replace(
            /^\/([A-Za-z]:)/,
            "$1",
          ),
        ],
        stdout: "piped",
        stderr: "piped",
      }).output();
      assertEquals(r.code, 0, new TextDecoder().decode(r.stderr));
    };
    await run();
    const pages = () =>
      ["releases.json", "roadmap.js", "site.js", "../app/docs/page.js"].map(
        (f) => Deno.readTextFileSync(`${dir}/${f}`),
      );
    const written = pages();
    const [json, roadmap, site, docs] = written;
    assert(/hune: '1\.0\.3', firefox: '[\d.]+', floorp: '[\d.]+'/.test(site));
    assert(docs.startsWith("const PIN = 'v1.0.3';"));
    const first = JSON.parse(json)[0];
    assertEquals(first.version, "1.0.3");
    assert(first.summary.startsWith("Hune 1.0.3 brings"));
    assert(first.lines.length > 5);
    assert(roadmap.indexOf("Hune 1.0.3") < roadmap.indexOf("Hune 1.0.2"));
    await run();
    assertEquals(pages(), written);
    assertEquals(Deno.readTextFileSync(`${dir}/compare.js`), "compare page\n");
  } finally {
    Deno.removeSync(root, { recursive: true });
  }
});

Deno.test("site-release: the workflow site job waits for verify, skips dry runs, and checks the live page (#278)", () => {
  const yml = Deno.readTextFileSync(
    new URL("../../.github/workflows/release.yml", import.meta.url),
  ).replaceAll("\r\n", "\n");
  const job = yml.slice(yml.indexOf("\n  site:\n"));
  assert(job.includes("needs: [guard, release, verify]"));
  assert(job.includes("needs.verify.result == 'skipped'"));
  assert(job.includes("needs.release.result == 'success'"));
  assert(job.includes("curl -fsSL"));
  assert(job.includes("releases/tag/v$VERSION"));
  assert(yml.includes('site-release.ts --check "docs/notes-$VERSION.md"'));
  assert(job.includes("needs.guard.outputs.dry_run != 'true'"));
  assert(job.includes("https://hunebrowser.app/releases"));
  assert(job.includes("seq 1 45"));
  assert(job.includes("site/app/docs\n"), "the docs page is checked out");
  assert(!/"\$[A-Z_]+" {4,}\S/.test(job), "a continuation line was glued");
});
