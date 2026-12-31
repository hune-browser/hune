// SPDX-License-Identifier: MPL-2.0
//
// What the update card says (HuneUpdate.sys.mjs draws it at the bottom
// right of the window): no browser needed, so Deno's unit tests import this
// same file (hune/update_ui_test.ts). docs/auto-update.md has the flow.
//
// English and French written; the others machine-drafted, to be reviewed
// (same rule as hune-theme/locale.ts). Keys: title per status, the line
// under it, the progress ("{done} of {total}"), the buttons.

export const TEXT = {
  en: {
    downloading: "Downloading Hune {v}",
    ready: "Hune {v} is ready",
    available: "Hune {v} is available",
    failed: "Update stopped",
    readyText: "It installs when you restart Hune.",
    availableText: "Download the installer to update this copy.",
    failedText: "Hune will try again the next time it starts.",
    progress: "{done} of {total}",
    offeredText: "Download it now. It installs when you restart Hune.",
    securityTitle: "Security update for Hune {v}",
    securityText:
      "This update fixes security problems. Download it as soon as you can.",
    accept: "Download and update",
    later: "Later",
    retry: "Try again",
    restart: "Restart to update",
    download: "Download",
    close: "Close",
  },
  fr: {
    downloading: "Téléchargement de Hune {v}",
    ready: "Hune {v} est prêt",
    available: "Hune {v} est disponible",
    failed: "Mise à jour interrompue",
    readyText: "Elle s'installe au redémarrage de Hune.",
    availableText: "Téléchargez l'installeur pour mettre à jour cette copie.",
    failedText: "Hune réessaiera au prochain démarrage.",
    progress: "{done} sur {total}",
    offeredText:
      "Téléchargez-la maintenant. Elle s'installe au redémarrage de Hune.",
    securityTitle: "Mise à jour de sécurité pour Hune {v}",
    securityText:
      "Cette mise à jour corrige des failles de sécurité. Téléchargez-la dès que possible.",
    accept: "Télécharger et mettre à jour",
    later: "Plus tard",
    retry: "Réessayer",
    restart: "Redémarrer pour mettre à jour",
    download: "Télécharger",
    close: "Fermer",
  },
  es: {
    downloading: "Descargando Hune {v}",
    ready: "Hune {v} está listo",
    available: "Hune {v} está disponible",
    failed: "Actualización detenida",
    readyText: "Se instala cuando reinicies Hune.",
    availableText: "Descarga el instalador para actualizar esta copia.",
    failedText: "Hune lo intentará de nuevo la próxima vez que se inicie.",
    progress: "{done} de {total}",
    offeredText: "Descárgala ahora. Se instala cuando reinicies Hune.",
    securityTitle: "Actualización de seguridad de Hune {v}",
    securityText:
      "Esta actualización corrige problemas de seguridad. Descárgala cuanto antes.",
    accept: "Descargar y actualizar",
    later: "Más tarde",
    retry: "Reintentar",
    restart: "Reiniciar para actualizar",
    download: "Descargar",
    close: "Cerrar",
  },
  de: {
    downloading: "Hune {v} wird heruntergeladen",
    ready: "Hune {v} ist bereit",
    available: "Hune {v} ist verfügbar",
    failed: "Update angehalten",
    readyText: "Die Installation erfolgt beim Neustart von Hune.",
    availableText:
      "Lade das Installationsprogramm herunter, um diese Kopie zu aktualisieren.",
    failedText: "Hune versucht es beim nächsten Start erneut.",
    progress: "{done} von {total}",
    offeredText:
      "Lade es jetzt herunter. Die Installation erfolgt beim Neustart von Hune.",
    securityTitle: "Sicherheitsupdate für Hune {v}",
    securityText:
      "Dieses Update behebt Sicherheitsprobleme. Lade es so bald wie möglich herunter.",
    accept: "Herunterladen und aktualisieren",
    later: "Später",
    retry: "Erneut versuchen",
    restart: "Zum Aktualisieren neu starten",
    download: "Herunterladen",
    close: "Schließen",
  },
  it: {
    downloading: "Download di Hune {v}",
    ready: "Hune {v} è pronto",
    available: "Hune {v} è disponibile",
    failed: "Aggiornamento interrotto",
    readyText: "Si installa al riavvio di Hune.",
    availableText:
      "Scarica il programma di installazione per aggiornare questa copia.",
    failedText: "Hune riproverà al prossimo avvio.",
    progress: "{done} di {total}",
    offeredText: "Scaricalo ora. Si installa al riavvio di Hune.",
    securityTitle: "Aggiornamento di sicurezza per Hune {v}",
    securityText:
      "Questo aggiornamento risolve problemi di sicurezza. Scaricalo appena possibile.",
    accept: "Scarica e aggiorna",
    later: "Più tardi",
    retry: "Riprova",
    restart: "Riavvia per aggiornare",
    download: "Scarica",
    close: "Chiudi",
  },
  pt: {
    downloading: "Baixando o Hune {v}",
    ready: "O Hune {v} está pronto",
    available: "O Hune {v} está disponível",
    failed: "Atualização interrompida",
    readyText: "Ele é instalado quando você reiniciar o Hune.",
    availableText: "Baixe o instalador para atualizar esta cópia.",
    failedText: "O Hune tentará de novo na próxima vez que iniciar.",
    progress: "{done} de {total}",
    offeredText: "Baixe agora. Ele é instalado quando você reiniciar o Hune.",
    securityTitle: "Atualização de segurança do Hune {v}",
    securityText:
      "Esta atualização corrige problemas de segurança. Baixe assim que possível.",
    accept: "Baixar e atualizar",
    later: "Mais tarde",
    retry: "Tentar de novo",
    restart: "Reiniciar para atualizar",
    download: "Baixar",
    close: "Fechar",
  },
  ru: {
    downloading: "Загрузка Hune {v}",
    ready: "Hune {v} готов",
    available: "Доступен Hune {v}",
    failed: "Обновление остановлено",
    readyText: "Установится при перезапуске Hune.",
    availableText: "Скачайте установщик, чтобы обновить эту копию.",
    failedText: "Hune попробует снова при следующем запуске.",
    progress: "{done} из {total}",
    offeredText: "Скачайте сейчас. Установится при перезапуске Hune.",
    securityTitle: "Обновление безопасности Hune {v}",
    securityText:
      "Это обновление исправляет проблемы безопасности. Скачайте его как можно скорее.",
    accept: "Скачать и обновить",
    later: "Позже",
    retry: "Повторить",
    restart: "Перезапустить и обновить",
    download: "Скачать",
    close: "Закрыть",
  },
  zh: {
    downloading: "正在下载 Hune {v}",
    ready: "Hune {v} 已就绪",
    available: "Hune {v} 现已推出",
    failed: "更新已停止",
    readyText: "重启 Hune 时安装。",
    availableText: "下载安装程序以更新此副本。",
    failedText: "Hune 会在下次启动时重试。",
    progress: "{done} / {total}",
    offeredText: "现在下载，重启 Hune 时安装。",
    securityTitle: "Hune {v} 安全更新",
    securityText: "此更新修复了安全问题，请尽快下载。",
    accept: "下载并更新",
    later: "稍后",
    retry: "重试",
    restart: "重启以更新",
    download: "下载",
    close: "关闭",
  },
  ja: {
    downloading: "Hune {v} をダウンロード中",
    ready: "Hune {v} の準備ができました",
    available: "Hune {v} が利用できます",
    failed: "アップデートを中止しました",
    readyText: "Hune の再起動時にインストールされます。",
    availableText:
      "このコピーを更新するにはインストーラーをダウンロードしてください。",
    failedText: "次回の起動時にもう一度試します。",
    progress: "{done} / {total}",
    offeredText:
      "今すぐダウンロードすると、Hune の再起動時にインストールされます。",
    securityTitle: "Hune {v} のセキュリティアップデート",
    securityText:
      "このアップデートはセキュリティ上の問題を修正します。できるだけ早くダウンロードしてください。",
    accept: "ダウンロードして更新",
    later: "後で",
    retry: "もう一度試す",
    restart: "再起動して更新",
    download: "ダウンロード",
    close: "閉じる",
  },
  ko: {
    downloading: "Hune {v} 다운로드 중",
    ready: "Hune {v} 준비 완료",
    available: "Hune {v} 사용 가능",
    failed: "업데이트 중지됨",
    readyText: "Hune을 다시 시작하면 설치됩니다.",
    availableText: "이 사본을 업데이트하려면 설치 프로그램을 다운로드하세요.",
    failedText: "다음에 실행할 때 다시 시도합니다.",
    progress: "{done} / {total}",
    offeredText: "지금 다운로드하면 Hune을 다시 시작할 때 설치됩니다.",
    securityTitle: "Hune {v} 보안 업데이트",
    securityText:
      "이 업데이트는 보안 문제를 수정합니다. 가능한 한 빨리 다운로드하세요.",
    accept: "다운로드 후 업데이트",
    later: "나중에",
    retry: "다시 시도",
    restart: "다시 시작하여 업데이트",
    download: "다운로드",
    close: "닫기",
  },
  hi: {
    downloading: "Hune {v} डाउनलोड हो रहा है",
    ready: "Hune {v} तैयार है",
    available: "Hune {v} उपलब्ध है",
    failed: "अपडेट रुका",
    readyText: "Hune को फिर से शुरू करने पर इंस्टॉल होगा।",
    availableText: "इस कॉपी को अपडेट करने के लिए इंस्टॉलर डाउनलोड करें।",
    failedText: "Hune अगली बार शुरू होने पर फिर कोशिश करेगा।",
    progress: "{total} में से {done}",
    offeredText: "अभी डाउनलोड करें। Hune को फिर से शुरू करने पर इंस्टॉल होगा।",
    securityTitle: "Hune {v} के लिए सुरक्षा अपडेट",
    securityText: "यह अपडेट सुरक्षा समस्याएँ ठीक करता है। इसे जल्द से जल्द डाउनलोड करें।",
    accept: "डाउनलोड करें और अपडेट करें",
    later: "बाद में",
    retry: "फिर से कोशिश करें",
    restart: "अपडेट के लिए फिर से शुरू करें",
    download: "डाउनलोड करें",
    close: "बंद करें",
  },
  ar: {
    downloading: "جارٍ تنزيل Hune {v}",
    ready: "Hune {v} جاهز",
    available: "Hune {v} متاح",
    failed: "توقف التحديث",
    readyText: "يُثبَّت عند إعادة تشغيل Hune.",
    availableText: "نزّل المثبّت لتحديث هذه النسخة.",
    failedText: "سيحاول Hune مجددًا عند التشغيل التالي.",
    progress: "{done} من {total}",
    offeredText: "نزّله الآن. يُثبَّت عند إعادة تشغيل Hune.",
    securityTitle: "تحديث أمني لـ Hune {v}",
    securityText: "يصلح هذا التحديث مشكلات أمنية. نزّله في أقرب وقت.",
    accept: "تنزيل وتحديث",
    later: "لاحقًا",
    retry: "حاول مجددًا",
    restart: "أعد التشغيل للتحديث",
    download: "تنزيل",
    close: "إغلاق",
  },
};

