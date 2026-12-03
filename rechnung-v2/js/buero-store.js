/**
 * Datenhaltung des Büro-Prototyps. Benutzt die Fachlogik der laufenden App
 * (`rechnung/js/`: Modell, Rechnen, Statistik, Datenschutz) unverändert – V2
 * ändert nur die Oberfläche. Die Demodaten liegen nur im Browser
 * (localStorage „rechnung-v2.buero“).
 */
import { DEFAULT_COMPANY, buildCancellation, copyPositions, helperPosition, issueInvoice, newId, newOpenInvoice, positionFromEntry } from '../../rechnung/js/model.js'
import { addDays, todayISO } from '../../rechnung/js/format.js'

/** @typedef {import('../../rechnung/js/model.js').Company} Company */
/** @typedef {import('../../rechnung/js/model.js').Customer} Customer */
/** @typedef {import('../../rechnung/js/model.js').CatalogEntry} CatalogEntry */
/** @typedef {import('../../rechnung/js/model.js').Invoice} Invoice */
/** @typedef {import('../../rechnung/js/model.js').Payment} Payment */
/** @typedef {{ id: string, at: string, reason: string, data: string }} Snapshot */
/**
 * @typedef {object} Data
 * @property {'hell'|'dunkel'} theme
 * @property {Company} company
 * @property {Customer[]} customers
 * @property {CatalogEntry[]} catalog
 * @property {Invoice[]} invoices
 * @property {Payment[]} payments
 * @property {string | null} lastBackup ISO-Zeitpunkt
 * @property {Snapshot[]} snapshots
 */

const KEY = 'rechnung-v2.buero'
export const SNAPSHOT_KEEP = 5

/** @param {Partial<Customer> & { name: string }} c @returns {Customer} */
function customer(c) {
  return { id: newId(), contact: '', street: '', zip: '', city: '', customerNumber: '', email: '', phone: '', kind: 'private', blocked: false, paymentDays: null, ...c }
}

