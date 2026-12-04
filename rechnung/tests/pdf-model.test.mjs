import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { DEFAULT_COMPANY, buildCancellation, emptyCustomer, helperPosition, issueInvoice, newOpenInvoice, positionFromEntry } from '../js/model.js'
import { buildPdfModel } from '../js/pdf-model.js'

const E = ' €'
/** @typedef {import('../js/model.js').CatalogEntry} CatalogEntry */
/** @type {CatalogEntry} */
const hecke = { id: 'c1', kind: 'work', text: 'Heckenschnitt', unit: 'Std.', unitCents: 4500, vatRate: 19, labor: true, helperRateCents: null }
/** @type {CatalogEntry} */
const anfahrt = { id: 'c2', kind: 'travel', text: 'Anfahrt Pauschale', unit: 'psch.', unitCents: 2500, vatRate: 19, labor: true, helperRateCents: null }
/** @type {CatalogEntry} */
const gruen = { id: 'c3', kind: 'disposal', text: 'Grünschnitt', unit: 'm³', unitCents: 3000, vatRate: 19, labor: false, helperRateCents: null }
/** @type {CatalogEntry} */
const samen = { id: 'c4', kind: 'material', text: 'Rasensamen', unit: 'kg', unitCents: 1290, vatRate: 7, labor: false, helperRateCents: null }
const company = {
  ...DEFAULT_COMPANY, name: 'Max Muster', street: 'Hauptstr. 1', zip: '79100', city: 'Freiburg', taxNumber: '12/345', iban: 'DE89370400440532013000',
  taxPeriods: [{ from: '2026-01-01', mode: /** @type {const} */ ('small') }, { from: '2026-12-01', mode: /** @type {const} */ ('regular') }],
}
const privat = { ...emptyCustomer(), id: 'k1', name: 'Familie Berger', street: 'Gartenweg 4', zip: '79100', city: 'Freiburg', customerNumber: 'K-12' }
const firma = { ...privat, id: 'k2', name: 'Schmidt GmbH', kind: /** @type {const} */ ('business') }

/**
 * @param {import('../js/model.js').Position[]} positions
 * @param {typeof privat} customer
 * @param {Partial<typeof company>} [over]
 */
function issued(positions, customer = privat, over = {}) {
  const inv = newOpenInvoice(customer.id)
  inv.positions.push(...positions)
  return issueInvoice(inv, { company: { ...company, ...over }, customer, invoices: [], issueDate: '2026-12-03' })
}
const mixed = () => [positionFromEntry(hecke, 4, '2026-12-01'), positionFromEntry(anfahrt, 1, '2026-12-01'), positionFromEntry(gruen, 2.5, '2026-12-02'), positionFromEntry(samen, 3, '2026-12-02')]

