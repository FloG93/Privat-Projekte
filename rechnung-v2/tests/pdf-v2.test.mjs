import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { buildSamples } from './pdf-samples.mjs'

import { JsPdf, fonts } from './helpers.mjs'

describe('Rechnungs-PDF V2', () => {
  const samples = new Map(buildSamples(JsPdf, fonts))
  it('erzeugt Privat-, Firmen-, Storno- und mehrseitige Rechnung', () => {
    for (const name of ['privat-35a', 'firma', 'storno', 'mehrseitig']) assert.ok(samples.has(name), name)
  })
  it('gültiges PDF mit Seitenzahl', () => {
    for (const [name, doc] of samples) {
      const bytes = new Uint8Array(doc.output('arraybuffer'))
      assert.equal(String.fromCharCode(...bytes.subarray(0, 5)), '%PDF-', name)
      assert.ok(bytes.length > 5000, name)
    }
    assert.equal(samples.get('privat-35a')?.getNumberOfPages(), 1)
    assert.ok((samples.get('mehrseitig')?.getNumberOfPages() ?? 0) >= 2, 'Seitenumbruch')
  })
})
