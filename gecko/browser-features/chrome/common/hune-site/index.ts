/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// The site panel (the shield in the address field) is about safety only:
// the connection, tracking protection and, in Hune's section under the
// site's name, the permissions the site holds, each with a button to take
// it back. Zoom, reader view and translation are in the main menu
// (hune-theme/appmenu.ts). Reader view itself is drawn in Hune's colours
// (hune/chrome/theme/reader.css).

import { noraComponent, NoraComponentBase } from "#features-chrome/utils/base";
import { onCleanup } from "solid-js";
import { tr, trCount } from "../hune-theme/locale.ts";
import { openInSpace, signedInElsewhere } from "../hune-spaces/api.ts";
import {
  BLOCKER_HEADER_ID,
  CONNECTION_LABEL_ID,
  connectionLabelId,
  connectionState,
  INSECURE_DESCRIPTION_ID,
  INSECURE_HEADER_ID,
  insecureHeaderId,
  type Permission,
  permissionRows,
  plainHttp,
  READER_SHEET,
  SECTION_ID,
  trackerCount,
  TRUST_PANEL_ID,
} from "./types.ts";

const XHTML = "http://www.w3.org/1999/xhtml";
const SHEET_SERVICE = "@mozilla.org/content/style-sheet-service;1";

interface SiteWindow {
  gBrowser: {
    currentURI?: { scheme: string };
    selectedBrowser: XULElement;
    contentPrincipal: unknown;
  };
  SitePermissions: {
    getAllForBrowser(browser: unknown): Permission[];
    getPermissionLabel(id: string): string | null;
    getCurrentStateLabel(
      state: number,
      id: string,
      scope: number,
    ): string | null;
    removeFromPrincipal(principal: unknown, id: string, browser: unknown): void;
    SCOPE_POLICY: number;
  };
}

