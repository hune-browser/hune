/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

export const SECTION_ID = "hune-site-section";
export const READER_SHEET = "chrome://hune/content/reader.css";
/** Firefox's site panel (the shield in the address field). */
export const TRUST_PANEL_ID = "trustpanel-popup";

/** The panel's connection label, set by Firefox (a Fluent id). */
export const CONNECTION_LABEL_ID = "trustpanel-connection-label";
const LABEL_SECURE = "trustpanel-connection-label-secure";
const LABEL_INSECURE = "trustpanel-connection-label-insecure";

/**
 * Firefox calls any "potentially trustworthy" page secure, and so
 * http://127.0.0.1 or http://localhost reads "Connection secure" with a
 * lock. Only https is encrypted: a page loaded over http, local or not,
 * says "Connection not secure". Anything else (https, file, about, errors)
 * keeps Firefox's own label.
 */
export function connectionLabelId(scheme: string, firefoxId: string): string {
  return scheme === "http" && firefoxId === LABEL_SECURE
    ? LABEL_INSECURE
    : firefoxId;
}

/**
 * The panel's `connection` attribute (it picks the lock icon): Firefox says
 * "file" for a local http page, which draws a lock; over http it is
 * "not-secure".
 */
export function connectionState(scheme: string, firefoxState: string): string {
  return scheme === "http" && firefoxState === "file"
    ? "not-secure"
    : firefoxState;
}

/** Firefox's header and description of the panel's "not secure" card (browser.xhtml). */
export const INSECURE_HEADER_ID = "trustpanel-header-enabled-insecure";
export const INSECURE_DESCRIPTION_ID =
  "trustpanel-description-enabled-insecure";

/**
 * Plain http is not a warning (RC2 test, defect E): Firefox's card for it
 * reads "Be careful on this site. Hune noticed something suspicious.", which
 * is for a certificate problem. Over http (the state is "not-secure" once
 * connectionState ran) the card's header says what is true, "Connection not
 * secure" (Firefox's own, translated string), and its description goes.
 * Certificate errors keep the alert.
 */
export function plainHttp(scheme: string, state: string): boolean {
  return scheme === "http" && state === "not-secure";
}

export function insecureHeaderId(calm: boolean): string {
  return calm ? LABEL_INSECURE : INSECURE_HEADER_ID;
}

export interface Permission {
  id: string;
  state: number;
  scope: number;
}

export interface PermissionRow {
  id: string;
  label: string;
  /** False for a permission set by an enterprise policy. */
  removable: boolean;
}

/**
 * The rows of the permissions list: only permissions with a name, by name,
 * each once.
 */
export function permissionRows(
  list: Permission[],
  labelOf: (id: string) => string | null,
  policyScope: number,
): PermissionRow[] {
  const seen = new Set<string>();
  const rows: PermissionRow[] = [];
  for (const p of list) {
    const label = labelOf(p.id);
    if (!label || seen.has(p.id)) continue;
    seen.add(p.id);
    rows.push({ id: p.id, label, removable: p.scope !== policyScope });
  }
  return rows.sort((a, b) => a.label.localeCompare(b.label));
}

/** The header of the trackers' part of the site panel (Firefox's). */
export const BLOCKER_HEADER_ID = "trustpanel-blocker-section-header";

/**
 * The number of trackers blocked, from the arguments Firefox gives the
 * trackers' sentence (data-l10n-args, `{"count": 2}`); 0 when unreadable.
 */
export function trackerCount(args: string | null): number {
  try {
    const n = Number(JSON.parse(args ?? "{}")?.count);
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  } catch (_) {
    return 0;
  }
}
