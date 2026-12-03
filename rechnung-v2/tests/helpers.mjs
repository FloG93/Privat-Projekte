/** Gemeinsame Test-Helfer: jsPDF und Schriften in Node, gefüllte Ablage. */
import { readFile } from 'node:fs/promises'
import { loadData } from '../../rechnung/js/ui/app-state.js'
import { createMemoryRepo } from '../../rechnung/js/repo.js'
import { buildPdfRecordV2 } from '../js/issue-v2.js'
import { seedChanges, seedData } from '../js/seed.js'

// jsPDF liegt als UMD-Datei in einem „type: module“-Paket, deshalb von Hand laden.
const code = await readFile(new URL('../../rechnung/vendor/jspdf/jspdf.umd.min.js', import.meta.url), 'utf8')
/** @type {{ exports: any }} */
const mod = { exports: {} }
new Function('module', 'exports', 'self', code)(mod, mod.exports, globalThis)
/** @type {JsPdfConstructor} */
export const JsPdf = mod.exports.jsPDF ?? mod.exports

// QR-Bibliothek für den GiroCode (ebenfalls UMD), wie im Browser als globales `qrcode`.
const qrCode = await readFile(new URL('../../rechnung/vendor/qrcode/qrcode-generator.js', import.meta.url), 'utf8')
const qrMod = { exports: /** @type {any} */ ({}) }
new Function('module', 'exports', qrCode)(qrMod, qrMod.exports)
;/** @type {any} */ (globalThis).qrcode = qrMod.exports
const b64 = async (/** @type {string} */ f) => /** @type {any} */ (await readFile(new URL(`../../rechnung/vendor/fonts/${f}`, import.meta.url))).toString('base64')
export const fonts = { regular: await b64('NotoSans-Regular.ttf'), bold: await b64('NotoSans-Bold.ttf') }
/** @type {import('../js/issue-v2.js').PdfDeps} */
export const deps = { JsPdf: () => JsPdf, fonts: async () => fonts }

/** Frische Ablage im Arbeitsspeicher mit Demodaten und einem AppState-ähnlichen Objekt. */
export async function freshApp() {
  const repo = createMemoryRepo({ deviceId: 'test' })
  await repo.apply(await seedChanges(seedData(), (i, o) => buildPdfRecordV2(i, o, JsPdf, fonts), 'test'))
  /** @type {any} */
  const app = { repo, data: await loadData(repo), async reload() { app.data = await loadData(repo) }, async save(/** @type {any} */ changes, /** @type {any} */ opts = {}) { await repo.apply(changes, opts.purge ? { purge: true } : {}); await app.reload() } }
  return /** @type {import('../../rechnung/js/ui/app-state.js').AppState} */ (app)
}
