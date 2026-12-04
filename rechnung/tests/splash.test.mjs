import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { describe, it } from 'node:test'
import { SPLASH_MIN_MS, splashDelay } from '../js/ui/splash.js'

const root = new URL('../', import.meta.url)
const html = await readFile(new URL('index.html', root), 'utf8')
const manifest = JSON.parse(await readFile(new URL('manifest.webmanifest', root), 'utf8'))
const guard = await readFile(new URL('js/boot-guard.js', root), 'utf8')
const main = await readFile(new URL('js/main.js', root), 'utf8')

describe('Startbildschirm', () => {
  it('bleibt mindestens kurz stehen, außer es gibt etwas zu lesen', () => {
    assert.equal(splashDelay(0, false), SPLASH_MIN_MS)
    assert.equal(splashDelay(300, false), SPLASH_MIN_MS - 300)
    assert.equal(splashDelay(SPLASH_MIN_MS + 500, false), 0)
    assert.equal(splashDelay(100, true), 0)
  })

  it('steht samt Stil im HTML, vor den Skripten', () => {
    assert.match(html, /<style>[\s\S]*#splash[\s\S]*<\/style>/)
    const splash = html.indexOf('id="splash"')
    assert.ok(splash > 0, '#splash fehlt in index.html')
    assert.ok(splash < html.indexOf('js/boot-guard.js'), '#splash muss vor boot-guard.js stehen')
  })

  it('geht nach spätestens 8 Sekunden von selbst weg, auch ohne Skript', () => {
    assert.match(html, /animation: splash-failsafe [\d.]+s \w+ 8s forwards/)
    assert.match(html, /@keyframes splash-failsafe \{ to \{[^}]*visibility: hidden/)
  })

  it('hat die Farbe des Startbildschirms vom Handy (Manifest)', () => {
    const color = /#splash \{[^}]*background: (#[0-9a-f]{6})/i.exec(html)?.[1]
    assert.equal(color?.toLowerCase(), String(manifest.background_color).toLowerCase())
  })

  it('verdeckt weder Meldungen des Startschutzes noch Hinweise der App', () => {
    assert.match(guard, /function dropSplash\(\)/)
    assert.equal(guard.match(/dropSplash\(\)/g)?.length, 3, 'boot-guard.js: Definition + Meldung + „Browser zu alt“')
    assert.match(main, /function addBanner\([^)]*\) \{\n(?:\s*\/\/.*\n)*\s*hideSplash\(\{ now: true \}\)/)
    assert.match(main, /__rechnungReady = true[\s\S]{0,120}hideSplash\(\)/)
  })
})
