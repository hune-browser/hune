// SPDX-License-Identifier: MPL-2.0
// @ts-nocheck: plain JavaScript for Gecko
//
// What's new in this very build: written by `deno task release` from the
// release's notes file (docs/releases.md), read by pages/whatsnew.js when
// no signed notes were saved by the updater.

export const RELEASE_NOTES = {
  "version": "1.0.3",
  "date": "2026-12-21",
  "notes": {
    "en": [
      "Hune's engine moves to Firefox 162.0.1, which fixes a high-severity security flaw that a web page could trigger",
      "Interface size now says that a fixed size ignores the Windows scale, and Settings warns when that size, with the default zoom, would make…",
      "Tabs fall asleep only after the delay set in Settings",
      "What's new now opens by itself right after Hune updates itself, even on an older profile"
    ],
    "fr": [
      "Le moteur de Hune passe à Firefox 162.0.1, qui corrige une faille de sécurité grave qu'une page web pouvait déclencher",
      "La taille de l'interface précise maintenant qu'une taille fixe ignore l'échelle de Windows, et les Réglages avertissent quand cette…",
      "Les onglets ne s'endorment qu'après le délai réglé dans les Réglages",
      "Les nouveautés s'ouvrent maintenant d'elles-mêmes juste après la mise à jour de Hune, même sur un profil ancien"
    ],
    "de": [
      "Die Engine von Hune wechselt zu Firefox 162.0.1, das eine schwere Sicherheitslücke schließt, die eine Webseite auslösen konnte",
      "Die Größe der Oberfläche sagt jetzt, dass eine feste Größe die Windows-Skalierung ignoriert",
      "Tabs schlafen erst nach der in den Einstellungen festgelegten Zeit ein",
      "Neuigkeiten öffnet sich jetzt von selbst direkt nach dem Update von Hune, auch bei einem älteren Profil"
    ],
    "es": [
      "El motor de Hune pasa a Firefox 162.0.1, que corrige un fallo de seguridad grave que una página web podía provocar",
      "El tamaño de la interfaz ahora indica que un tamaño fijo ignora la escala de Windows, y Ajustes avisa cuando ese tamaño, con el zoom…",
      "Las pestañas solo se duermen tras el plazo fijado en Ajustes",
      "Novedades se abre ahora sola justo después de que Hune se actualice, incluso con un perfil antiguo"
    ],
    "it": [
      "Il motore di Hune passa a Firefox 162.0.1, che corregge una grave falla di sicurezza che una pagina web poteva attivare",
      "La dimensione dell'interfaccia ora indica che una dimensione fissa ignora la scala di Windows, e le Impostazioni avvisano quando, con lo…",
      "Le schede si addormentano solo dopo il ritardo impostato nelle Impostazioni",
      "Novità si apre ora da sola subito dopo l'aggiornamento di Hune, anche con un profilo vecchio"
    ],
    "pt": [
      "O motor do Hune passa para o Firefox 162.0.1, que corrige uma falha de segurança grave que uma página da web podia provocar",
      "O tamanho da interface agora diz que um tamanho fixo ignora a escala do Windows, e as Configurações avisam quando esse tamanho, com o zoom…",
      "As abas só adormecem após o atraso definido nas Configurações",
      "As Novidades agora abrem sozinhas logo após o Hune se atualizar, mesmo em um perfil antigo"
    ],
    "ru": [
      "Движок Hune обновлён до Firefox 162.0.1: исправлена серьёзная уязвимость, которую могла запустить веб-страница",
      "Размер интерфейса теперь поясняет, что фиксированный размер игнорирует масштаб Windows, а настройки предупреждают, если он вместе с…",
      "Вкладки засыпают только после задержки, заданной в настройках",
      "Страница «Что нового» теперь открывается сама сразу после обновления Hune, даже на старом профиле"
    ],
    "ja": [
      "Hune のエンジンを Firefox 162.0.1 に更新しました。Web ページから引き起こされる可能性のある重大なセキュリティ上の問題が修正されています。",
      "インターフェイスのサイズに、固定サイズは Windows の拡大率を無視すると表示するようにしました。既定のズームと合わせて小さすぎたり大きすぎたりする場合は設定で警告します。",
      "タブは設定で決めた時間が過ぎてから休止します。以前は、メモリが足りないときに他のタブが約1分で休止することがありました。メモリのルールとその設定は廃止しました。",
      "Hune が更新された直後に、古いプロファイルでも「新機能」が自動で開きます。1.0.3 からの更新で有効になります。"
    ],
    "ko": [
      "Hune의 엔진이 Firefox 162.0.1로 올라갔습니다",
      "인터페이스 크기는 고정 크기가 Windows 배율을 무시한다고 알려 주며, 기본 확대/축소와 함께 쓰면 인터페이스가 너무 작거나 커질 때 설정이 경고합니다",
      "탭은 설정에서 정한 시간이 지난 뒤에만 잠듭니다",
      "Hune가 업데이트된 직후 오래된 프로필에서도 새로운 기능이 자동으로 열립니다"
    ],
    "zh": [
      "Hune 的引擎更新到 Firefox 162.0.1，修复了网页可能触发的一个严重安全漏洞。",
      "界面大小现在说明固定大小会忽略 Windows 缩放比例；当该大小加上默认缩放会让界面太小或太大时，设置会发出警告。",
      "标签页只会在设置中的延迟之后才休眠。以前内存不足时，其他标签页可能约一分钟后就休眠。内存规则及其设置已移除。",
      "Hune 更新后，即使是较旧的配置文件，“新功能”也会自动打开。从 1.0.3 起的更新开始生效。"
    ],
    "ar": [
      "ينتقل محرك Hune إلى Firefox 162.0.1 الذي يصلح ثغرة أمنية خطيرة كان يمكن لصفحة ويب أن تستغلها",
      "يوضح حجم الواجهة الآن أن الحجم الثابت يتجاهل مقياس Windows، وتحذّر الإعدادات عندما يجعل هذا الحجم مع التكبير الافتراضي الواجهة صغيرة جدًا…",
      "تنام علامات التبويب فقط بعد المهلة المحددة في الإعدادات",
      "تفتح صفحة الجديد الآن تلقائيًا بعد تحديث Hune مباشرة، حتى مع ملف تعريف قديم"
    ],
    "hi": [
      "Hune का इंजन Firefox 162.0.1 पर आ गया है, जो एक गंभीर सुरक्षा खामी ठीक करता है जिसे कोई वेब पेज चालू कर सकता था।",
      "इंटरफ़ेस का आकार अब बताता है कि निश्चित आकार Windows के स्केल को नज़रअंदाज़ करता है, और डिफ़ॉल्ट ज़ूम के साथ वह आकार इंटरफ़ेस को बहुत छोटा…",
      "टैब अब केवल सेटिंग में तय देरी के बाद सोते हैं। पहले मेमोरी कम होने पर दूसरे टैब करीब एक मिनट में सो सकते थे। मेमोरी नियम और उसकी सेटिंग…",
      "Hune के अपडेट होते ही अब «नया क्या है» अपने आप खुलता है, पुराने प्रोफ़ाइल पर भी। यह 1.0.3 से आगे के अपडेट पर लागू होगा।"
    ]
  },
  "changes": {
    "links": {
      "release": "https://github.com/hune-browser/hune/releases/tag/v1.0.3",
      "compare": "https://github.com/hune-browser/hune/compare/v1.0.2...v1.0.3"
    },
    "lines": {
      "en": [
        {
          "type": "security",
          "text": "Hune's engine moves to Firefox 162.0.1, which fixes a high-severity security flaw that a web page could trigger.",
          "issue": 173
        },
        {
          "type": "fixed",
          "text": "Tabs fall asleep only after the delay set in Settings. Before, other tabs could fall asleep after about a minute when memory ran low. The memory rule and its setting are gone.",
          "issue": 259
        },
        {
          "type": "fixed",
          "text": "In the icons-only sidebar, the tab in front shows the same small close mark in its corner as the other tabs, not a big x.",
          "issue": 250
        },
        {
          "type": "fixed",
          "text": "With the sidebar set to icons only, Hune no longer opens with the wide sidebar for a moment before shrinking it to icons at start-up.",
          "issue": 260
        },
        {
          "type": "fixed",
          "text": "In full compact mode, after restarting Hune the address bar no longer starts on top of the Reload button: Back, Forward and Reload stay visible in front of it.",
          "issue": 258
        },
        {
          "type": "fixed",
          "text": "On a new profile, tracking protection no longer shows Standard for the first seconds. Strict applies from the first window, and a Standard you chose yourself is kept.",
          "issue": 188
        },
        {
          "type": "fixed",
          "text": "In the icons-only sidebar, the small Never sleep dot on the selected tab no longer sits on a box of another colour, by day and by night.",
          "issue": 251
        },
        {
          "type": "fixed",
          "text": "Opening Hune with many sleeping tabs is much faster and lighter: sleeping tabs no longer start a process each. In a test with 150 sleeping tabs, start-up took 1.4 s and 0.6 GB instead of 6.7 s and 3.9 GB.",
          "issue": 203
        },
        {
          "type": "changed",
          "text": "Interface size now says that a fixed size ignores the Windows scale, and Settings warns when that size, with the default zoom, would make the interface too small or too big.",
          "issue": 261
        },
        {
          "type": "changed",
          "text": "What's new now opens by itself right after Hune updates itself, even on an older profile. It starts with updates from 1.0.3 on.",
          "issue": 252
        },
        {
          "type": "changed",
          "text": "Each release now carries its notes in every interface language, so What's new and the update notes appear in your language, not in English.",
          "issue": 249
        }
      ],
      "fr": [
        {
          "type": "security",
          "text": "Le moteur de Hune passe à Firefox 162.0.1, qui corrige une faille de sécurité grave qu'une page web pouvait déclencher.",
          "issue": 173
        },
        {
          "type": "fixed",
          "text": "Les onglets ne s'endorment qu'après le délai réglé dans les Réglages. Avant, d'autres onglets pouvaient s'endormir après environ une minute quand la mémoire manquait. La règle de mémoire et son réglage disparaissent.",
          "issue": 259
        },
        {
          "type": "fixed",
          "text": "Dans la barre latérale en icônes seules, l'onglet au premier plan affiche la même petite croix de fermeture dans son coin que les autres onglets, et non un grand x.",
          "issue": 250
        },
        {
          "type": "fixed",
          "text": "Avec la barre latérale en icônes seules, Hune ne s'ouvre plus un instant avec la barre latérale large avant de la réduire en icônes au démarrage.",
          "issue": 260
        },
        {
          "type": "fixed",
          "text": "En mode compact complet, après un redémarrage de Hune, la barre d'adresse ne commence plus par-dessus le bouton Actualiser : Précédent, Suivant et Actualiser restent visibles devant elle.",
          "issue": 258
        },
        {
          "type": "fixed",
          "text": "Sur un nouveau profil, la protection contre le pistage n'affiche plus Standard pendant les premières secondes. Le niveau Strict s'applique dès la première fenêtre, et un niveau Standard choisi par vous est conservé.",
          "issue": 188
        },
        {
          "type": "fixed",
          "text": "Dans la barre latérale en icônes seules, le petit point de Ne jamais endormir sur l'onglet sélectionné n'apparaît plus sur un cadre d'une autre couleur, de jour comme de nuit.",
          "issue": 251
        },
        {
          "type": "fixed",
          "text": "Ouvrir Hune avec beaucoup d'onglets endormis est bien plus rapide et plus léger : les onglets endormis ne lancent plus chacun un processus. Dans un test avec 150 onglets endormis, le démarrage a pris 1,4 s et 0,6 Go au lieu de 6,7 s et 3,9 Go.",
          "issue": 203
        },
        {
          "type": "changed",
          "text": "La taille de l'interface précise maintenant qu'une taille fixe ignore l'échelle de Windows, et les Réglages avertissent quand cette taille, avec le zoom par défaut, rendrait l'interface trop petite ou trop grande.",
          "issue": 261
        },
        {
          "type": "changed",
          "text": "Les nouveautés s'ouvrent maintenant d'elles-mêmes juste après la mise à jour de Hune, même sur un profil ancien. Cela commence avec les mises à jour depuis la 1.0.3.",
          "issue": 252
        },
        {
          "type": "changed",
          "text": "Chaque version embarque maintenant ses notes dans toutes les langues de l'interface : les Nouveautés et les notes de mise à jour s'affichent dans votre langue, et non en anglais.",
          "issue": 249
        }
      ],
      "de": [
        {
          "type": "security",
          "text": "Die Engine von Hune wechselt zu Firefox 162.0.1, das eine schwere Sicherheitslücke schließt, die eine Webseite auslösen konnte.",
          "issue": 173
        },
        {
          "type": "fixed",
          "text": "Tabs schlafen erst nach der in den Einstellungen festgelegten Zeit ein. Vorher konnten andere Tabs bei knappem Speicher schon nach etwa einer Minute einschlafen. Die Speicherregel und ihre Einstellung entfallen.",
          "issue": 259
        },
        {
          "type": "fixed",
          "text": "In der Seitenleiste nur mit Symbolen zeigt der vordere Tab dieselbe kleine Schließmarke in der Ecke wie die anderen Tabs, kein großes x.",
          "issue": 250
        },
        {
          "type": "fixed",
          "text": "Bei Seitenleiste nur mit Symbolen öffnet sich Hune beim Start nicht mehr kurz mit der breiten Seitenleiste, bevor sie auf Symbole schrumpft.",
          "issue": 260
        },
        {
          "type": "fixed",
          "text": "Im vollständigen Kompaktmodus beginnt die Adressleiste nach einem Neustart von Hune nicht mehr über der Schaltfläche Neu laden: Zurück, Vor und Neu laden bleiben davor sichtbar.",
          "issue": 258
        },
        {
          "type": "fixed",
          "text": "Bei einem neuen Profil zeigt der Schutz vor Tracking in den ersten Sekunden nicht mehr Standard an. Strikt gilt ab dem ersten Fenster, und ein selbst gewähltes Standard bleibt erhalten.",
          "issue": 188
        },
        {
          "type": "fixed",
          "text": "In der Seitenleiste nur mit Symbolen sitzt der kleine Punkt von Nie ruhen lassen im ausgewählten Tab nicht mehr auf einem andersfarbigen Kasten, bei Tag und bei Nacht.",
          "issue": 251
        },
        {
          "type": "fixed",
          "text": "Hune mit vielen schlafenden Tabs zu öffnen ist viel schneller und schonender: schlafende Tabs starten nicht mehr je einen Prozess. In einem Test mit 150 schlafenden Tabs dauerte der Start 1,4 s und 0,6 GB statt 6,7 s und 3,9 GB.",
          "issue": 203
        },
        {
          "type": "changed",
          "text": "Die Größe der Oberfläche sagt jetzt, dass eine feste Größe die Windows-Skalierung ignoriert. Die Einstellungen warnen, wenn diese Größe mit dem Standardzoom die Oberfläche zu klein oder zu groß machen würde.",
          "issue": 261
        },
        {
          "type": "changed",
          "text": "Neuigkeiten öffnet sich jetzt von selbst direkt nach dem Update von Hune, auch bei einem älteren Profil. Das gilt ab Updates von 1.0.3 an.",
          "issue": 252
        },
        {
          "type": "changed",
          "text": "Jede Version bringt ihre Hinweise jetzt in allen Sprachen der Oberfläche mit, sodass Neuigkeiten und Update-Hinweise in Ihrer Sprache erscheinen, nicht auf Englisch.",
          "issue": 249
        }
      ],
      "es": [
        {
          "type": "security",
          "text": "El motor de Hune pasa a Firefox 162.0.1, que corrige un fallo de seguridad grave que una página web podía provocar.",
          "issue": 173
        },
        {
          "type": "fixed",
          "text": "Las pestañas solo se duermen tras el plazo fijado en Ajustes. Antes, otras pestañas podían dormirse tras un minuto si faltaba memoria. La regla de memoria y su ajuste desaparecen.",
          "issue": 259
        },
        {
          "type": "fixed",
          "text": "En la barra lateral de solo iconos, la pestaña al frente muestra la misma pequeña marca de cierre en su esquina que las demás, y no una x grande.",
          "issue": 250
        },
        {
          "type": "fixed",
          "text": "Con la barra lateral en solo iconos, Hune ya no se abre un instante con la barra lateral ancha antes de reducirla a iconos al iniciar.",
          "issue": 260
        },
        {
          "type": "fixed",
          "text": "En el modo compacto completo, tras reiniciar Hune la barra de direcciones ya no empieza encima del botón Recargar: Atrás, Adelante y Recargar siguen visibles delante de ella.",
          "issue": 258
        },
        {
          "type": "fixed",
          "text": "En un perfil nuevo, la protección contra el rastreo ya no muestra Estándar durante los primeros segundos. Estricta se aplica desde la primera ventana, y un Estándar elegido por usted se conserva.",
          "issue": 188
        },
        {
          "type": "fixed",
          "text": "En la barra lateral de solo iconos, el puntito de Nunca suspender en la pestaña seleccionada ya no aparece sobre un recuadro de otro color, de día ni de noche.",
          "issue": 251
        },
        {
          "type": "fixed",
          "text": "Abrir Hune con muchas pestañas dormidas es mucho más rápido y ligero: las pestañas dormidas ya no inician un proceso cada una. En una prueba con 150 pestañas dormidas, el inicio tardó 1,4 s y 0,6 GB en lugar de 6,7 s y 3,9 GB.",
          "issue": 203
        },
        {
          "type": "changed",
          "text": "El tamaño de la interfaz ahora indica que un tamaño fijo ignora la escala de Windows, y Ajustes avisa cuando ese tamaño, con el zoom predeterminado, dejaría la interfaz demasiado pequeña o grande.",
          "issue": 261
        },
        {
          "type": "changed",
          "text": "Novedades se abre ahora sola justo después de que Hune se actualice, incluso con un perfil antiguo. Empieza con las actualizaciones desde la 1.0.3.",
          "issue": 252
        },
        {
          "type": "changed",
          "text": "Cada versión lleva ahora sus notas en todos los idiomas de la interfaz, así que Novedades y las notas de actualización aparecen en su idioma y no en inglés.",
          "issue": 249
        }
      ],
      "it": [
        {
          "type": "security",
          "text": "Il motore di Hune passa a Firefox 162.0.1, che corregge una grave falla di sicurezza che una pagina web poteva attivare.",
          "issue": 173
        },
        {
          "type": "fixed",
          "text": "Le schede si addormentano solo dopo il ritardo impostato nelle Impostazioni. Prima, altre schede potevano addormentarsi dopo circa un minuto con poca memoria. La regola sulla memoria e la sua impostazione sono rimosse.",
          "issue": 259
        },
        {
          "type": "fixed",
          "text": "Nella barra laterale con sole icone, la scheda in primo piano mostra nell'angolo lo stesso piccolo segno di chiusura delle altre, non una x grande.",
          "issue": 250
        },
        {
          "type": "fixed",
          "text": "Con la barra laterale a sole icone, Hune non si apre più per un attimo con la barra laterale larga prima di ridurla a icone all'avvio.",
          "issue": 260
        },
        {
          "type": "fixed",
          "text": "Nella modalità compatta completa, dopo un riavvio di Hune la barra degli indirizzi non inizia più sopra il pulsante Ricarica: Indietro, Avanti e Ricarica restano visibili davanti a essa.",
          "issue": 258
        },
        {
          "type": "fixed",
          "text": "Su un profilo nuovo, la protezione dal tracciamento non mostra più Standard nei primi secondi. Rigorosa si applica dalla prima finestra, e uno Standard scelto da te viene mantenuto.",
          "issue": 188
        },
        {
          "type": "fixed",
          "text": "Nella barra laterale a sole icone, il puntino di Non sospendere mai sulla scheda selezionata non compare più su un riquadro di un altro colore, di giorno e di notte.",
          "issue": 251
        },
        {
          "type": "fixed",
          "text": "Aprire Hune con molte schede addormentate è molto più veloce e leggero: le schede addormentate non avviano più un processo ciascuna. In una prova con 150 schede addormentate, l'avvio ha richiesto 1,4 s e 0,6 GB invece di 6,7 s e 3,9 GB.",
          "issue": 203
        },
        {
          "type": "changed",
          "text": "La dimensione dell'interfaccia ora indica che una dimensione fissa ignora la scala di Windows, e le Impostazioni avvisano quando, con lo zoom predefinito, renderebbe l'interfaccia troppo piccola o grande.",
          "issue": 261
        },
        {
          "type": "changed",
          "text": "Novità si apre ora da sola subito dopo l'aggiornamento di Hune, anche con un profilo vecchio. Vale dagli aggiornamenti dalla 1.0.3 in poi.",
          "issue": 252
        },
        {
          "type": "changed",
          "text": "Ogni versione porta ora le sue note in tutte le lingue dell'interfaccia, così Novità e le note di aggiornamento compaiono nella tua lingua e non in inglese.",
          "issue": 249
        }
      ],
      "pt": [
        {
          "type": "security",
          "text": "O motor do Hune passa para o Firefox 162.0.1, que corrige uma falha de segurança grave que uma página da web podia provocar.",
          "issue": 173
        },
        {
          "type": "fixed",
          "text": "As abas só adormecem após o atraso definido nas Configurações. Antes, outras abas podiam adormecer após cerca de um minuto com pouca memória. A regra de memória e sua configuração foram removidas.",
          "issue": 259
        },
        {
          "type": "fixed",
          "text": "Na barra lateral só de ícones, a aba da frente mostra a mesma pequena marca de fechar no canto que as outras, e não um x grande.",
          "issue": 250
        },
        {
          "type": "fixed",
          "text": "Com a barra lateral só de ícones, o Hune não abre mais por um instante com a barra lateral larga antes de reduzi-la a ícones ao iniciar.",
          "issue": 260
        },
        {
          "type": "fixed",
          "text": "No modo compacto completo, após reiniciar o Hune a barra de endereços não começa mais sobre o botão Recarregar: Voltar, Avançar e Recarregar continuam visíveis na frente dela.",
          "issue": 258
        },
        {
          "type": "fixed",
          "text": "Em um perfil novo, a proteção contra rastreamento não mostra mais Padrão nos primeiros segundos. Rigorosa vale desde a primeira janela, e um Padrão escolhido por você é mantido.",
          "issue": 188
        },
        {
          "type": "fixed",
          "text": "Na barra lateral só de ícones, o pontinho de Nunca suspender na aba selecionada não aparece mais sobre uma caixa de outra cor, de dia ou de noite.",
          "issue": 251
        },
        {
          "type": "fixed",
          "text": "Abrir o Hune com muitas abas adormecidas é bem mais rápido e leve: as abas adormecidas não iniciam mais um processo cada uma. Em um teste com 150 abas adormecidas, o início levou 1,4 s e 0,6 GB em vez de 6,7 s e 3,9 GB.",
          "issue": 203
        },
        {
          "type": "changed",
          "text": "O tamanho da interface agora diz que um tamanho fixo ignora a escala do Windows, e as Configurações avisam quando esse tamanho, com o zoom padrão, deixaria a interface pequena ou grande demais.",
          "issue": 261
        },
        {
          "type": "changed",
          "text": "As Novidades agora abrem sozinhas logo após o Hune se atualizar, mesmo em um perfil antigo. Isso começa com as atualizações a partir da 1.0.3.",
          "issue": 252
        },
        {
          "type": "changed",
          "text": "Cada versão agora traz suas notas em todos os idiomas da interface, de modo que as Novidades e as notas de atualização aparecem no seu idioma, e não em inglês.",
          "issue": 249
        }
      ],
      "ru": [
        {
          "type": "security",
          "text": "Движок Hune обновлён до Firefox 162.0.1: исправлена серьёзная уязвимость, которую могла запустить веб-страница.",
          "issue": 173
        },
        {
          "type": "fixed",
          "text": "Вкладки засыпают только после задержки, заданной в настройках. Раньше другие вкладки могли заснуть примерно через минуту при нехватке памяти. Правило памяти и его настройка удалены.",
          "issue": 259
        },
        {
          "type": "fixed",
          "text": "В боковой панели только со значками передняя вкладка показывает в углу ту же маленькую метку закрытия, что и остальные, а не большой крестик.",
          "issue": 250
        },
        {
          "type": "fixed",
          "text": "Если боковая панель настроена только со значками, Hune больше не открывается на миг с широкой панелью, которая затем сжимается до значков.",
          "issue": 260
        },
        {
          "type": "fixed",
          "text": "В полном компактном режиме после перезапуска Hune адресная строка больше не начинается поверх кнопки «Обновить»: «Назад», «Вперёд» и «Обновить» остаются видны перед ней.",
          "issue": 258
        },
        {
          "type": "fixed",
          "text": "На новом профиле защита от отслеживания больше не показывает «Стандартная» в первые секунды. «Строгая» действует с первого окна, а выбранная вами «Стандартная» сохраняется.",
          "issue": 188
        },
        {
          "type": "fixed",
          "text": "В боковой панели только со значками маленькая точка «Никогда не усыплять» на выбранной вкладке больше не стоит на рамке другого цвета, ни днём, ни ночью.",
          "issue": 251
        },
        {
          "type": "fixed",
          "text": "Открывать Hune с множеством спящих вкладок стало намного быстрее и легче: спящие вкладки больше не запускают по процессу каждая. В тесте со 150 спящими вкладками запуск занял 1,4 с и 0,6 ГБ вместо 6,7 с и 3,9 ГБ.",
          "issue": 203
        },
        {
          "type": "changed",
          "text": "Размер интерфейса теперь поясняет, что фиксированный размер игнорирует масштаб Windows, а настройки предупреждают, если он вместе с масштабом страниц по умолчанию сделает интерфейс слишком мелким или крупным.",
          "issue": 261
        },
        {
          "type": "changed",
          "text": "Страница «Что нового» теперь открывается сама сразу после обновления Hune, даже на старом профиле. Это начнётся с обновлений с версии 1.0.3.",
          "issue": 252
        },
        {
          "type": "changed",
          "text": "Теперь каждая версия содержит свои заметки на всех языках интерфейса, поэтому «Что нового» и заметки об обновлении показываются на вашем языке, а не на английском.",
          "issue": 249
        }
      ],
      "ja": [
        {
          "type": "security",
          "text": "Hune のエンジンを Firefox 162.0.1 に更新しました。Web ページから引き起こされる可能性のある重大なセキュリティ上の問題が修正されています。",
          "issue": 173
        },
        {
          "type": "fixed",
          "text": "タブは設定で決めた時間が過ぎてから休止します。以前は、メモリが足りないときに他のタブが約1分で休止することがありました。メモリのルールとその設定は廃止しました。",
          "issue": 259
        },
        {
          "type": "fixed",
          "text": "アイコンのみのサイドバーで、手前のタブにも他のタブと同じ小さな閉じるマークが角に表示され、大きな x は出なくなりました。",
          "issue": 250
        },
        {
          "type": "fixed",
          "text": "サイドバーをアイコンのみにしている場合、起動時に Hune が一瞬だけ広いサイドバーで開き、その後アイコンに縮むことがなくなりました。",
          "issue": 260
        },
        {
          "type": "fixed",
          "text": "完全コンパクトモードで、Hune を再起動した後にアドレスバーが「再読み込み」ボタンの上から始まることがなくなりました。「戻る」「進む」「再読み込み」はその手前に表示されたままです。",
          "issue": 258
        },
        {
          "type": "fixed",
          "text": "新しいプロファイルで、トラッキング防止が最初の数秒間「標準」と表示されることがなくなりました。最初のウィンドウから「厳格」が適用され、自分で選んだ「標準」は保持されます。",
          "issue": 188
        },
        {
          "type": "fixed",
          "text": "アイコンのみのサイドバーで、選択中のタブの「スリープしない」の小さな点が、昼も夜も別の色の枠の上に表示されなくなりました。",
          "issue": 251
        },
        {
          "type": "fixed",
          "text": "休止中のタブが多いときの Hune の起動が大幅に速く軽くなりました。休止中のタブがそれぞれプロセスを起動することがなくなったためです。休止中のタブ150個のテストで、起動は6.7秒・3.9 GB から1.4秒・0.6 GB になりました。",
          "issue": 203
        },
        {
          "type": "changed",
          "text": "インターフェイスのサイズに、固定サイズは Windows の拡大率を無視すると表示するようにしました。既定のズームと合わせて小さすぎたり大きすぎたりする場合は設定で警告します。",
          "issue": 261
        },
        {
          "type": "changed",
          "text": "Hune が更新された直後に、古いプロファイルでも「新機能」が自動で開きます。1.0.3 からの更新で有効になります。",
          "issue": 252
        },
        {
          "type": "changed",
          "text": "各バージョンに、インターフェイスのすべての言語のお知らせが含まれるようになりました。「新機能」と更新のお知らせが英語ではなく、お使いの言語で表示されます。",
          "issue": 249
        }
      ],
      "ko": [
        {
          "type": "security",
          "text": "Hune의 엔진이 Firefox 162.0.1로 올라갔습니다. 웹 페이지가 일으킬 수 있던 심각한 보안 결함이 수정되었습니다.",
          "issue": 173
        },
        {
          "type": "fixed",
          "text": "탭은 설정에서 정한 시간이 지난 뒤에만 잠듭니다. 이전에는 메모리가 부족하면 다른 탭이 약 1분 뒤에 잠들 수 있었습니다. 메모리 규칙과 그 설정은 없어졌습니다.",
          "issue": 259
        },
        {
          "type": "fixed",
          "text": "아이콘만 있는 사이드바에서 맨 앞 탭도 다른 탭처럼 모서리에 작은 닫기 표시가 나타나고, 큰 x는 나오지 않습니다.",
          "issue": 250
        },
        {
          "type": "fixed",
          "text": "사이드바를 아이콘만 보이게 설정한 경우, 시작할 때 Hune가 잠깐 넓은 사이드바로 열렸다가 아이콘으로 줄어드는 현상이 없어졌습니다.",
          "issue": 260
        },
        {
          "type": "fixed",
          "text": "전체 컴팩트 모드에서 Hune를 다시 시작한 뒤 주소 표시줄이 새로 고침 버튼 위에서 시작하지 않습니다. 뒤로, 앞으로, 새로 고침이 그 앞에 계속 보입니다.",
          "issue": 258
        },
        {
          "type": "fixed",
          "text": "새 프로필에서 추적 방지가 처음 몇 초 동안 표준으로 표시되지 않습니다. 첫 창부터 엄격이 적용되고, 직접 고른 표준은 유지됩니다.",
          "issue": 188
        },
        {
          "type": "fixed",
          "text": "아이콘만 있는 사이드바에서 선택한 탭의 절전하지 않기 작은 점이 낮이든 밤이든 다른 색의 상자 위에 놓이지 않습니다.",
          "issue": 251
        },
        {
          "type": "fixed",
          "text": "잠든 탭이 많을 때 Hune를 여는 속도가 훨씬 빨라지고 가벼워졌습니다. 잠든 탭이 더 이상 각각 프로세스를 시작하지 않습니다. 잠든 탭 150개 테스트에서 시작 시간이 6.7초와 3.9 GB에서 1.4초와 0.6 GB로 줄었습니다.",
          "issue": 203
        },
        {
          "type": "changed",
          "text": "인터페이스 크기는 고정 크기가 Windows 배율을 무시한다고 알려 주며, 기본 확대/축소와 함께 쓰면 인터페이스가 너무 작거나 커질 때 설정이 경고합니다.",
          "issue": 261
        },
        {
          "type": "changed",
          "text": "Hune가 업데이트된 직후 오래된 프로필에서도 새로운 기능이 자동으로 열립니다. 1.0.3부터의 업데이트에 적용됩니다.",
          "issue": 252
        },
        {
          "type": "changed",
          "text": "이제 각 버전이 인터페이스의 모든 언어로 된 안내를 담고 있어, 새로운 기능과 업데이트 안내가 영어가 아니라 사용 중인 언어로 표시됩니다.",
          "issue": 249
        }
      ],
      "zh": [
        {
          "type": "security",
          "text": "Hune 的引擎更新到 Firefox 162.0.1，修复了网页可能触发的一个严重安全漏洞。",
          "issue": 173
        },
        {
          "type": "fixed",
          "text": "标签页只会在设置中的延迟之后才休眠。以前内存不足时，其他标签页可能约一分钟后就休眠。内存规则及其设置已移除。",
          "issue": 259
        },
        {
          "type": "fixed",
          "text": "在仅图标侧栏中，最前面的标签页也会在角落显示与其他标签页相同的小关闭标记，不再是大的 x。",
          "issue": 250
        },
        {
          "type": "fixed",
          "text": "侧栏设为仅图标时，启动 Hune 不再先短暂显示宽侧栏、再缩成图标。",
          "issue": 260
        },
        {
          "type": "fixed",
          "text": "在完整紧凑模式下，重启 Hune 后地址栏不再从“重新加载”按钮上方开始：后退、前进和重新加载仍显示在它前面。",
          "issue": 258
        },
        {
          "type": "fixed",
          "text": "在新配置文件中，跟踪保护不再在最初几秒显示“标准”。从第一个窗口起就应用“严格”，你自己选择的“标准”会被保留。",
          "issue": 188
        },
        {
          "type": "fixed",
          "text": "在仅图标侧栏中，选中标签页上“从不休眠”的小圆点，无论白天还是夜间，都不再位于另一种颜色的方框上。",
          "issue": 251
        },
        {
          "type": "fixed",
          "text": "休眠标签页很多时，打开 Hune 更快、更省资源：休眠标签页不再各自启动一个进程。在150个休眠标签页的测试中，启动用时从6.7秒、3.9 GB 降到1.4秒、0.6 GB。",
          "issue": 203
        },
        {
          "type": "changed",
          "text": "界面大小现在说明固定大小会忽略 Windows 缩放比例；当该大小加上默认缩放会让界面太小或太大时，设置会发出警告。",
          "issue": 261
        },
        {
          "type": "changed",
          "text": "Hune 更新后，即使是较旧的配置文件，“新功能”也会自动打开。从 1.0.3 起的更新开始生效。",
          "issue": 252
        },
        {
          "type": "changed",
          "text": "现在每个版本都附带界面所有语言的说明，因此“新功能”和更新说明会显示为你的语言，而不是英语。",
          "issue": 249
        }
      ],
      "ar": [
        {
          "type": "security",
          "text": "ينتقل محرك Hune إلى Firefox 162.0.1 الذي يصلح ثغرة أمنية خطيرة كان يمكن لصفحة ويب أن تستغلها.",
          "issue": 173
        },
        {
          "type": "fixed",
          "text": "تنام علامات التبويب فقط بعد المهلة المحددة في الإعدادات. سابقًا كانت علامات تبويب أخرى تنام بعد نحو دقيقة عند نقص الذاكرة. أُزيلت قاعدة الذاكرة وإعدادها.",
          "issue": 259
        },
        {
          "type": "fixed",
          "text": "في الشريط الجانبي بالأيقونات فقط، تعرض علامة التبويب الأمامية علامة الإغلاق الصغيرة نفسها في الزاوية كباقي العلامات بدل علامة x كبيرة.",
          "issue": 250
        },
        {
          "type": "fixed",
          "text": "عندما يكون الشريط الجانبي بالأيقونات فقط، لم يعد Hune يُفتح عند البدء بالشريط الجانبي العريض للحظة ثم يتقلص إلى أيقونات.",
          "issue": 260
        },
        {
          "type": "fixed",
          "text": "في الوضع المضغوط الكامل، بعد إعادة تشغيل Hune لم يعد شريط العنوان يبدأ فوق زر إعادة التحميل: تبقى أزرار الرجوع والتقدم وإعادة التحميل ظاهرة أمامه.",
          "issue": 258
        },
        {
          "type": "fixed",
          "text": "في ملف تعريف جديد، لم تعد الحماية من التتبع تعرض «قياسي» في الثواني الأولى. تُطبَّق «صارم» منذ النافذة الأولى، ويبقى «قياسي» إذا اخترته بنفسك.",
          "issue": 188
        },
        {
          "type": "fixed",
          "text": "في الشريط الجانبي بالأيقونات فقط، لم تعد النقطة الصغيرة لخيار «عدم السكون أبداً» في علامة التبويب المحددة تظهر فوق مربع بلون آخر، نهارًا أو ليلًا.",
          "issue": 251
        },
        {
          "type": "fixed",
          "text": "صار فتح Hune مع علامات تبويب نائمة كثيرة أسرع وأخف بكثير: لم تعد علامات التبويب النائمة تبدأ عملية لكل منها. في اختبار مع 150 علامة تبويب نائمة استغرق البدء 1.4 ثانية و0.6 غيغابايت بدل 6.7 ثانية و3.9 غيغابايت.",
          "issue": 203
        },
        {
          "type": "changed",
          "text": "يوضح حجم الواجهة الآن أن الحجم الثابت يتجاهل مقياس Windows، وتحذّر الإعدادات عندما يجعل هذا الحجم مع التكبير الافتراضي الواجهة صغيرة جدًا أو كبيرة جدًا.",
          "issue": 261
        },
        {
          "type": "changed",
          "text": "تفتح صفحة الجديد الآن تلقائيًا بعد تحديث Hune مباشرة، حتى مع ملف تعريف قديم. يبدأ ذلك مع التحديثات من 1.0.3 فصاعدًا.",
          "issue": 252
        },
        {
          "type": "changed",
          "text": "يحمل كل إصدار الآن ملاحظاته بجميع لغات الواجهة، فتظهر صفحة الجديد وملاحظات التحديث بلغتك وليس بالإنجليزية.",
          "issue": 249
        }
      ],
      "hi": [
        {
          "type": "security",
          "text": "Hune का इंजन Firefox 162.0.1 पर आ गया है, जो एक गंभीर सुरक्षा खामी ठीक करता है जिसे कोई वेब पेज चालू कर सकता था।",
          "issue": 173
        },
        {
          "type": "fixed",
          "text": "टैब अब केवल सेटिंग में तय देरी के बाद सोते हैं। पहले मेमोरी कम होने पर दूसरे टैब करीब एक मिनट में सो सकते थे। मेमोरी नियम और उसकी सेटिंग हटा दी गई है।",
          "issue": 259
        },
        {
          "type": "fixed",
          "text": "केवल आइकन वाले साइडबार में सामने का टैब भी कोने में दूसरे टैब जैसा छोटा बंद करने का निशान दिखाता है, बड़ा x नहीं।",
          "issue": 250
        },
        {
          "type": "fixed",
          "text": "साइडबार केवल आइकन वाला होने पर, शुरू होते समय Hune अब पल भर चौड़े साइडबार के साथ नहीं खुलता और फिर आइकन में नहीं सिकुड़ता।",
          "issue": 260
        },
        {
          "type": "fixed",
          "text": "पूरे कॉम्पैक्ट मोड में, Hune को दोबारा चालू करने के बाद पता बार अब रीलोड बटन के ऊपर से शुरू नहीं होता: पीछे, आगे और रीलोड उसके सामने दिखते रहते हैं।",
          "issue": 258
        },
        {
          "type": "fixed",
          "text": "नई प्रोफ़ाइल पर ट्रैकिंग सुरक्षा अब शुरुआती कुछ सेकंड «मानक» नहीं दिखाती। पहली विंडो से «सख़्त» लागू होता है, और आपका खुद चुना «मानक» बना रहता है।",
          "issue": 188
        },
        {
          "type": "fixed",
          "text": "केवल आइकन वाले साइडबार में, चुने हुए टैब पर «कभी स्लीप न करें» का छोटा बिंदु अब दिन या रात, किसी भी समय दूसरे रंग के डिब्बे पर नहीं दिखता।",
          "issue": 251
        },
        {
          "type": "fixed",
          "text": "बहुत से सोए हुए टैब के साथ Hune खोलना अब काफ़ी तेज़ और हल्का है: सोए हुए टैब अब हर एक के लिए अलग प्रोसेस शुरू नहीं करते। 150 सोए टैब वाले परीक्षण में शुरू होने में 6.7 सेकंड और 3.9 GB की जगह 1.4 सेकंड और 0.6 GB लगे।",
          "issue": 203
        },
        {
          "type": "changed",
          "text": "इंटरफ़ेस का आकार अब बताता है कि निश्चित आकार Windows के स्केल को नज़रअंदाज़ करता है, और डिफ़ॉल्ट ज़ूम के साथ वह आकार इंटरफ़ेस को बहुत छोटा या बड़ा करे तो सेटिंग चेतावनी देती है।",
          "issue": 261
        },
        {
          "type": "changed",
          "text": "Hune के अपडेट होते ही अब «नया क्या है» अपने आप खुलता है, पुराने प्रोफ़ाइल पर भी। यह 1.0.3 से आगे के अपडेट पर लागू होगा।",
          "issue": 252
        },
        {
          "type": "changed",
          "text": "हर संस्करण अब अपने नोट्स इंटरफ़ेस की सभी भाषाओं में लाता है, इसलिए «नया क्या है» और अपडेट के नोट्स अंग्रेज़ी में नहीं, आपकी भाषा में दिखते हैं।",
          "issue": 249
        }
      ]
    }
  }
};
