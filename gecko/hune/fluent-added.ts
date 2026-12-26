// SPDX-License-Identifier: MPL-2.0
//
// Menu lines a language pack of the engine does not have, so they showed in
// English (#441): Mozilla's Hindi pack lacks the newer ones of the tab, page,
// bookmarks and toolbar menus. hune/locales.ts appends each to its Fluent file
// when the file has no message of that id: a pack that gains it wins.

const label = (value: string) => `\n    .label = ${value}`;

/** A label that depends on a count: the line for 1, then for more. */
const counted = (variable: string, one: string, other: string) =>
  label(
    `\n        { $${variable} ->\n            [1] ${one}\n           *[other] ${other}\n        }`,
  );

const tooltip = (name: string, tip: string) =>
  `\n    .aria-label = ${name}\n    .tooltiptext = ${tip}`;

/** Language, then Fluent file (below the language), then message id. */
export const ADDED: Record<
  string,
  Record<string, Record<string, string>>
> = {
  // Arabic (#441): the tab menu messages its pack lacks and Windows can use.
  // Not reviewed by an Arabic speaker.
  "ar": {
    "browser/tabContextMenu.ftl": {
      "tab-context-add-tab-to-group-new-group": label("مجموعة جديدة"),
      "tab-context-add-tab-to-group-closed-groups": label("المجموعات المغلقة"),
      "tab-context-open-in-container": label("افتح في حاوٍ"),
      "tab-context-move-tabs3": label(
        `
        { $tabCount ->
            [1] انقل إلى
            [two] انقل اللسانين إلى
            [few] انقل { $tabCount } ألسنة إلى
            [many] انقل { $tabCount } لسانًا إلى
           *[other] انقل { $tabCount } لسان إلى
        }`,
      ),
    },
    "browser/tabbrowser.ftl": {
      "tab-context-add-tab-to-group": label(
        `
        { $tabCount ->
            [1] أضف إلى مجموعة
            [two] أضف اللسانين إلى مجموعة
            [few] أضف { $tabCount } ألسنة إلى مجموعة
            [many] أضف { $tabCount } لسانًا إلى مجموعة
           *[other] أضف { $tabCount } لسان إلى مجموعة
        }`,
      ),
      "tab-context-add-split-view-to-group": label("أضف الألسنة إلى مجموعة"),
      "tab-context-separate-split-view-alt": label("افصل الألسنة"),
    },
  },
  "hi-IN": {
    "browser/tabContextMenu.ftl": {
      "tab-context-new-tab-open": label("दाईं ओर नया टैब"),
      "tab-context-new-tab-open-vertical": label("नीचे नया टैब"),
      "tab-context-new-group": label("नया समूह"),
      "tab-context-add-tab-to-group-new-group": label("नया समूह"),
      "tab-context-add-tab-to-group-closed-groups": label("बंद समूह"),
      "reload-tab2": label("फिर लोड करें"),
      "duplicate-tab2": label("प्रतिलिपि बनाएँ"),
      "duplicate-tabs2": label("प्रतिलिपि बनाएँ"),
      "close-tabs-to-the-start": label("बाईं ओर के टैब बंद करें"),
      "close-tabs-to-the-start-vertical": label("ऊपर के टैब बंद करें"),
      "close-tabs-to-the-end-vertical": label("नीचे के टैब बंद करें"),
      "tab-context-unload-n-tabs": counted(
        "tabCount",
        "टैब अनलोड करें",
        "{ $tabCount } टैब अनलोड करें",
      ),
      "tab-context-unload-tabs": label("अनलोड करें"),
      "tab-context-pin-tab2": label("पिन करें"),
      "tab-context-unpin-tab2": label("पिन हटाएँ"),
      "tab-context-bookmark-tab2": label("बुकमार्क करें"),
      "tab-context-open-in-new-container-tab2": label(
        "नए कंटेनर टैब में खोलें",
      ),
      "tab-context-open-in-container": label("कंटेनर में खोलें"),
      "tab-context-close-multiple-tabs": label("एक से ज़्यादा टैब बंद करें"),
      "tab-context-close-duplicate-tabs": label("डुप्लीकेट टैब बंद करें"),
      "tab-context-reopen-closed-tabs": counted(
        "tabCount",
        "बंद टैब फिर खोलें",
        "बंद टैब फिर खोलें",
      ),
      "tab-context-close-n-tabs": counted(
        "tabCount",
        "टैब बंद करें",
        "{ $tabCount } टैब बंद करें",
      ),
      "tab-context-move-tabs3": counted(
        "tabCount",
        "यहाँ ले जाएँ",
        "{ $tabCount } टैब यहाँ ले जाएँ",
      ),
      "tab-context-move-split-view": label("स्प्लिट व्यू यहाँ ले जाएँ"),
    },
    "browser/tabbrowser.ftl": {
      "tab-context-unnamed-group": label("बिना नाम का समूह"),
      "tab-context-move-tab-to-new-group": counted(
        "tabCount",
        "टैब को नए समूह में जोड़ें",
        "टैब को नए समूह में जोड़ें",
      ),
      "tab-context-add-tab-to-group": counted(
        "tabCount",
        "समूह में जोड़ें",
        "{ $tabCount } टैब समूह में जोड़ें",
      ),
      "tab-context-move-tab-to-group": counted(
        "tabCount",
        "टैब को समूह में जोड़ें",
        "टैब को समूह में जोड़ें",
      ),
      "tab-context-move-split-view-to-new-group": counted(
        "splitViewCount",
        "स्प्लिट व्यू को नए समूह में जोड़ें",
        "स्प्लिट व्यू को नए समूह में जोड़ें",
      ),
      "tab-context-move-split-view-to-group": counted(
        "splitViewCount",
        "स्प्लिट व्यू को समूह में जोड़ें",
        "स्प्लिट व्यू को समूह में जोड़ें",
      ),
      "tab-context-add-split-view-to-group": label("टैब समूह में जोड़ें"),
      "tab-context-move-tab-to-group-saved-groups": label("बंद समूह"),
      "tab-context-reopen-tab-group": label("टैब समूह फिर खोलें"),
      "tab-context-ungroup-tab": counted(
        "groupCount",
        "समूह से हटाएँ",
        "समूहों से हटाएँ",
      ),
      "tab-context-add-split-view": label("स्प्लिट व्यू जोड़ें"),
      "tab-context-open-in-split-view": label("स्प्लिट व्यू में खोलें"),
      "tab-context-separate-split-view": label("स्प्लिट व्यू अलग करें"),
      "tab-context-separate-split-view-alt": label("टैब अलग करें"),
      "tab-context-reverse-split-view": label("टैब का क्रम उलटें"),
      "split-view-menuitem-separate-tabs": label("टैब अलग करें"),
      "split-view-menuitem-reverse-tabs": label("टैब का क्रम उलटें"),
      "split-view-menuitem-close-both-tabs": label("दोनों टैब बंद करें"),
    },
    "browser/browserContext.ftl": {
      "main-context-menu-bookmark-page-2": tooltip(
        "पृष्ठ को बुकमार्क करें…",
        "पृष्ठ को बुकमार्क करें",
      ),
      "main-context-menu-bookmark-page-with-shortcut-2": tooltip(
        "पृष्ठ को बुकमार्क करें…",
        "पृष्ठ को बुकमार्क करें ({ $shortcut })",
      ),
      "main-context-menu-edit-bookmark-2": tooltip(
        "बुकमार्क संपादित करें…",
        "बुकमार्क संपादित करें",
      ),
      "main-context-menu-edit-bookmark-with-shortcut-2": tooltip(
        "बुकमार्क संपादित करें…",
        "बुकमार्क संपादित करें ({ $shortcut })",
      ),
      "main-context-menu-open-link-split-view": label(
        "लिंक स्प्लिट व्यू में खोलें",
      ),
      "main-context-menu-bookmark-link-2": label("लिंक को बुकमार्क करें…"),
      "main-context-menu-preview-link": label("लिंक का पूर्वावलोकन करें"),
      "main-context-menu-copy-clean-link": label("साफ़ लिंक कॉपी करें"),
      "main-context-menu-media-watch-pip": label(
        "पिक्चर-इन-पिक्चर में देखें",
      ),
      "main-context-menu-image-view-new-tab": label("चित्र नए टैब में खोलें"),
      "main-context-menu-video-view-new-tab": label("वीडियो नए टैब में खोलें"),
      "main-context-menu-image-copy-link": label("चित्र का लिंक कॉपी करें"),
      "main-context-menu-image-set-image-as-background": label(
        "चित्र को डेस्कटॉप की पृष्ठभूमि बनाएँ…",
      ),
      "main-context-menu-image-copy-text": label("चित्र से पाठ कॉपी करें"),
      "main-context-menu-video-take-snapshot": label("स्नैपशॉट लें…"),
      "main-context-menu-use-saved-password": label(
        "सहेजा गया पासवर्ड इस्तेमाल करें",
      ),
      "main-context-menu-suggest-strong-password": label(
        "मज़बूत पासवर्ड सुझाएँ…",
      ),
      "main-context-menu-manage-passwords": label("पासवर्ड प्रबंधित करें"),
      "main-context-menu-add-engine": label("खोज इंजन जोड़ें"),
      "main-context-menu-frame-add-bookmark": label(
        "फ़्रेम को बुकमार्क करें…",
      ),
      "main-context-menu-print-selection-2": label("चुना हुआ हिस्सा छापें…"),
      "main-context-menu-inspect-a11y-properties2": label("सुलभता गुण जाँचें"),
      "main-context-menu-open-link-in-container-tab": label(
        "लिंक को नए { $containerName } टैब में खोलें",
      ),
      "main-context-menu-reveal-password": label("पासवर्ड दिखाएँ"),
      "main-context-menu-pdfjs-copy-page2": label("पृष्ठ कॉपी करें"),
      "main-context-menu-pdfjs-cut-page2": label("पृष्ठ काटें"),
      "main-context-menu-pdfjs-delete-page2": label("पृष्ठ हटाएँ"),
      "main-context-menu-pdfjs-save-page2": label("पृष्ठ सहेजें"),
    },
    "browser/places.ftl": {
      "places-open-in-container-tab": label("नए कंटेनर टैब में खोलें"),
      "places-open-in-private-window": label("नई निजी विंडो में खोलें"),
      "places-add-separator": label("विभाजक जोड़ें"),
      "places-forget-domain-data": label("इस साइट को भूल जाएँ…"),
      "places-edit-folder2": label("फ़ोल्डर संपादित करें…"),
      "places-delete-folder": counted(
        "count",
        "फ़ोल्डर हटाएँ",
        "फ़ोल्डर हटाएँ",
      ),
      "places-delete-bookmark": counted(
        "count",
        "बुकमार्क हटाएँ",
        "बुकमार्क हटाएँ",
      ),
      "places-create-bookmark": counted(
        "count",
        "पृष्ठ को बुकमार्क करें…",
        "पृष्ठों को बुकमार्क करें…",
      ),
      "places-untag-bookmark": label("टैग हटाएँ"),
    },
    "browser/toolbarContextMenu.ftl": {
      "toolbar-context-menu-reopen-closed-tabs": counted(
        "tabCount",
        "बंद टैब फिर खोलें",
        "बंद टैब फिर खोलें",
      ),
      "toolbar-context-turn-on-vertical-tabs": label("खड़े टैब चालू करें"),
      "toolbar-context-turn-off-vertical-tabs": label("खड़े टैब बंद करें"),
      "toolbar-context-customize-sidebar": label("साइडबार अनुकूलित करें"),
      "toolbar-context-menu-auto-hide-downloads-button-2": label(
        "खाली होने पर बटन छिपाएँ",
      ),
      "toolbar-context-menu-always-open-downloads-panel": label(
        "डाउनलोड शुरू होने पर पैनल दिखाएँ",
      ),
      "toolbar-context-menu-always-show-extensions-button": label(
        "टूलबार में हमेशा दिखाएँ",
      ),
      "toolbar-context-menu-view-customize-toolbar-2": label(
        "टूलबार अनुकूलित करें…",
      ),
      "toolbar-context-menu-pin-to-toolbar": label("टूलबार में पिन करें"),
    },
  },
};