/** @returns {Data} */
export function seed() {
  const today = todayISO()
  const ago = (/** @type {number} */ n) => addDays(today, -n)
  /** @type {Company} */
  const company = { ...DEFAULT_COMPANY, name: 'Felix GmbH', street: 'Werkstattweg 5', zip: '53111', city: 'Bonn', email: 'info@felix-gmbh.example', phone: '0228 123456', taxNumber: '205/5742/1234',
    iban: 'DE89370400440532013000', bic: 'COBADEFFXXX', bank: 'Commerzbank', paymentDays: 14, helperRateCents: 3500, taxPeriods: [{ from: '2020-01-01', mode: 'regular' }] }
  const k = {
    yilmaz: customer({ name: 'Familie Yılmaz', street: 'Lindenweg 4', zip: '53115', city: 'Bonn', phone: '0151 2345678' }),
    schulz: customer({ name: 'Schulz Immobilien GmbH', kind: 'business', street: 'Hafenstraße 12', zip: '53111', city: 'Bonn', email: 'buero@schulz.example' }),
    hofmann: customer({ name: 'Ute Hofmann', street: 'Rosenweg 9', zip: '53129', city: 'Bonn' }),
    becker: customer({ name: 'Peter Becker', street: 'Am Hang 2', zip: '53173', city: 'Bonn' }),
    weber: customer({ name: 'Familie Weber', street: 'Birkenallee 15', zip: '53175', city: 'Bonn' }),
    lange: customer({ name: 'Inge Lange', street: 'Gartenstraße 7', zip: '53113', city: 'Bonn' }),
    krueger: customer({ name: 'Krüger Hausverwaltung', kind: 'business', street: 'Markt 3', zip: '53111', city: 'Bonn' }),
    neumann: customer({ name: 'Familie Neumann', street: 'Kastanienweg 21', zip: '53117', city: 'Bonn' }),
    schmidt: customer({ name: 'Jonas Schmidt', street: 'Ringstraße 8', zip: '53119', city: 'Bonn' }),
  }
  /** @type {(kind: CatalogEntry['kind'], text: string, unit: string, unitCents: number, vatRate: CatalogEntry['vatRate'], labor: boolean, helperRateCents?: number | null) => CatalogEntry} */
  const entry = (kind, text, unit, unitCents, vatRate, labor, helperRateCents = null) => ({ id: newId(), kind, text, unit, unitCents, vatRate, labor, helperRateCents })
  const hecke = entry('work', 'Heckenschnitt', 'Std.', 4500, 19, true)
  const rasen = entry('work', 'Rasen mähen', 'Std.', 4000, 19, true)
  const pflaster = entry('work', 'Pflaster verlegen', 'Std.', 5500, 19, true, 4000)
  const sand = entry('material', 'Pflastersand', 'm³', 3800, 19, false)
  const mulch = entry('material', 'Rindenmulch', 'Sack', 650, 7, false)
  const anfahrt = entry('travel', 'Anfahrt Pauschale', 'psch.', 2500, 19, true)
  const gruen = entry('disposal', 'Grünschnitt', 'm³', 3500, 19, false)
  const catalog = [hecke, rasen, pflaster, sand, mulch, anfahrt, gruen]
  /** @type {Invoice[]} */
  const invoices = []
  /** @type {Payment[]} */
  const payments = []
  /**
   * @param {Customer} c @param {[CatalogEntry, number, number, [1|2|3, number]?][]} lines [Eintrag, Menge, Tage zurück, Helfer]
   * @param {number} issueAgo @param {number | null} paidAgo
   */
  const add = (c, lines, issueAgo, paidAgo) => {
    const positions = lines.flatMap(([e, q, d, h]) => {
      const own = positionFromEntry(e, q, ago(d))
      return h ? [own, helperPosition(own, h[0], h[1], e.helperRateCents ?? company.helperRateCents)] : [own]
    })
    const open = { ...newOpenInvoice(c.id), positions }
    const inv = issueInvoice(open, { company, customer: c, invoices, issueDate: ago(issueAgo) })
    invoices.push(inv)
    if (paidAgo !== null && inv.totals) payments.push({ id: newId(), invoiceId: inv.id, date: ago(paidAgo), cents: inv.totals.gross })
    return inv
  }
  add(k.schulz, [[hecke, 6, 300], [anfahrt, 1, 300]], 298, 280)
  add(k.weber, [[hecke, 4, 250], [sand, 2, 250], [gruen, 1, 250]], 248, 230)
  add(k.becker, [[pflaster, 8, 200, [2, 4]], [sand, 1, 200]], 198, 185)
  const lange = add(k.lange, [[rasen, 3, 150]], 149, null)
  invoices.push(buildCancellation(lange, { company, invoices, issueDate: ago(140) }))
  add(k.yilmaz, [[hecke, 4, 70, [1, 4]], [anfahrt, 1, 70], [mulch, 6, 70]], 68, 50)
  add(k.krueger, [[hecke, 10, 45], [gruen, 2, 45]], 40, null)
  add(k.neumann, [[rasen, 2, 9]], 8, null)
  invoices.push({ ...newOpenInvoice(k.yilmaz.id, 'Hecke Dezember'), positions: [positionFromEntry(hecke, 4, ago(1)), positionFromEntry(hecke, 3, ago(0))] })
  invoices.push({ ...newOpenInvoice(k.schulz.id), positions: [positionFromEntry(pflaster, 6, ago(2))] })
  return { theme: 'hell', company, customers: Object.values(k), catalog, invoices, payments, lastBackup: new Date(Date.now() - 9 * 86_400_000).toISOString(), snapshots: [] }
}

/** @returns {Data} */
export function load() {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const d = /** @type {Data} */ (JSON.parse(raw))
      if (d && d.company && Array.isArray(d.invoices) && Array.isArray(d.customers)) return d
    }
  } catch { /* ohne Speicher weiter */ }
  return seed()
}

/** @param {Data} d */
export function save(d) {
  try { localStorage.setItem(KEY, JSON.stringify(d)) } catch { /* ignorieren */ }
}

/** Nur die Fachdaten (ohne Zwischenstände, Thema). @param {Data} d */
export function core(d) {
  return { company: d.company, customers: d.customers, catalog: d.catalog, invoices: d.invoices, payments: d.payments }
}

/**
 * Zwischenstand vor einer Änderung (Zahlung, Storno, Einspielen …).
 * @param {Data} d @param {string} reason
 */
export function snapshot(d, reason) {
  d.snapshots.unshift({ id: newId(), at: new Date().toISOString(), reason, data: JSON.stringify(core(d)) })
  d.snapshots.length = Math.min(d.snapshots.length, SNAPSHOT_KEEP)
}

/** @param {Data} d @param {ReturnType<typeof core>} c */
export function applyCore(d, c) {
  d.company = c.company; d.customers = c.customers; d.catalog = c.catalog; d.invoices = c.invoices; d.payments = c.payments
}

export { copyPositions }
