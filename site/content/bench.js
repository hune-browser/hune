// The browser measurements of content/compare.js as one dataset, for the benchmark post, its charts and its downloads
// (app/data/*). Nothing is retyped here: every value is read from compare.js.
import { measured, measuredWarm } from './compare.js';

export const machine = measured.machine;

// 'warm' (normal use: the browser has run once before) comes first; 'first' is a brand new profile
export const SETS = {
  warm: { id: 'warm', name: 'Normal use', date: measuredWarm.date, columns: measuredWarm.columns, versions: measuredWarm.versions, rows: measuredWarm.rows },
  first: { id: 'first', name: 'First start', date: measured.date, columns: measured.columns, versions: measured.versions, rows: measured.rows },
};

export const row = (set, label) => {
  const r = SETS[set].rows.find((x) => x.label === label);
  if (!r) throw new Error(`bench: no row ${label} in ${set}`);
  return r;
};

// One record per measured value; a browser not measured in a set is left out (DuckDuckGo in normal use)
export const records = () => Object.values(SETS).flatMap((s) => s.rows.flatMap((r) => r.values.map((value, i) => (value === null ? null : {
  set: s.id, condition: s.name, date: s.date, browser: s.columns[i], version: s.versions[i], metric: r.label, unit: r.unit === 'proc' ? 'processes' : r.unit, value,
})).filter(Boolean)));

const cell = (v) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
const FIELDS = ['set', 'condition', 'date', 'browser', 'version', 'metric', 'unit', 'value'];
export const toCSV = () => [FIELDS.join(','), ...records().map((r) => FIELDS.map((f) => cell(r[f])).join(','))].join('\n') + '\n';
export const toJSON = (source) => JSON.stringify({
  title: 'Five browsers measured on one Windows PC',
  source,
  machine,
  method: 'Same local pages for every browser, five rounds, median kept. Lower is better for every metric.',
  sets: Object.values(SETS).map(({ id, name, date, versions }) => ({ id, name, date, versions })),
  records: records(),
}, null, 2);

export const DATA = { json: '/data/browser-benchmark.json', csv: '/data/browser-benchmark.csv' };
