/**
 * Ablage: Welche erstellten Rechnungen liegen schon außerhalb des Geräts
 * (z. B. in Google Drive)? Erstellte Rechnungen sind unveränderbar, deshalb
 * steht der Vermerk nicht an der Rechnung, sondern in einem eigenen Eintrag
 * im Bereich `settings` (Kennung `filing`). So braucht es kein
 * Datenbank-Update, und Sicherung und Zwischenstände nehmen ihn mit.
 *
 * Ein Vermerk ist eine Tatsache über die Vergangenheit („an die Ablage
 * übergeben am …“): Er wird beim Einspielen zusammengeführt und beim
 * Zurückholen eines Zwischenstands nie zurückgedreht.
 */

/** @typedef {import('./model.js').Invoice} Invoice */
/** @typedef {import('./repo.js').Change} Change */
/** @typedef {'share' | 'download' | 'zip'} FilingVia Teilen-Menü, Herunterladen, Archiv-ZIP */
/** @typedef {{ at: string, via: FilingVia }} FiledEntry */
/** @typedef {{ id: 'filing', filed: Record<string, FiledEntry> }} FilingRecord */

export const FILING_ID = 'filing'
/** Nach so vielen Tagen ohne Ablage leuchtet der Punkt im Menü. */
export const FILING_GRACE_DAYS = 3
/** So viele PDFs gehen höchstens auf einmal ins Teilen-Menü. */
export const SHARE_BATCH = 10

/**
 * @param {unknown} record
 * @returns {FilingRecord}
 */
export function normalizeFiling(record) {
  /** @type {Record<string, FiledEntry>} */
  const filed = {}
  const raw = typeof record === 'object' && record !== null ? /** @type {any} */ (record).filed : null
  if (typeof raw === 'object' && raw !== null) {
    for (const [id, entry] of Object.entries(raw)) {
      if (entry && typeof entry.at === 'string' && ['share', 'download', 'zip'].includes(entry.via)) filed[id] = { at: entry.at, via: entry.via }
    }
  }
  return { id: FILING_ID, filed }
}

/**
 * Erstellte Rechnungen (auch Stornos) mit PDF, die noch nicht abgelegt sind,
 * älteste zuerst.
 * @param {readonly Invoice[]} invoices
 * @param {FilingRecord} filing
 * @returns {Invoice[]}
 */
export function unfiledInvoices(invoices, filing) {
  return invoices
    .filter((i) => i.status === 'issued' && i.pdfId && !filing.filed[i.id])
    .sort((a, b) => String(a.number ?? '').localeCompare(String(b.number ?? ''), 'de', { numeric: true }))
}

/**
 * Liegt eine Rechnung länger als `FILING_GRACE_DAYS` nach dem Rechnungsdatum
 * noch nicht in der Ablage?
 * @param {readonly Invoice[]} invoices
 * @param {FilingRecord} filing
 * @param {string} todayISO
 */
export function filingOverdue(invoices, filing, todayISO) {
  const limit = Date.parse(todayISO) - FILING_GRACE_DAYS * 86_400_000
  return unfiledInvoices(invoices, filing).some((i) => i.date && Date.parse(i.date) < limit)
}

/**
 * Vermerkt Rechnungen als abgelegt. Schon vorhandene Vermerke bleiben, wie sie
 * sind (das erste Ablegen zählt).
 * @param {FilingRecord} filing
 * @param {readonly string[]} invoiceIds
 * @param {FilingVia} via
 * @param {Date} [now]
 * @returns {Change}
 */
export function fileChange(filing, invoiceIds, via, now = new Date()) {
  const at = now.toISOString()
  const filed = { ...filing.filed }
  for (const id of invoiceIds) filed[id] ??= { at, via }
  return { store: 'settings', op: 'put', record: { id: FILING_ID, filed } }
}

/**
 * Nimmt einen Vermerk zurück (Rückgängig direkt nach dem Ablegen).
 * @param {FilingRecord} filing
 * @param {readonly string[]} invoiceIds
 * @returns {Change}
 */
export function unfileChange(filing, invoiceIds) {
  const filed = { ...filing.filed }
  for (const id of invoiceIds) delete filed[id]
  return { store: 'settings', op: 'put', record: { id: FILING_ID, filed } }
}

/**
 * Führt zwei Ablage-Vermerke zusammen; je Rechnung zählt das frühere Ablegen.
 * @param {unknown} a
 * @param {unknown} b
 * @returns {FilingRecord}
 */
export function mergeFiling(a, b) {
  const left = normalizeFiling(a).filed
  const right = normalizeFiling(b).filed
  /** @type {Record<string, FiledEntry>} */
  const filed = { ...right }
  for (const [id, entry] of Object.entries(left)) {
    const other = filed[id]
    if (!other || entry.at < other.at) filed[id] = entry
  }
  return { id: FILING_ID, filed }
}
