/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// "Forget this site…": asked from the site panel and from the site tools
// panel's ⋯ menu (hune-tools).

import { siteToForget } from "./site.ts";
import { tr } from "../hune-theme/locale.ts";

interface ForgetWindow extends Window {
  gBrowser?: { currentURI?: { spec: string } };
  BrowserCommands?: { reload(): void };
}

/** The site of the current page that "Forget this site" would clear. */
export function currentSiteToForget(win: ForgetWindow): string | null {
  return siteToForget(
    win.gBrowser?.currentURI?.spec ?? "",
    (host) => Services.eTLD.getBaseDomainFromHost(host),
  );
}

/** Asks, then removes everything of the current page's site and reloads. */
export async function forgetCurrentSite(win: ForgetWindow): Promise<void> {
  const site = currentSiteToForget(win);
  if (!site) return;
  const ok = Services.prompt.confirm(
    win as unknown as Parameters<typeof Services.prompt.confirm>[0],
    tr("Forget this site?"),
    tr(
      "Hune removes the history, cookies, sign-ins, storage and permissions of {site}. This cannot be undone.",
    )
      .replace("{site}", site),
  );
  if (!ok) return;
  try {
    const { ForgetAboutSite } = ChromeUtils.importESModule(
      "moz-src:///toolkit/components/forgetaboutsite/ForgetAboutSite.sys.mjs",
    );
    await ForgetAboutSite.removeDataFromBaseDomain(site);
    win.BrowserCommands?.reload();
  } catch (e) {
    console.error("[HunePrivacy] forget", e);
  }
}
