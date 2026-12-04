/**
 * Begleittexte beim Teilen (Rechnung, Zahlungserinnerung): Vorlage aus den
 * Firmendaten mit Platzhaltern in geschweiften Klammern. Reine Funktionen.
 *
 * Platzhalter: {kunde} {nummer} {datum} {betrag} {offen} {faellig} {tage} {firma}
 */

import { formatDate, formatMoney } from './format.js'
import { dueDate, paidCents } from './model.js'

/** @typedef {import('./model.js').Invoice} Invoice */
/** @typedef {import('./model.js').Payment} Payment */

export const PLACEHOLDERS = /** @type {const} */ (['kunde', 'nummer', 'datum', 'betrag', 'offen', 'faellig', 'tage', 'firma'])
/** @typedef {typeof PLACEHOLDERS[number]} Placeholder */

/**
 * Werte der Platzhalter für eine erstellte Rechnung.
 * @param {Invoice} invoice
 * @param {readonly Payment[]} payments
 * @param {string} today JJJJ-MM-TT
 * @returns {Record<Placeholder, string>}
 */
export function textValues(invoice, payments, today) {
  const gross = invoice.totals?.gross ?? 0
  const due = dueDate(invoice)
  const days = Math.round((Date.parse(today) - Date.parse(due)) / 86_400_000)
  return {
    kunde: invoice.customer?.name ?? '',
    nummer: invoice.number ?? '',
    datum: formatDate(invoice.date ?? ''),
    betrag: formatMoney(gross),
    offen: formatMoney(Math.max(0, gross - paidCents(invoice.id, payments))),
    faellig: formatDate(due),
    tage: String(Math.max(0, days)),
    firma: invoice.company?.name ?? '',
  }
}

/**
 * Setzt die Werte ein. Unbekannte Platzhalter bleiben stehen (Tippfehler
 * fallen so auf), überzählige Leerzeilen am Ende verschwinden.
 * @param {string} template
 * @param {Record<string, string>} values
 */
export function fillTemplate(template, values) {
  return template
    .replace(/\{([a-zäöü]+)\}/gi, (match, /** @type {string} */ key) => Object.hasOwn(values, key.toLowerCase()) ? values[key.toLowerCase()] ?? match : match)
    .replace(/\s+$/, '')
}
