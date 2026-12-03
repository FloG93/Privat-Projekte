/**
 * Büro-Aktionen (DOM-frei): Filter, Zahlung, Storno, Kunden. Rechnet nur mit
 * der Fachlogik aus `rechnung/js/`. Erstellte Rechnungen werden nie verändert,
 * nur ergänzt (Zahlung, Stornorechnung).
 */
import { buildCancellation, copyPositions, invoiceState, newId, newOpenInvoice, paidCents } from '../../rechnung/js/model.js'
import { invoiceTotals } from '../../rechnung/js/calc.js'
import { canDeleteCustomer } from '../../rechnung/js/privacy.js'

/** @typedef {import('./buero-store.js').Data} Data */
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

/** Jahr einer Rechnung; offene zählen zum laufenden Jahr. @param {import('./buero-store.js').Invoice} i @param {string} today */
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

/** Jahre, in denen es Rechnungen gibt (absteigend), mindestens das laufende. @param {Data} d @param {string} today */
export function yearsOf(d, today) {
  const ys = new Set(d.invoices.map((i) => yearOf(i, today)))
  ys.add(Number(today.slice(0, 4)))
  return [...ys].sort((a, b) => b - a)
}

/**
 * Zahlung erfassen. Betrag muss positiv sein, Datum gültig; mehr als der
 * Rest ist erlaubt nicht (Überzahlung gehört nicht in dieses Programm).
 * @param {Data} d @param {string} invoiceId @param {string} date @param {number} cents
 * @returns {string | null} Fehlertext oder null
 */
export function recordPayment(d, invoiceId, date, cents) {
  const inv = d.invoices.find((i) => i.id === invoiceId)
  if (!inv || inv.status !== 'issued' || inv.cancels !== null) return 'Für diese Rechnung gibt es keine Zahlung.'
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return 'Bitte ein gültiges Datum angeben.'
  if (!(cents > 0)) return 'Bitte einen Betrag über 0 angeben.'
  const rest = (inv.totals?.gross ?? 0) - paidCents(invoiceId, d.payments)
  if (cents > rest) return 'Der Betrag ist höher als der offene Rest.'
  d.payments.push({ id: newId(), invoiceId, date, cents })
  return null
}

/** Alle Zahlungen der Rechnung zurücknehmen. @param {Data} d @param {string} invoiceId */
export function undoPayments(d, invoiceId) {
  d.payments = d.payments.filter((p) => p.invoiceId !== invoiceId)
}

/**
 * Stornieren; mit `recreate` entsteht zusätzlich eine offene Kopie zum
 * Neu-Erstellen. @returns {string | null} Fehlertext
 * @param {Data} d @param {string} invoiceId @param {string} today @param {boolean} recreate
 */
export function cancelInvoice(d, invoiceId, today, recreate) {
  const original = d.invoices.find((i) => i.id === invoiceId)
  if (!original) return 'Rechnung nicht gefunden.'
  try {
    d.invoices.push(buildCancellation(original, { company: d.company, invoices: d.invoices, issueDate: today }))
  } catch (e) {
    return e instanceof Error ? e.message : 'Stornieren ging nicht.'
  }
  if (recreate) {
    d.invoices.push({ ...newOpenInvoice(original.customerId, original.title), positions: copyPositions(original.positions, today) })
  }
  return null
}

/** Offene Rechnung löschen (erstellte nie). @param {Data} d @param {string} invoiceId */
export function deleteOpen(d, invoiceId) {
  const before = d.invoices.length
  d.invoices = d.invoices.filter((i) => !(i.id === invoiceId && i.status === 'open'))
  return d.invoices.length < before
}

/**
 * Darf der Kunde gelöscht werden? Mit erstellten Rechnungen nur nach 8 Jahren.
 * @param {Data} d @param {string} customerId @param {string} today
 */
export function customerDeletable(d, customerId, today) {
  return canDeleteCustomer({ id: customerId }, d.invoices, today)
}

/** Hat der Kunde erstellte Rechnungen? @param {Data} d @param {string} customerId */
export const hasIssued = (d, customerId) => d.invoices.some((i) => i.customerId === customerId && i.status === 'issued')
