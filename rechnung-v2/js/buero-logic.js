/**
 * Büro-Aktionen (DOM-frei) als Schreibvorgänge für die Ablage (`Change[]`).
 * Erstellte Rechnungen werden nie verändert, nur ergänzt (Zahlung, Storno);
 * die Ablage selbst weist jeden Änderungsversuch ab (`ImmutableError`).
 */
import { copyPositions, invoiceState, newId, newOpenInvoice, paidCents } from '../../rechnung/js/model.js'
import { invoiceTotals } from '../../rechnung/js/calc.js'
import { canDeleteCustomer, purgeChanges } from '../../rechnung/js/privacy.js'

/** @typedef {import('../../rechnung/js/ui/app-state.js').Data} Data */
/** @typedef {import('../../rechnung/js/repo.js').Change} Change */
/** @typedef {'all'|'open'|'unpaid'|'paid'} Filter */
/** @typedef {ReturnType<typeof invoiceState>} State */

/**
 * Passt der Zustand zum Filter? „Unbezahlt“ = erstellt oder überfällig.
 * @param {Filter} f @param {State} s
 */
export function matchesFilter(f, s) {
  if (f === 'all') return true
  if (f === 'open') return s === 'open'
  if (f === 'unpaid') return s === 'issued' || s === 'overdue'
  return s === 'paid'
}

/** Jahr einer Rechnung; offene zählen zum laufenden Jahr. @param {import('../../rechnung/js/model.js').Invoice} i @param {string} today */
export const yearOf = (i, today) => Number((i.date ?? today).slice(0, 4))

/**
 * Zeilen der Rechnungsliste, neueste zuerst.
 * @param {Data} d @param {{ filter: Filter, year: number }} q @param {string} today
 */
export function listRows(d, q, today) {
  return d.invoices
    .map((i) => ({ i, state: invoiceState(i, d.invoices, d.payments, today) }))
    .filter(({ i, state }) => yearOf(i, today) === q.year && matchesFilter(q.filter, state))
    .sort((a, b) => `${b.i.date ?? '9999'}${b.i.number ?? ''}`.localeCompare(`${a.i.date ?? '9999'}${a.i.number ?? ''}`))
    .map(({ i, state }) => {
      const gross = i.totals?.gross ?? invoiceTotals(i.positions, 'regular').gross
      const original = i.cancels ? d.invoices.find((o) => o.id === i.cancels) : undefined
      const pays = d.payments.filter((p) => p.invoiceId === i.id).map((p) => p.date).sort()
      return { invoice: i, state, gross, paidOn: pays[pays.length - 1] ?? null, rest: gross - paidCents(i.id, d.payments), stornoOf: original?.number ?? null, name: i.customer?.name ?? d.customers.find((c) => c.id === i.customerId)?.name ?? '' }
    })
}

/** Jahre mit Rechnungen (absteigend), mindestens das laufende. @param {Data} d @param {string} today */
export function yearsOf(d, today) {
  const ys = new Set(d.invoices.map((i) => yearOf(i, today)))
  ys.add(Number(today.slice(0, 4)))
  return [...ys].sort((a, b) => b - a)
}

/**
 * Zahlung erfassen. Betrag muss positiv sein, Datum gültig, höchstens der Rest.
 * @param {Data} d @param {string} invoiceId @param {string} date @param {number} cents
 * @returns {{ changes: Change[], error: string | null }}
 */
export function paymentChanges(d, invoiceId, date, cents) {
  const inv = d.invoices.find((i) => i.id === invoiceId)
  const no = (/** @type {string} */ error) => ({ changes: /** @type {Change[]} */ ([]), error })
  if (!inv || inv.status !== 'issued' || inv.cancels !== null) return no('Für diese Rechnung gibt es keine Zahlung.')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return no('Bitte ein gültiges Datum angeben.')
  if (!(cents > 0)) return no('Bitte einen Betrag über 0 angeben.')
  if (cents > (inv.totals?.gross ?? 0) - paidCents(invoiceId, d.payments)) return no('Der Betrag ist höher als der offene Rest.')
  return { changes: [{ store: 'payments', op: 'put', record: { id: newId(), invoiceId, date, cents } }], error: null }
}

/** Alle Zahlungen der Rechnung zurücknehmen. @param {Data} d @param {string} invoiceId @returns {Change[]} */
export function undoPaymentChanges(d, invoiceId) {
  return d.payments.filter((p) => p.invoiceId === invoiceId).map((p) => ({ store: 'payments', op: 'delete', id: p.id }))
}

/** Offene Kopie einer erstellten Rechnung („Stornieren und neu erstellen“). @param {Data} d @param {string} originalId @param {string} today @returns {Change[]} */
export function recreateChanges(d, originalId, today) {
  const o = d.invoices.find((i) => i.id === originalId)
  if (!o) return []
  return [{ store: 'invoices', op: 'put', record: { ...newOpenInvoice(o.customerId, o.title), positions: copyPositions(o.positions, today) } }]
}

/** Offene Rechnung löschen (erstellte nie). @param {Data} d @param {string} invoiceId @returns {Change[]} */
export function deleteOpenChanges(d, invoiceId) {
  const i = d.invoices.find((x) => x.id === invoiceId)
  return i?.status === 'open' ? [{ store: 'invoices', op: 'delete', id: i.id }] : []
}

/** Darf der Kunde gelöscht werden? Mit erstellten Rechnungen erst nach 8 Jahren. @param {Data} d @param {string} customerId @param {string} today */
export const customerDeletable = (d, customerId, today) => canDeleteCustomer({ id: customerId }, d.invoices, today)

/** Hat der Kunde erstellte Rechnungen? @param {Data} d @param {string} customerId */
export const hasIssued = (d, customerId) => d.invoices.some((i) => i.customerId === customerId && i.status === 'issued')

/**
 * Kunde löschen: ohne erstellte Rechnungen einfach samt offenen Rechnungen,
 * sonst nur nach Fristablauf samt Rechnungen, Zahlungen und PDFs (`purge`).
 * @param {Data} d @param {any[]} pdfs @param {string} customerId @param {string} today
 * @returns {{ changes: Change[], purge: boolean }}
 */
export function customerDeleteChanges(d, pdfs, customerId, today) {
  const c = d.customers.find((x) => x.id === customerId)
  if (!c || !customerDeletable(d, customerId, today)) return { changes: [], purge: false }
  if (hasIssued(d, customerId)) return { changes: purgeChanges(c, d.invoices, d.payments, d.reminders, pdfs, today, d.quotes), purge: true }
  return { changes: [{ store: 'customers', op: 'delete', id: c.id }, ...d.invoices.filter((i) => i.customerId === c.id).map((i) => /** @type {Change} */ ({ store: 'invoices', op: 'delete', id: i.id }))], purge: false }
}