function h<K extends keyof HTMLElementTagNameMap>(
  doc: Document,
  tag: K,
  cls?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const e = doc.createElementNS(XHTML, tag) as HTMLElementTagNameMap[K];
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function applyReaderSheet(): void {
  try {
    const sss = Cc[SHEET_SERVICE].getService(Ci.nsIStyleSheetService);
    const uri = Services.io.newURI(READER_SHEET);
    if (!sss.sheetRegistered(uri, sss.USER_SHEET)) {
      sss.loadAndRegisterSheet(uri, sss.USER_SHEET);
    }
  } catch (e) {
    console.error("[HuneSite] reader sheet", e);
  }
}

@noraComponent(import.meta.hot)
export default class HuneSite extends NoraComponentBase {
  init(): void {
    const win = globalThis as unknown as SiteWindow & Window;
    const doc = document;
    applyReaderSheet();

    const section = h(doc, "div");
    section.id = SECTION_ID;
    const permsTitle = h(doc, "p", "hune-site-title", tr("Permissions"));
    const perms = h(doc, "ul", "hune-site-perms");
    // UX 14-4: where else this site is signed in, when this tab's cookies
    // are not (hune-spaces/signin.ts), with a way to open it there.
    const signin = h(doc, "div", "hune-site-signin");
    signin.id = "hune-site-signin";
    section.append(permsTitle, perms, signin);

    const browser = () => win.gBrowser.selectedBrowser;
    const sp = () => win.SitePermissions;

    const draw = () => {
      perms.replaceChildren();
      let list: Permission[] = [];
      try {
        list = sp().getAllForBrowser(browser());
      } catch (e) {
        console.error("[HuneSite] permissions", e);
      }
      const byId = new Map(list.map((p) => [p.id, p]));
      const rows = permissionRows(
        list,
        (id) => sp().getPermissionLabel(id),
        sp().SCOPE_POLICY,
      );
      for (const row of rows) {
        const p = byId.get(row.id) as Permission;
        const li = h(doc, "li");
        const name = h(doc, "span", "hune-site-perm", row.label);
        const state = h(
          doc,
          "span",
          "hune-site-state",
          sp().getCurrentStateLabel(p.state, p.id, p.scope) ?? "",
        );
        const remove = h(doc, "button", "hune-site-remove");
        remove.hidden = !row.removable;
        remove.title = tr("Remove");
        remove.setAttribute("aria-label", `${tr("Remove")}: ${row.label}`);
        remove.addEventListener("click", () => {
          try {
            sp().removeFromPrincipal(
              win.gBrowser.contentPrincipal,
              row.id,
              browser(),
            );
          } catch (e) {
            console.error("[HuneSite] remove permission", e);
          }
          draw();
        });
        li.append(name, state, remove);
        perms.append(li);
      }
      permsTitle.hidden = rows.length === 0;
      perms.hidden = rows.length === 0;
      signin.replaceChildren();
      let found: ReturnType<typeof signedInElsewhere> = null;
      const tab = (win.gBrowser as unknown as {
        selectedTab: Parameters<typeof signedInElsewhere>[1];
      }).selectedTab;
      try {
        found = signedInElsewhere(window, tab);
      } catch (e) {
        console.error("[HuneSite] sign-in", e);
      }
      signin.hidden = !found;
      if (found) {
        const where = found;
        const url = tab.linkedBrowser.currentURI.spec;
        const text = h(doc, "span", "hune-site-signin-text");
        text.append(
          h(
            doc,
            "span",
            "hune-site-perm",
            tr("Signed in from {space}").replace("{space}", where.name),
          ),
          h(doc, "span", "hune-site-state", tr("Not in this space")),
        );
        const open = h(
          doc,
          "button",
          "hune-site-signin-open",
          tr("Open in {space}").replace("{space}", where.name),
        );
        open.addEventListener("click", () => {
          (doc.getElementById(TRUST_PANEL_ID) as
            | (Element & { hidePopup?: () => void })
            | null)?.hidePopup?.();
          openInSpace(window, where.space, url, tab);
        });
        signin.append(
          h(doc, "p", "hune-site-title", tr("Sign-in")),
          text,
          open,
        );
      }
      section.hidden = rows.length === 0 && !found;
    };

    // Over http the panel never says "secure", even for a local address
    // (types.ts, connectionLabelId). Firefox sets the label and the state
    // before the panel opens and again when the security state changes: fix
    // them at both moments.
    const fixConnection = () => {
      const scheme = win.gBrowser.currentURI?.scheme ?? "";
      const l10n = (doc as unknown as {
        l10n: { setAttributes(el: Element, id: string): void };
      }).l10n;
      const popup = doc.getElementById(TRUST_PANEL_ID);
      const state = popup?.getAttribute("connection") ?? "";
      let nextState = state;
      if (scheme === "http") {
        const label = doc.getElementById(CONNECTION_LABEL_ID);
        const id = label?.getAttribute("data-l10n-id") ?? "";
        const next = connectionLabelId(scheme, id);
        if (label && next !== id) l10n.setAttributes(label, next);
        nextState = connectionState(scheme, state);
        if (popup && nextState !== state) {
          popup.setAttribute("connection", nextState);
        }
      }
      // The "not secure" card: calm over plain http, Firefox's alert for a
      // certificate error (types.ts, plainHttp).
      const calm = plainHttp(scheme, nextState);
      const header = doc.querySelector(
        `.trustpanel-header[data-l10n-id="${INSECURE_HEADER_ID}"],` +
          `.trustpanel-header[data-hune-insecure="header"]`,
      );
      const description = doc.querySelector(
        `[data-l10n-id="${INSECURE_DESCRIPTION_ID}"],` +
          `[data-hune-insecure="description"]`,
      );
      if (header) {
        header.setAttribute("data-hune-insecure", "header");
        if (header.getAttribute("data-l10n-id") !== insecureHeaderId(calm)) {
          l10n.setAttributes(header, insecureHeaderId(calm));
        }
      }
      if (description) {
        description.setAttribute("data-hune-insecure", "description");
        (description as HTMLElement).hidden = calm;
      }
    };
    let watched: MutationObserver | null = null;
    const watchConnection = () => {
      const label = doc.getElementById(CONNECTION_LABEL_ID);
      const popup = doc.getElementById(TRUST_PANEL_ID);
      if (watched || !label || !popup) return;
      watched = new MutationObserver(fixConnection);
      watched.observe(label, {
        attributes: true,
        attributeFilter: ["data-l10n-id"],
      });
      watched.observe(popup, {
        attributes: true,
        attributeFilter: ["connection"],
      });
    };

    // RC18 (Thomas, shot 82: the trackers were a sentence, not a number):
    // the number of trackers blocked, big, with its words beside it
    // (topbar.css, "site panel"). Firefox's sentence stays, read for the
    // number and kept for screen readers.
    const count = h(doc, "span", "hune-tracker-count");
    const countLabel = h(doc, "span", "hune-tracker-label");
    count.setAttribute("aria-hidden", "true");
    countLabel.setAttribute("aria-hidden", "true");
    const drawCount = () => {
      const header = doc.getElementById(BLOCKER_HEADER_ID);
      if (!header) return;
      if (count.parentNode !== header.parentNode) {
        header.before(count, countLabel);
      }
      const n = trackerCount(header.getAttribute("data-l10n-args"));
      count.textContent = n.toLocaleString(doc.documentElement.lang || "en");
      countLabel.textContent = trCount(
        n,
        "tracker blocked",
        "trackers blocked",
      );
    };
    let countWatch: MutationObserver | null = null;
    const watchCount = () => {
      const header = doc.getElementById(BLOCKER_HEADER_ID);
      if (countWatch || !header) return;
      countWatch = new MutationObserver(drawCount);
      countWatch.observe(header, {
        attributes: true,
        attributeFilter: ["data-l10n-args"],
      });
    };

    // The panel's body is built the first time it opens: place the section
    // under the row with the site's name then, and redraw it each time.
    const onShowing = (e: Event) => {
      if ((e.target as Element | null)?.id !== TRUST_PANEL_ID) return;
      // RC18: right to left, the panel opened toward the screen's edge and
      // Gecko narrowed it to fit, cutting its content on the left (RC17
      // note); it slides along the edge instead and keeps its width.
      (e.target as Element).setAttribute("flip", "slide");
      fixConnection();
      watchConnection();
      drawCount();
      watchCount();
      const row = doc.getElementById("trustpanel-header-row");
      if (row && section.previousElementSibling !== row) row.after(section);
      try {
        draw();
      } catch (err) {
        console.error("[HuneSite] draw", err);
      }
    };
    const onShown = (e: Event) => {
      if ((e.target as Element | null)?.id !== TRUST_PANEL_ID) return;
      fixConnection();
      watchConnection();
      drawCount();
    };
    doc.addEventListener("popupshowing", onShowing, true);
    doc.addEventListener("popupshown", onShown, true);

    onCleanup(() => {
      doc.removeEventListener("popupshowing", onShowing, true);
      doc.removeEventListener("popupshown", onShown, true);
      watched?.disconnect();
      countWatch?.disconnect();
      count.remove();
      countLabel.remove();
      section.remove();
      // The reader sheet is shared by every window: it stays registered.
    });
  }
}
