/**
 * Ablauflogik des Baustellen-Prototyps (DOM-frei) auf dem Datenmodell der
 * laufenden App: Positionen, Summen, Tage, Helferzeile.
 */
import { invoiceTotals } from '../../rechnung/js/calc.js'
import { helperPosition, helperRate, positionFromEntry, serviceRange } from '../../rechnung/js/model.js'
import { taxModeAt } from '../../rechnung/js/taxmode.js'

/** @typedef {import('../../rechnung/js/model.js').Position} Position */
/** @typedef {import('../../rechnung/js/model.js').CatalogEntry} CatalogEntry */
/** @typedef {import('../../rechnung/js/model.js').Company} Company */
/** @typedef {import('../../rechnung/js/model.js').PositionKind} Kind */

export const UNDO_MS = 8000

/** @type {Record<Kind, { label: string, hint: string, ask: string }>} */
export const KINDS = {
  work: { label: 'Arbeit', hint: 'Stunden', ask: 'Wie lange?' },
  material: { label: 'Material', hint: 'Menge', ask: 'Wie viel?' },
  travel: { label: 'Anfahrt', hint: 'Fahrten', ask: 'Wie viele Fahrten?' },
  disposal: { label: 'Entsorgung', hint: 'Menge', ask: 'Wie viel?' },
}

/**
 * Summen wie auf der Rechnung (Besteuerung nach letztem Leistungstag).
 * @param {Company} company @param {readonly Position[]} positions @param {string} today
 */
export function totalsFor(company, positions, today) {
  const mode = taxModeAt(company.taxPeriods, serviceRange(positions).to || today)
  const t = invoiceTotals(positions, mode)
  return { net: t.net, tax: t.vat, gross: t.gross, labour35a: t.labor.gross, mode }
}

/** Nach Tagen gruppiert, neuester Tag zuerst. @param {readonly Position[]} positions */
export function groupByDay(positions) {
  /** @type {Map<string, Position[]>} */
  const map = new Map()
  for (const p of positions) map.set(p.date, [...(map.get(p.date) ?? []), p])
  return [...map.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([day, items]) => ({ day, items }))
}

/** @param {Date} dt */
export const isoDay = (dt) => `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`

/** ISO-Tag (JJJJ-MM-TT) lokal verschieben. @param {string} iso @param {number} days */
export function shiftDay(iso, days) {
  const [y, m, d] = iso.split('-').map(Number)
  return isoDay(new Date(y ?? 1970, (m ?? 1) - 1, (d ?? 1) + days))
}

/** TT.MM. oder mit Jahr. @param {string} iso @param {boolean} [year] */
export function fmtDay(iso, year = false) {
  const [y, m, d] = iso.split('-')
  return `${d}.${m}.${year ? `${y}` : ''}`
}
const WEEKDAYS = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag']
/** „Mittwoch, 03.12.2026“. @param {string} iso */
export function fmtLongDay(iso) {
  const [y, m, d] = iso.split('-').map(Number)
  return `${WEEKDAYS[new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1).getDay()]}, ${fmtDay(iso, true)}`
}

/** @param {number} n */
export const fmtNum = (n) => n.toLocaleString('de-DE', { maximumFractionDigits: 2 })

/**
 * Neue Position(en). Mit Helfern kommt eine eigene Zeile dazu (`pairedWith`),
 * die Preis und Steuer der Tätigkeit übernimmt.
 * @param {{ entry: CatalogEntry, qty: number, day: string, company: Company, helpers?: { count: 1 | 2 | 3, hoursEach: number } | undefined }} a
 * @returns {Position[]}
 */
export function buildPositions({ entry, qty, day, company, helpers }) {
  const own = positionFromEntry(entry, qty, day)
  if (helpers && entry.kind === 'work') return [own, helperPosition(own, helpers.count, helpers.hoursEach, helperRate(entry, company))]
  return [own]
}

/** Menge-Zelle wie auf dem PDF: Helferzeilen „2 × 4 = 8 Std.“. @param {Position} p */
export function quantityCell(p) {
  if (p.helper) return `${p.helper.count} × ${fmtNum(p.helper.hoursEach)} = ${fmtNum(p.quantity)} Std.`
  return `${fmtNum(p.quantity)} ${p.unit}`
}
