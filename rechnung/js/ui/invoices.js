/**
 * Ansicht „Rechnungen“: alle erstellten Rechnungen, PDF erneut laden,
 * Zahlungseingang vermerken, Umsatz je Jahr.
 */

import { formatDate, formatMoney, todayISO } from '../format.js'
import { revenueByYear } from '../model.js'
import { createInvoicePdf, dueDate, invoiceFileName } from '../pdf.js'
import { el, jsPdf } from './dom.js'

/** @typedef {import('./types.js').Ctx} Ctx */
/** @typedef {import('../model.js').Invoice} Invoice */

/**
 * @param {Invoice} invoice
 * @returns {{ label: string, kind: 'paid' | 'open' | 'late' }}
 */
function statusOf(invoice) {
  if (invoice.paidOn !== '') return { label: `bezahlt am ${formatDate(invoice.paidOn)}`, kind: 'paid' }
  const due = dueDate(invoice)
  if (due < todayISO()) return { label: `überfällig seit ${formatDate(due)}`, kind: 'late' }
  return { label: `offen, fällig am ${formatDate(due)}`, kind: 'open' }
}

/**
 * @param {Ctx} ctx
 * @returns {HTMLElement}
 */
export function renderInvoices(ctx) {
  const { state } = ctx
  const root = el('section', { class: 'view' }, el('h1', {}, 'Rechnungen'))

  if (state.invoices.length === 0) {
    root.append(
      el(
        'div',
        { class: 'card notice' },
        el('p', {}, 'Noch keine Rechnung erstellt. Fertige Rechnungen erscheinen hier, damit du das PDF jederzeit erneut laden kannst.'),
        el('button', { class: 'btn primary', type: 'button', onclick: () => ctx.go('neu') }, 'Erste Rechnung schreiben'),
      ),
    )
    return root
  }

  const years = revenueByYear(state.invoices)
  root.append(
    el(
      'div',
      { class: 'card' },
      el('strong', {}, 'Umsatz nach Rechnungsdatum'),
      el(
        'ul',
        { class: 'years' },
        ...years.map(({ year, cents }) => el('li', {}, el('span', {}, year), el('span', { class: 'amount' }, formatMoney(cents)))),
      ),
      el(
        'small',
        {},
        'Nur die hier erstellten Rechnungen. Für die Kleinunternehmerregelung (§ 19 UStG) gelten Umsatzgrenzen – Stand und Grenzen bitte selbst im Blick behalten.',
      ),
    ),
  )

  const sorted = [...state.invoices].sort((a, b) => b.number.localeCompare(a.number, 'de', { numeric: true }))
  const list = el('ul', { class: 'invoice-list' })
  for (const invoice of sorted) {
    const status = statusOf(invoice)
    list.append(
      el(
        'li',
        { class: 'card invoice' },
        el(
          'div',
          { class: 'invoice-head' },
          el('strong', {}, invoice.number),
          el('span', { class: 'amount' }, formatMoney(invoice.totalCents)),
        ),
        el('div', { class: 'muted' }, `${invoice.customer.name} · ${formatDate(invoice.date)}`),
        el('span', { class: `status ${status.kind}` }, status.label),
        el(
          'div',
          { class: 'invoice-actions' },
          el(
            'button',
            {
              class: 'btn small',
              type: 'button',
              onclick: () => {
                try {
                  createInvoicePdf(invoice, jsPdf()).save(invoiceFileName(invoice))
                } catch (error) {
                  ctx.notify(String(error instanceof Error ? error.message : error))
                }
              },
            },
            'PDF laden',
          ),
          el(
            'button',
            {
              class: 'btn small',
              type: 'button',
              onclick: () => {
                invoice.paidOn = invoice.paidOn === '' ? todayISO() : ''
                ctx.save()
                ctx.refresh()
              },
            },
            invoice.paidOn === '' ? 'Als bezahlt markieren' : 'Wieder auf offen',
          ),
          el(
            'button',
            {
              class: 'btn small danger',
              type: 'button',
              onclick: () => {
                const ok = confirm(
                  `Rechnung ${invoice.number} wirklich löschen?\n\nRechnungsnummern müssen lückenlos fortlaufen. Wenn du die Rechnung schon verschickt hast, lösche sie nicht – schreib stattdessen eine Korrektur.`,
                )
                if (!ok) return
                state.invoices = state.invoices.filter((i) => i.id !== invoice.id)
                ctx.save()
                ctx.refresh()
              },
            },
            'Löschen',
          ),
        ),
      ),
    )
  }
  root.append(list)
  return root
}
