import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { describe, it } from 'node:test'
import { buildSamples } from './pdf-samples.mjs'

// jsPDF liegt als UMD-Datei in einem „type: module“-Paket, deshalb von Hand laden.
const code = await readFile(new URL('../../rechnung/vendor/jspdf/jspdf.umd.min.js', import.meta.url), 'utf8')
/** @type {{ exports: any }} */
const mod = { exports: {} }
new Function('module', 'exports', 'self', code)(mod, mod.exports, globalThis)
const JsPdf = mod.exports.jsPDF ?? mod.exports
const b64 = async (/** @type {string} */ f) => /** @type {any} */ (await readFile(new URL(`../../rechnung/vendor/fonts/${f}`, import.meta.url))).toString('base64')
const fonts = { regular: await b64('NotoSans-Regular.ttf'), bold: await b64('NotoSans-Bold.ttf') }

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
