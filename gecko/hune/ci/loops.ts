// SPDX-License-Identifier: MPL-2.0
//
// The site's feature loops from a docs-video artifact (hune/qa-video.ts):
//   deno run -A hune/ci/loops.ts <artifact dir> <out dir> [<matrix artifact dir>]
// For each loop-<theme>-<step> clip: cut from the report's `from` to `to`,
// 30 fps constant, the logged cursor drawn (it fades in over the first
// 0.35 s and out over the last, so the first and last frames show the
// window alone, as the still does), the crop padded back to the client
// area (its edge pixels repeated: the frame's 1 px edge line is cropped),
// so the clip has the stills' size and framing exactly (1440x900).
// Writes <out>/<theme>-<step>.mp4 (H.264 crf 19), .webm (VP9 crf 29, two
// passes), .webp (the first frame) and loops.json:
//   seam       first vs last frame: mean absolute difference, % of 255
//   still      first frame vs the docs-matrix still of the same state
//              (SSIM and mean difference), and vs the headed window's
//              own screenshot at the start (ref)
// and <out>/check/<theme>-<step>.png, the first frame beside its still.
// The docs-video stills grabbed from the screen (m-<theme>-edit-*-grab.png)
// are copied to <out>/stills/m-<theme>-edit-*.png: they replace the
// docs-matrix ones of the same name before site/scripts/matrix.mjs runs.
// Needs ffmpeg and ffprobe with libx264, libvpx-vp9 and libwebp.

const [ART, OUT_ARG, MATRIX_ARG] = Deno.args;
if (!ART || !OUT_ARG) {
  console.error("loops.ts <artifact dir> <out dir> [<matrix artifact dir>]");
  Deno.exit(2);
}
Deno.mkdirSync(`${OUT_ARG}/check`, { recursive: true });
const OUT = Deno.realPathSync(OUT_ARG);
const media = `${ART}/shots/docs-media`;
const report = JSON.parse(Deno.readTextFileSync(`${ART}/qa-docs-video.json`))
  .details;
const stills = `${MATRIX_ARG ?? ART}/shots/docs-media`;
const STATE: Record<string, string> = {
  tabs: "tabs-0",
  compact: "side-full",
  colour: "edit-dusk",
  spaces: "space-0",
};
const FADE = 0.35;
const MAX = 900 * 1024;

const run = (args: string[], cwd?: string) => {
  const p = new Deno.Command("ffmpeg", {
    args: ["-v", "error", "-y", ...args],
    cwd,
    stdout: "piped",
    stderr: "piped",
  }).outputSync();
  if (!p.success) {
    throw new Error(new TextDecoder().decode(p.stderr).slice(0, 800));
  }
  return p;
};
const rgb = (file: string, at: "first" | "last", w: number, h: number) => {
  const args = at === "first"
    ? ["-i", file, "-frames:v", "1"]
    : ["-sseof", "-0.3", "-i", file];
  const p = new Deno.Command("ffmpeg", {
    args: [
      "-v",
      "error",
      ...args,
      "-vf",
      `scale=${w}:${h}:flags=bicubic`,
      "-f",
      "rawvideo",
      "-pix_fmt",
      "rgb24",
      "-",
    ],
    stdout: "piped",
  }).outputSync().stdout;
  return at === "first"
    ? p.subarray(0, w * h * 3)
    : p.subarray(p.length - w * h * 3);
};
const meanDiff = (a: Uint8Array, b: Uint8Array) => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]);
  return +(s / a.length / 255 * 100).toFixed(3);
};
const ssim = (a: string, b: string, w: number, h: number) => {
  const p = new Deno.Command("ffmpeg", {
    args: [
      "-v",
      "info",
      "-i",
      a,
      "-i",
      b,
      "-lavfi",
      `[0]format=rgb24[x];[1]scale=${w}:${h},format=rgb24[y];[x][y]ssim`,
      "-f",
      "null",
      "-",
    ],
    stderr: "piped",
  }).outputSync();
  const m = /All:([\d.]+)/.exec(new TextDecoder().decode(p.stderr));
  return m ? +Number(m[1]).toFixed(4) : NaN;
};
const size = (f: string) => Deno.statSync(f).size;

