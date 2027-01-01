/**
 * Demodaten (Felix GmbH) für den Testmodus der App und die V2-Prototypen.
 * Daten relativ zu heute: u. a. eine überfällige Rechnung (Krüger), eine noch
 * nicht fällige, eine Stornierung und zwei offene Rechnungen. Reine Funktion
 * ohne Speicher; `seedChanges` macht daraus Schreibvorgänge für die Ablage.
 * Rechnungen werden mit `issueInvoice` erstellt, wie in der App.
 */
import { DEFAULT_COMPANY, buildCancellation, helperPosition, issueInvoice, newId, newOpenInvoice, positionFromEntry } from './model.js'
import { addDays, todayISO } from './format.js'
import { issueQuote, newQuote } from './quote.js'

/** @typedef {import('./model.js').Company} Company */
/** @typedef {import('./model.js').Customer} Customer */
/** @typedef {import('./model.js').CatalogEntry} CatalogEntry */
/** @typedef {import('./model.js').Invoice} Invoice */
/** @typedef {import('./model.js').Payment} Payment */
/** @typedef {{ company: Company, customers: Customer[], catalog: CatalogEntry[], invoices: Invoice[], payments: Payment[] }} SeedData */

/** @param {Partial<Customer> & { name: string }} c @returns {Customer} */
function customer(c) {
  return { id: newId(), contact: '', street: '', zip: '', city: '', customerNumber: '', email: '', phone: '', kind: 'private', blocked: false, paymentDays: null, ...c }
}

/** @param {string} [today] @returns {SeedData} */
export function seedData(today = todayISO()) {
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
    const inv = issueInvoice({ ...newOpenInvoice(c.id), positions }, { company, customer: c, invoices, issueDate: ago(issueAgo) })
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
  return { company, customers: Object.values(k), catalog, invoices, payments }
}

/**
 * Angebote zu den Testdaten: eines wartet und läuft bald ab, eines ist Entwurf.
 * @param {SeedData} d
 * @param {string} [today]
 * @returns {import('./quote.js').Quote[]}
 */
export function seedQuotes(d, today = todayISO()) {
  const find = (/** @type {string} */ name) => /** @type {Customer} */ (d.customers.find((c) => c.name.includes(name)))
  const entry = (/** @type {string} */ text) => /** @type {CatalogEntry} */ (d.catalog.find((e) => e.text === text))
  const hofmann = find('Hofmann')
  const pflaster = positionFromEntry(entry('Pflaster verlegen'), 12, today)
  const sent = issueQuote(
    { ...newQuote(hofmann.id, addDays(today, -28)), title: 'Terrasse', positions: [pflaster, helperPosition(pflaster, 1, 12, 4000), positionFromEntry(entry('Pflastersand'), 3, today), positionFromEntry(entry('Anfahrt Pauschale'), 2, today)] },
    { company: d.company, customer: hofmann, quotes: [], today: addDays(today, -28) },
  )
  return [sent, { ...newQuote(find('Schmidt').id, today), title: 'Hecke', positions: [positionFromEntry(entry('Heckenschnitt'), 5, today)] }]
}

/**
 * Schreibvorgänge für die Ablage. `pdfFor` liefert den Archiv-Datensatz zu
 * einer erstellten Rechnung.
 * @param {SeedData} d @param {(invoice: Invoice, original?: Invoice) => Promise<import('./backup.js').PdfRecord>} pdfFor
 * @param {string} deviceId
 * @returns {Promise<import('./repo.js').Change[]>}
 */
export async function seedChanges(d, pdfFor, deviceId) {
  /** @type {import('./repo.js').Change[]} */
  const changes = [
    { store: 'settings', op: 'put', record: { ...d.company, id: 'company' } },
    { store: 'settings', op: 'put', record: { id: 'app', deviceId, askedTaxMode: true, lastBackupAt: new Date(Date.now() - 9 * 86_400_000).toISOString() } },
    ...d.customers.map((c) => /** @type {const} */ ({ store: 'customers', op: 'put', record: c })),
    ...d.catalog.map((c) => /** @type {const} */ ({ store: 'catalog', op: 'put', record: c })),
    ...d.payments.map((p) => /** @type {const} */ ({ store: 'payments', op: 'put', record: p })),
  ]
  for (const inv of d.invoices) {
    if (inv.status === 'issued') {
      const original = inv.cancels ? d.invoices.find((o) => o.id === inv.cancels) : undefined
      const pdf = await pdfFor(inv, original)
      changes.push({ store: 'invoices', op: 'put', record: { ...inv, pdfId: pdf.id } }, { store: 'pdfs', op: 'put', record: pdf })
    } else changes.push({ store: 'invoices', op: 'put', record: inv })
  }
  return changes
}
