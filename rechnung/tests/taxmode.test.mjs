import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { needsSplit, taxModeAt } from '../js/taxmode.js'

/** @type {import('../js/taxmode.js').TaxPeriod[]} */
const periods = [{ from: '2026-01-01', mode: 'small' }, { from: '2026-12-01', mode: 'regular' }]

describe('taxModeAt', () => {
  it('nimmt den letzten Zeitraum, der am Datum schon begonnen hat', () => {
    assert.equal(taxModeAt(periods, '2026-11-30'), 'small')
    assert.equal(taxModeAt(periods, '2026-12-01'), 'regular')
  })
  it('ohne Zeitraum gilt Kleinunternehmer', () => {
    assert.equal(taxModeAt([], '2026-12-05'), 'small')
    assert.equal(taxModeAt([{ from: '2027-01-01', mode: 'regular' }], '2026-12-05'), 'small')
  })
  it('verträgt unsortierte Zeiträume', () => {
    assert.equal(taxModeAt([{ from: '2026-12-01', mode: 'regular' }, { from: '2026-01-01', mode: 'small' }], '2026-12-02'), 'regular')
  })
})

describe('needsSplit', () => {
  it('erkennt Leistungstage beiderseits eines Stichtags', () => {
    assert.equal(needsSplit(periods, ['2026-11-30', '2026-12-01']), true)
    assert.equal(needsSplit(periods, ['2026-12-01', '2026-12-03']), false)
    assert.equal(needsSplit(periods, []), false)
  })
})
