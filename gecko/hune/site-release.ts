// The site's release pages, written from a release's notes file.
//
//   deno run -A hune/site-release.ts <site/content dir> <version> <YYYY-MM-DD> \
//       <previous tag or -> <commit> <run id> <gecko/docs/notes-<version>.md>
//
// Writes the entry of `releases.json` (page "Every release") and of the
// `releases` list of `roadmap.js` (page "Changelog") from the English `note:`
// lines of the notes file, never from commit subjects. Also the version the
// site shows (`builtOn` of site.js and the docs page's `PIN`), only upwards. A
// file that already holds the version is left alone, so a second run does
// nothing (#278).

import { compareVersions } from "./chrome/modules/HuneUpdateCore.mjs";
import { insertSiteEntry, jsString, runtimeOf } from "./notes.ts";

const REPO = "https://github.com/hune-browser/hune";
const TYPES = ["security", "added", "fixed", "changed", "removed"];

export interface Line {
  type: string;
  text: string;
  issue?: number;
}

export interface Notes {
  summary: string;
  lines: Line[];
}

/** The first sentence line and the English `note: <type>: <text> (#n)` lines. */
export function parseNotes(text: string): Notes {
  const rows = text.replaceAll("\r\n", "\n").split("\n");
  const summary = rows.find((r) => r.trim() !== "")?.trim() ?? "";
  if (!summary || summary.startsWith("note")) {
    throw new Error("the notes file must start with a summary sentence");
  }
  const lines: Line[] = [];
  for (const row of rows) {
    const m = /^note:\s*([a-z]+):\s*(.+?)\s*$/.exec(row);
    if (!m) continue;
    if (!TYPES.includes(m[1])) throw new Error(`unknown note type: ${m[1]}`);
    const issue = /\s*\(#(\d+)\)$/.exec(m[2]);
    const line: Line = {
      type: m[1],
      text: issue ? m[2].slice(0, issue.index) : m[2],
    };
    if (issue) line.issue = Number(issue[1]);
    lines.push(line);
  }
  if (lines.length === 0) throw new Error("the notes file has no note: lines");
  return { summary, lines };
}

export interface Release {
  version: string;
  date: string;
  summary: string;
  links: { release: string; run: string; compare?: string };
  lines: Line[];
}

export function releaseEntry(
  version: string,
  date: string,
  previous: string,
  runId: string,
  notes: Notes,
): Release {
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error(`version: ${version}`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error(`date: ${date}`);
  if (!/^\d+$/.test(runId)) throw new Error(`run id: ${runId}`);
  return {
    version,
    date,
    summary: notes.summary,
    links: {
      release: `${REPO}/releases/tag/v${version}`,
      run: `${REPO}/actions/runs/${runId}`,
      ...(previous === "-"
        ? {}
        : { compare: `${REPO}/compare/${previous}...v${version}` }),
    },
    lines: notes.lines,
  };
}

/** releases.json text with the entry first, or null if the version is there. */
export function insertRelease(json: string, entry: Release): string | null {
  const list: Release[] = JSON.parse(json);
  if (list.some((r) => r.version === entry.version)) return null;
  return JSON.stringify([entry, ...list], null, 2) + "\n";
}

/** The roadmap.js entry: the same notes, "(#n)" kept for the reader. */
export function roadmapEntry(
  version: string,
  date: string,
  sha: string,
  notes: Notes,
): string {
  const m = /^(\d+)\.(\d+)\.\d+$/.exec(version);
  if (!m) throw new Error(`version: ${version}`);
  if (!/^[0-9a-f]{7,40}$/.test(sha)) throw new Error(`commit: ${sha}`);
  const points = notes.lines.map((l) =>
    `${l.text}${l.issue ? ` (#${l.issue})` : ""}`
  );
  return [
    "  {",
    `    milestone: ${jsString(`Hune ${m[1]}.${m[2]}`)},`,
    `    date: ${jsString(date)},`,
    `    title: ${jsString(`Hune ${version}`)},`,
    `    summary: ${jsString(notes.summary)},`,
    "    points: [",
    ...points.map((p) => `      ${jsString(p)},`),
    "    ],",
    `    sha: ${jsString(sha)},`,
    "  },",
  ].join("\n");
}

/** roadmap.js with the entry, or null if the version is there. */
export function insertRoadmap(roadmap: string, entry: string, version: string) {
  try {
    return insertSiteEntry(roadmap, entry, version);
  } catch (e) {
    if (String(e).includes("already in")) return null;
    throw e;
  }
}

const BUILT_ON = /^export const builtOn = \{ hune: '([\d.]+)',.*$/m;
const PIN = /^const PIN = 'v([\d.]+)';/m;

/** `text` with the match replaced, unless it holds a newer version. */
function raise(text: string, re: RegExp, version: string, line: string) {
  const m = re.exec(text);
  if (!m) throw new Error(`not found: ${re.source}`);
  return compareVersions(version, m[1]) > 0 ? text.replace(re, line) : text;
}

/** site.js with the release and its engine in `builtOn`. */
export function bumpBuiltOn(
  site: string,
  version: string,
  firefox: string,
  floorp: string,
): string {
  return raise(
    site,
    BUILT_ON,
    version,
    `export const builtOn = { hune: '${version}', firefox: '${firefox}', floorp: '${floorp}' };`,
  );
}

/** The docs page with its code links pinned to the release. */
export function bumpPin(page: string, version: string): string {
  return raise(page, PIN, version, `const PIN = 'v${version}';`);
}

if (import.meta.main && Deno.args[0] === "--check") {
  try {
    const n = parseNotes(Deno.readTextFileSync(Deno.args[1]));
    console.log(`${Deno.args[1]}: ${n.lines.length} note line(s)`);
  } catch (e) {
    console.error(`${Deno.args[1]}: ${e instanceof Error ? e.message : e}`);
    Deno.exit(1);
  }
} else if (import.meta.main) {
  if (Deno.args.length !== 7) {
    console.error(
      "usage: site-release.ts <site/content dir> <version> <YYYY-MM-DD> <previous tag or -> <commit> <run id> <notes file>",
    );
    Deno.exit(2);
  }
  const [dir, version, date, previous, sha, runId, file] = Deno.args;
  const notes = parseNotes(Deno.readTextFileSync(file));
  const jsonFile = `${dir}/releases.json`;
  const roadmapFile = `${dir}/roadmap.js`;
  const json = insertRelease(
    Deno.readTextFileSync(jsonFile),
    releaseEntry(version, date, previous, runId, notes),
  );
  const roadmap = insertRoadmap(
    Deno.readTextFileSync(roadmapFile),
    roadmapEntry(version, date, sha, notes),
    version,
  );
  const gecko = (file: string) =>
    Deno.readTextFileSync(new URL(`../${file}`, import.meta.url));
  const siteFile = `${dir}/site.js`;
  const docsFile = `${dir}/../app/docs/page.js`;
  const site = bumpBuiltOn(
    Deno.readTextFileSync(siteFile),
    version,
    runtimeOf(gecko("floorp-runtime.lock.json")).firefox,
    JSON.parse(gecko("hune/upstream.json")).floorp.ref.replace(/^v/, ""),
  );
  const docs = bumpPin(Deno.readTextFileSync(docsFile), version);
  if (json) Deno.writeTextFileSync(jsonFile, json);
  if (roadmap) Deno.writeTextFileSync(roadmapFile, roadmap);
  Deno.writeTextFileSync(siteFile, site);
  Deno.writeTextFileSync(docsFile, docs);
  console.log(
    `${version}: releases.json ${
      json ? "written" : "already there"
    }, roadmap.js ${roadmap ? "written" : "already there"}`,
  );
}
