import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { canDeleteCustomer, customerExtract, purgeChanges, retentionEnds } from '../js/privacy.js'

const kunde = { id: 'k1', name: 'Familie Berger', contact: '', street: 'Gartenweg 4', zip: '79100', city: 'Freiburg', customerNumber: 'K-12', email: 'berger@example.org', phone: '', kind: /** @type {const} */ ('private'), blocked: true, paymentDays: null }
/** @param {string} id @param {string} customerId @param {string} date @param {string} number */
const inv = (id, customerId, date, number) => /** @type {any} */ ({ id, customerId, status: 'issued', date, number, totals: { gross: 24395 }, pdfId: `p-${id}` })
const invoices = [inv('r1', 'k1', '2026-12-03', '2026-001'), { ...inv('r2', 'k2', '2026-12-04', '2026-002'), customer: { name: 'Herr Yılmaz' } }]
const payments = [{ id: 'z1', invoiceId: 'r1', date: '2026-12-10', cents: 24395 }, { id: 'z2', invoiceId: 'r2', date: '2026-12-10', cents: 24395 }]
const reminders = [{ id: 'e1', invoiceId: 'r1' }, { id: 'e2', invoiceId: 'r2' }]
const pdfs = [{ id: 'p-r1', invoiceId: 'r1' }, { id: 'p-r2', invoiceId: 'r2' }]

describe('Aufbewahrung', () => {
  it('endet 8 Jahre nach Ende des Rechnungsjahres', () => {
    assert.equal(retentionEnds('2026-12-01'), '2035-01-01')
    assert.equal(retentionEnds('2026-01-01'), '2035-01-01')
  })
  it('Kunde ohne Rechnungen ist sofort löschbar', () => {
    assert.equal(canDeleteCustomer({ ...kunde, id: 'k9' }, invoices, '2026-12-05'), true)
  })
  it('Kunde mit Rechnung erst nach Fristablauf', () => {
    assert.equal(canDeleteCustomer(kunde, invoices, '2034-12-31'), false)
    assert.equal(canDeleteCustomer(kunde, invoices, '2035-01-01'), true)
  })
})

describe('purgeChanges', () => {
  it('nach Fristablauf: Kunde, Rechnungen, Zahlungen, Erinnerungen, PDFs – nur seine', () => {
    const changes = purgeChanges(kunde, invoices, payments, reminders, pdfs, '2035-01-01')
    assert.deepEqual(changes.map((c) => `${c.store}:${c.id}`).sort(), ['customers:k1', 'invoices:r1', 'payments:z1', 'pdfs:p-r1', 'reminders:e1'])
    assert.ok(changes.every((c) => c.op === 'delete'))
  })
  it('vor Fristablauf: nichts', () => {
    assert.deepEqual(purgeChanges(kunde, invoices, payments, reminders, pdfs, '2030-01-01'), [])
  })
})

describe('customerExtract', () => {
  it('enthält die gespeicherten Angaben und Rechnungen, aber keine anderen Kunden', () => {
    const text = customerExtract(kunde, invoices)
    for (const part of ['Familie Berger', 'Gartenweg 4', '79100 Freiburg', 'K-12', 'berger@example.org', 'Privat', '2026-001', '03.12.2026', '243,95']) {
      assert.ok(text.includes(part), `fehlt: ${part}`)
    }
    assert.ok(!text.includes('Yılmaz'))
    assert.ok(!text.includes('2026-002'))
    assert.match(text, /8 Jahre/)
  })
})