/**
 * The strings for a locale (`fr`, `fr-FR`), English otherwise.
 * @param {string} locale
 * @returns {typeof TEXT.en}
 */
export function textFor(locale) {
  const lang = String(locale).split("-")[0].toLowerCase();
  return /** @type {Record<string, typeof TEXT.en>} */ (TEXT)[lang] ?? TEXT.en;
}

/**
 * A size for people: "820 kB", "12.4 MB" ("12,4 Mo" in French).
 * @param {number} bytes
 * @param {string} locale
 * @returns {string}
 */
export function formatSize(bytes, locale) {
  const mb = bytes >= 1e6;
  try {
    return new Intl.NumberFormat(locale, {
      style: "unit",
      unit: mb ? "megabyte" : "kilobyte",
      unitDisplay: "short",
      maximumFractionDigits: mb ? 1 : 0,
    }).format(mb ? bytes / 1e6 : Math.max(1, Math.round(bytes / 1e3)));
  } catch {
    return mb
      ? `${(bytes / 1e6).toFixed(1)} MB`
      : `${Math.round(bytes / 1e3)} KB`;
  }
}

/**
 * What the card shows for the updater's state, or null for no card.
 * `shown`: the card was on screen during this check; a failure is told only
 * then (a refused manifest or an offline start never shows anything).
 * "offered": a newer signed release is found and nothing is downloaded until
 * the user says yes ("accept"); `security` flags a security release.
 * Once the download runs the user has accepted: no "Later", just the progress
 * (`closable`: a small close mark, for people who cannot press Escape in a
 * card that never takes the focus).
 * `manual` (Linux, macOS): the release is downloaded by hand, there is no
 * installer to name; a security release says so.
 * @param {{ status: string, version: string, security?: boolean,
 *   manual?: boolean, done?: number, total?: number }} s
 * @param {string} locale
 * @param {boolean} shown
 */
