// SPDX-License-Identifier: MPL-2.0
// @ts-nocheck: plain JavaScript for Gecko; tested by hune/signin_notes_test.ts
//
// The sign-in notes ("this site, this space") and the sites the user does
// not want offered (hune-spaces/signin-ui.ts, UX page 14) go with what the
// user clears. Watched here, for the whole application, not from a window:
// "Clear cookies, site data and history when Hune closes" runs once every
// window is gone, and at the next start after a crash.
//
// It also knows which tab a sign-in form was sent from: the password manager
// tells the windows the site only, which a private window may show too.

export const NOTES_PREF = "hune.spaces.signinNotes";
export const IGNORED_PREF = "hune.spaces.signinIgnored";
const OFFER_PREF = "hune.spaces.signinOffer";

const HISTORY = "browser:purge-session-history";
const HISTORY_OF_SITE = "browser:purge-session-history-for-domain";
const SITE_DATA = "extension:purge-localStorage";

/** The notes without this site. */
export function dropSite(notes, site) {
  return notes.filter((n) => n?.site !== site);
}

/** The notes taken before `fromMs` (history cleared from then on). */
export function dropSince(notes, fromMs) {
  return notes.filter((n) => n?.at < fromMs);
}

function read(pref) {
  try {
    const list = JSON.parse(Services.prefs.getStringPref(pref, "[]"));
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

/** Keeps `list`; an empty one leaves nothing in the profile. */
function keep(pref, list) {
  if (!list.length) Services.prefs.clearUserPref(pref);
  else if (list.length !== read(pref).length) {
    Services.prefs.setStringPref(pref, JSON.stringify(list));
  }
}

function siteOf(host) {
  try {
    return Services.eTLD.getBaseDomainFromHost(host);
  } catch {
    return host; // no base domain (an address): the host itself
  }
}

export const HuneSigninNotes = {
  /** While "passwordmgr-form-submission-detected" goes out: the <browser> the form was sent from. */
  sender: null,

  /** On the first window, before Firefox's own start-up clearing. */
  startup() {
    for (const t of [HISTORY, HISTORY_OF_SITE, SITE_DATA]) {
      Services.obs.addObserver(this, t);
    }
    Services.prefs.addObserver(OFFER_PREF, this);
  },

  /** Once Hune has started: keeps `sender`, from the page's own message. */
  watchSender() {
    const { LoginManagerParent } = ChromeUtils.importESModule(
      "resource://gre/modules/LoginManagerParent.sys.mjs",
    );
    const receive = LoginManagerParent.prototype.receiveMessage;
    LoginManagerParent.prototype.receiveMessage = function (msg) {
      if (msg.name !== "PasswordManager:onFormSubmit") {
        return receive.call(this, msg);
      }
      HuneSigninNotes.sender = this.browsingContext?.top?.embedderElement ?? null;
      try {
        return receive.call(this, msg);
      } finally {
        HuneSigninNotes.sender = null;
      }
    };
  },

  /**
   * All history: both lists. History since a time (in microseconds): the
   * notes taken since; the ignored sites have no date. One site's history:
   * the site, in both. Site data and cookies, all or one site's: the notes.
   * The offer turned off: the notes.
   */
  observe(_subject, topic, data) {
    try {
      if (topic === "nsPref:changed") {
        if (!Services.prefs.getBoolPref(OFFER_PREF, true)) keep(NOTES_PREF, []);
        return;
      }
      const since = topic === HISTORY ? Number(data) : 0;
      if (since > 0) {
        keep(NOTES_PREF, dropSince(read(NOTES_PREF), since / 1000));
        return;
      }
      const site = topic !== HISTORY && data ? siteOf(data) : "";
      keep(NOTES_PREF, site ? dropSite(read(NOTES_PREF), site) : []);
      if (topic === SITE_DATA) return;
      keep(IGNORED_PREF, site ? read(IGNORED_PREF).filter((s) => s !== site) : []);
    } catch (e) {
      console.error("[HuneSpaces] clear sign-in notes", e);
    }
  },
};
