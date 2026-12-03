/**
 * Rendert die PNG-Icons der V2-App aus den SVG-Vorlagen in rechnung-v2/icons/.
 * Braucht Playwright (nur als Hilfsprogramm, nicht im Repo):
 *   npx --yes -p playwright node tools/make-icons.mjs
 * Läuft in Node 22 nur mit installiertem Chromium (npx playwright install chromium).
 */
import { readFile, writeFile } from 'node:fs/promises'

const pw = 'playwright' // über Variable, damit tools/check-links.mjs kein Repo-Paket erwartet
const { chromium } = await import(pw)
const dir = new URL('./', new URL('../rechnung-v2/icons/icon.svg', import.meta.url))
/** @type {[string, string, number][]} Vorlage, Ziel, Kantenlänge */
const jobs = [
  ['icon.svg', 'icon-192.png', 192],
  ['icon.svg', 'icon-512.png', 512],
  ['icon-maskable.svg', 'icon-192-maskable.png', 192],
  ['icon-maskable.svg', 'icon-512-maskable.png', 512],
  ['icon-maskable.svg', 'apple-touch-icon.png', 180],
  ['favicon.svg', 'favicon-32.png', 32],
  ['favicon.svg', 'favicon-48.png', 48],
]
const browser = await chromium.launch()
for (const [src, out, size] of jobs) {
  const svg = await readFile(new URL(src, dir), 'utf8')
  const page = await browser.newPage({ viewport: { width: size, height: size } })
  await page.setContent(`<body style="margin:0;background:transparent">${svg.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body>`)
  await writeFile(new URL(out, dir), await page.screenshot({ omitBackground: true, type: 'png' }))
  await page.close()
  console.log(out)
}
await browser.close()