export function cardModel(s, locale, shown) {
  const t = textFor(locale);
  /** @param {string} text */
  const v = (text) => text.replace("{v}", s.version);
  if (s.status === "downloading" && s.version) {
    const total = s.total ?? 0;
    const done = Math.min(s.done ?? 0, total);
    return {
      kind: "downloading",
      title: v(t.downloading),
      text: "",
      progress: {
        fraction: total ? done / total : 0,
        text: total
          ? t.progress.replace("{done}", formatSize(done, locale))
            .replace("{total}", formatSize(total, locale))
          : "",
      },
      actions: [],
      closeLabel: t.close,
    };
  }
  if (s.status === "ready") {
    return {
      kind: "ready",
      title: v(t.ready),
      text: t.readyText,
      progress: null,
      actions: [["later", t.later], ["restart", t.restart]],
      closeLabel: "",
    };
  }
  if (s.status === "offered" && s.version) {
    return {
      kind: s.security ? "security" : "offered",
      title: v(s.security ? t.securityTitle : t.available),
      text: s.security ? t.securityText : t.offeredText,
      progress: null,
      actions: [["later", t.later], ["accept", t.accept]],
      closeLabel: "",
    };
  }
  if (s.status === "available") {
    const urgent = s.manual && s.security;
    return {
      kind: urgent ? "security" : "available",
      title: v(urgent ? t.securityTitle : t.available),
      text: urgent ? t.securityText : s.manual ? "" : t.availableText,
      progress: null,
      actions: [["later", t.later], ["download", t.download]],
      closeLabel: "",
    };
  }
  if (s.status === "failed" && shown) {
    return {
      kind: "failed",
      title: t.failed,
      text: t.failedText,
      progress: null,
      actions: [["later", t.close], ["retry", t.retry]],
      closeLabel: "",
    };
  }
  return null;
}
