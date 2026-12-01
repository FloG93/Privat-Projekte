/**
 * Übernahme der Daten der ersten Fassung im Browser: `migrateLegacy` liefert
 * die Änderungen, hier entstehen zusätzlich die Archiv-PDFs der alten
 * Rechnungen mit dem damaligen Layout (`pdf-legacy.js`), damit erneut
 * geladene PDFs genau so aussehen wie die verschickten. Alles in einem
 * `repo.apply` – die Rechnungen werden nur einmal geschrieben.
 */

import { exportAll, restoreAll } from '../backup.js'
import { bytesToBase64, sha256Hex } from '../crypto.js'
import { migrateLegacy } from '../migrate.js'
import { createInvoicePdf } from '../pdf-legacy.js'
import { createMemoryRepo } from '../repo.js'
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
  const { changes, warnings } = await legacyChanges(raw, draftRaw, deviceId)
  await app.repo.apply(changes)
  await app.reload()
  return { warnings }
}

/**
 * Alte Sicherung (`rechnung.v1`) einspielen: Die Übernahme entsteht zuerst in
 * einer Speicher-Ablage und geht dann über `restoreAll` – so bleiben auch hier
 * erstellte Rechnungen erhalten, die in der alten Sicherung fehlen.
 * @param {AppState} app
 * @param {unknown} raw
 * @param {string} deviceId
 * @returns {Promise<{ warnings: string[], keptIssued: string[] }>}
 */
export async function restoreLegacy(app, raw, deviceId) {
  const { changes, warnings } = await legacyChanges(raw, null, deviceId)
  const staging = createMemoryRepo({ deviceId })
  await staging.apply(changes)
  const { keptIssued } = await restoreAll(app.repo, await exportAll(staging))
  await app.reload()
  return { warnings, keptIssued }
}

/**
 * Änderungen der Übernahme samt Archiv-PDFs im alten Layout.
 * @param {unknown} raw
 * @param {unknown} draftRaw
 * @param {string} deviceId
 * @returns {Promise<{ changes: import('../repo.js').Change[], warnings: string[] }>}
 */
async function legacyChanges(raw, draftRaw, deviceId) {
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
  return { changes, warnings }
}
