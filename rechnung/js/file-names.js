/**
 * Dateinamen für PDFs und Archive – rein, ohne Browser, testbar in Node.
 */

/** @typedef {import('./model.js').Invoice} Invoice */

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

