import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { DEFAULT_COMPANY, buildCancellation, emptyCustomer, helperPosition, issueInvoice, newOpenInvoice, positionFromEntry } from '../js/model.js'
import { yearStats } from '../js/stats.js'

/** @typedef {import('../js/model.js').CatalogEntry} CatalogEntry */
/** @type {CatalogEntry} */ const hecke = { id: 'c1', kind: 'work', text: 'Heckenschnitt', unit: 'Std.', unitCents: 4500, vatRate: 19, labor: true, helperRateCents: null }
/** @type {CatalogEntry} */ const pflaster = { id: 'c2', kind: 'work', text: 'Pflasterarbeiten', unit: 'Std.', unitCents: 5200, vatRate: 19, labor: true, helperRateCents: null }
/** @type {CatalogEntry} */ const gruen = { id: 'c3', kind: 'disposal', text: 'Grünschnitt', unit: 'm³', unitCents: 3000, vatRate: 19, labor: false, helperRateCents: null }

const company = {
  ...DEFAULT_COMPANY, name: 'Max', street: 'S 1', zip: '1', city: 'O', taxNumber: '1', taxPeriods: [{ from: '2025-01-01', mode: /** @type {const} */ ('regular') }],
}
const berger = { ...emptyCustomer(), id: 'k1', name: 'Familie Berger', street: 'W 4', city: 'F' }
const schmidt = { ...emptyCustomer(), id: 'k2', name: 'Schmidt GmbH', street: 'R 18', city: 'F', kind: /** @type {const} */ ('business') }

/** @type {import('../js/model.js').Invoice[]} */
const invoices = []
/**
 * @param {typeof berger} customer
 * @param {import('../js/model.js').Position[]} positions
 * @param {string} date
 */
function issue(customer, positions, date) {
  const open = newOpenInvoice(customer.id)
  open.positions.push(...positions)
  const issued = issueInvoice(open, { company, customer, invoices, issueDate: date })
  invoices.push(issued)
  return issued
}
const own = positionFromEntry(hecke, 4, '2026-03-09')
const a = issue(berger, [own, helperPosition(own, 2, 3.5, 3500), positionFromEntry(gruen, 2, '2026-03-09')], '2026-03-10')
const b = issue(schmidt, [positionFromEntry(pflaster, 8, '2026-03-19')], '2026-03-20')
const c = issue(berger, [positionFromEntry(hecke, 4, '2026-04-01')], '2026-04-02')
invoices.push(buildCancellation(c, { company, invoices, issueDate: '2026-04-03' }))
issue(berger, [positionFromEntry(hecke, 1, '2025-11-01')], '2025-11-02')
const openInvoice = newOpenInvoice('k1')
openInvoice.positions.push(positionFromEntry(hecke, 9, '2026-11-30'))
invoices.push(openInvoice)
const payments = [
  { id: 'z1', invoiceId: a.id, date: '2026-04-05', cents: 57715 },
  { id: 'z2', invoiceId: b.id, date: '2026-05-02', cents: 24752 },
  { id: 'z3', invoiceId: c.id, date: '2026-04-02', cents: 21420 },
]
const stats = yearStats(invoices, payments, 2026, '2026-12-01')

describe('yearStats', () => {
  it('Prüfwerte der Testdaten', () => {
    assert.deepEqual([a.totals?.net, a.totals?.gross, b.totals?.gross], [48500, 57715, 49504])
  })
  it('Netto je Monat nach Rechnungsdatum', () => {
    assert.deepEqual(stats.netByMonth.byInvoice, [0, 0, 90100, 0, 0, 0, 0, 0, 0, 0, 0, 0])
    assert.equal(stats.revenueNet, 90100)
  })
  it('Netto je Monat nach Zahlungseingang, Teilzahlung anteilig', () => {
    assert.deepEqual(stats.netByMonth.byPayment, [0, 0, 0, 48500, 20800, 0, 0, 0, 0, 0, 0, 0])
  })
  it('Umsatzsteuer je Quartal in beiden Sichtweisen', () => {
    assert.deepEqual(stats.vatByQuarter.byInvoice, [17119, 0, 0, 0])
    assert.deepEqual(stats.vatByQuarter.byPayment, [0, 13167, 0, 0])
  })
  it('stornierte Rechnungen und Stornorechnungen zählen nicht', () => {
    assert.equal(stats.topCustomers.find((c) => c.customerId === 'k1')?.net, 48500)
  })
  it('Stunden getrennt nach eigenen und Helfern', () => {
    assert.deepEqual(stats.hours, { own: 12, helper: 7 })
  })
  it('offene und überfällige Beträge aus allen Jahren (2026: 247,52 €, 2025: 53,55 €)', () => {
    assert.deepEqual(stats.open, { count: 2, cents: 30107, overdueCount: 2, overdueCents: 30107 })
  })
  it('Offenes verschwindet nicht zum Jahreswechsel', () => {
    assert.deepEqual(yearStats(invoices, payments, 2027, '2027-01-02').open, stats.open)
  })
  it('Kunden, Tätigkeiten und Anteile', () => {
    assert.deepEqual(stats.topCustomers, [
      { customerId: 'k1', name: 'Familie Berger', hours: 11, net: 48500 },
      { customerId: 'k2', name: 'Schmidt GmbH', hours: 8, net: 41600 },
    ])
    assert.deepEqual(stats.byActivity, [{ text: 'Heckenschnitt', net: 42500 }, { text: 'Pflasterarbeiten', net: 41600 }, { text: 'Grünschnitt', net: 6000 }])
    assert.deepEqual(stats.shareByKind, { work: 84100, material: 0, travel: 0, disposal: 6000 })
  })
  it('ein Jahr ohne Rechnungen ergibt Nullen', () => {
    const empty = yearStats(invoices, payments, 2024, '2026-12-01')
    assert.equal(empty.revenueNet, 0)
    assert.deepEqual(empty.topCustomers, [])
  })
})

describe('Storno über den Jahreswechsel (Soll-Versteuerung)', () => {
  const list = /** @type {import('../js/model.js').Invoice[]} */ ([])
  const open = newOpenInvoice('k1')
  open.positions.push(positionFromEntry(hecke, 10, '2026-12-10'))
  const dec = issueInvoice(open, { company, customer: berger, invoices: list, issueDate: '2026-12-15' })
  list.push(dec)
  list.push(buildCancellation(dec, { company, invoices: list, issueDate: '2027-01-08' }))
  it('die Dezember-Rechnung bleibt im 4. Quartal 2026', () => {
    assert.equal(yearStats(list, [], 2026, '2027-01-10').vatByQuarter.byInvoice[3], 8550)
    assert.equal(yearStats(list, [], 2026, '2027-01-10').netByMonth.byInvoice[11], 45000)
  })
  it('die Berichtigung steht im 1. Quartal 2027', () => {
    assert.equal(yearStats(list, [], 2027, '2027-01-10').vatByQuarter.byInvoice[0], -8550)
  })
  it('Kunden und Offenes lassen beide weg', () => {
    const s = yearStats(list, [], 2026, '2027-01-10')
    assert.deepEqual([s.topCustomers.length, s.open.count], [0, 0])
  })
})
