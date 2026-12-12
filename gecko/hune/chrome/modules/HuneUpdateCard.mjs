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
    failedText:
      "The download was refused or did not finish. Hune tries again at its next launch.",
    progress: "{done} of {total}",
    notes: "What changed",
    later: "Later",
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
    failedText:
      "Le téléchargement a été refusé ou n'a pas abouti. Hune réessaiera au prochain lancement.",
    progress: "{done} sur {total}",
    notes: "Nouveautés",
    later: "Plus tard",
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
    failedText:
      "La descarga se rechazó o no terminó. Hune lo intentará de nuevo en el próximo inicio.",
    progress: "{done} de {total}",
    notes: "Novedades",
    later: "Más tarde",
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
    failedText:
      "Der Download wurde abgelehnt oder nicht beendet. Hune versucht es beim nächsten Start erneut.",
    progress: "{done} von {total}",
    notes: "Neuerungen",
    later: "Später",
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
    failedText:
      "Il download è stato rifiutato o non è terminato. Hune riproverà al prossimo avvio.",
    progress: "{done} di {total}",
    notes: "Novità",
    later: "Più tardi",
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
    failedText:
      "O download foi recusado ou não terminou. O Hune tentará de novo na próxima abertura.",
    progress: "{done} de {total}",
    notes: "Novidades",
    later: "Mais tarde",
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
    failedText:
      "Загрузка отклонена или не завершилась. Hune попробует снова при следующем запуске.",
    progress: "{done} из {total}",
    notes: "Что нового",
    later: "Позже",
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
    failedText: "下载被拒绝或未完成。Hune 会在下次启动时重试。",
    progress: "{done} / {total}",
    notes: "更新内容",
    later: "稍后",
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
    failedText:
      "ダウンロードが拒否されたか、完了しませんでした。次回の起動時にもう一度試します。",
    progress: "{done} / {total}",
    notes: "変更点",
    later: "後で",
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
    failedText:
      "다운로드가 거부되었거나 완료되지 않았습니다. 다음 실행 때 다시 시도합니다.",
    progress: "{done} / {total}",
    notes: "변경 사항",
    later: "나중에",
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
    failedText:
      "डाउनलोड अस्वीकार हुआ या पूरा नहीं हुआ। Hune अगली बार शुरू होने पर फिर कोशिश करेगा।",
    progress: "{total} में से {done}",
    notes: "क्या बदला",
    later: "बाद में",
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
    failedText: "رُفض التنزيل أو لم يكتمل. سيحاول Hune مجددًا عند التشغيل التالي.",
    progress: "{done} من {total}",
    notes: "ما الجديد",
    later: "لاحقًا",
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
    return mb ? `${(bytes / 1e6).toFixed(1)} MB` : `${Math.round(bytes / 1e3)} KB`;
  }
}

/**
 * What the card shows for the updater's state, or null for no card.
 * `shown`: the card was on screen during this check; a failure is told only
 * then (a refused manifest or an offline start never shows anything).
 * @param {{ status: string, version: string, notes?: string[],
 *   done?: number, total?: number }} s
 * @param {string} locale
 * @param {boolean} shown
 */
export function cardModel(s, locale, shown) {
  const t = textFor(locale);
  /** @param {string} text */
  const v = (text) => text.replace("{v}", s.version);
  const notes = Array.isArray(s.notes) ? s.notes : [];
  if (s.status === "downloading" && s.version) {
    const total = s.total ?? 0;
    const done = Math.min(s.done ?? 0, total);
    return {
      kind: "downloading",
      title: v(t.downloading),
      text: "",
      notes,
      progress: {
        fraction: total ? done / total : 0,
        text: total
          ? t.progress.replace("{done}", formatSize(done, locale))
            .replace("{total}", formatSize(total, locale))
          : "",
      },
      actions: [["later", t.later]],
      notesLabel: t.notes,
    };
  }
  if (s.status === "ready") {
    return {
      kind: "ready",
      title: v(t.ready),
      text: t.readyText,
      notes,
      progress: null,
      actions: [["later", t.later], ["restart", t.restart]],
      notesLabel: t.notes,
    };
  }
  if (s.status === "available") {
    return {
      kind: "available",
      title: v(t.available),
      text: t.availableText,
      notes,
      progress: null,
      actions: [["later", t.later], ["download", t.download]],
      notesLabel: t.notes,
    };
  }
  if (s.status === "failed" && shown) {
    return {
      kind: "failed",
      title: t.failed,
      text: t.failedText,
      notes: [],
      progress: null,
      actions: [["later", t.close]],
      notesLabel: t.notes,
    };
  }
  return null;
}
