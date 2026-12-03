/**
 * Rechnung erstellen, stornieren und PDF archivieren – wie `rechnung/js/ui/issue.js`,
 * nur mit dem PDF im V2-Look. Alles in einem Schreibvorgang (Rechnung + PDF mit
 * Prüfwert), danach ein Zwischenstand.
 */
import { takeSnapshot } from '../../rechnung/js/backup.js'
import { base64ToBytes, bytesToBase64, sha256Hex } from '../../rechnung/js/crypto.js'
import { buildCancellation, issueInvoice } from '../../rechnung/js/model.js'
import { buildPdfModel } from '../../rechnung/js/pdf-model.js'
import { loadPdfFonts } from '../../rechnung/js/pdf-fonts.js'
import { renderInvoicePdfV2 } from './pdf-v2.js'

/** @typedef {import('../../rechnung/js/ui/app-state.js').AppState} AppState */
/** @typedef {import('../../rechnung/js/model.js').Invoice} Invoice */
/** @typedef {import('../../rechnung/js/backup.js').PdfRecord} PdfRecord */

/** jsPDF aus dem Browser (`<script src=…jspdf.umd.min.js>`). @returns {JsPdfConstructor} */
export function browserJsPdf() {
  const lib = /** @type {any} */ (globalThis).jspdf
  if (!lib?.jsPDF) throw new Error('Die PDF-Bibliothek wurde nicht geladen.')
  return lib.jsPDF
}

/**
 * Archiv-Datensatz zu einer erstellten Rechnung.
 * @param {Invoice} invoice @param {Invoice | undefined} original @param {JsPdfConstructor} JsPdf @param {import('../../rechnung/js/pdf-fonts.js').PdfFonts} fonts
 * @returns {Promise<PdfRecord>}
 */
export async function buildPdfRecordV2(invoice, original, JsPdf, fonts) {
  if (!invoice.company || !invoice.customer) throw new Error('Rechnung ohne Kopie von Firma und Kunde.')
  const doc = renderInvoicePdfV2(buildPdfModel(invoice, original), invoice.company, invoice.customer, JsPdf, fonts)
  const bytes = new Uint8Array(doc.output('arraybuffer'))
  return { id: `pdf-${invoice.id}`, invoiceId: invoice.id, sha256: await sha256Hex(bytes), data: bytesToBase64(bytes) }
}

/** @param {AppState} app @param {Invoice} issued @param {PdfRecord} pdf */
async function store(app, issued, pdf) {
  await app.save([
    { store: 'invoices', op: 'put', record: { ...issued, pdfId: pdf.id } },
    { store: 'pdfs', op: 'put', record: pdf },
  ])
  await takeSnapshot(app.repo, `nach Rechnung ${issued.number}`)
}

/** @typedef {{ JsPdf: () => JsPdfConstructor, fonts: () => Promise<import('../../rechnung/js/pdf-fonts.js').PdfFonts> }} PdfDeps */
/** @type {PdfDeps} Browser-Vorgabe; Tests übergeben eigene. */
const BROWSER = { JsPdf: browserJsPdf, fonts: loadPdfFonts }

/**
 * Erstellt eine offene Rechnung. Wirft bei fehlenden Angaben (`validateIssue`).
 * @param {AppState} app @param {string} invoiceId @param {string} issueDate @param {PdfDeps} [deps]
 * @returns {Promise<Invoice>}
 */
export async function issueAndArchive(app, invoiceId, issueDate, deps = BROWSER) {
  await app.reload() // ein anderer Tab kann inzwischen eine Nummer vergeben haben
  const open = app.data.invoices.find((i) => i.id === invoiceId && i.status === 'open')
  if (!open) throw new Error('Diese offene Rechnung gibt es nicht mehr.')
  const customer = app.data.customers.find((c) => c.id === open.customerId)
  const issued = issueInvoice(open, { company: app.data.company, customer, invoices: app.data.invoices, issueDate })
  const pdf = await buildPdfRecordV2(issued, undefined, deps.JsPdf(), await deps.fonts())
  await store(app, issued, pdf)
  return { ...issued, pdfId: pdf.id }
}

/**
 * Storniert eine erstellte Rechnung mit einer Stornorechnung.
 * @param {AppState} app @param {Invoice} original @param {string} issueDate @param {PdfDeps} [deps]
 * @returns {Promise<Invoice>}
 */
export async function cancelAndArchive(app, original, issueDate, deps = BROWSER) {
  await app.reload()
  const storno = buildCancellation(original, { company: app.data.company, invoices: app.data.invoices, issueDate })
  const pdf = await buildPdfRecordV2(storno, original, deps.JsPdf(), await deps.fonts())
  await store(app, storno, pdf)
  return { ...storno, pdfId: pdf.id }
}

/**
 * PDF einer offenen Rechnung für die Vorschau: genau so, wie es beim Erstellen
 * archiviert würde, aber ohne etwas zu speichern oder eine Nummer zu verbrauchen.
 * @param {AppState} app @param {string} invoiceId @param {string} issueDate @param {PdfDeps} [deps]
 * @returns {Promise<{ bytes: Uint8Array, name: string }>}
 */
export async function previewPdf(app, invoiceId, issueDate, deps = BROWSER) {
  const open = app.data.invoices.find((i) => i.id === invoiceId && i.status === 'open')
  if (!open) throw new Error('Diese offene Rechnung gibt es nicht mehr.')
  const customer = app.data.customers.find((c) => c.id === open.customerId)
  const issued = issueInvoice(open, { company: app.data.company, customer, invoices: app.data.invoices, issueDate })
  const record = await buildPdfRecordV2(issued, undefined, deps.JsPdf(), await deps.fonts())
  return { bytes: base64ToBytes(record.data), name: `Rechnung-${issued.number ?? 'entwurf'}.pdf` }
}

/**
 * Das archivierte PDF einer erstellten Rechnung (nie neu erzeugt).
 * @param {AppState} app @param {Invoice} invoice
 * @returns {Promise<{ blob: Blob, name: string }>}
 */
export async function archivedPdf(app, invoice) {
  const rec = invoice.pdfId ? await app.repo.get('pdfs', invoice.pdfId) : null
  if (!rec) throw new Error('Für diese Rechnung gibt es kein archiviertes PDF.')
  return { blob: new Blob([base64ToBytes(rec.data)], { type: 'application/pdf' }), name: `Rechnung-${invoice.number ?? 'entwurf'}.pdf` }
}
