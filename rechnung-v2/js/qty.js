/**
 * Reine Funktionen für Bildschirm 06 (Menge und Betrag). Kein DOM.
 * Beträge in Cent, Mengen auf 0,5 genau (Baustelle: Halbstunden).
 */

export const QTY_MIN = 0.5
export const QTY_MAX = 24
export const QUICK = [0.5, 1, 2, 4, 8]

/**
 * Menge um einen Schritt ändern, begrenzt auf QTY_MIN…QTY_MAX.
 * @param {number} qty @param {number} delta
 */
export function stepQty(qty, delta) {
  return Math.min(QTY_MAX, Math.max(QTY_MIN, Math.round((qty + delta) * 100) / 100))
}

/** Menge mit deutschem Komma: 0,5 / 4. @param {number} n */
export function fmtQty(n) {
  return n.toLocaleString('de-DE', { maximumFractionDigits: 2 })
}

/** Cent als „1.234,50 €“ (geschütztes Leerzeichen vor €). @param {number} cents */
export function fmtEur(cents) {
  return (cents / 100).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €'
}

/** Nettobetrag in Cent. @param {number} qty @param {number} unitCents */
export function amountCents(qty, unitCents) {
  return Math.round(qty * unitCents)
}
