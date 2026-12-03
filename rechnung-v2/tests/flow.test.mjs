import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { lineCents } from '../../rechnung/js/calc.js'
import { buildPositions, fmtLongDay, groupByDay, quantityCell, shiftDay, totalsFor } from '../js/flow.js'
import { seedData } from '../js/seed.js'

const d = seedData('2026-12-03')
const hecke = /** @type {import('../js/flow.js').CatalogEntry} */ (d.catalog[0])

describe('Ablauf', () => {
  it('Summen: USt auf die Summe, § 35a aus Arbeit und Anfahrt brutto', () => {
    const ps = [...buildPositions({ entry: hecke, qty: 4, day: '2026-12-03', company: d.company }), ...buildPositions({ entry: /** @type {any} */ (d.catalog[3]), qty: 1, day: '2026-12-03', company: d.company })]
    const t = totalsFor(d.company, ps, '2026-12-03')
    assert.equal(t.net, 18000 + 3800)
    assert.equal(t.tax, Math.round(21800 * 0.19))
    assert.equal(t.labour35a, 18000 + Math.round(18000 * 0.19))
    assert.equal(t.mode, 'regular')
  })
  it('Helfer: eigene Zeile mit Helfersatz, gekoppelt an die eigene Zeile', () => {
    const ps = buildPositions({ entry: hecke, qty: 4, day: '2026-12-03', company: d.company, helpers: { count: 2, hoursEach: 4 } })
    assert.equal(ps.length, 2)
    assert.equal(ps[1]?.quantity, 8)
    assert.equal(ps[1]?.unitCents, 3500)
    assert.equal(ps[1]?.pairedWith, ps[0]?.id)
    assert.equal(lineCents(8, 3500), 28000)
    assert.equal(quantityCell(/** @type {any} */ (ps[1])), '2 × 4 = 8 Std.')
  })
  it('Helfer nur bei Arbeit', () => {
    assert.equal(buildPositions({ entry: /** @type {any} */ (d.catalog[3]), qty: 1, day: '2026-12-03', company: d.company, helpers: { count: 1, hoursEach: 1 } }).length, 1)
  })
  it('Tage: gruppieren, verschieben, benennen', () => {
    const a = buildPositions({ entry: hecke, qty: 1, day: '2026-12-01', company: d.company })
    const b = buildPositions({ entry: hecke, qty: 1, day: '2026-12-03', company: d.company })
    assert.deepEqual(groupByDay([...a, ...b]).map((g) => g.day), ['2026-12-03', '2026-12-01'])
    assert.equal(shiftDay('2026-12-01', -1), '2026-11-30')
    assert.equal(fmtLongDay('2026-12-03'), 'Donnerstag, 03.12.2026')
  })
})
