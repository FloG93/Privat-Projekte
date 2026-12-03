import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { describe, it } from 'node:test'

const manifestUrl = new URL('../manifest.webmanifest', import.meta.url)
const root = new URL('./', manifestUrl)
const manifest = JSON.parse(await readFile(manifestUrl, 'utf8'))

/** Breite und Höhe aus dem PNG-Kopf. @param {Uint8Array} b */
const pngSize = (b) => {
  const v = new DataView(b.buffer, b.byteOffset)
  return `${v.getUint32(16)}x${v.getUint32(20)}`
}

describe('App-Icons V2', () => {
  it('Manifest: jedes Icon gibt es und hat die angegebene Größe', async () => {
    assert.ok(manifest.icons.length >= 4)
    for (const icon of manifest.icons) {
      const bytes = new Uint8Array(await readFile(new URL(icon.src, root)))
      assert.equal(pngSize(bytes), icon.sizes, icon.src)
    }
  })
  it('es gibt „any“ und „maskable“ in 192 und 512', () => {
    for (const purpose of ['any', 'maskable']) for (const size of ['192x192', '512x512']) {
      assert.ok(manifest.icons.some((/** @type {any} */ i) => i.purpose === purpose && i.sizes === size), `${purpose} ${size}`)
    }
  })
  it('Favicon (SVG, 32, 48) und Apple-Icon (180) vorhanden', async () => {
    assert.match(await readFile(new URL('icons/favicon.svg', root), 'utf8'), /<svg/)
    assert.equal(pngSize(new Uint8Array(await readFile(new URL('icons/favicon-32.png', root)))), '32x32')
    assert.equal(pngSize(new Uint8Array(await readFile(new URL('icons/favicon-48.png', root)))), '48x48')
    assert.equal(pngSize(new Uint8Array(await readFile(new URL('icons/apple-touch-icon.png', root)))), '180x180')
  })
  it('Themenfarbe ist Smaragd', () => assert.equal(manifest.theme_color, '#0E7A52'))
})
