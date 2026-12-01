import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { invoiceTotals, lineCents, vatCents } from '../js/calc.js'

describe('lineCents', () => {
  it('rechnet Menge mal Einzelpreis, auch negativ (Storno)', () => {
    assert.equal(lineCents(4, 4500), 18000)
    assert.equal(lineCents(0.1, 6500), 650)
    assert.equal(lineCents(-2, 4500), -9000)
  })
})

describe('vatCents', () => {
  it('rundet kaufmännisch und symmetrisch', () => {
    assert.equal(vatCents(38400, 19), 7296)
    assert.equal(vatCents(-38400, 19), -7296)
    assert.equal(vatCents(50, 19), 10)
    assert.equal(vatCents(-50, 19), -10)
    assert.equal(vatCents(1000, 0), 0)
  })
})

describe('invoiceTotals', () => {
  const positions = [
    { quantity: 4, unitCents: 4500, vatRate: 19, labor: true },
    { quantity: 1, unitCents: 2500, vatRate: 19, labor: true },
    { quantity: 2.5, unitCents: 3000, vatRate: 19, labor: false },
    { quantity: 3, unitCents: 1290, vatRate: 7, labor: false },
  ]
  it('rechnet die USt je Steuersatz auf die Summe', () => {
    const t = invoiceTotals(positions, 'regular')
    assert.deepEqual(t.byRate, [{ rate: 19, net: 28000, vat: 5320 }, { rate: 7, net: 3870, vat: 271 }])
    assert.deepEqual([t.net, t.vat, t.gross], [31870, 5591, 37461])
  })
  it('weist Arbeitskosten und Übriges getrennt aus', () => {
    const t = invoiceTotals(positions, 'regular')
    assert.deepEqual(t.labor, { net: 20500, vat: 3895, gross: 24395 })
    assert.equal(t.other.net, 11370)
  })
  it('Kleinunternehmer: keine Steuer', () => {
    const s = invoiceTotals([{ quantity: 2, unitCents: 4500, vatRate: 19, labor: true }], 'small')
    assert.deepEqual([s.net, s.vat, s.gross, s.byRate.length, s.labor.gross], [9000, 0, 9000, 0, 9000])
  })
  it('eine leere Rechnung ergibt nur Nullen', () => {
    const e = invoiceTotals([], 'regular')
    assert.deepEqual([e.net, e.vat, e.gross, e.byRate.length], [0, 0, 0, 0])
  })
})
