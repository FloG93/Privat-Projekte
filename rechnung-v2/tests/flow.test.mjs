import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { buildPositions, fmtLongDay, groupByDay, missingForInvoice, shiftDay, totals, withoutGroup } from '../js/flow.js'

/** @type {import('../js/flow.js').CatalogEntry} */
const hecke = { id: 'c1', kind: 'arbeit', text: 'Heckenschnitt', unit: 'Std.', cents: 4500 }

describe('Ablauf', () => {
  it('Summen: USt auf die Summe, § 35a aus Arbeit und Anfahrt brutto', () => {
    const [p] = buildPositions({ entry: hecke, qty: 4, day: '2026-12-03' })
    const mat = buildPositions({ entry: { ...hecke, kind: 'material', cents: 2800 }, qty: 1, day: '2026-12-03' })
    const t = totals([...(p ? [p] : []), ...mat])
    assert.equal(t.net, 18000 + 2800)
    assert.equal(t.tax, Math.round(20800 * 0.19))
    assert.equal(t.labour35a, 18000 + Math.round(18000 * 0.19))
  })
  it('Helfer: eigene Zeile, 2 × 4 = 8 Std. × 35 €, gleiche Gruppe', () => {
    const ps = buildPositions({ entry: hecke, qty: 4, day: '2026-12-03', helpers: { count: 2, hoursEach: 4 } })
    assert.equal(ps.length, 2)
    assert.equal(ps[1]?.qty, 8)
    assert.equal(ps[1]?.unitCents, 3500)
    assert.match(ps[1]?.text ?? '', /Helfer, 2 × 4/)
    assert.deepEqual(withoutGroup(ps, ps[0]?.group ?? ''), [])
  })
  it('Helfer nur bei Arbeit', () => {
    assert.equal(buildPositions({ entry: { ...hecke, kind: 'material' }, qty: 1, day: '2026-12-03', helpers: { count: 1, hoursEach: 1 } }).length, 1)
  })
  it('Tage: gruppieren, verschieben, benennen', () => {
    const a = buildPositions({ entry: hecke, qty: 1, day: '2026-12-01' })
    const b = buildPositions({ entry: hecke, qty: 1, day: '2026-12-03' })
    assert.deepEqual(groupByDay([...a, ...b]).map((g) => g.day), ['2026-12-03', '2026-12-01'])
    assert.equal(shiftDay('2026-12-01', -1), '2026-11-30')
    assert.equal(fmtLongDay('2026-12-03'), 'Donnerstag, 03.12.2026')
  })
  it('Lücken beim Prüfen', () => {
    assert.deepEqual(missingForInvoice({ name: 'A', street: '', zip: '1', city: 'B' }, []), ['Anschrift', 'Positionen'])
  })
})
