// SPDX-License-Identifier: MPL-2.0
//
// The icon groups of a Windows executable (RC19, Thomas's RC18 test, shot
// 86: a private window's taskbar button showed the runtime's purple mask).
// Gecko sets a private window's icon from hune.exe's icon group 5
// (IDI_PBMODE, PRIVATE_BROWSING_ICON_INDEX in BrowserContentHandler.sys.mjs);
// rcedit only replaces the first group. package.ts puts Hune's private
// icon (hune/branding/icons/private/private.ico) in group 5 with Windows'
// own resource calls; QA reads the groups back from the packaged exe.

/** One image of an .ico file or of an icon group. */
export interface IconImage {
  w: number;
  h: number;
  colors: number;
  planes: number;
  bpp: number;
  data: Uint8Array;
}

/** Gecko's private window icon: the group's resource id in hune.exe. */
export const PRIVATE_ICON_GROUP = 5;

const RT_ICON = 3;
const RT_GROUP_ICON = 14;

/** The images of an .ico file. */
export function parseIco(bytes: Uint8Array): IconImage[] {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (v.getUint16(0, true) !== 0 || v.getUint16(2, true) !== 1) {
    throw new Error("not an .ico file");
  }
  const n = v.getUint16(4, true);
  const out: IconImage[] = [];
  for (let i = 0; i < n; i++) {
    const o = 6 + i * 16;
    const size = v.getUint32(o + 8, true);
    const at = v.getUint32(o + 12, true);
    out.push({
      w: bytes[o] || 256,
      h: bytes[o + 1] || 256,
      colors: bytes[o + 2],
      planes: v.getUint16(o + 4, true),
      bpp: v.getUint16(o + 6, true),
      data: bytes.slice(at, at + size),
    });
  }
  return out;
}

/** A GRPICONDIR resource naming `images` by the RT_ICON ids `ids`. */
export function groupIconDir(images: IconImage[], ids: number[]): Uint8Array {
  const out = new Uint8Array(6 + images.length * 14);
  const v = new DataView(out.buffer);
  v.setUint16(2, 1, true);
  v.setUint16(4, images.length, true);
  images.forEach((im, i) => {
    const o = 6 + i * 14;
    out[o] = im.w >= 256 ? 0 : im.w;
    out[o + 1] = im.h >= 256 ? 0 : im.h;
    out[o + 2] = im.colors;
    v.setUint16(o + 4, im.planes, true);
    v.setUint16(o + 6, im.bpp, true);
    v.setUint32(o + 8, im.data.length, true);
    v.setUint16(o + 12, ids[i], true);
  });
  return out;
}

/** An icon group of an executable: its language and its images by id. */
export interface IconGroup {
  lang: number;
  images: (IconImage & { id: number })[];
}

/** The icon groups of a PE file, by resource id. */
export function readIconGroups(pe: Uint8Array): Map<number, IconGroup> {
  const v = new DataView(pe.buffer, pe.byteOffset, pe.byteLength);
  const head = v.getUint32(0x3c, true);
  const sections = v.getUint16(head + 6, true);
  const optSize = v.getUint16(head + 20, true);
  const opt = head + 24;
  const dirs = opt + (v.getUint16(opt, true) === 0x20b ? 112 : 96);
  const rsrc = v.getUint32(dirs + 2 * 8, true);
  const secs: { va: number; size: number; raw: number }[] = [];
  for (let i = 0; i < sections; i++) {
    const s = opt + optSize + i * 40;
    secs.push({
      va: v.getUint32(s + 12, true),
      size: Math.max(v.getUint32(s + 8, true), v.getUint32(s + 16, true)),
      raw: v.getUint32(s + 20, true),
    });
  }
  const at = (rva: number) => {
    const s = secs.find((s) => rva >= s.va && rva < s.va + s.size);
    if (!s) throw new Error(`no section holds ${rva}`);
    return rva - s.va + s.raw;
  };
  const base = at(rsrc);
  const entries = (o: number) => {
    const n = v.getUint16(o + 12, true) + v.getUint16(o + 14, true);
    return Array.from({ length: n }, (_, i) => {
      const e = o + 16 + i * 8;
      const data = v.getUint32(e + 4, true);
      return { id: v.getUint32(e, true), at: base + (data & 0x7fffffff) };
    });
  };
  const leaf = (o: number) => {
    const [l] = entries(o);
    const rva = v.getUint32(l.at, true);
    return {
      lang: l.id,
      data: pe.slice(at(rva), at(rva) + v.getUint32(l.at + 4, true)),
    };
  };
  const icons = new Map<number, Uint8Array>();
  const groups = new Map<number, { lang: number; data: Uint8Array }>();
  for (const t of entries(base)) {
    if (t.id === RT_ICON) {
      for (const e of entries(t.at)) icons.set(e.id, leaf(e.at).data);
    }
    if (t.id === RT_GROUP_ICON) {
      for (const e of entries(t.at)) groups.set(e.id, leaf(e.at));
    }
  }
  const out = new Map<number, IconGroup>();
  for (const [id, g] of groups) {
    const gv = new DataView(g.data.buffer, g.data.byteOffset);
    const images = Array.from({ length: gv.getUint16(4, true) }, (_, i) => {
      const o = 6 + i * 14;
      const icon = gv.getUint16(o + 12, true);
      return {
        id: icon,
        w: g.data[o] || 256,
        h: g.data[o + 1] || 256,
        colors: g.data[o + 2],
        planes: gv.getUint16(o + 4, true),
        bpp: gv.getUint16(o + 6, true),
        data: icons.get(icon) ?? new Uint8Array(),
      };
    });
    out.set(id, { lang: g.lang, images });
  }
  return out;
}

