/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// A finished download says so (UX 09-3): "report.pdf downloaded - Open" in
// Hune's message place (hune-theme/toast.ts), but only when Firefox's
// downloads panel is not open. While it runs, the arrow of the top bar and
// the panel show the progress, as before; the 16 px check at the end is easy
// to miss with the pointer on the page and the panel closed. Firefox's
// download list is only listened to, nothing about how it behaves changes.

import { noraComponent, NoraComponentBase } from "#features-chrome/utils/base";
import { onCleanup } from "solid-js";
import { announces, fileName, firstFinish } from "./done.ts";
import { tr } from "../hune-theme/locale.ts";
import { showToast } from "../hune-theme/toast.ts";

interface Download {
  succeeded: boolean;
  target: { path?: string };
  source: { isPrivate?: boolean };
  launch(): Promise<void>;
}
interface DownloadList {
  addView(v: object): Promise<void>;
  removeView(v: object): Promise<void>;
}

@noraComponent(import.meta.hot)
export default class HuneDownloads extends NoraComponentBase {
  init(): void {
    const win = globalThis as unknown as Window;
    const doc = document;
    const { Downloads } = ChromeUtils.importESModule(
      "resource://gre/modules/Downloads.sys.mjs",
    ) as {
      Downloads: {
        getList(kind: unknown): Promise<DownloadList>;
        ALL: unknown;
      };
    };
    const { PrivateBrowsingUtils } = ChromeUtils.importESModule(
      "resource://gre/modules/PrivateBrowsingUtils.sys.mjs",
    ) as { PrivateBrowsingUtils: { isWindowPrivate(w: Window): boolean } };

    // Every download seen finished, so an end is announced once and a later
    // change of an old download (its size, "file exists") says nothing.
    const known = new WeakSet<object>();
    const mine = () =>
      Services.wm.getMostRecentWindow("navigator:browser") === win;
    const panelOpen = () =>
      ["open", "showing"].includes(
        (doc.getElementById("downloadsPanel") as { state?: string } | null)
          ?.state ?? "",
      );
    const done = (d: Download) => {
      if (!firstFinish(known, d, d.succeeded)) return;
      const path = d.target.path ?? "";
      if (
        !announces(
          { succeeded: true, path, isPrivate: !!d.source.isPrivate },
          {
            panelOpen: panelOpen(),
            active: mine(),
            privateWindow: PrivateBrowsingUtils.isWindowPrivate(win),
          },
        )
      ) return;
      showToast(doc, {
        message: tr("{name} downloaded").replace("{name}", fileName(path)),
        action: {
          label: tr("Open"),
          run: () => {
            d.launch().catch((e) => console.error("[HuneDownloads] open", e));
          },
        },
      });
    };

    let list: DownloadList | null = null;
    const view = {
      // The list tells of the downloads it already holds when the view is
      // added: the finished ones are known, never announced.
      onDownloadAdded: (d: Download) => {
        if (d.succeeded) known.add(d);
      },
      onDownloadChanged: done,
    };
    Downloads.getList(Downloads.ALL).then((l) => {
      list = l;
      return l.addView(view);
    }).catch((e) => console.error("[HuneDownloads] list", e));

    onCleanup(() => {
      list?.removeView(view).catch(() => {});
    });
  }
}
