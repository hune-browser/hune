// SPDX-License-Identifier: MPL-2.0
//
// Hand-made Chromium session files ("SNSS", `Sessions/Session_<time>`) for
// the tests of the importer (import_test.ts) and the QA check
// import-chromium-tabs (qa-import-structure.ts). Written from Chromium's
// public source (components/sessions/core, base/pickle.cc, base/token.cc),
// with made-up addresses; never copied from a real profile.

const CMD = {
  setTabWindow: 0,
  setTabIndexInWindow: 2,
  navigationPrunedFromBack: 5,
  updateTabNavigation: 6,
  setSelectedNavigationIndex: 7,
  setWindowType: 9,
  navigationPrunedFromFront: 11,
  setPinnedState: 12,
  tabClosed: 16,
  windowClosed: 17,
  navigationPruned: 24,
  setTabGroup: 25,
  setTabGroupMetadata2: 27,
  marker: 255,
};

/** A base::Pickle: a 4-byte payload size, then fields aligned on 4 bytes. */
class Pickle {
  #parts: number[] = [];
  #pad() {
    while (this.#parts.length % 4) this.#parts.push(0);
  }
  int(v: number) {
    const b = new Uint8Array(4);
    new DataView(b.buffer).setInt32(0, v, true);
    this.#parts.push(...b);
    return this;
  }
  u64(v: bigint) {
    const b = new Uint8Array(8);
    new DataView(b.buffer).setBigUint64(0, v, true);
    this.#parts.push(...b);
    return this;
  }
  bool(v: boolean) {
    return this.int(v ? 1 : 0);
  }
  string(s: string) {
    const b = new TextEncoder().encode(s);
    this.int(b.length);
    this.#parts.push(...b);
    this.#pad();
    return this;
  }
  string16(s: string) {
    this.int(s.length);
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      this.#parts.push(c & 0xff, c >> 8);
    }
    this.#pad();
    return this;
  }
  bytes(): Uint8Array {
    const out = new Uint8Array(4 + this.#parts.length);
    new DataView(out.buffer).setUint32(0, this.#parts.length, true);
    out.set(this.#parts, 4);
    return out;
  }
}

/** A plain struct payload, laid out as on 64-bit Windows, macOS and Linux. */
function struct(size: number, fill: (v: DataView) => void): Uint8Array {
  const b = new Uint8Array(size);
  fill(new DataView(b.buffer));
  return b;
}

export class Snss {
  #commands: Uint8Array[] = [];
  /**
   * `vivaldi`: the command ids of Vivaldi's published source
   * (session_service_commands.cc): its own data at 21 and 22, Chromium's
   * from 21 on two higher.
   */
  constructor(readonly version = 3, readonly vivaldi = false) {}

  command(id: number, body: Uint8Array) {
    const late = id >= 21 && id !== CMD.marker;
    return this.raw(this.vivaldi && late ? id + 2 : id, body);
  }
  raw(id: number, body: Uint8Array) {
    const c = new Uint8Array(3 + body.length);
    new DataView(c.buffer).setUint16(0, 1 + body.length, true);
    c[2] = id;
    c.set(body, 3);
    this.#commands.push(c);
    return this;
  }
  #pair(id: number, a: number, b: number) {
    return this.command(
      id,
      struct(8, (v) => {
        v.setInt32(0, a, true);
        v.setInt32(4, b, true);
      }),
    );
  }
  tabWindow(window: number, tab: number) {
    return this.#pair(CMD.setTabWindow, window, tab);
  }
  tabIndex(tab: number, index: number) {
    return this.#pair(CMD.setTabIndexInWindow, tab, index);
  }
  windowType(window: number, type = 0) {
    return this.#pair(CMD.setWindowType, window, type);
  }
  selected(tab: number, index: number) {
    return this.#pair(CMD.setSelectedNavigationIndex, tab, index);
  }
  /** The history cut from `index` on (a navigation after going back). */
  prunedFromBack(tab: number, index: number) {
    return this.#pair(CMD.navigationPrunedFromBack, tab, index);
  }
  /** The oldest `count` entries dropped (a history past 50 entries). */
  prunedFromFront(tab: number, count: number) {
    return this.#pair(CMD.navigationPrunedFromFront, tab, count);
  }
  /** `count` entries removed from `index`. */
  pruned(tab: number, index: number, count: number) {
    return this.command(
      CMD.navigationPruned,
      struct(12, (v) => {
        v.setInt32(0, tab, true);
        v.setInt32(4, index, true);
        v.setInt32(8, count, true);
      }),
    );
  }
  nav(tab: number, index: number, url: string, title = "") {
    // RestoreUpdateTabNavigationCommand: the tab id, then the entry's
    // index, virtual URL, title, page state and transition type.
    return this.command(
      CMD.updateTabNavigation,
      new Pickle().int(tab).int(index).string(url).string16(title).string("")
        .int(0)
        .bytes(),
    );
  }
  pinned(tab: number, on = true) {
    return this.command(
      CMD.setPinnedState,
      struct(8, (v) => {
        v.setInt32(0, tab, true);
        v.setUint8(4, on ? 1 : 0);
      }),
    );
  }
  tabClosed(tab: number) {
    return this.command(
      CMD.tabClosed,
      struct(16, (v) => v.setInt32(0, tab, true)),
    );
  }
  windowClosed(window: number) {
    return this.command(
      CMD.windowClosed,
      struct(16, (v) => v.setInt32(0, window, true)),
    );
  }
  group(tab: number, group: [bigint, bigint] | null) {
    return this.command(
      CMD.setTabGroup,
      struct(32, (v) => {
        v.setInt32(0, tab, true);
        if (group) {
          v.setBigUint64(8, group[0], true);
          v.setBigUint64(16, group[1], true);
          v.setUint8(24, 1);
        }
      }),
    );
  }
  groupMeta(
    group: [bigint, bigint],
    title: string,
    color = 0,
    collapsed = true,
  ) {
    return this.command(
      CMD.setTabGroupMetadata2,
      new Pickle().u64(group[0]).u64(group[1]).string16(title).int(color)
        .bool(collapsed).bool(false).bytes(),
    );
  }
  /** Vivaldi's data on a tab: its workspace, its stack, a web panel. */
  vivaldiTab(tab: number, data: unknown) {
    return this.raw(
      21,
      new Pickle().int(tab).string(JSON.stringify(data)).bytes(),
    );
  }
  vivaldiWindow(window: number, data: unknown) {
    return this.raw(
      22,
      new Pickle().int(window).string(JSON.stringify(data)).bytes(),
    );
  }
  marker() {
    return this.command(CMD.marker, new Uint8Array());
  }
  /** One open tab: its window, place, address (and pinned state). */
  tab(window: number, tab: number, index: number, url: string, title = "") {
    return this.tabWindow(window, tab).tabIndex(tab, index).nav(
      tab,
      0,
      url,
      title,
    )
      .selected(tab, 0);
  }
  bytes(): Uint8Array {
    const size = 8 + this.#commands.reduce((n, c) => n + c.length, 0);
    const out = new Uint8Array(size);
    const v = new DataView(out.buffer);
    v.setInt32(0, 0x53534e53, true);
    v.setInt32(4, this.version, true);
    let at = 8;
    for (const c of this.#commands) {
      out.set(c, at);
      at += c.length;
    }
    return out;
  }
}

export const GROUP: [bigint, bigint] = [
  0x1234_5678_9abc_def0n,
  0x0fed_cba9_8765_4321n,
];
export const OTHER_GROUP: [bigint, bigint] = [0x1111n, 0x2222n];

/**
 * CA-01's session: two normal windows still open, six tabs open in them
 * (one pinned, two in a collapsed group named "QA Work", one gone back in
 * its history), a tab and a window closed, and a pop-up window. Commands
 * come out of the visual order, as a session that changed does.
 */
export function chromiumSession(host = "qa-chromium.example"): Uint8Array {
  const u = (path: string) => `https://${path}.${host}/`;
  return new Snss()
    .windowType(1).windowType(2).windowType(3).windowType(4, 1)
    // Window 1: the pinned tab first, then two tabs, given in reverse.
    .tab(1, 13, 2, u("third"), "Third")
    .tab(1, 12, 1, u("second"), "Second")
    .tab(1, 11, 0, u("pinned"), "Pinned").pinned(11)
    // A tab opened then closed.
    .tab(1, 14, 3, u("closed-tab"), "Closed tab").tabClosed(14)
    // Window 2: a tab gone back in its history, then a group of two.
    .tab(2, 21, 0, u("back"), "Back")
    .nav(21, 1, u("forward"), "Forward").selected(21, 0)
    .tab(2, 22, 1, u("group-a"), "Group A").group(22, GROUP)
    .tab(2, 23, 2, u("group-b"), "Group B").group(23, GROUP)
    .groupMeta(GROUP, "QA Work", 1, true)
    // A window closed with its tab, and a pop-up.
    .tab(3, 31, 0, u("closed-window"), "Closed window").windowClosed(3)
    .tab(4, 41, 0, u("popup"), "Pop-up")
    .marker()
    .bytes();
}

/** Vivaldi's Preferences for vivaldiSession: `ids` workspaces, in order. */
export function vivaldiPreferences(names = ["QA Desk", "QA Home"]) {
  return {
    vivaldi: {
      workspaces: {
        list: names.map((name, i) => ({ id: 1700000000001 + i, name })),
      },
    },
  };
}

/**
 * A Vivaldi session with the workspaces of vivaldiPreferences: a tab in
 * none, a pinned tab and a named stack in the first, two tabs of a stack
 * without a name in the second, a stack named the old way (on the window),
 * and a web panel.
 */
export function vivaldiSession(host = "qa-chromium.example"): Uint8Array {
  const u = (path: string) => `https://${path}.${host}/`;
  const [desk, home] = [1700000000001, 1700000000002];
  const stack = { group: "s1", fixedGroupTitle: "QA Stack" };
  return new Snss(3, true)
    .windowType(1)
    .vivaldiWindow(1, { groupTitles: { s3: "QA Old" } })
    .tab(1, 11, 0, u("loose"), "Loose").vivaldiTab(11, {})
    .tab(1, 12, 1, u("pinned"), "Pinned").pinned(12)
    .vivaldiTab(12, { workspaceId: desk })
    .tab(1, 13, 2, u("stack-a"), "Stack A")
    .vivaldiTab(13, { workspaceId: desk, ...stack })
    .tab(1, 14, 3, u("stack-b"), "Stack B")
    .vivaldiTab(14, { workspaceId: desk, ...stack })
    // Moved to another workspace: the last data counts.
    .tab(1, 15, 4, u("moved"), "Moved").vivaldiTab(15, { workspaceId: desk })
    .vivaldiTab(15, { workspaceId: home, group: "s2" })
    .tab(1, 16, 5, u("unnamed"), "Unnamed")
    .vivaldiTab(16, { workspaceId: home, group: "s2" })
    .tab(1, 17, 6, u("old-stack"), "Old stack")
    .vivaldiTab(17, { workspaceId: home, group: "s3" })
    .tab(1, 18, 7, u("panel"), "Panel")
    .vivaldiTab(18, { panelId: "WEBPANEL_1" })
    // Chromium's own late commands, at Vivaldi's ids.
    .nav(12, 1, u("cut"), "Cut").selected(12, 1).pruned(12, 1, 1)
    .marker()
    .bytes();
}

/** What the "Spaces and pinned tabs" row brings from vivaldiSession, in order. */
export function vivaldiSpacesTabs(host = "qa-chromium.example") {
  const tab = (path: string, title: string, space: string, folder = "") => ({
    url: `https://${path}.${host}/`,
    title,
    space,
    pinned: path === "pinned",
    folder,
  });
  return [
    tab("loose", "Loose", ""),
    tab("pinned", "Pinned", "QA Desk"),
    tab("stack-a", "Stack A", "QA Desk", "QA Stack"),
    tab("stack-b", "Stack B", "QA Desk", "QA Stack"),
    tab("moved", "Moved", "QA Home"),
    tab("unnamed", "Unnamed", "QA Home"),
    tab("old-stack", "Old stack", "QA Home", "QA Old"),
  ];
}

/** CA-01's expected tabs, in order. */
export function chromiumSessionTabs(host = "qa-chromium.example") {
  const u = (path: string) => `https://${path}.${host}/`;
  return [
    { url: u("pinned"), title: "Pinned", pinned: true, folder: "" },
    { url: u("second"), title: "Second", pinned: false, folder: "" },
    { url: u("third"), title: "Third", pinned: false, folder: "" },
    { url: u("back"), title: "Back", pinned: false, folder: "" },
    { url: u("group-a"), title: "Group A", pinned: false, folder: "QA Work" },
    { url: u("group-b"), title: "Group B", pinned: false, folder: "QA Work" },
  ];
}
