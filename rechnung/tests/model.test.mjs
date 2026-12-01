import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  DEFAULT_COMPANY, buildCancellation, copyPositions, defaultsForKind, dueDate, emptyCustomer, helperPosition,
  helperRate, invoiceState, issueInvoice, lastIssuedFor, newOpenInvoice, nextInvoiceNumber, positionFromEntry,
  quantityStep, quickQuantities, serviceRange, validateIssue,
} from '../js/model.js'

/** @typedef {import('../js/model.js').CatalogEntry} CatalogEntry */
/** @type {CatalogEntry} */
const hecke = { id: 'c1', kind: 'work', text: 'Heckenschnitt', unit: 'Std.', unitCents: 4500, vatRate: 19, labor: true, helperRateCents: null }
/** @type {CatalogEntry} */
const anfahrt = { id: 'c2', kind: 'travel', text: 'Anfahrt Pauschale', unit: 'psch.', unitCents: 2500, vatRate: 19, labor: true, helperRateCents: null }

const company = {
  ...DEFAULT_COMPANY, name: 'Max Muster', street: 'Hauptstr. 1', zip: '12345', city: 'Musterstadt', taxNumber: '12/345',
  iban: 'DE89 3704 0044 0532 0130 00',
  taxPeriods: [{ from: '2026-01-01', mode: /** @type {const} */ ('small') }, { from: '2026-12-01', mode: /** @type {const} */ ('regular') }],
}
const customer = { ...emptyCustomer(), id: 'k1', name: 'Familie Berger', street: 'Gartenweg 4', zip: '79100', city: 'Freiburg' }

function openInvoice() {
  const inv = newOpenInvoice('k1')
  inv.positions.push(positionFromEntry(hecke, 4, '2026-12-01'), positionFromEntry(anfahrt, 1, '2026-12-02'))
  return inv
}
const ctx = { company, customer, invoices: [], issueDate: '2026-12-02', now: new Date('2026-12-02T18:00:00Z') }

describe('Positionen', () => {
  it('Helferzeile: eigener Text, Menge Anzahl × Stunden, gekoppelt', () => {
    const own = positionFromEntry(hecke, 4, '2026-12-02')
    const helper = helperPosition(own, 2, 3.5, 3500)
    assert.deepEqual([helper.text, helper.quantity, helper.pairedWith, helper.labor, helper.unitCents], ['Heckenschnitt – Helfer', 7, own.id, true, 3500])
    assert.deepEqual(helper.helper, { count: 2, hoursEach: 3.5 })
    assert.equal(helperPosition(own, 3, 1 / 3, 3500).quantity, 1)
  })
  it('Helfer-Satz: eigener Satz der Tätigkeit, sonst der allgemeine', () => {
    assert.equal(helperRate(hecke, { ...DEFAULT_COMPANY, helperRateCents: 3500 }), 3500)
    assert.equal(helperRate({ ...hecke, helperRateCents: 3900 }, { ...DEFAULT_COMPANY, helperRateCents: 3500 }), 3900)
    assert.equal(helperRate(null, { ...DEFAULT_COMPANY, helperRateCents: 3500 }), 3500)
  })
  it('copyPositions vergibt neue Kennungen und hängt Helferzeilen um', () => {
    const own = positionFromEntry(hecke, 4, '2026-12-02')
    const copies = copyPositions([own, helperPosition(own, 1, 4, 3500)], '2026-12-09')
    assert.equal(copies[1]?.pairedWith, copies[0]?.id)
    assert.notEqual(copies[0]?.id, own.id)
    assert.equal(copies[0]?.date, '2026-12-09')
  })
  it('Vorgaben je Art, Schrittweite und Schnellwahl', () => {
    assert.deepEqual(defaultsForKind('work'), { unit: 'Std.', labor: true })
    assert.deepEqual(defaultsForKind('travel'), { unit: 'psch.', labor: true })
    assert.deepEqual(defaultsForKind('material'), { unit: 'Stück', labor: false })
    assert.deepEqual(defaultsForKind('disposal'), { unit: 'm³', labor: false })
    assert.equal(quantityStep('Std.'), 0.25)
    assert.equal(quantityStep('m³'), 0.5)
    assert.equal(quantityStep('Sack'), 1)
    assert.deepEqual(quickQuantities('Std.'), [0.5, 1, 2, 4, 8])
    assert.deepEqual(quickQuantities('km'), [10, 20, 35, 50])
    assert.deepEqual(quickQuantities('m³'), [0.5, 1, 2, 3])
    assert.deepEqual(quickQuantities('Stück'), [1, 2, 5, 10])
  })
  it('serviceRange liefert ersten und letzten Leistungstag', () => {
    assert.deepEqual(serviceRange(openInvoice().positions), { from: '2026-12-01', to: '2026-12-02' })
    assert.deepEqual(serviceRange([]), { from: '', to: '' })
  })
})

