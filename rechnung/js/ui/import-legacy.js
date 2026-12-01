/**
 * Übernahme der Daten der ersten Fassung im Browser: `migrateLegacy` liefert
 * die Änderungen, hier entstehen zusätzlich die Archiv-PDFs der alten
 * Rechnungen mit dem damaligen Layout (`pdf-legacy.js`), damit erneut
 * geladene PDFs genau so aussehen wie die verschickten. Alles in einem
 * `repo.apply` – die Rechnungen werden nur einmal geschrieben.
 */

import { bytesToBase64, sha256Hex } from '../crypto.js'
import { migrateLegacy } from '../migrate.js'
import { createInvoicePdf } from '../pdf-legacy.js'
import { jsPdf } from './dom.js'

/** @typedef {import('./app-state.js').AppState} AppState */

/**
 * @param {AppState} app
 * @param {unknown} raw Inhalt von `rechnung.v1`
 * @param {unknown} draftRaw Inhalt von `rechnung.draft.v1` oder null
 * @param {string} deviceId
 * @returns {Promise<{ warnings: string[] }>}
 */
export async function importLegacy(app, raw, draftRaw, deviceId) {
  const { changes, legacyInvoices, warnings } = migrateLegacy(raw, draftRaw, { deviceId, now: new Date() })
  const JsPdf = jsPdf()
  for (const legacy of legacyInvoices) {
    const doc = createInvoicePdf(legacy, JsPdf)
    const bytes = new Uint8Array(doc.output('arraybuffer'))
    const pdfId = `pdf-${legacy.id}`
    changes.push({ store: 'pdfs', op: 'put', record: { id: pdfId, invoiceId: legacy.id, sha256: await sha256Hex(bytes), data: bytesToBase64(bytes), legacy: true } })
    const invoiceChange = changes.find((c) => c.store === 'invoices' && c.record?.['id'] === legacy.id)
    if (invoiceChange?.record) invoiceChange.record['pdfId'] = pdfId
  }
  await app.repo.apply(changes)
  await app.reload()
  return { warnings }
}
