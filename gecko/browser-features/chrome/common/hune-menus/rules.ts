/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/** The menu item ids in the pref, keeping only well-formed ones. */
export function hiddenIds(pref: string): string[] {
  const ids = pref.split(",").map((s) => s.trim()).filter((s) =>
    /^[A-Za-z][\w-]*$/.test(s)
  );
  return [...new Set(ids)];
}

/** The style sheet that hides those items, or "" when there are none. */
export function hidingRules(ids: string[]): string {
  if (!ids.length) return "";
  return `${
    ids.map((id) => `#${id}`).join(",\n")
  } {\n  display: none !important;\n}\n`;
}

/**
 * A key for a menu item whose access key is not in its label (Firefox
 * then shows it as "Label (M)"): the first letter of the label that no
 * other item of the menu uses, or "" for none.
 */
export function fixAccessKey(
  label: string,
  key: string,
  taken: Set<string>,
): string {
  if (!key || !label || label.toLowerCase().includes(key.toLowerCase())) {
    return key;
  }
  const words = label.split(/\s+/).map((w) => w.charAt(0));
  const candidates = [...words, ...label];
  for (const c of candidates) {
    const low = c.toLowerCase();
    if (/\p{L}|\d/u.test(c) && !taken.has(low)) return c;
  }
  return "";
}

/** What the page's menu was opened on. */
export interface MenuTarget {
  onLink?: boolean;
  onImage?: boolean;
  onVideo?: boolean;
  onAudio?: boolean;
  onTextInput?: boolean;
  isContentSelected?: boolean;
}

/**
 * Translate page shows on the page itself, as a link, an image or a field
 * has menus long enough already (a selection has "Translate selection").
 */
export function showTranslatePage(
  target: MenuTarget | undefined,
  commandHidden: boolean,
  commandDisabled: boolean,
): boolean {
  if (commandHidden || commandDisabled) return false;
  return !(target?.onLink || target?.onImage || target?.onVideo ||
    target?.onAudio || target?.onTextInput || target?.isContentSelected);
}
