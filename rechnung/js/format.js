/**
 * Zahlen, Beträge und Datum lesen und anzeigen – deutsch (Komma, 1.234,50 €).
 * Kein DOM, kein Intl: Das Ergebnis ist in Node, im Browser und im PDF gleich.
 * Beträge laufen intern immer in Cent (ganze Zahlen), nie als Kommazahl.
 */

/**
 * Liest eine Zahl mit deutschem Komma oder englischem Punkt.
 * „1.234,5“ → 1234.5, „12.5“ → 12.5, „1.234“ → 1234 (Punkt vor genau drei
 * Ziffern ist ein Tausenderpunkt).
 * @param {string} text
 * @returns {number | null} null bei leerem oder unlesbarem Text
 */
export function parseNum(text) {
  let s = text.trim().replace(/\s+/g, '').replace(/€$/, '')
  if (s === '') return null
  if (s.includes(',')) {
    s = s.replace(/\./g, '').replace(',', '.')
  } else if (/^\d{1,3}(\.\d{3})+$/.test(s)) {
    s = s.replace(/\./g, '')
  }
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null
  const value = Number(s)
  return Number.isFinite(value) ? value : null
}

/**
 * Liest Stunden: „1,5“, „1.5“ oder „1:30“ (= 1,5 Stunden).
 * @param {string} text
 * @returns {number | null} null bei Unsinn oder negativen Werten
 */
export function parseHours(text) {
  const clock = /^(\d+):([0-5]\d)$/.exec(text.trim())
  if (clock) return Number(clock[1]) + Number(clock[2]) / 60
  const value = parseNum(text)
  return value !== null && value >= 0 ? value : null
}

/**
 * Liest einen Eurobetrag und liefert Cent.
 * @param {string} text „65“, „65,5“ oder „1.234,56 €“
 * @returns {number | null} null bei Unsinn oder negativen Werten
 */
export function parseMoney(text) {
  const value = parseNum(text)
  if (value === null || value < 0) return null
  return Math.round(Number((value * 100).toFixed(6)))
}

/**
 * Gruppiert die Ziffern einer ganzen Zahl mit Tausenderpunkt.
 * @param {string} digits nur Ziffern
 */
function groupThousands(digits) {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.')
}

/**
 * @param {number} cents
 * @returns {string} z. B. „1.234,50 €“ (mit geschütztem Leerzeichen)
 */
export function formatMoney(cents) {
  const negative = cents < 0
  const abs = Math.abs(Math.round(cents))
  const euros = Math.floor(abs / 100)
  const rest = String(abs % 100).padStart(2, '0')
  return `${negative ? '−' : ''}${groupThousands(String(euros))},${rest} €`
}

/**
 * Betrag ohne Währungszeichen, für Eingabefelder („65,5“ → „65,50“).
 * @param {number} cents
 */
export function moneyInput(cents) {
  const euros = Math.floor(cents / 100)
  const rest = String(cents % 100).padStart(2, '0')
  return `${euros},${rest}`
}

/**
 * Stunden mit höchstens zwei Nachkommastellen, ohne überflüssige Nullen.
 * @param {number} hours
 * @returns {string} „1,5“, „7,25“, „8“
 */
export function formatHours(hours) {
  const rounded = Math.round(hours * 100) / 100
  return String(rounded).replace('.', ',')
}

/**
 * @param {string} iso „2026-11-29“
 * @returns {string} „29.11.2026“; leer bleibt leer
 */
export function formatDate(iso) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  return match ? `${match[3]}.${match[2]}.${match[1]}` : iso
}

/**
 * Heutiges Datum in Ortszeit.
 * @param {Date} [now]
 * @returns {string} „2026-11-29“
 */
export function todayISO(now = new Date()) {
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${now.getFullYear()}-${month}-${day}`
}

/**
 * Addiert Tage zu einem Datum (Kalendertage, ohne Sommerzeit-Fehler).
 * @param {string} iso „2026-11-29“
 * @param {number} days
 * @returns {string} „2026-12-13“
 */
export function addDays(iso, days) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  if (!match) return iso
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + days))
  return date.toISOString().slice(0, 10)
}

/**
 * Ist das ein echtes Kalenderdatum im Format JJJJ-MM-TT?
 * @param {string} iso
 */
export function isValidDate(iso) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  if (!match) return false
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])))
  return date.toISOString().slice(0, 10) === iso
}
