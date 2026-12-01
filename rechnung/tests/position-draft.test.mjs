import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { DRAFT_KEY, clearPositionDraft, loadPositionDraft, savePositionDraft } from '../js/ui/baustelle/position-draft.js'

function memory() {
  /** @type {Record<string, string>} */
  const data = {}
  return {
    data,
    getItem: (/** @type {string} */ k) => data[k] ?? null,
    setItem: (/** @type {string} */ k, /** @type {string} */ v) => { data[k] = v },
    removeItem: (/** @type {string} */ k) => { delete data[k] },
  }
}
/** @type {import('../js/ui/baustelle/position-draft.js').PositionDraft} */
const draft = {
  invoiceId: 'r1',
  entry: { id: 'c1', kind: 'work', text: 'Heckenschnitt', unit: 'Std.', unitCents: 4500, vatRate: 19, labor: true, helperRateCents: null },
  newEntry: false,
  quantity: 2.5,
  date: '2026-12-01',
  helperCount: 1,
  helperHours: 2.5,
}

describe('Positions-Entwurf', () => {
  it('übersteht Speichern und Laden', () => {
    const s = memory()
    savePositionDraft(draft, s)
    assert.deepEqual(loadPositionDraft('r1', s), draft)
    assert.ok(s.data[DRAFT_KEY])
  })
  it('gehört zu genau einer Rechnung', () => {
    const s = memory()
    savePositionDraft(draft, s)
    assert.equal(loadPositionDraft('anders', s), null)
  })
  it('kaputter Inhalt und fehlender Speicher ergeben null', () => {
    const s = memory()
    s.setItem(DRAFT_KEY, '{kaputt')
    assert.equal(loadPositionDraft('r1', s), null)
    s.setItem(DRAFT_KEY, JSON.stringify({ invoiceId: 'r1', entry: null }))
    assert.equal(loadPositionDraft('r1', s), null)
    assert.equal(loadPositionDraft('r1', null), null)
  })
  it('clearPositionDraft entfernt ihn', () => {
    const s = memory()
    savePositionDraft(draft, s)
    clearPositionDraft(s)
    assert.equal(loadPositionDraft('r1', s), null)
  })
})
