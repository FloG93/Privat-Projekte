import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { FILING_ID, fileChange, filingOverdue, mergeFiling, normalizeFiling, unfileChange, unfiledInvoices } from '../js/filing.js'

/** @param {string} id @param {string} number @param {string} date @param {Partial<import('../js/model.js').Invoice>} [extra] */
const inv = (id, number, date, extra = {}) => /** @type {any} */ ({ id, number, date, status: 'issued', pdfId: `pdf-${id}`, cancels: null, ...extra })
const invoices = [inv('a', '2026-010', '2026-12-01'), inv('b', '2026-002', '2026-11-01'), inv('c', '', '', { status: 'open', pdfId: null }), inv('d', '2026-011', '2026-12-04', { pdfId: null })]

describe('Ablage', () => {
  it('normalisiert Unsinn zu einem leeren Vermerk', () => {
    assert.deepEqual(normalizeFiling(undefined), { id: FILING_ID, filed: {} })
    assert.deepEqual(normalizeFiling({ filed: { x: { at: 1 }, y: { at: '2026-12-01', via: 'share' } } }).filed, { y: { at: '2026-12-01', via: 'share' } })
  })
  it('nicht abgelegt: nur erstellte mit PDF, nach Nummer', () => {
    assert.deepEqual(unfiledInvoices(invoices, normalizeFiling(null)).map((i) => i.id), ['b', 'a'])
    assert.deepEqual(unfiledInvoices(invoices, normalizeFiling({ filed: { b: { at: 'x', via: 'zip' } } })).map((i) => i.id), ['a'])
  })
  it('überfällig erst nach 3 Tagen', () => {
    const fresh = [inv('a', '2026-010', '2026-12-01')]
    assert.equal(filingOverdue(fresh, normalizeFiling(null), '2026-12-04'), false)
    assert.equal(filingOverdue(fresh, normalizeFiling(null), '2026-12-05'), true)
  })
  it('das erste Ablegen zählt, Rückgängig entfernt nur die genannten', () => {
    const first = /** @type {any} */ (fileChange(normalizeFiling(null), ['a'], 'share', new Date('2026-12-01T00:00:00Z')))
    const again = /** @type {any} */ (fileChange(normalizeFiling(first.record), ['a', 'b'], 'zip', new Date('2026-12-05T00:00:00Z')))
    assert.equal(again.record.filed.a.via, 'share')
    assert.equal(again.record.filed.b.via, 'zip')
    assert.deepEqual(Object.keys((/** @type {any} */ (unfileChange(normalizeFiling(again.record), ['b']))).record.filed), ['a'])
  })
  it('Zusammenführen: Vereinigung, früheres Datum gewinnt', () => {
    const merged = mergeFiling({ filed: { a: { at: '2026-12-02', via: 'share' }, b: { at: '2026-12-01', via: 'zip' } } }, { filed: { a: { at: '2026-12-01', via: 'download' }, c: { at: '2026-12-03', via: 'share' } } })
    assert.deepEqual(merged.filed, { a: { at: '2026-12-01', via: 'download' }, b: { at: '2026-12-01', via: 'zip' }, c: { at: '2026-12-03', via: 'share' } })
  })
})
