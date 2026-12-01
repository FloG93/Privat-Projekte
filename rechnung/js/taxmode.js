/**
 * Besteuerungsart nach Stichtag: Kleinunternehmer (§ 19 UStG) oder
 * Regelbesteuerung. Maßgeblich ist das Leistungsdatum (letzter Tag der
 * Leistung), nicht das Rechnungsdatum.
 */

/** @typedef {'small' | 'regular'} TaxMode `small` = Kleinunternehmer */
/** @typedef {{ from: string, mode: TaxMode }} TaxPeriod ab `from` (JJJJ-MM-TT) gilt `mode` */

/**
 * Welche Besteuerungsart gilt am Datum? Ohne passenden Zeitraum:
 * Kleinunternehmer – so war die App bisher, und so bleiben Altdaten richtig.
 * @param {readonly TaxPeriod[]} periods in beliebiger Reihenfolge
 * @param {string} dateISO
 * @returns {TaxMode}
 */
export function taxModeAt(periods, dateISO) {
  /** @type {TaxPeriod | null} */
  let current = null
  for (const period of periods) {
    if (period.from <= dateISO && (current === null || period.from >= current.from)) current = period
  }
  return current?.mode ?? 'small'
}

/**
 * Fallen die Leistungstage in verschiedene Besteuerungsarten? Dann muss die
 * Rechnung geteilt werden.
 * @param {readonly TaxPeriod[]} periods
 * @param {readonly string[]} datesISO
 * @returns {boolean}
 */
export function needsSplit(periods, datesISO) {
  return new Set(datesISO.map((date) => taxModeAt(periods, date))).size > 1
}
