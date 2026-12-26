/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// A message being written keeps its tab awake (#461): session restore brings
// back what was typed in a form field, not in a rich text field
// (contenteditable). No browser global at load: tested under Deno.

export const DRAFT_ACTOR = "HuneDraft";

/** A page that does not answer is taken for one with a draft. */
const ANSWER_MS = 2000;

interface DraftBrowser {
  browsingContext?: {
    getAllBrowsingContextsInSubtree(): Array<{
      currentWindowGlobal?: {
        getExistingActor(
          name: string,
        ): { sendQuery(name: string): Promise<unknown> } | null;
      } | null;
    }>;
  } | null;
}

export function registerDraftActor(): void {
  try {
    ChromeUtils.registerWindowActor(DRAFT_ACTOR, {
      parent: { esModuleURI: "resource://hune-actors/HuneDraftParent.sys.mjs" },
      child: {
        esModuleURI: "resource://hune-actors/HuneDraftChild.sys.mjs",
        // Nothing is loaded in a page where nobody types.
        events: { input: { capture: true, mozSystemGroup: true } },
      },
      allFrames: true,
      // The last two: the frame a classic editor (TinyMCE, CKEditor 4) makes
      // in the page to write in.
      matches: [
        "http://*/*",
        "https://*/*",
        "file:///*",
        "about:blank",
        "about:srcdoc",
      ],
      safeForUntrustedWebProcess: true,
    });
  } catch (e) {
    // Already registered by another window.
    if ((e as { name?: string }).name !== "NotSupportedError") {
      console.error("[TabAutoUnload] draft actor", e);
    }
  }
}

/**
 * Whether text the user typed is still in a rich text field of the tab, in
 * any of its frames. Only a frame where the user typed is asked.
 */
export async function hasDraft(
  browser: DraftBrowser | undefined,
  answerMs = ANSWER_MS,
): Promise<boolean> {
  const asked =
    (browser?.browsingContext?.getAllBrowsingContextsInSubtree() ?? [])
      .flatMap((frame) =>
        frame.currentWindowGlobal?.getExistingActor(DRAFT_ACTOR) ?? []
      )
      // A frame gone in the meantime has no draft left.
      .map((actor) => actor.sendQuery("HuneDraft:Has").catch(() => false));
  if (!asked.length) return false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<true>((ok) => {
    timer = setTimeout(() => ok(true), answerMs);
  });
  const answer = await Promise.race([
    Promise.all(asked).then((all) => all.includes(true)),
    late,
  ]);
  clearTimeout(timer);
  return answer;
}
