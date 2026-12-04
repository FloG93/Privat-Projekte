/**
 * Ablage in der Oberfläche: PDFs über das Teilen-Menü an einen Ort außerhalb
 * des Geräts geben (Google Drive, Dropbox, Mail an sich selbst …) und das
 * vermerken. Teilen muss direkt aus dem Tipp starten – die PDFs werden deshalb
 * vorher geladen.
 */

import { formatDate, localDate } from '../format.js'
import { SHARE_BATCH, fileChange, unfileChange, unfiledInvoices } from '../filing.js'
import { el, haptic, once } from './dom.js'
import { pdfBlob, pdfFileName, shareFiles } from './share.js'

/** @typedef {import('./app-state.js').AppState} AppState */
/** @typedef {import('../model.js').Invoice} Invoice */
/** @typedef {{ data: string }} PdfData */

/**
 * Gibt PDFs ins Teilen-Menü und vermerkt sie als abgelegt (mit Rückgängig).
 * @param {AppState} app
 * @param {readonly { invoice: Invoice, pdf: PdfData }[]} items
 * @returns {Promise<boolean>} abgelegt
 */
export async function fileInvoices(app, items) {
  if (items.length === 0) return false
  const result = await shareFiles(items.map(({ invoice, pdf }) => ({ blob: pdfBlob(pdf), name: pdfFileName(invoice) })))
  if (result === 'cancelled') return false
  const ids = items.map((i) => i.invoice.id)
  const fresh = ids.filter((id) => !app.data.filing.filed[id])
  await app.save([fileChange(app.data.filing, ids, result === 'shared' ? 'share' : 'download')])
  haptic(app)
  const what = items.length === 1 ? `Rechnung ${items[0]?.invoice.number ?? ''}` : `${items.length} Rechnungen`
  app.notify(result === 'shared' ? `${what} an die Ablage übergeben.` : `${what} heruntergeladen – bitte an einen sicheren Ort legen.`, async () => {
    await app.save([unfileChange(app.data.filing, fresh)])
  })
  return true
}

/**
 * Kurzer Text zum Ablage-Stand einer Rechnung.
 * @param {AppState} app
 * @param {Invoice} invoice
 * @returns {string | null} null: noch nicht abgelegt
 */
export function filedText(app, invoice) {
  const entry = app.data.filing.filed[invoice.id]
  if (!entry) return null
  const how = entry.via === 'zip' ? 'im Archiv-ZIP' : entry.via === 'download' ? 'heruntergeladen' : 'abgelegt'
  return `${how} am ${formatDate(localDate(entry.at))}`
}

/**
 * Hinweis „N Rechnungen noch nicht abgelegt“ mit „Ablegen“ für die nächsten
 * `SHARE_BATCH`. Lädt die PDFs vorab; bis dahin ist der Knopf gesperrt.
 * @param {AppState} app
 * @returns {HTMLElement | null}
 */
export function unfiledBanner(app) {
  const open = unfiledInvoices(app.data.invoices, app.data.filing)
  if (open.length === 0) return null
  const batch = open.slice(0, SHARE_BATCH)
  /** @type {{ invoice: Invoice, pdf: PdfData }[]} */
  let ready = []
  const button = el('button', {
    class: 'btn small primary',
    type: 'button',
    disabled: true,
    onclick: once(async () => { if (!(await fileInvoices(app, ready))) return false }, { keep: true }),
  }, open.length > SHARE_BATCH ? `Die ersten ${SHARE_BATCH} ablegen` : open.length === 1 ? 'Jetzt ablegen' : 'Alle ablegen')
  void Promise.all(batch.map(async (invoice) => ({ invoice, pdf: invoice.pdfId ? await app.repo.get('pdfs', invoice.pdfId) : null }))).then((loaded) => {
    ready = /** @type {{ invoice: Invoice, pdf: PdfData }[]} */ (loaded.filter((l) => l.pdf))
    button.disabled = ready.length === 0
  })
  return el(
    'div',
    { class: 'card banner warn filing-banner' },
    el('span', {}, open.length === 1 ? `Rechnung ${open[0]?.number ?? ''} liegt noch nicht in deiner Ablage.` : `${open.length} Rechnungen liegen noch nicht in deiner Ablage.`, ' ', el('span', { class: 'muted' }, 'Ablegen = PDF in Google Drive o. Ä. speichern, damit es nicht nur auf diesem Handy liegt.')),
    button,
  )
}