// The pointer: a white arrow with a dark outline, 4x4 supersampled.
const poly = [[0, 0], [0, 16.5], [4.2, 12.8], [7, 19.2], [9.6, 18.1], [
  6.9,
  11.9,
], [12.2, 11.9]];
const W = 18, H = 24, OX = 1.5, OY = 1.5;
const inside = (x: number, y: number) => {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if (
      (yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi
    ) c = !c;
  }
  return c;
};
const dist = (x: number, y: number) => {
  let d = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, ay] = poly[j], [bx, by] = poly[i];
    const dx = bx - ax, dy = by - ay;
    const t = Math.max(
      0,
      Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)),
    );
    d = Math.min(d, Math.hypot(x - ax - t * dx, y - ay - t * dy));
  }
  return d;
};
const sprite = new Uint8Array(W * H * 4);
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    let white = 0, dark = 0;
    for (let sy = 0; sy < 4; sy++) {
      for (let sx = 0; sx < 4; sx++) {
        const px = x + (sx + 0.5) / 4 - OX, py = y + (sy + 0.5) / 4 - OY;
        const inn = inside(px, py), d = dist(px, py);
        if (inn && d > 1.1) white++;
        else if (inn || d <= 0.9) dark++;
      }
    }
    const a = (white + dark) / 16;
    const v = a ? Math.round(255 * white / (white + dark)) : 0;
    const v2 = Math.round(v * 0.94 + 18 * (1 - v / 255));
    sprite.set(
      [v2, v2, Math.min(255, v2 + 2), Math.round(a * 255)],
      (y * W + x) * 4,
    );
  }
}
const cursorPng = `${OUT}/cursor.png`;
{
  const enc = new Deno.Command("ffmpeg", {
    args: [
      "-v",
      "error",
      "-y",
      "-f",
      "rawvideo",
      "-pix_fmt",
      "rgba",
      "-video_size",
      `${W}x${H}`,
      "-i",
      "-",
      "-frames:v",
      "1",
      cursorPng,
    ],
    stdin: "piped",
  }).spawn();
  const w = enc.stdin.getWriter();
  await w.write(sprite);
  await w.close();
  await enc.status;
}

