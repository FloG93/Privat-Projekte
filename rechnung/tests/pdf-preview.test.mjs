import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { RENDER_WIDTH, ZOOMS, nextZoom } from '../js/ui/pdf-preview.js'

describe('PDF-Vorschau', () => {
  it('Zoomstufen gehen schrittweise und bleiben in den Grenzen', () => {
    assert.equal(nextZoom(1, -1), 1)
    assert.equal(nextZoom(1, 1), 1.5)
    assert.equal(nextZoom(ZOOMS[ZOOMS.length - 1] ?? 3, 1), 3)
    assert.equal(nextZoom(7, 1), 1.5, 'unbekannte Stufe zählt als erste')
  })

  it('rendert breit genug für Zoom und Druck (mind. ~150 dpi auf A4)', () => {
    assert.ok(RENDER_WIDTH >= 1240)
  })
})
