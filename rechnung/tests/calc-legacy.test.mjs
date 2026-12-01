import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { lineCents, totalCents, totalHours } from '../js/calc-legacy.js'

describe('lineCents', () => {
  it('rechnet Stunden mal Satz', () => {
    assert.equal(lineCents(2, 6500), 13000)
    assert.equal(lineCents(1.5, 6500), 9750)
  })
  it('verträgt Gleitkomma-Rauschen (0,1 h × 65 € = 6,50 €)', () => {
    assert.equal(lineCents(0.1, 6500), 650)
    assert.equal(lineCents(0.7, 6500), 4550)
    assert.equal(lineCents(1.1, 3300), 3630)
  })
  it('rundet auf ganze Cent', () => {
    // 1/3 h × 65 € = 21,666… → 21,67 €
    assert.equal(lineCents(1 / 3, 6500), 2167)
    assert.equal(lineCents(0.25, 3333), 833)
  })
})

describe('Summen', () => {
  it('totalCents summiert gerundete Positionen', () => {
    const items = [
      { hours: 1.5, rateCents: 6500 },
      { hours: 2, rateCents: 8000 },
    ]
    assert.equal(totalCents(items), 9750 + 16000)
  })
  it('eine leere Liste ergibt 0', () => {
    assert.equal(totalCents([]), 0)
    assert.equal(totalHours([]), 0)
  })
  it('totalHours addiert ohne Rauschen', () => {
    assert.equal(totalHours([{ hours: 0.1 }, { hours: 0.2 }]), 0.3)
  })
})
