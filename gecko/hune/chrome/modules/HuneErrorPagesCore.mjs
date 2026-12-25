// SPDX-License-Identifier: MPL-2.0
//
// The parts of Hune's error pages with no Gecko in them (#432), tested by
// hune/error_pages_test.ts.

/**
 * Secure connections that no click gets past: the server and the browser
 * share no version or cipher. Certificate errors are not here, and nothing
 * here changes what may be connected to.
 */
export const NO_WAY_ON = new Set([
  "SSL_ERROR_NO_CYPHER_OVERLAP",
  "SSL_ERROR_NO_CIPHERS_SUPPORTED",
  "SSL_ERROR_UNSUPPORTED_VERSION",
  "SSL_ERROR_PROTOCOL_VERSION_ALERT",
  "SSL_ERROR_SSL_DISABLED",
]);

/**
 * Where "Go back" leads from an error page: the page before; with none, the
 * tab that opened this one (this one closes); else a New Tab.
 */
/** @param {{ canGoBack: boolean, opener?: boolean }} tab */
export function wayBack({ canGoBack, opener }) {
  if (canGoBack) return "back";
  return opener ? "close" : "newtab";
}

const SENTENCE = {
  en:
    "There is no safe way past this: the site itself has to fix it. You can try again later.",
  ar:
    "لا توجد طريقة آمنة لتجاوز ذلك: على الموقع نفسه إصلاح المشكلة. يمكنك إعادة المحاولة لاحقًا.",
  de:
    "Daran führt kein sicherer Weg vorbei: Die Website selbst muss das beheben. Sie können es später erneut versuchen.",
  es:
    "No hay una forma segura de evitarlo: tiene que arreglarlo el propio sitio. Puede volver a intentarlo más tarde.",
  fr:
    "Il n’y a aucun moyen sûr de passer outre : c’est au site de corriger le problème. Vous pouvez réessayer plus tard.",
  hi:
    "इसे पार करने का कोई सुरक्षित तरीका नहीं है: इसे साइट को ही ठीक करना होगा। आप बाद में फिर कोशिश कर सकते हैं।",
  it:
    "Non c’è un modo sicuro per superare il problema: deve risolverlo il sito. Puoi riprovare più tardi.",
  ja:
    "これを安全に回避する方法はありません。サイト側で修正する必要があります。しばらくしてからもう一度お試しください。",
  ko:
    "이 문제를 안전하게 우회할 방법은 없습니다. 사이트에서 직접 해결해야 합니다. 나중에 다시 시도해 주세요.",
  pt:
    "Não há forma segura de contornar isto: tem de ser o próprio site a corrigir. Pode tentar novamente mais tarde.",
  ru:
    "Безопасного способа обойти это нет: проблему должен исправить сам сайт. Попробуйте позже.",
  zh: "没有安全的办法绕过此问题，需要网站自行修复。你可以稍后再试。",
};

/** @param {string} locale */
export function sentenceFor(locale) {
  const lang = /** @type {keyof typeof SENTENCE} */ (locale.split("-")[0]);
  return SENTENCE[lang] ?? SENTENCE.en;
}
