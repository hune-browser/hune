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
import { announces, fileName } from "./done.ts";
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

    const announced = new WeakSet<object>();
    const seen = {
      has: (d: unknown) => announced.has(d as object),
    } as ReadonlySet<unknown>;
    const mine = () =>
      Services.wm.getMostRecentWindow("navigator:browser") === win;
    const done = (d: Download) => {
      if (
        !announces(
          {
            succeeded: d.succeeded,
            path: d.target.path ?? "",
            isPrivate: !!d.source.isPrivate,
          },
          d,
          {
            announced: seen,
            panelOpen: ["open", "showing"].includes(
              (doc.getElementById("downloadsPanel") as
                | { state?: string }
                | null)
                ?.state ?? "",
            ),
            active: mine(),
            privateWindow: PrivateBrowsingUtils.isWindowPrivate(win),
          },
        )
      ) return;
      announced.add(d);
      showToast(doc, {
        message: tr("{name} downloaded").replace(
          "{name}",
          fileName(d.target.path ?? ""),
        ),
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
