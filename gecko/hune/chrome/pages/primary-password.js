// SPDX-License-Identifier: MPL-2.0
//
// The primary password, asked for by three pages (Settings > Passwords,
// hune://passwords, the welcome tour): is there one, and the dialog that
// sets, changes or removes it. Gecko does the encryption; what is typed is
// never kept nor logged. Style: primary-password.css.

"use strict";

(() => {
  const t = globalThis.HuneI18n?.t ?? ((s) => s);
  const core = ChromeUtils.importESModule(
    "resource://hune-modules/HuneSettingsCore.mjs",
  );
  const make = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  };
  const button = (label, className) => {
    const b = make("button", className, label);
    b.type = "button";
    return b;
  };
  const token = () =>
    Cc["@mozilla.org/security/internalkeytoken;1"].createInstance(Ci.nsIPKCS11Token);

  /** Sets, changes or removes the primary password; `done` runs once it is. */
  function ask(mode, done) {
    const { ProfileKekPassword } = ChromeUtils.importESModule(
      "resource://gre/modules/ProfileKekPassword.sys.mjs",
    );
    const nssErrors = Cc["@mozilla.org/nss_errors_service;1"]
      .getService(Ci.nsINSSErrorsService);
    // SEC_ERROR_BAD_PASSWORD
    const badPassword = nssErrors.getXPCOMFromNSSError(
      Ci.nsINSSErrorsService.NSS_SEC_ERROR_BASE + 15,
    );

    const dialog = make("dialog", "set-dialog");
    const form = make("form");
    const title = make(
      "h2",
      "",
      mode === "set"
        ? t("Set a primary password")
        : mode === "change"
        ? t("Change the primary password")
        : t("Remove the primary password"),
    );
    title.id = "set-dialog-title";
    dialog.setAttribute("aria-labelledby", title.id);
    const note = make(
      "p",
      "",
      mode === "remove"
        ? t("Your saved passwords stay, without this protection.")
        : t("Hune asks for it before it fills or shows a password: once when it runs, and again after the computer was left alone. If you forget it, the saved passwords are lost: nobody can recover it."),
    );
    form.append(title, note);
    const field = (label) => {
      const box = make("label", "", label);
      const input = make("input", "field");
      input.type = "password";
      input.autocomplete = "off";
      box.append(input);
      form.append(box);
      return input;
    };
    const old = mode === "set" ? null : field(t("Current password"));
    const next = mode === "remove" ? null : field(t("New password"));
    const again = mode === "remove" ? null : field(t("New password, again"));
    const error = make("p", "error");
    error.setAttribute("role", "alert");
    const foot = make("div", "foot");
    const cancel = button(t("Cancel"), "btn quiet");
    cancel.addEventListener("click", () => dialog.close());
    const ok = mode === "remove"
      ? button(t("Remove"), "btn danger")
      : button(t("Save"), "btn primary");
    ok.type = "submit";
    foot.append(cancel, ok);
    form.append(error, foot);
    dialog.append(form);

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      error.textContent = "";
      if (next && !next.value) return next.focus();
      if (next && next.value !== again.value) {
        error.textContent = t("The two passwords are not the same.");
        return again.focus();
      }
      ok.disabled = true;
      const result = await core.changePrimaryPassword(
        {
          token: token(),
          kek: ProfileKekPassword,
          isWrong: core.wrongPrimaryPassword({ badPassword, abort: Cr.NS_ERROR_ABORT }),
        },
        old?.value ?? "",
        next?.value ?? "",
      );
      ok.disabled = false;
      if (result === "ok") {
        dialog.close();
        done();
        return;
      }
      error.textContent = result === "wrong"
        ? t("This is not the current password.")
        : t("That did not work. Try again.");
      old?.focus();
      old?.select();
    });
    // Whatever closes it, no password stays in the page.
    dialog.addEventListener("close", () => {
      for (const input of dialog.querySelectorAll("input")) input.value = "";
      dialog.remove();
    });
    document.body.append(dialog);
    dialog.showModal();
  }

  globalThis.HunePrimaryPassword = { isSet: () => token().hasPassword, ask };
})();
