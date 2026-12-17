// SPDX-License-Identifier: MPL-2.0
// @ts-nocheck: plain JavaScript for Gecko
//
// What's new in this very build: written by `deno task release` from the
// release's notes file (docs/releases.md), read by pages/whatsnew.js when
// no signed notes were saved by the updater.

export const RELEASE_NOTES = {
  "version": "1.0.2",
  "date": "2026-12-17",
  "notes": {
    "en": [
      "A Report a problem page",
      "Import lists your default browser and the ones you used most recently first, so the browser you really use is at the top",
      "Compact mode and the rest of your saved layout are on the window from its first frame",
      "Import from Arc (experimental)"
    ],
    "fr": [
      "Une page Signaler un problème",
      "L'import liste d'abord votre navigateur par défaut et les plus récents, pour que celui que vous utilisez vraiment soit en haut",
      "Le mode compact et le reste de votre disposition enregistrée sont sur la fenêtre dès sa première image",
      "Import depuis Arc (expérimental)"
    ]
  },
  "changes": {
    "links": {
      "release": "https://github.com/hune-browser/hune/releases/tag/v1.0.2",
      "compare": "https://github.com/hune-browser/hune/compare/v1.0.1...v1.0.2"
    },
    "lines": {
      "en": [
        {
          "type": "added",
          "text": "A Report a problem page. Open it from the menu, describe what went wrong, add a screenshot if you like, and send it: no GitHub account is needed and nothing leaves your computer until you press Send. The report becomes a public issue a few minutes later.",
          "issue": 186
        },
        {
          "type": "added",
          "text": "Import from Arc (experimental). Hune reads Arc's history, spaces, pinned tabs, Favorites and folders from its install on this computer; a folder inside a folder is moved into its top-level folder, and Arc's passwords come through a CSV export. Check the result before you remove Arc.",
          "issue": 170
        },
        {
          "type": "added",
          "text": "An Interface size setting in Settings, under Appearance. Choose Like Windows, the default, or a fixed 100, 125, 150, 175 or 200 %, applied at once. A fixed size does not follow Windows and also scales pages; Default zoom stays separate. Before, Hune only followed the Windows scale.",
          "issue": 228
        },
        {
          "type": "added",
          "text": "Never sleep for a tab or a folder. Tick it in the tab or folder menu to keep that tab awake; a small dot marks it.",
          "issue": 224
        },
        {
          "type": "changed",
          "text": "Import lists your default browser and the ones you used most recently first, so the browser you really use is at the top.",
          "issue": 170
        },
        {
          "type": "changed",
          "text": "From Chromium browsers Hune imports bookmarks and history. Passwords only come through the CSV export your browser can write, and cookies cannot be imported, so you sign in to your sites again.",
          "issue": 170
        },
        {
          "type": "changed",
          "text": "Fill on a split pane now leaves the split. The tabs stay open, next to each other in the same space, as plain tabs, and the one you filled takes the whole window. Before, Fill kept the split and hid the other panes, so the other one was out of reach.",
          "issue": 208
        },
        {
          "type": "fixed",
          "text": "Compact mode and the rest of your saved layout are on the window from its first frame. Before, Hune opened with the default layout for a moment after a restart, then switched.",
          "issue": 213
        },
        {
          "type": "fixed",
          "text": "Ctrl+K reaches the browser's own search when the command palette is off. Before, it did nothing in full screen and was swallowed in a normal window.",
          "issue": 214
        },
        {
          "type": "fixed",
          "text": "A split view's tabs line up with the other tabs in the sidebar. Before, their icons sat 10 pixels to the right, and were clipped in the icons-only sidebar.",
          "issue": 215
        },
        {
          "type": "fixed",
          "text": "A click meant to select a tab no longer closes it. The close button now shows after a short rest on the row; before, it appeared as soon as the pointer arrived and could take the click.",
          "issue": 177
        },
        {
          "type": "fixed",
          "text": "Hune's tab sleeping follows the delay and the exceptions set in Settings, and pinned tabs never sleep. Before, tabs could sleep at another moment than Settings said. The browser's own low-memory unloading still uses a fixed 30 minutes.",
          "issue": 179
        },
        {
          "type": "fixed",
          "text": "A tab inside a folder can be closed again. Before, it could not be closed.",
          "issue": 218
        },
        {
          "type": "fixed",
          "text": "Picking a tab from another space in tab search switches to that space. Before, Hune stayed in the space you were in.",
          "issue": 220
        },
        {
          "type": "fixed",
          "text": "In full screen, a split view shows the selected pane alone, filling the window. Before, both panes and their tools stayed on screen.",
          "issue": 208
        },
        {
          "type": "fixed",
          "text": "The zoom button in the address bar compares pages with your default zoom. Before, with a default of 200 %, every page showed 200 %.",
          "issue": 227
        }
      ],
      "fr": [
        {
          "type": "added",
          "text": "Une page Signaler un problème. Ouvrez-la depuis le menu, décrivez ce qui ne va pas, ajoutez une capture si vous voulez, puis envoyez : aucun compte GitHub n'est nécessaire et rien ne quitte votre ordinateur avant que vous appuyiez sur Envoyer. Le signalement devient une issue publique quelques minutes plus tard.",
          "issue": 186
        },
        {
          "type": "added",
          "text": "Import depuis Arc (expérimental). Hune lit l'historique, les espaces, les onglets épinglés, les Favoris et les dossiers d'Arc depuis son installation sur cet ordinateur ; un dossier dans un dossier est placé dans son dossier de premier niveau, et les mots de passe d'Arc passent par un export CSV. Vérifiez le résultat avant de supprimer Arc.",
          "issue": 170
        },
        {
          "type": "added",
          "text": "Un réglage Taille de l'interface dans Réglages, section Apparence. Choisissez Comme Windows, par défaut, ou une taille fixe de 100, 125, 150, 175 ou 200 %, appliquée aussitôt. Une taille fixe ne suit pas Windows et agrandit aussi les pages ; le Zoom par défaut reste séparé. Avant, Hune suivait seulement l'échelle de Windows.",
          "issue": 228
        },
        {
          "type": "added",
          "text": "Ne jamais endormir un onglet ou un dossier. Cochez-le dans le menu de l'onglet ou du dossier pour le garder éveillé ; un petit point le signale.",
          "issue": 224
        },
        {
          "type": "changed",
          "text": "L'import liste d'abord votre navigateur par défaut et les plus récents, pour que celui que vous utilisez vraiment soit en haut.",
          "issue": 170
        },
        {
          "type": "changed",
          "text": "Depuis les navigateurs Chromium, Hune importe les signets et l'historique. Les mots de passe passent seulement par l'export CSV que votre navigateur sait écrire, et les cookies ne s'importent pas : vous vous reconnectez à vos sites.",
          "issue": 170
        },
        {
          "type": "changed",
          "text": "Remplir un volet d'une vue scindée quitte maintenant la vue. Les onglets restent ouverts, côte à côte dans le même espace, comme des onglets ordinaires, et celui que vous avez rempli prend toute la fenêtre. Avant, Remplir gardait la vue et masquait les autres volets, donc l'autre était hors d'atteinte.",
          "issue": 208
        },
        {
          "type": "fixed",
          "text": "Le mode compact et le reste de votre disposition enregistrée sont sur la fenêtre dès sa première image. Avant, Hune s'ouvrait un instant avec la disposition par défaut après un redémarrage, puis basculait.",
          "issue": 213
        },
        {
          "type": "fixed",
          "text": "Ctrl+K atteint la recherche du navigateur quand la palette de commandes est désactivée. Avant, il ne faisait rien en plein écran et était avalé dans une fenêtre normale.",
          "issue": 214
        },
        {
          "type": "fixed",
          "text": "Les onglets d'une vue scindée s'alignent sur les autres onglets de la barre latérale. Avant, leurs icônes étaient décalées de 10 pixels vers la droite, et coupées dans la barre latérale en icônes.",
          "issue": 215
        },
        {
          "type": "fixed",
          "text": "Un clic pour sélectionner un onglet ne le ferme plus. La croix apparaît maintenant après un court temps de pause sur la ligne ; avant, elle apparaissait dès que le pointeur arrivait et pouvait prendre le clic.",
          "issue": 177
        },
        {
          "type": "fixed",
          "text": "La mise en veille des onglets de Hune suit le délai et les exceptions des Réglages, et les onglets épinglés ne s'endorment jamais. Avant, des onglets pouvaient s'endormir à un autre moment que celui des Réglages. Le déchargement du navigateur en cas de manque de mémoire garde toujours 30 minutes.",
          "issue": 179
        },
        {
          "type": "fixed",
          "text": "Un onglet placé dans un dossier peut de nouveau être fermé. Avant, il ne pouvait pas l'être.",
          "issue": 218
        },
        {
          "type": "fixed",
          "text": "Choisir un onglet d'un autre espace dans la recherche d'onglets bascule vers cet espace. Avant, Hune restait dans l'espace où vous étiez.",
          "issue": 220
        },
        {
          "type": "fixed",
          "text": "En plein écran, une vue scindée affiche seul le volet sélectionné, qui remplit la fenêtre. Avant, les deux volets et leurs outils restaient affichés.",
          "issue": 208
        },
        {
          "type": "fixed",
          "text": "Le bouton de zoom de la barre d'adresse compare les pages à votre zoom par défaut. Avant, avec un défaut de 200 %, chaque page affichait 200 %.",
          "issue": 227
        }
      ]
    }
  }
};