/** Whether a group holds exactly the images of an .ico file. */
export function sameImages(group: IconImage[], ico: IconImage[]): boolean {
  if (group.length !== ico.length) return false;
  return ico.every((im) =>
    group.some((g) =>
      g.w === im.w && g.h === im.h && g.data.length === im.data.length &&
      g.data.every((b, i) => b === im.data[i])
    )
  );
}

/**
 * Replaces the icon group `groupId` of `exe` with the images of `icoPath`,
 * reusing the group's RT_ICON ids (new ones past the file's highest when
 * the .ico holds more) and removing the ids it no longer needs. Windows
 * only (kernel32's resource update, as rcedit does).
 */
export function replaceIconGroup(
  exe: string,
  groupId: number,
  icoPath: string,
): void {
  const groups = readIconGroups(Deno.readFileSync(exe));
  const old = groups.get(groupId);
  if (!old) throw new Error(`${exe} has no icon group ${groupId}`);
  const ico = parseIco(Deno.readFileSync(icoPath));
  let next = Math.max(
    ...[...groups.values()].flatMap((g) => g.images.map((i) => i.id)),
  );
  const ids = ico.map((_, i) => old.images[i]?.id ?? ++next);
  const k32 = Deno.dlopen("kernel32.dll", {
    BeginUpdateResourceW: { parameters: ["buffer", "i32"], result: "pointer" },
    UpdateResourceW: {
      parameters: ["pointer", "pointer", "pointer", "u16", "buffer", "u32"],
      result: "i32",
    },
    EndUpdateResourceW: { parameters: ["pointer", "i32"], result: "i32" },
  });
  try {
    const wide = (s: string) => {
      const b = new Uint16Array(s.length + 1);
      for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
      return new Uint8Array(b.buffer);
    };
    const id = (n: number) => Deno.UnsafePointer.create(BigInt(n));
    const h = k32.symbols.BeginUpdateResourceW(wide(exe), 0);
    if (!h) throw new Error(`BeginUpdateResource failed on ${exe}`);
    const put = (type: number, name: number, data: Uint8Array | null) => {
      if (
        !k32.symbols.UpdateResourceW(
          h,
          id(type),
          id(name),
          old.lang,
          data,
          data?.length ?? 0,
        )
      ) throw new Error(`UpdateResource ${type}/${name} failed`);
    };
    ico.forEach((im, i) => put(RT_ICON, ids[i], im.data));
    for (const im of old.images.slice(ico.length)) put(RT_ICON, im.id, null);
    put(RT_GROUP_ICON, groupId, groupIconDir(ico, ids));
    if (!k32.symbols.EndUpdateResourceW(h, 0)) {
      throw new Error(`EndUpdateResource failed on ${exe}`);
    }
  } finally {
    k32.close();
  }
}
