// SPDX-License-Identifier: MPL-2.0
//
// Temporary (issue #425): what keeps closed browser windows, from a pair of
// Gecko logs (gc-edges, cc-edges, all traces). Each path goes from a live root
// to one closed window; the edge that enters the window's own objects is then
// cut and the search runs again, so every holder shows once.

const [gcLog, ccLog] = Deno.args;
const ids = new Map<string, number>();
const names: string[] = [];
const rc: number[] = [];
const adj: number[][] = [];
const lab: string[][] = [];
const id = (a: string) => {
  a = a.replace(/^0x/, "").toUpperCase().replace(/^0+/, "");
  let i = ids.get(a);
  if (i === undefined) {
    i = names.length;
    ids.set(a, i);
    names.push("");
    rc.push(-1);
    adj.push([]);
    lab.push([]);
  }
  return i;
};
async function* lines(p: string) {
  let rest = "";
  const file = await Deno.open(p);
  for await (
    const chunk of file.readable.pipeThrough(new TextDecoderStream())
  ) {
    const parts = (rest + chunk).split("\n");
    rest = parts.pop() ?? "";
    for (const l of parts) yield l.endsWith("\r") ? l.slice(0, -1) : l;
  }
}
const roots = new Map<number, string>();
const byKey = new Map<number, [number, number][]>();
const byMap = new Map<number, [number, number][]>();
const push = (
  m: Map<number, [number, number][]>,
  k: number,
  v: [number, number],
) => {
  const l = m.get(k);
  if (l) l.push(v);
  else m.set(k, [v]);
};
let cur = -1;
let inRoots = true;
for await (const l of lines(gcLog)) {
  if (l.startsWith("=====")) inRoots = false;
  else if (l.startsWith("#")) continue;
  else if (l.startsWith("WeakMapEntry")) {
    const w = [...l.matchAll(/=([0-9A-Fa-fx]+)/g)].map((m) => id(m[1]));
    if (w.length >= 4) {
      push(byKey, w[1], [w[0], w[3]]);
      push(byMap, w[0], [w[1], w[3]]);
    }
  } else if (inRoots) {
    const m = l.match(/^(\S+) (\S) (.*)$/);
    // "holder" roots are black because their C++ holder is: the CC log has it.
    if (m && m[2] === "B" && !/holder 0x/.test(m[3])) roots.set(id(m[1]), m[3]);
  } else if (l.startsWith("> ")) {
    const m = l.match(/^> (\S+) (\S) (.*)$/);
    if (m && cur >= 0) {
      adj[cur].push(id(m[1]));
      lab[cur].push(m[3]);
    }
  } else {
    const m = l.match(/^([0-9A-Fa-f]{8,}) (\S) (.*)$/);
    if (m) {
      cur = id(m[1]);
      names[cur] = "JS " + m[3];
    }
  }
}
cur = -1;
let after = false;
const windows: number[] = [];
for await (const l of lines(ccLog)) {
  if (l.startsWith("=====")) after = true;
  else if (after) {
    const m = l.match(/^(\S+) \[known=(\d+)\]/);
    if (m) {
      const i = id(m[1]);
      if (rc[i] > Number(m[2]) && !roots.has(i)) {
        roots.set(i, `C++ rc=${rc[i]} known=${m[2]}`);
      }
    }
  } else if (l.startsWith("> ")) {
    const m = l.match(/^> (\S+) (.*)$/);
    if (m && cur >= 0) {
      adj[cur].push(id(m[1]));
      lab[cur].push(m[2]);
    }
  } else {
    const m = l.match(/^([0-9A-Fa-f]{8,}) \[(?:rc=(\d+)|gc[^\]]*)\] (.*)$/);
    if (m) {
      cur = id(m[1]);
      if (m[2]) {
        rc[cur] = Number(m[2]);
        names[cur] = `C++ ${m[3]}`;
        if (/nsGlobalWindowInner.*browser\.xhtml/.test(m[3])) windows.push(cur);
      } else names[cur] = `${names[cur] || "JS"} {${m[3]}}`;
    }
  }
}
const nr = (i: number) => Number(names[i].match(/# (\d+) inner/)?.[1]);
windows.sort((a, b) => nr(a) - nr(b));
console.log(
  `browser windows in the graph: ${windows.length} (first = the open one), nodes ${names.length}, roots ${roots.size}`,
);
if (windows.length > 1) {
  // Which window each object is nearest to: an object nearest to the closed
  // window alone is its own; equally near to several = shared.
  const rev: number[][] = names.map(() => []);
  adj.forEach((a, u) => a.forEach((v) => rev[v].push(u)));
  const owner = new Int32Array(names.length).fill(-1);
  let q = [...windows];
  q.forEach((w) => owner[w] = w);
  while (q.length) {
    const next: number[] = [];
    const claims = new Map<number, number>();
    for (const u of q) {
      if (owner[u] === -2) continue;
      for (const p of rev[u]) {
        if (owner[p] !== -1) continue;
        const c = claims.get(p);
        claims.set(p, c === undefined || c === owner[u] ? owner[u] : -2);
      }
    }
    for (const [p, o] of claims) {
      owner[p] = o;
      next.push(p);
    }
    q = next;
  }
  const say = (i: number) => {
    const kids = lab[i].filter((x) => !/shape|proto|propmap/i.test(x));
    const extra = /unknown object|Call|Environment|Object/.test(names[i])
      ? ` keys: ${[...new Set(kids)].slice(0, 14).join(", ")}`
      : "";
    return (names[i].slice(0, 170) + extra).slice(0, 420);
  };
  // "closed-first": the window opened first is the closed one.
  const first = Deno.args[2] === "closed-first";
  for (
    const target of [windows[first ? 0 : Math.floor(windows.length / 2)]]
  ) {
    console.log(`== target ${names[target]}`);
    const cuts = new Set<string>();
    let through = false;
    for (let round = 0; round < 45; round++) {
      const others = through ? new Set<number>() : new Set(
        windows.filter((w) => w !== target).slice(first ? 0 : 1),
      );
      const prev = new Map<number, [number, string]>();
      let queue: number[] = [];
      for (const [r, why] of roots) {
        if (cuts.has(`-1,${r}`) || others.has(owner[r])) continue;
        prev.set(r, [-1, `ROOT ${why}`]);
        queue.push(r);
      }
      const visit = (v: number, u: number, why: string, next: number[]) => {
        if (prev.has(v) || others.has(owner[v]) || cuts.has(`${u},${v}`)) {
          return;
        }
        prev.set(v, [u, why]);
        next.push(v);
      };
      while (queue.length && !prev.has(target)) {
        const next: number[] = [];
        for (const u of queue) {
          for (let i = 0; i < adj[u].length; i++) {
            visit(adj[u][i], u, lab[u][i], next);
          }
          for (const [map, v] of byKey.get(u) ?? []) {
            if (prev.has(map)) visit(v, u, `value in ${names[map]}`, next);
          }
          for (const [k, v] of byMap.get(u) ?? []) {
            if (prev.has(k)) visit(v, k, `value in ${names[u]}`, next);
          }
        }
        queue = next;
      }
      if (!prev.has(target)) {
        console.log(`-- no more path after ${round} cut(s)`);
        // Then through the other windows' own objects.
        if (through) break;
        through = true;
        continue;
      }
      const chain: [number, string][] = [];
      let x = target;
      while (x >= 0) {
        const [p, e] = prev.get(x)!;
        chain.unshift([x, e]);
        x = p;
      }
      let cut = chain.length - 1;
      while (cut > 0 && owner[chain[cut - 1][0]] === target) cut--;
      console.log(`-- path ${round + 1}`);
      chain.forEach(([n, e], i) =>
        console.log(`  ${i === cut ? "CUT" : "   "} --${e}--> ${say(n)}`)
      );
      cuts.add(`${cut ? chain[cut - 1][0] : -1},${chain[cut][0]}`);
    }
  }
}
