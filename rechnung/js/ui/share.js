/**
 * PDFs und Dateien über das Teilen-Menü des Handys weitergeben (Mail,
 * WhatsApp, Cloud …). Wo der Browser das nicht kann, wird heruntergeladen.
 */

import { base64ToBytes } from '../crypto.js'
import { downloadBlob } from './dom.js'
import { TEST_TEXT_PREFIX, isTestMode, testFileName } from '../test-mode.js'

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
 * Teilt eine Datei, optional mit Begleittext. Muss direkt aus dem Tipp heraus
 * aufgerufen werden (kein `await` davor), sonst lehnen manche Browser ab.
 *
 * Der Text geht zusätzlich in die Zwischenablage: WhatsApp und einige
 * Mail-Apps lassen ihn weg, wenn eine Datei dabei ist – dann einfach einfügen.
 * @param {Blob} blob
 * @param {string} fileName
 * @param {string} [text] Begleittext
 * @returns {Promise<'shared' | 'downloaded' | 'cancelled'>}
 */
export async function shareFile(blob, fileName, text) {
  // Testmodus: Datei und Text deutlich als TEST markieren.
  if (isTestMode()) {
    fileName = testFileName(fileName, true)
    if (text) text = TEST_TEXT_PREFIX + text
  }
  const file = new File([blob], fileName, { type: blob.type })
  // Beides im selben Tipp anstoßen, bevor irgendetwas abgewartet wird.
  const copied = text ? copyText(text) : Promise.resolve(false)
  if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share(text ? { files: [file], title: fileName, text } : { files: [file], title: fileName })
      return 'shared'
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') return 'cancelled'
      // Sonst: Teilen nicht möglich (z. B. fehlende Berechtigung) – herunterladen.
    }
  }
  downloadBlob(blob, fileName)
  void copied
  return 'downloaded'
}

/**
 * Text in die Zwischenablage. Scheitert still (z. B. ohne Berechtigung).
 * @param {string} text
 * @returns {Promise<boolean>}
 */
export function copyText(text) {
  try {
    return navigator.clipboard?.writeText(text).then(() => true, () => false) ?? Promise.resolve(false)
  } catch {
    return Promise.resolve(false)
  }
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
