/**
 * Testmodus: `…/rechnung/?test` öffnet die App mit einer eigenen Datenbank
 * voller Testdaten. Echte Daten, echte Rechnungsnummern und der Abgleich
 * zwischen Tabs bleiben davon getrennt. Test-PDFs tragen ein Wasserzeichen
 * und keinen GiroCode, geteilte Dateien und Texte sind als TEST markiert.
 */

/** Eigene Datenbank und eigener Tab-Abgleich im Testmodus. */
export const TEST_DB = 'rechnung-test'
export const TEST_CHANNEL = 'rechnung-test'
/** Vor jedem geteilten Begleittext. */
export const TEST_TEXT_PREFIX = '[TEST – keine echte Rechnung]\n\n'

/**
 * Ist der Testmodus an? (`?test` in der Adresse, Wert egal)
 * @param {string} [search] z. B. `location.search`; ohne Browser leer
 * @returns {boolean}
 */
export function isTestMode(search = typeof location === 'undefined' ? '' : location.search) {
  return new URLSearchParams(search).has('test')
}

/**
 * Adresse der App mit oder ohne Testmodus, Hash bleibt.
 * @param {string} href aktuelle Adresse
 * @param {boolean} on
 * @returns {string}
 */
export function withTestMode(href, on) {
  const url = new URL(href)
  if (on) url.searchParams.set('test', '')
  else url.searchParams.delete('test')
  // `?test=` sieht unschön aus; `?test` reicht.
  return url.toString().replace(/([?&]test)=(?=&|#|$)/, '$1')
}

/**
 * Dateiname im Testmodus mit Vorsilbe, damit nichts verwechselt wird.
 * @param {string} fileName
 * @param {boolean} [test]
 */
export function testFileName(fileName, test = isTestMode()) {
  return test && !fileName.startsWith('TEST_') ? `TEST_${fileName}` : fileName
}
