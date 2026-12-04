/**
 * PDFs und Dateien über das Teilen-Menü des Handys weitergeben (Mail,
 * WhatsApp, Cloud …). Wo der Browser das nicht kann, wird heruntergeladen.
 */

import { base64ToBytes } from '../crypto.js'
import { downloadBlob } from './dom.js'
import { TEST_TEXT_PREFIX, isTestMode, testFileName } from '../test-mode.js'

export { pdfFileName } from '../file-names.js'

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
 * Speichert eine Datei auf dem Gerät statt sie zu teilen – für alle, deren
 * Teilen-Menü keinen Dateimanager anbietet. Wo der Browser einen
 * Speichern-Dialog kann (`showSaveFilePicker`), wählt man den Ort selbst
 * (auch Ordner von Synology Drive o. Ä.); sonst landet die Datei im
 * Download-Ordner.
 * @param {Blob} blob
 * @param {string} fileName
 * @returns {Promise<'saved' | 'downloaded' | 'cancelled'>}
 */
export async function saveFile(blob, fileName) {
  if (isTestMode()) fileName = testFileName(fileName, true)
  /** @type {((o: { suggestedName: string }) => Promise<{ createWritable: () => Promise<{ write: (b: Blob) => Promise<void>, close: () => Promise<void> }> }>) | undefined} */
  const picker = /** @type {any} */ (window).showSaveFilePicker
  if (typeof picker === 'function') {
    try {
      const handle = await picker({ suggestedName: fileName })
      const out = await handle.createWritable()
      await out.write(blob)
      await out.close()
      return 'saved'
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') return 'cancelled'
      // Sonst (z. B. Tipp zu lange her): herunterladen.
    }
  }
  downloadBlob(blob, fileName)
  return 'downloaded'
}

/**
 * Teilt mehrere Dateien auf einmal (z. B. PDFs in einen Drive-Ordner). Wie
 * `shareFile` direkt aus dem Tipp heraus aufrufen. Kann der Browser das
 * nicht, wird jede Datei einzeln heruntergeladen.
 * @param {readonly { blob: Blob, name: string }[]} items
 * @returns {Promise<'shared' | 'downloaded' | 'cancelled'>}
 */
export async function shareFiles(items) {
  const files = items.map((item) => new File([item.blob], testFileName(item.name, isTestMode()), { type: item.blob.type }))
  if (typeof navigator.canShare === 'function' && navigator.canShare({ files })) {
    try {
      await navigator.share({ files, title: files.length === 1 ? files[0]?.name ?? '' : `${files.length} Rechnungen` })
      return 'shared'
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') return 'cancelled'
    }
  }
  for (const file of files) downloadBlob(file, file.name)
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
