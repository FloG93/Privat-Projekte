/**
 * Erzeugt aus `rechnung-v2/tokens/tokens.json` die Plattform-Dateien:
 *  - `rechnung-v2/tokens/tokens.css`   (Web, data-rt="bs-hell" usw.)
 *  - `rechnung-v2/android/tokens.xml`  (Android: Farben und Maße je Thema)
 * React braucht keine eigene Datei: `tokens.json` lässt sich direkt importieren.
 *
 * Aufruf: node tools/build-tokens.mjs   (mit --check nur prüfen, nichts schreiben)
 */
import { readFile, writeFile } from 'node:fs/promises'
import { toAndroid, toCss } from '../rechnung-v2/js/tokens-build.js'

const json = new URL('../rechnung-v2/tokens/tokens.json', import.meta.url)
const dir = new URL('../', json)
const tokens = JSON.parse(await readFile(json, 'utf8'))
const files = [
  ['tokens/tokens.css', toCss(tokens)],
  ['android/tokens.xml', toAndroid(tokens)],
  ['../rechnung/css/tokens.css', toCss(tokens)],
]
let stale = false
for (const [name, text] of files) {
  if (process.argv.includes('--check')) {
    const now = await readFile(new URL(name, dir), 'utf8').catch(() => '')
    if (now !== text) { console.error(`${name} ist veraltet – node tools/build-tokens.mjs`); stale = true }
  } else await writeFile(new URL(name, dir), text)
}
if (stale) process.exit(1)
