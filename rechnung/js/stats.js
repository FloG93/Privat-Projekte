/**
 * Statistik je Jahr – reine Funktionen, getestet.
 *
 * Gezählt werden nur erstellte Rechnungen. Für Umsatz und Umsatzsteuer nach
 * Rechnungsdatum (Soll-Versteuerung) zählen stornierte Rechnungen und
 * Stornorechnungen jeweils in ihrem eigenen Monat: Im selben Zeitraum heben sie
 * sich auf; wird eine Dezember-Rechnung erst im Januar storniert, gehört die
 * Berichtigung ins neue Quartal (§ 17 UStG), die Dezember-Rechnung bleibt in
 * ihrem. Kunden, Tätigkeiten, Stunden und Offenes lassen beide weg. „Nach
 * Zahlungseingang“ verteilt Netto und Steuer einer Rechnung anteilig auf den
 * Monat der Zahlung (für die Ist-Versteuerung).
 */

import { lineCents } from './calc.js'
import { invoiceState, paidCents } from './model.js'

/** @typedef {import('./model.js').Invoice} Invoice */
/** @typedef {import('./model.js').Payment} Payment */
/** @typedef {import('./model.js').PositionKind} PositionKind */
/**
 * @typedef {object} YearStats
 * @property {{ byInvoice: number[], byPayment: number[] }} netByMonth 12 Werte in Cent
 * @property {{ byInvoice: number[], byPayment: number[] }} vatByQuarter 4 Werte in Cent
 * @property {number} revenueNet
 * @property {{ own: number, helper: number }} hours
 * @property {{ count: number, cents: number, overdueCount: number, overdueCents: number }} open alle unbezahlten Rechnungen, auch aus anderen Jahren (sonst wären sie am 1. Januar verschwunden)
 * @property {{ customerId: string, name: string, hours: number, net: number }[]} topCustomers höchstens 10
 * @property {{ text: string, net: number }[]} byActivity
 * @property {Record<PositionKind, number>} shareByKind Netto je Positionsart
 */

/**
 * @param {readonly Invoice[]} invoices
 * @param {readonly Payment[]} payments
 * @param {number} year
 * @param {string} todayISO
 * @returns {YearStats}
 */
export function yearStats(invoices, payments, year, todayISO) {
  const prefix = String(year)
  const counted = invoices.filter((i) => {
    if (i.status !== 'issued' || !i.totals) return false
    const state = invoiceState(i, invoices, payments, todayISO)
    return state !== 'cancelled' && state !== 'cancellation'
  })
  const ofYear = counted.filter((i) => (i.date ?? '').startsWith(prefix))

  const byInvoice = new Array(12).fill(0)
  const byPayment = new Array(12).fill(0)
  const vatByInvoice = new Array(4).fill(0)
  const vatByPayment = new Array(4).fill(0)
  const hours = { own: 0, helper: 0 }
  const open = { count: 0, cents: 0, overdueCount: 0, overdueCents: 0 }
  /** @type {Map<string, { customerId: string, name: string, hours: number, net: number }>} */
  const customers = new Map()
  /** @type {Map<string, number>} */
  const activities = new Map()
  /** @type {Record<PositionKind, number>} */
  const shareByKind = { work: 0, material: 0, travel: 0, disposal: 0 }

  // Soll: alle erstellten Rechnungen des Jahres, auch stornierte und Stornos.
  for (const invoice of invoices) {
    if (invoice.status !== 'issued' || !invoice.totals || !(invoice.date ?? '').startsWith(prefix)) continue
    const month = Number((invoice.date ?? '').slice(5, 7)) - 1
    byInvoice[month] += invoice.totals.net
    vatByInvoice[Math.floor(month / 3)] += invoice.totals.vat
  }

  for (const invoice of ofYear) {
    const totals = invoice.totals
    if (!totals) continue
    let invoiceHours = 0
    for (const p of invoice.positions) {
      const net = lineCents(p.quantity, p.unitCents)
      shareByKind[p.kind] += net
      const text = p.helper ? p.text.replace(/ – Helfer$/, '') : p.text
      activities.set(text, (activities.get(text) ?? 0) + net)
      if (p.unit === 'Std.') {
        invoiceHours += p.quantity
        if (p.helper) hours.helper += p.quantity
        else hours.own += p.quantity
      }
    }
    const entry = customers.get(invoice.customerId) ?? { customerId: invoice.customerId, name: invoice.customer?.name ?? '', hours: 0, net: 0 }
    entry.hours += invoiceHours
    entry.net += totals.net
    customers.set(invoice.customerId, entry)
  }

  for (const invoice of counted) {
    const totals = invoice.totals
    if (!totals) continue
    const state = invoiceState(invoice, invoices, payments, todayISO)
    if (state === 'issued' || state === 'overdue') {
      const rest = totals.gross - paidCents(invoice.id, payments)
      open.count += 1
      open.cents += rest
      if (state === 'overdue') {
        open.overdueCount += 1
        open.overdueCents += rest
      }
    }
  }

  const byId = new Map(counted.map((i) => [i.id, i]))
  for (const payment of payments) {
    const invoice = byId.get(payment.invoiceId)
    if (!invoice?.totals || !payment.date.startsWith(prefix) || invoice.totals.gross === 0) continue
    const share = payment.cents / invoice.totals.gross
    const month = Number(payment.date.slice(5, 7)) - 1
    byPayment[month] += Math.round(invoice.totals.net * share)
    vatByPayment[Math.floor(month / 3)] += Math.round(invoice.totals.vat * share)
  }

  const round = (/** @type {number} */ n) => Math.round(n * 100) / 100
  return {
    netByMonth: { byInvoice, byPayment },
    vatByQuarter: { byInvoice: vatByInvoice, byPayment: vatByPayment },
    revenueNet: byInvoice.reduce((sum, n) => sum + n, 0),
    hours: { own: round(hours.own), helper: round(hours.helper) },
    open,
    topCustomers: [...customers.values()]
      .map((c) => ({ ...c, hours: round(c.hours) }))
      .sort((a, b) => b.net - a.net)
      .slice(0, 10),
    byActivity: [...activities.entries()].map(([text, net]) => ({ text, net })).sort((a, b) => b.net - a.net),
    shareByKind,
  }
}
