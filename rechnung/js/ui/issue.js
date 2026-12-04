/**
 * Rechnung erstellen und archivieren: Nummer, eingefrorene Kopien, PDF mit
 * Prüfwert – in einem Schreibvorgang, danach ein Zwischenstand. Auch für
 * Stornorechnungen (Büro).
 */

import { takeSnapshot } from '../backup.js'
import { bytesToBase64, sha256Hex } from '../crypto.js'
import { buildCancellation, issueInvoice } from '../model.js'
import { renderInvoicePdf } from '../pdf.js'
import { isTestMode } from '../test-mode.js'
import { buildPdfModel } from '../pdf-model.js'
import { loadPdfFonts } from '../pdf-fonts.js'
import { jsPdf } from './dom.js'

/** @typedef {import('./app-state.js').AppState} AppState */
/** @typedef {import('../model.js').Invoice} Invoice */
/** @typedef {import('../backup.js').PdfRecord} PdfRecord */

/**
 * Erzeugt das PDF einer erstellten Rechnung als Archiv-Datensatz.
 * @param {Invoice} invoice erstellt
 * @param {Invoice} [original] bei Storno
 * @returns {Promise<PdfRecord & { bytes: Uint8Array }>}
 */
export async function buildPdfRecord(invoice, original) {
  if (!invoice.company || !invoice.customer) throw new Error('Rechnung ohne Kopie von Firma und Kunde.')
  const doc = renderInvoicePdf(buildPdfModel(invoice, original), invoice.company, invoice.customer, jsPdf(), await loadPdfFonts(), undefined, { testMark: isTestMode() })
  const bytes = new Uint8Array(doc.output('arraybuffer'))
  return { id: `pdf-${invoice.id}`, invoiceId: invoice.id, sha256: await sha256Hex(bytes), data: bytesToBase64(bytes), bytes }
}

/**
 * @param {AppState} app
 * @param {Invoice} issued
 * @param {PdfRecord & { bytes: Uint8Array }} pdf
 */
async function store(app, issued, pdf) {
  const { bytes, ...record } = pdf
  void bytes
  await app.save([
    { store: 'invoices', op: 'put', record: { ...issued, pdfId: record.id } },
    { store: 'pdfs', op: 'put', record },
  ])
  // Die Rechnung steht jetzt fest. Ein Zwischenstand ist nur Zugabe: Scheitert
  // er (z. B. Speicher knapp), darf das nicht als „nicht erstellt“ erscheinen.
  try {
    await takeSnapshot(app.repo, `nach Rechnung ${issued.number}`)
    await app.save([{ store: 'settings', op: 'put', record: { ...app.data.app, id: 'app', lastSnapshotAt: new Date().toISOString() } }], { redraw: false })
  } catch {
    // Der stündliche Zwischenstand holt das nach.
  }
}

/**
 * Erstellt eine offene Rechnung.
 * @param {AppState} app
 * @param {string} invoiceId
 * @param {string} issueDate
 * @returns {Promise<Invoice>}
 */
export async function issueAndArchive(app, invoiceId, issueDate) {
  // Frisch laden: Ein anderer Tab kann inzwischen eine Nummer vergeben haben.
  // Bleibt trotzdem ein Wettlauf, weist die Ablage die Nummer ab (NumberTakenError).
  await app.reload()
  const open = app.data.invoices.find((i) => i.id === invoiceId && i.status === 'open')
  if (!open) throw new Error('Diese offene Rechnung gibt es nicht mehr.')
  const customer = app.data.customers.find((c) => c.id === open.customerId)
  const issued = issueInvoice(open, { company: app.data.company, customer, invoices: app.data.invoices, issueDate })
  const pdf = await buildPdfRecord(issued)
  await store(app, issued, pdf)
  return { ...issued, pdfId: pdf.id }
}

/**
 * Storniert eine erstellte Rechnung mit einer Stornorechnung.
 * @param {AppState} app
 * @param {Invoice} original
 * @param {string} issueDate
 * @returns {Promise<Invoice>}
 */
export async function cancelAndArchive(app, original, issueDate) {
  await app.reload()
  const storno = buildCancellation(original, { company: app.data.company, invoices: app.data.invoices, issueDate })
  const pdf = await buildPdfRecord(storno, original)
  await store(app, storno, pdf)
  return { ...storno, pdfId: pdf.id }
}