describe('Rechnung erstellen', () => {
  it('lässt eine vollständige Rechnung durch', () => {
    assert.deepEqual(validateIssue(openInvoice(), ctx), [])
  })
  it('verlangt Aufteilen bei Leistungen beiderseits des Stichtags', () => {
    const inv = newOpenInvoice('k1')
    inv.positions.push(positionFromEntry(hecke, 2, '2026-11-30'), positionFromEntry(hecke, 2, '2026-12-01'))
    assert.ok(validateIssue(inv, ctx).some((e) => e.includes('Stichtag')))
  })
  it('Rechnungsdatum nicht vor dem letzten Leistungsdatum', () => {
    assert.ok(validateIssue(openInvoice(), { ...ctx, issueDate: '2026-12-01' }).some((e) => e.includes('Leistungsdatum')))
  })
  it('weist eine falsche IBAN ab', () => {
    assert.ok(validateIssue(openInvoice(), { ...ctx, company: { ...company, iban: 'DE89 3704 0044 0532 0130 01' } }).some((e) => e.includes('IBAN')))
  })
  it('verlangt Stammdaten, Kunde und Positionen', () => {
    assert.ok(validateIssue(openInvoice(), { ...ctx, company: { ...company, taxNumber: '' } }).some((e) => e.includes('Steuernummer')))
    assert.ok(validateIssue(openInvoice(), { ...ctx, customer: { ...customer, street: '' } }).some((e) => e.includes('Kunde')))
    assert.ok(validateIssue(newOpenInvoice('k1'), ctx).some((e) => e.includes('mindestens eine Position')))
  })
  it('erstellt mit Nummer, Steuerart nach Leistungsdatum, Kopien und Summen', () => {
    const issued = issueInvoice(openInvoice(), ctx)
    assert.deepEqual([issued.status, issued.number, issued.date, issued.taxMode, issued.totals?.gross], ['issued', '2026-001', '2026-12-02', 'regular', 24395])
    assert.equal(issued.customer?.name, 'Familie Berger')
    assert.equal(issued.company?.name, 'Max Muster')
    assert.equal(issued.paymentDays, 14)
    assert.equal(issueInvoice(openInvoice(), { ...ctx, customer: { ...customer, paymentDays: 30 } }).paymentDays, 30)
  })
  it('wirft, statt eine unvollständige Rechnung zu erstellen', () => {
    assert.throws(() => issueInvoice(newOpenInvoice('k1'), ctx), /mindestens eine Position/)
  })
  it('Kleinunternehmer-Zeitraum ergibt taxMode small', () => {
    const inv = newOpenInvoice('k1')
    inv.positions.push(positionFromEntry(hecke, 2, '2026-11-20'))
    const issued = issueInvoice(inv, { ...ctx, issueDate: '2026-11-21' })
    assert.deepEqual([issued.taxMode, issued.totals?.vat], ['small', 0])
  })
})

describe('Nummern', () => {
  it('zählt nur erstellte Rechnungen des Jahres', () => {
    const issued = issueInvoice(openInvoice(), ctx)
    const open = { ...newOpenInvoice('k1'), number: null }
    assert.equal(nextInvoiceNumber([issued, open], '2026-12-05', 1), '2026-002')
    assert.equal(nextInvoiceNumber([issued], '2027-01-02', 1), '2027-001')
    assert.equal(nextInvoiceNumber([], '2026-03-01', 12), '2026-012')
  })
})

