import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { describe, it } from 'node:test'
import { toAndroid, toCss } from '../js/tokens-build.js'

const read = (/** @type {string} */ p) => readFile(new URL(`../${p}`, import.meta.url), 'utf8')
const tokens = JSON.parse(await read('tokens/tokens.json'))

/** @param {string} hex */
function lum(hex) {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * (c[0] ?? 0) + 0.7152 * (c[1] ?? 0) + 0.0722 * (c[2] ?? 0)
}
/** @param {string} a @param {string} b */
const contrast = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05)

describe('Design-Tokens', () => {
  it('alle vier Themen haben dieselben Schlüssel', () => {
    const keys = Object.keys(tokens.themes['bs-hell']).sort()
    for (const [name, t] of Object.entries(tokens.themes)) assert.deepEqual(Object.keys(/** @type {object} */ (t)).sort(), keys, name)
  })
  it('tokens.css und android/tokens.xml sind aktuell (node tools/build-tokens.mjs)', async () => {
    assert.equal(await read('tokens/tokens.css'), toCss(tokens))
    assert.equal(await read('android/tokens.xml'), toAndroid(tokens))
    assert.equal(await read('../rechnung/css/tokens.css'), toCss(tokens), 'rechnung/css/tokens.css')
  })
  it('Baustelle: Text auf Grund und auf Kacheln erreicht AAA (7:1)', () => {
    for (const rt of ['bs-hell', 'bs-dunkel']) {
      const t = tokens.themes[rt]
      for (const fg of ['text', 'text-2', 'text-3'])
        for (const bg of ['bg', 'surface', 'tile']) assert.ok(contrast(t[fg], t[bg]) >= 7, `${rt}: ${fg} auf ${bg} = ${contrast(t[fg], t[bg]).toFixed(2)}`)
      assert.ok(contrast(t['accent-ink'], t.accent) >= 7, `${rt}: Knopftext auf Akzent`)
      assert.ok(contrast(t['accent-soft-ink'], t['accent-soft']) >= 7, `${rt}: Text auf accent-soft`)
    }
  })
  it('Büro: Text erreicht mindestens AA (4,5:1)', () => {
    for (const rt of ['bu-hell', 'bu-dunkel']) {
      const t = tokens.themes[rt]
      for (const fg of ['text', 'text-2', 'text-3']) assert.ok(contrast(t[fg], t.bg) >= 4.5, `${rt}: ${fg}`)
      assert.ok(contrast(t['accent-ink'], t.accent) >= 4.5, `${rt}: Knopftext`)
    }
  })
  it('Baustelle erfüllt die Mindestmaße (Knopf 68, Kachel 96, Schrift 19)', () => {
    assert.equal(tokens.density.bs.tap, '68px')
    assert.equal(tokens.density.bs['tile-h'], '96px')
    assert.equal(tokens.density.bs.fs, '19px')
  })
  it('components.css benutzt keine festen Farben', async () => {
    const css = (await read('css/components.css')).replace(/\/\*[\s\S]*?\*\//g, '')
    assert.doesNotMatch(css, /#[0-9a-f]{3,8}\b|rgba?\(/i)
  })
})
