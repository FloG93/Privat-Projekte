/**
 * Dateinamen für PDFs und Archive – rein, ohne Browser, testbar in Node.
 */

/** @typedef {import('./model.js').Invoice} Invoice */

/**
 * Dateiname: `Rechnung_2026-001_Familie-Berger.pdf`, bei Storno `Stornorechnung_…`.
 * @param {Pick<Invoice, 'number' | 'customer' | 'cancels'>} invoice
 */
export function pdfFileName(invoice) {
  return fileName(invoice.cancels ? 'Stornorechnung' : 'Rechnung', invoice.number, invoice.customer?.name)
}

/** `Kostenvoranschlag_A-2027-001_Familie-Berger.pdf` @param {Pick<import('./quote.js').Quote, 'number' | 'customer' | 'kind'>} quote */
export function quoteFileName(quote) {
  return fileName(quote.kind === 'fixed' ? 'Angebot' : 'Kostenvoranschlag', quote.number, quote.customer?.name)
}

/** @param {string} kind @param {string | null} documentNumber @param {string | undefined} name */
function fileName(kind, documentNumber, name) {
  const customer = (name ?? '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ß/g, 'ss')
    .replace(/ı/g, 'i')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  const number = (documentNumber ?? '').replace(/[^A-Za-z0-9._-]+/g, '-')
  return customer ? `${kind}_${number}_${customer}.pdf` : `${kind}_${number}.pdf`
}

