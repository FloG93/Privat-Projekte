/**
 * PDFs und Dateien über das Teilen-Menü des Handys weitergeben (Mail,
 * WhatsApp, Cloud …). Wo der Browser das nicht kann, wird heruntergeladen.
 */

import { base64ToBytes } from '../crypto.js'
import { downloadBlob } from './dom.js'

/** @typedef {import('../model.js').Invoice} Invoice */

/**
 * Dateiname: `Rechnung_2026-001_Familie-Berger.pdf`, bei Storno `Stornorechnung_…`.
 * @param {Pick<Invoice, 'number' | 'customer' | 'cancels'>} invoice
 */
export function pdfFileName(invoice) {
  const customer = (invoice.customer?.name ?? '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ß/g, 'ss')
    .replace(/ı/g, 'i')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  const kind = invoice.cancels ? 'Stornorechnung' : 'Rechnung'
  const number = (invoice.number ?? '').replace(/[^A-Za-z0-9._-]+/g, '-')
  return customer ? `${kind}_${number}_${customer}.pdf` : `${kind}_${number}.pdf`
}

/**
 * @param {Blob} blob
 * @param {string} fileName
 * @returns {Promise<'shared' | 'downloaded' | 'cancelled'>}
 */
export async function shareFile(blob, fileName) {
  const file = new File([blob], fileName, { type: blob.type })
  if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: fileName })
      return 'shared'
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') return 'cancelled'
      // Sonst: Teilen nicht möglich (z. B. fehlende Berechtigung) – herunterladen.
    }
  }
  downloadBlob(blob, fileName)
  return 'downloaded'
}

/**
 * @param {{ data: string }} pdfRecord archiviertes PDF (Base64)
 * @returns {Blob}
 */
export function pdfBlob(pdfRecord) {
  return new Blob([base64ToBytes(pdfRecord.data)], { type: 'application/pdf' })
}

/**
 * Öffnet ein PDF zum Ansehen (neuer Tab bzw. PDF-Ansicht des Handys).
 * @param {Blob} blob
 */
export function openPdf(blob) {
  const url = URL.createObjectURL(blob)
  const win = window.open(url, '_blank')
  if (!win) downloadBlob(blob, 'Rechnung.pdf')
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
