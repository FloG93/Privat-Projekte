/**
 * Datenschutz (DSGVO) für Kundendaten.
 *
 * Kunden mit erstellten Rechnungen dürfen bis zum Ende der Aufbewahrungsfrist
 * nicht gelöscht, nur gesperrt werden: Rechnungen sind 8 Jahre aufzubewahren,
 * gerechnet ab dem Ende des Jahres der letzten Rechnung. Danach lassen sich
 * Kunde, Rechnungen, Zahlungen und PDFs entfernen.
 */

import { formatDate, formatMoney } from './format.js'

/** @typedef {import('./model.js').Customer} Customer */
/** @typedef {import('./model.js').Invoice} Invoice */
/** @typedef {import('./model.js').Payment} Payment */
/** @typedef {import('./repo.js').Change} Change */

/**
 * Erster Tag nach Ablauf der Aufbewahrungsfrist.
 * @param {string} lastInvoiceDateISO
 * @returns {string} JJJJ-01-01
 */
export function retentionEnds(lastInvoiceDateISO) {
  return `${Number(lastInvoiceDateISO.slice(0, 4)) + 9}-01-01`
}

/**
 * @template {Pick<Invoice, 'customerId' | 'status' | 'date'>} T
 * @param {Pick<Customer, 'id'>} customer
 * @param {readonly T[]} invoices
 * @returns {T[]}
 */
function issuedOf(customer, invoices) {
  return invoices.filter((i) => i.customerId === customer.id && i.status === 'issued')
}

/**
 * Darf der Kunde gelöscht werden?
 * @param {Pick<Customer, 'id'>} customer
 * @param {readonly Pick<Invoice, 'customerId' | 'status' | 'date'>[]} invoices
 * @param {string} todayISO
 */
export function canDeleteCustomer(customer, invoices, todayISO) {
  const dates = issuedOf(customer, invoices).map((i) => i.date ?? '').sort()
  const last = dates[dates.length - 1]
  return last === undefined || todayISO >= retentionEnds(last)
}

/**
 * Änderungen zum endgültigen Löschen eines Kunden samt Rechnungen, Zahlungen,
 * Zahlungserinnerungen, Angeboten und PDFs. Nur mit `repo.apply(changes, { purge: true })` anwenden. Leer,
 * solange die Frist läuft.
 * @param {Customer} customer
 * @param {readonly Invoice[]} invoices
 * @param {readonly Payment[]} payments
 * @param {readonly { id: string, invoiceId: string }[]} reminders
 * @param {readonly { id: string, invoiceId?: string, quoteId?: string }[]} pdfs
 * @param {string} todayISO
 * @param {readonly { id: string, customerId: string }[]} [quotes]
 * @returns {Change[]}
 */
export function purgeChanges(customer, invoices, payments, reminders, pdfs, todayISO, quotes = []) {
  if (!canDeleteCustomer(customer, invoices, todayISO)) return []
  const ids = new Set(invoices.filter((i) => i.customerId === customer.id).map((i) => i.id))
  /** @type {Change[]} */
  const changes = [{ store: 'customers', op: 'delete', id: customer.id }]
  for (const id of ids) changes.push({ store: 'invoices', op: 'delete', id })
  for (const p of payments) if (ids.has(p.invoiceId)) changes.push({ store: 'payments', op: 'delete', id: p.id })
  for (const r of reminders) if (ids.has(r.invoiceId)) changes.push({ store: 'reminders', op: 'delete', id: r.id })
  return [...changes, ...quoteChanges(customer.id, quotes), ...pdfs.filter((p) => p.invoiceId !== undefined && ids.has(p.invoiceId)).map((p) => /** @type {Change} */ ({ store: 'pdfs', op: 'delete', id: p.id }))]
}

/**
 * Alle Angebote eines Kunden samt PDFs löschen. Sie verpflichten anders als
 * Rechnungen nicht zum Aufbewahren über den Kunden hinaus.
 * @param {string} customerId
 * @param {readonly { id: string, customerId: string, pdfId?: string | null }[]} quotes
 * @returns {Change[]}
 */
export function quoteChanges(customerId, quotes) {
  return quotes.filter((q) => q.customerId === customerId).flatMap((q) => [
    /** @type {Change} */ ({ store: 'quotes', op: 'delete', id: q.id }),
    ...(q.pdfId ? [/** @type {Change} */ ({ store: 'pdfs', op: 'delete', id: q.pdfId })] : []),
  ])
}

/**
 * Datenauszug für einen Kunden (Auskunftsrecht, Art. 15 DSGVO) als Klartext.
 * @param {Customer} customer
 * @param {readonly Invoice[]} invoices
 * @param {readonly import('./quote.js').Quote[]} [quotes]
 * @returns {string}
 */
export function customerExtract(customer, invoices, quotes = []) {
  const lines = [
    `Datenauszug zu ${customer.name}`,
    '',
    'Gespeicherte Angaben:',
    `Name: ${customer.name}`,
    customer.contact ? `Ansprechpartner: ${customer.contact}` : '',
    `Anschrift: ${customer.street}, ${`${customer.zip} ${customer.city}`.trim()}`,
    customer.customerNumber ? `Kundennummer: ${customer.customerNumber}` : '',
    customer.email ? `E-Mail: ${customer.email}` : '',
    customer.phone ? `Telefon: ${customer.phone}` : '',
    `Kundentyp: ${customer.kind === 'business' ? 'Firma' : 'Privat'}`,
    '',
    'Rechnungen:',
  ].filter((line, index, all) => line !== '' || all[index - 1] !== '')
  const own = issuedOf(customer, invoices)
  if (own.length === 0) lines.push('keine')
  for (const invoice of own) {
    lines.push(`- ${invoice.number} vom ${formatDate(invoice.date ?? '')}, ${formatMoney(invoice.totals?.gross ?? 0)}`)
  }
  const offers = quotes.filter((q) => q.customerId === customer.id && q.status !== 'draft')
  if (offers.length > 0) lines.push('', 'Angebote:', ...offers.map((q) => `- ${q.number} vom ${formatDate(q.date ?? '')}, ${formatMoney(q.totals?.gross ?? 0)}`))
  lines.push('', 'Zweck: Abwicklung der Aufträge und Rechnungen. Rechnungen müssen gesetzlich 8 Jahre aufbewahrt werden; danach werden die Angaben gelöscht.')
  return lines.join('\n')
}