const results: Record<string, unknown> = {};
for (const theme of ["day", "night"]) {
  for (const step of Object.keys(STATE)) {
    const name = `loop-${theme}-${step}`;
    const r = report[name];
    const src = `${media}/v-${name}.mkv`;
    if (!r || !Number.isFinite(r.from)) {
      console.log(name, "missing");
      continue;
    }
    const start: number = Number.isFinite(r.start)
      ? r.start
      : r.spawned / 1000 + 0.25;
    const [cx, cy, cw, ch] = r.crop as number[];
    const [bl, bt, br, bb] = r.box as number[];
    const bw = br - bl, bh = bb - bt;
    const ss = r.from / 1000 - start;
    const dur = Math.floor((r.to - r.from) / 1000 * 30) / 30;
    // The cursor, its times from the cut's start.
    const moves = Deno.readTextFileSync(`${media}/v-${name}-cursor.txt`)
      .split(/\r?\n/).filter(Boolean).map((l) => l.split(" ")).map((
        [t, x, y],
      ) => [
        Number(t) / 1000 - start - ss,
        Number(x) - cx - OX,
        Number(y) - cy - OY,
      ]);
    let x0 = moves[0]?.[1] ?? -50, y0 = moves[0]?.[2] ?? -50;
    for (const [t, x, y] of moves) if (t <= 0) [x0, y0] = [x, y];
    const cmds = moves.filter(([t]) => t > 0).map(([t, x, y]) =>
      `${t.toFixed(3)} overlay@c x ${Math.round(x)}, overlay@c y ${
        Math.round(y)
      };`
    );
    Deno.writeTextFileSync(`${OUT}/${name}.cmd`, cmds.join("\n") + "\n");
    const pad = [cx - bl, cy - bt, br - (cx + cw), bb - (cy + ch)];
    const master = `${OUT}/${name}.mkv`;
    run([
      "-ss",
      ss.toFixed(3),
      "-i",
      src,
      "-loop",
      "1",
      "-framerate",
      "30",
      "-i",
      cursorPng,
      "-filter_complex",
      `[0]fps=30,setpts=PTS-STARTPTS,sendcmd=f=${name}.cmd[v];` +
      `[1]format=rgba,fade=t=in:st=0:d=${FADE}:alpha=1,fade=t=out:st=${
        (dur - FADE - 1 / 30).toFixed(3)
      }:d=${FADE}:alpha=1[c];` +
      `[v][c]overlay@c=x=${Math.round(x0)}:y=${
        Math.round(y0)
      }:shortest=1:format=auto,` +
      `pad=${bw}:${bh}:${pad[0]}:${pad[1]},fillborders=left=${pad[0]}:top=${
        pad[1]
      }:right=${pad[2]}:bottom=${pad[3]}:mode=smear,format=rgb24`,
      "-t",
      dur.toFixed(3),
      "-r",
      "30",
      "-c:v",
      "libx264rgb",
      "-preset",
      "ultrafast",
      "-crf",
      "0",
      master,
    ], OUT);
    const base = `${OUT}/${theme}-${step}`;
    const mp4 = (extra: string[]) =>
      run([
        "-i",
        master,
        "-vf",
        "format=yuv420p",
        "-c:v",
        "libx264",
        "-preset",
        "veryslow",
        "-tune",
        "animation",
        "-profile:v",
        "high",
        ...extra,
        "-movflags",
        "+faststart",
        "-an",
        `${base}.mp4`,
      ]);
    mp4(["-crf", "19"]);
    let mp4Mode = "crf 19";
    if (size(`${base}.mp4`) > MAX) {
      const kbps = Math.floor(MAX * 8 * 0.94 / dur / 1000);
      mp4(["-crf", "19", "-maxrate", `${kbps}k`, "-bufsize", `${kbps * 2}k`]);
      mp4Mode = `crf 19, maxrate ${kbps}k`;
    }
    const webm = (crf: number) => {
      for (const pass of [1, 2]) {
        run([
          "-i",
          master,
          "-vf",
          "format=yuv420p",
          "-c:v",
          "libvpx-vp9",
          "-b:v",
          "0",
          "-crf",
          String(crf),
          "-deadline",
          "good",
          "-cpu-used",
          pass === 1 ? "4" : "1",
          "-row-mt",
          "1",
          "-pass",
          String(pass),
          "-passlogfile",
          `${base}-vp9`,
          "-an",
          ...(pass === 1 ? ["-f", "null", "-"] : [`${base}.webm`]),
        ], OUT);
      }
    };
    let crf = 29;
    webm(crf);
    while (size(`${base}.webm`) > MAX && crf < 45) webm(crf += 4);
    for (const e of [".log", "-0.log"]) {
      try {
        Deno.removeSync(`${base}-vp9${e}`);
      } catch { /* none */ }
    }
    run([
      "-i",
      master,
      "-frames:v",
      "1",
      "-c:v",
      "libwebp",
      "-quality",
      "82",
      `${base}.webp`,
    ]);
    // Seam and alignment, on the master (lossless) and on the web file.
    const a = rgb(master, "first", bw, bh), z = rgb(master, "last", bw, bh);
    const wa = rgb(`${base}.mp4`, "first", bw, bh),
      wz = rgb(`${base}.mp4`, "last", bw, bh);
    const first = `${OUT}/check/${theme}-${step}-first.png`;
    run(["-i", master, "-frames:v", "1", first]);
    // A still grabbed from the screen by docs-video wins (the space card).
    const grabbed = `${media}/m-${theme}-${STATE[step]}-grab.png`;
    const still = (() => {
      try {
        Deno.statSync(grabbed);
        return grabbed;
      } catch {
        return `${stills}/m-${theme}-${STATE[step]}.png`;
      }
    })();
    const ref = `${media}/${name}-ref.png`;
    const cmp: Record<string, unknown> = {};
    for (const [k, f] of [["still", still], ["ref", ref]]) {
      try {
        Deno.statSync(f);
      } catch {
        continue;
      }
      const b = new Deno.Command("ffmpeg", {
        args: [
          "-v",
          "error",
          "-i",
          f,
          "-vf",
          `scale=${bw}:${bh}`,
          "-f",
          "rawvideo",
          "-pix_fmt",
          "rgb24",
          "-",
        ],
        stdout: "piped",
      }).outputSync().stdout;
      cmp[k] = { ssim: ssim(first, f, bw, bh), meanDiff: meanDiff(a, b) };
    }
    if (cmp.still) {
      run([
        "-i",
        first,
        "-i",
        still,
        "-filter_complex",
        `[1]scale=${bw}:${bh}[s];[0][s]hstack,scale=1440:-2`,
        "-frames:v",
        "1",
        `${OUT}/check/${theme}-${step}.png`,
      ]);
    }
    results[`${theme}-${step}`] = {
      seconds: dur,
      size: [bw, bh],
      cut: [+ss.toFixed(3), dur],
      seam: { master: meanDiff(a, z), mp4: meanDiff(wa, wz) },
      ...cmp,
      bytes: {
        mp4: size(`${base}.mp4`),
        webm: size(`${base}.webm`),
        webp: size(`${base}.webp`),
      },
      mp4: mp4Mode,
      webmCrf: crf,
    };
    console.log(name, JSON.stringify(results[`${theme}-${step}`]));
  }
}
Deno.mkdirSync(`${OUT}/stills`, { recursive: true });
for (const e of Deno.readDirSync(media)) {
  const g = /^(m-.+)-grab.png$/.exec(e.name);
  if (g) Deno.copyFileSync(`${media}/${e.name}`, `${OUT}/stills/${g[1]}.png`);
}
Deno.writeTextFileSync(`${OUT}/loops.json`, JSON.stringify(results, null, 1));
