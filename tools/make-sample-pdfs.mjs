/**
 * Erzeugt Beispiel-PDFs im V2-Look aus den Demodaten (zum Ansehen, nicht für
 * die App). Aufruf: node tools/make-sample-pdfs.mjs <Zielordner>
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { buildSamples } from '../rechnung-v2/tests/pdf-samples.mjs'

const out = process.argv[2]
if (!out) throw new Error('Zielordner angeben')
await mkdir(out, { recursive: true })
// Die UMD-Datei liegt in einem „type: module“-Paket; deshalb von Hand laden.
const code = await readFile(new URL('../rechnung/vendor/jspdf/jspdf.umd.min.js', import.meta.url), 'utf8')
const mod = { exports: /** @type {any} */ ({}) }
new Function('module', 'exports', 'self', code)(mod, mod.exports, globalThis)
const jsPDF = mod.exports.jsPDF ?? mod.exports

// QR-Bibliothek für den GiroCode (ebenfalls UMD), wie im Browser als globales `qrcode`.
const qrCode = await readFile(new URL('../rechnung/vendor/qrcode/qrcode-generator.js', import.meta.url), 'utf8')
const qrMod = { exports: /** @type {any} */ ({}) }
new Function('module', 'exports', qrCode)(qrMod, qrMod.exports)
;/** @type {any} */ (globalThis).qrcode = qrMod.exports
const b64 = async (/** @type {string} */ f) => (await readFile(new URL(`../rechnung/vendor/fonts/${f}`, import.meta.url))).toString('base64')
const fonts = { regular: await b64('NotoSans-Regular.ttf'), bold: await b64('NotoSans-Bold.ttf') }
for (const [name, doc] of buildSamples(jsPDF, fonts)) {
  await writeFile(`${out}/${name}.pdf`, Buffer.from(doc.output('arraybuffer')))
  console.log(name, doc.getNumberOfPages(), 'Seite(n)')
}