describe('buildPdfModel', () => {
  it('zwei Gruppen mit Zwischensummen bei gemischten Positionen', () => {
    const m = buildPdfModel(issued(mixed()))
    assert.deepEqual(m.groups.map((g) => [g.title, g.rows.length, g.subtotal]), [['Arbeits- und Fahrtkosten', 2, `205,00${E}`], ['Material und Entsorgung', 2, `113,70${E}`]])
    assert.deepEqual(m.groups.flatMap((g) => g.rows.map((r) => r.pos)), ['1', '2', '3', '4'])
  })
  it('eine Gruppe ohne Zwischensumme, wenn nur Arbeit', () => {
    const m = buildPdfModel(issued([positionFromEntry(hecke, 2, '2026-12-01')]))
    assert.deepEqual(m.groups.map((g) => [g.title, g.subtotal]), [['', null]])
  })
  it('Summen je Steuersatz', () => {
    assert.deepEqual(buildPdfModel(issued(mixed())).totals, [
      ['Summe netto', `318,70${E}`, false],
      ['zzgl. 19 % USt', `53,20${E}`, false],
      ['zzgl. 7 % USt', `2,71${E}`, false],
      ['Gesamtbetrag', `374,61${E}`, true],
    ])
  })
  it('Zeile: Datum, Menge, Einzelpreis, Satz, Netto', () => {
    const row = buildPdfModel(issued(mixed())).groups[1]?.rows[0]
    assert.deepEqual(row, { pos: '3', date: '02.12.2026', text: 'Grünschnitt', quantity: '2,5 m³', unitPrice: `30,00${E}`, vat: '19 %', net: `75,00${E}` })
  })
  it('§ 35a-Kasten bei Privatkunden, nicht bei Firmen oder abgeschaltet', () => {
    assert.deepEqual(buildPdfModel(issued(mixed())).boxes, [
      `Enthaltene Arbeits- und Fahrtkosten im Sinne von § 35a EStG: 205,00${E} netto zzgl. 38,95${E} USt = 243,95${E}. Die Steuerermäßigung setzt die unbare Zahlung auf das angegebene Konto voraus.`,
    ])
    assert.deepEqual(buildPdfModel(issued(mixed(), firma)).boxes, [])
    assert.deepEqual(buildPdfModel(issued(mixed(), privat, { show35a: false })).boxes, [])
  })
  it('Aufbewahrungshinweis nur bei Privatkunden', () => {
    const text = 'Sie sind gesetzlich verpflichtet, diese Rechnung zwei Jahre lang aufzubewahren (§ 14b Abs. 1 Satz 5 UStG).'
    assert.ok(buildPdfModel(issued(mixed())).notes.includes(text))
    assert.ok(!buildPdfModel(issued(mixed(), firma)).notes.includes(text))
    assert.ok(!buildPdfModel(issued(mixed(), privat, { retentionNotice: false })).notes.includes(text))
  })
  it('Helferzeile mit Mengentext', () => {
    const own = positionFromEntry(hecke, 3.5, '2026-12-01')
    const m = buildPdfModel(issued([own, helperPosition(own, 2, 3.5, 3500)]))
    assert.equal(m.groups[0]?.rows[1]?.quantity, '2 × 3,5 = 7 Std.')
    assert.equal(m.groups[0]?.rows[1]?.text, 'Heckenschnitt – Helfer')
  })
  it('Kleinunternehmer: keine USt-Zeilen, Hinweis nach § 19', () => {
    const m = buildPdfModel(issued([positionFromEntry(hecke, 2, '2026-11-20')]))
    assert.deepEqual(m.totals, [['Gesamtbetrag', `90,00${E}`, true]])
    assert.ok(m.notes.includes('Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.'))
    assert.equal(m.groups[0]?.rows[0]?.vat, '')
    assert.ok(m.boxes[0]?.startsWith(`Enthaltene Arbeits- und Fahrtkosten im Sinne von § 35a EStG: 90,00${E}. Die Steuerermäßigung`))
  })
  it('Zahlungsaufforderung mit Fälligkeit und Bankzeilen', () => {
    const m = buildPdfModel(issued(mixed()))
    assert.ok(m.notes.includes('Bitte überweisen Sie den Rechnungsbetrag bis zum 17.12.2026 (14 Tage) auf folgendes Konto.'))
    assert.deepEqual(m.bank.map(([label]) => label), ['Kontoinhaber', 'IBAN', 'Verwendungszweck'])
    assert.equal(m.bank[1]?.[1], 'DE89 3704 0044 0532 0130 00')
  })
  it('Kopf: Titel und Infoblock', () => {
    const m = buildPdfModel(issued(mixed()))
    assert.equal(m.title, 'Rechnung Nr. 2026-001')
    assert.deepEqual(m.info, [['Rechnungsnummer', '2026-001'], ['Rechnungsdatum', '03.12.2026'], ['Leistungszeitraum', '01.12.2026 – 02.12.2026'], ['Kundennummer', 'K-12']])
  })
  it('Stornorechnung: Titel, negative Beträge, keine Zahlungsaufforderung', () => {
    const original = issued(mixed())
    const storno = buildCancellation(original, { company, invoices: [original], issueDate: '2026-12-10' })
    const m = buildPdfModel(storno, original)
    assert.equal(m.title, 'Stornorechnung Nr. 2026-002 zu Rechnung 2026-001 vom 03.12.2026')
    assert.equal(m.isCancellation, true)
    assert.equal(m.totals[m.totals.length - 1]?.[1], `−374,61${E}`)
    assert.equal(m.groups[0]?.rows[0]?.quantity, '−4 Std.')
    assert.ok(m.notes.includes('Diese Stornorechnung hebt die Rechnung 2026-001 vollständig auf.'))
    assert.ok(!m.notes.some((n) => n.startsWith('Bitte überweisen')))
    assert.deepEqual(m.bank, [])
  })
  it('GiroCode: Betrag, Empfänger und Verwendungszweck der Rechnung', () => {
    const inv = issued(mixed())
    const lines = buildPdfModel(inv).giroCode?.split('\n') ?? []
    assert.equal(lines[0], 'BCD')
    assert.equal(lines[5], 'Max Muster')
    assert.equal(lines[6], 'DE89370400440532013000')
    assert.equal(lines[7], `EUR${((inv.totals?.gross ?? 0) / 100).toFixed(2)}`)
    assert.equal(lines[10], 'Rechnung 2026-001')
  })
  it('GiroCode entfällt: abgeschaltet, ohne IBAN, bei Storno', () => {
    assert.equal(buildPdfModel(issued(mixed(), privat, { giroCode: false })).giroCode, null)
    assert.equal(buildPdfModel(issued(mixed(), privat, { iban: '' })).giroCode, null)
    const original = issued(mixed())
    const storno = buildCancellation(original, { company, invoices: [original], issueDate: '2026-12-10' })
    assert.equal(buildPdfModel(storno, original).giroCode, null)
  })
  it('GiroCode bei älteren Firmen-Kopien ohne Schalter: an', () => {
    const inv = issued(mixed())
    const { giroCode, ...old } = /** @type {import('../js/model.js').Company} */ (inv.company)
    void giroCode
    assert.ok(buildPdfModel({ ...inv, company: /** @type {any} */ (old) }).giroCode)
  })
  it('wirft bei offener Rechnung', () => {
    assert.throws(() => buildPdfModel(newOpenInvoice('k1')), /erstellt/)
  })
})