describe('Storno und Zustand', () => {
  const issued = issueInvoice(openInvoice(), ctx)
  const storno = buildCancellation(issued, { company, invoices: [issued], issueDate: '2026-12-10', now: ctx.now })
  it('Stornorechnung: nächste Nummer, Bezug, negative Beträge', () => {
    assert.deepEqual([storno.number, storno.cancels, storno.taxMode, storno.totals?.gross, storno.status], ['2026-002', issued.id, 'regular', -24395, 'issued'])
    assert.ok(storno.positions.every((p) => p.quantity < 0))
  })
  it('Zustände werden abgeleitet', () => {
    assert.equal(invoiceState(issued, [issued, storno], [], '2026-12-20'), 'cancelled')
    assert.equal(invoiceState(storno, [issued, storno], [], '2026-12-20'), 'cancellation')
    assert.equal(invoiceState(issued, [issued], [], '2026-12-10'), 'issued')
    assert.equal(invoiceState(issued, [issued], [], '2026-12-31'), 'overdue')
    assert.equal(invoiceState(issued, [issued], [{ id: 'z', invoiceId: issued.id, date: '2026-12-05', cents: 24395 }], '2026-12-31'), 'paid')
    assert.equal(invoiceState(issued, [issued], [{ id: 'z', invoiceId: issued.id, date: '2026-12-05', cents: 10000 }], '2026-12-31'), 'overdue')
    assert.equal(invoiceState(newOpenInvoice('k1'), [], [], '2026-12-31'), 'open')
  })
  it('eine Rechnung wird nur einmal storniert, eine Stornorechnung gar nicht', () => {
    // Doppelklick oder ein zweiter Tab mit veralteten Daten
    assert.throws(() => buildCancellation(issued, { company, invoices: [issued, storno], issueDate: '2026-12-11', now: ctx.now }), /schon storniert/)
    assert.throws(() => buildCancellation(storno, { company, invoices: [issued, storno], issueDate: '2026-12-11', now: ctx.now }), /Stornorechnung/)
    assert.throws(() => buildCancellation({ ...newOpenInvoice('k1') }, { company, invoices: [], issueDate: '2026-12-11', now: ctx.now }), /nicht erstellt/)
  })
  it('Storno einer Kleinunternehmer-Rechnung bleibt Kleinunternehmer', () => {
    const inv = newOpenInvoice('k1')
    inv.positions.push(positionFromEntry(hecke, 2, '2026-11-20'))
    const small = issueInvoice(inv, { ...ctx, issueDate: '2026-11-21' })
    assert.equal(buildCancellation(small, { company, invoices: [small], issueDate: '2026-12-15', now: ctx.now }).taxMode, 'small')
  })
  it('Fälligkeit und letzte Rechnung an einen Kunden', () => {
    assert.equal(dueDate(issued), '2026-12-16')
    assert.equal(lastIssuedFor('k1', [issued, storno]), null) // storniert
    const other = issueInvoice(openInvoice(), { ...ctx, invoices: [issued, storno], issueDate: '2026-12-12' })
    assert.equal(lastIssuedFor('k1', [issued, storno, other])?.id, other.id)
  })
})

describe('Wie beim letzten Mal aus einer Kleinunternehmer-Rechnung', () => {
  it('setzt den Steuersatz aus dem Katalog, sonst 19 %', async () => {
    const { repeatPositions } = await import('../js/model.js')
    const fromCatalog = { ...positionFromEntry(hecke, 2, '2026-10-01'), vatRate: 0 }
    const free = { ...positionFromEntry(hecke, 1, '2026-10-01'), vatRate: 0, catalogId: null }
    const last = { ...newOpenInvoice('k1'), status: /** @type {const} */ ('issued'), taxMode: /** @type {const} */ ('small'), positions: [fromCatalog, free] }
    const copies = repeatPositions(last, [{ ...hecke, vatRate: 7 }], '2026-12-05')
    assert.deepEqual(copies.map((p) => [p.vatRate, p.date]), [[7, '2026-12-05'], [19, '2026-12-05']])
  })
  it('lässt Sätze einer regulären Rechnung unverändert und übernimmt keine Storno-Mengen', async () => {
    const { repeatPositions } = await import('../js/model.js')
    const p = { ...positionFromEntry(hecke, 2, '2026-12-01'), vatRate: /** @type {0 | 7 | 19} */ (7) }
    const neg = { ...positionFromEntry(hecke, -1, '2026-12-01') }
    const last = { ...newOpenInvoice('k1'), status: /** @type {const} */ ('issued'), taxMode: /** @type {const} */ ('regular'), positions: [p, neg] }
    assert.deepEqual(repeatPositions(last, [hecke], '2026-12-05').map((c) => c.vatRate), [7])
  })
})
