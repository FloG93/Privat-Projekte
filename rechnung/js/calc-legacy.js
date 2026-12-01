/**
 * ALTBESTAND: Rechnen der ersten Fassung (nur Stunden × Satz, Kleinunternehmer).
 * Wird nur noch von den Altmodulen (Übernahme, Alt-PDFs) benutzt; neu: calc.js.
 * Kleinunternehmer: keine Umsatzsteuer, die Summe ist der Endbetrag.
 */

/** @typedef {{ text: string, hours: number, rateCents: number }} Item */

/**
 * Betrag einer Position, kaufmännisch auf Cent gerundet.
 * Das `toFixed` schneidet Gleitkomma-Rauschen ab (0,1 h × 65 € bleibt 6,50 €).
 * @param {number} hours
 * @param {number} rateCents Stundensatz in Cent
 * @returns {number} Cent
 */
export function lineCents(hours, rateCents) {
  return Math.round(Number((hours * rateCents).toFixed(6)))
}

/**
 * @param {readonly Pick<Item, 'hours' | 'rateCents'>[]} items
 * @returns {number} Summe in Cent
 */
export function totalCents(items) {
  return items.reduce((sum, item) => sum + lineCents(item.hours, item.rateCents), 0)
}

/**
 * @param {readonly Pick<Item, 'hours'>[]} items
 * @returns {number} gesamte Stunden
 */
export function totalHours(items) {
  return Math.round(items.reduce((sum, item) => sum + item.hours, 0) * 1000) / 1000
}
