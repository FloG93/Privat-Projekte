/**
 * Ablauflogik des Prototyps (DOM-frei): Positionen, Summen, Gruppierung,
 * Helferzeile, Rückgängig. Beträge in Cent, USt 19 % auf die Summe.
 */

export const VAT_RATE = 0.19
export const HELPER_RATE_CENTS = 3500
export const UNDO_MS = 8000

/** @typedef {'arbeit'|'material'|'anfahrt'|'entsorgung'} Kind */
/** @typedef {{ id: string, kind: Kind, text: string, qty: number, unit: string, unitCents: number, day: string, group: string }} Position */
/** @typedef {{ id: string, kind: Kind, text: string, unit: string, cents: number }} CatalogEntry */

/** @type {Record<Kind, { label: string, hint: string, ask: string }>} */
export const KINDS = {
  arbeit: { label: 'Arbeit', hint: 'Stunden', ask: 'Wie lange?' },
  material: { label: 'Material', hint: 'Menge', ask: 'Wie viel?' },
  anfahrt: { label: 'Anfahrt', hint: 'Fahrten', ask: 'Wie viele Fahrten?' },
  entsorgung: { label: 'Entsorgung', hint: 'Menge', ask: 'Wie viel?' },
}

/** Arbeit und Anfahrt zählen als Arbeitskosten nach § 35a EStG. @param {Kind} k */
export const isLabour = (k) => k === 'arbeit' || k === 'anfahrt'

/** @param {Pick<Position, 'qty'|'unitCents'>} p */
export const lineNet = (p) => Math.round(p.qty * p.unitCents)

/** @param {Position[]} positions */
export function totals(positions) {
  const net = positions.reduce((s, p) => s + lineNet(p), 0)
  const tax = Math.round(net * VAT_RATE)
  const labourNet = positions.filter((p) => isLabour(p.kind)).reduce((s, p) => s + lineNet(p), 0)
  return { net, tax, gross: net + tax, labour35a: labourNet + Math.round(labourNet * VAT_RATE) }
}

/** Nach Tagen gruppiert, neuester Tag zuerst. @param {Position[]} positions */
export function groupByDay(positions) {
  /** @type {Map<string, Position[]>} */
  const map = new Map()
  for (const p of positions) map.set(p.day, [...(map.get(p.day) ?? []), p])
  return [...map.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([day, items]) => ({ day, items }))
}

/** ISO-Tag (JJJJ-MM-TT) lokal verschieben. @param {string} iso @param {number} days */
export function shiftDay(iso, days) {
  const [y, m, d] = iso.split('-').map(Number)
  const dt = new Date(y ?? 1970, (m ?? 1) - 1, (d ?? 1) + days)
  return isoDay(dt)
}
/** @param {Date} dt */
export const isoDay = (dt) => `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`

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

let seq = 0
/** @param {string} prefix */
export const newId = (prefix) => `${prefix}${Date.now().toString(36)}${(seq++).toString(36)}`

/**
 * Neue Position(en). Mit Helfern kommt eine eigene Zeile dazu, beide
 * teilen sich `group` – so nimmt Rückgängig beide zurück.
 * @param {{ entry: CatalogEntry, qty: number, day: string, helpers?: { count: number, hoursEach: number } }} a
 * @returns {Position[]}
 */
export function buildPositions({ entry, qty, day, helpers }) {
  const group = newId('g')
  /** @type {Position[]} */
  const out = [{ id: newId('p'), kind: entry.kind, text: entry.text, qty, unit: entry.unit, unitCents: entry.cents, day, group }]
  if (helpers && entry.kind === 'arbeit' && helpers.count > 0) {
    out.push({ id: newId('p'), kind: 'arbeit', text: `${entry.text} – Helfer, ${helpers.count} × ${fmtNum(helpers.hoursEach)}`, qty: helpers.count * helpers.hoursEach, unit: entry.unit, unitCents: HELPER_RATE_CENTS, day, group })
  }
  return out
}

/** @param {number} n */
export const fmtNum = (n) => n.toLocaleString('de-DE', { maximumFractionDigits: 2 })

/** Positionen ohne die Gruppe `group` (Rückgängig). @param {Position[]} positions @param {string} group */
export const withoutGroup = (positions, group) => positions.filter((p) => p.group !== group)

/** Was auf Prüfen noch fehlt. @param {{ name: string, street: string, zip: string, city: string }} c @param {Position[]} positions @returns {string[]} */
export function missingForInvoice(c, positions) {
  /** @type {string[]} */
  const m = []
  if (!c.name.trim()) m.push('Name')
  if (!c.street.trim() || !c.zip.trim() || !c.city.trim()) m.push('Anschrift')
  if (positions.length === 0) m.push('Positionen')
  return m
}
