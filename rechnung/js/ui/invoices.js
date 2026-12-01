/**
 * Ansicht „Rechnungen“: alle erstellten Rechnungen, PDF erneut laden,
 * Zahlungseingang vermerken, Umsatz je Jahr.
 */

import { formatDate, formatMoney, isValidDate, todayISO } from '../format.js'
import { revenueByYear } from '../model-legacy.js'
import { createInvoicePdf, dueDate, invoiceFileName } from '../pdf-legacy.js'
import { el, jsPdf } from './dom.js'

/** @typedef {import('./types.js').Ctx} Ctx */
/** @typedef {import('../model-legacy.js').Invoice} Invoice */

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
 * Kleines Formular „Bezahlt am“ mit Datum (vorbelegt: heute bzw. das
 * gespeicherte Datum). Ersetzt beim Öffnen die Knopfleiste.
 * @param {Ctx} ctx
 * @param {Invoice} invoice
 * @param {HTMLElement} actions die Knopfleiste, die solange verborgen wird
 * @returns {HTMLElement}
 */
function paymentForm(ctx, invoice, actions) {
  const input = el('input', { type: 'date', value: invoice.paidOn || todayISO() })
  const error = el('small', { class: 'pay-error', 'aria-live': 'polite' })
  const box = el(
    'div',
    { class: 'pay-form' },
    el('label', { class: 'field' }, el('span', { class: 'field-label' }, 'Bezahlt am'), input, error),
    el(
      'div',
      { class: 'row' },
      el(
        'button',
        {
          class: 'btn small primary',
          type: 'button',
          onclick: () => {
            if (!isValidDate(input.value)) {
              error.textContent = 'Bitte ein gültiges Datum wählen.'
              return
            }
            invoice.paidOn = input.value
            ctx.save()
            ctx.refresh()
          },
        },
        'Speichern',
      ),
      el(
        'button',
        {
          class: 'btn small',
          type: 'button',
          onclick: () => {
            box.remove()
            actions.hidden = false
          },
        },
        'Abbrechen',
      ),
    ),
  )
  return box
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
    const card = el('li', { class: 'card invoice' })
    const actions = el('div', { class: 'invoice-actions' })
    const openPayment = () => {
      actions.hidden = true
      const form = paymentForm(ctx, invoice, actions)
      card.append(form)
      form.querySelector('input')?.focus()
    }
    actions.append(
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
      invoice.paidOn === ''
        ? el('button', { class: 'btn small', type: 'button', onclick: openPayment }, 'Zahlung erfassen')
        : el('button', { class: 'btn small', type: 'button', onclick: openPayment }, 'Zahlungsdatum ändern'),
      ...(invoice.paidOn === ''
        ? []
        : [el(
            'button',
            {
              class: 'btn small',
              type: 'button',
              onclick: () => {
                invoice.paidOn = ''
                ctx.save()
                ctx.refresh()
              },
            },
            'Wieder auf offen',
          )]),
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
    )
    card.append(
      el(
        'div',
        { class: 'invoice-head' },
        el('strong', {}, invoice.number),
        el('span', { class: 'amount' }, formatMoney(invoice.totalCents)),
      ),
      el('div', { class: 'muted' }, `${invoice.customer.name} · ${formatDate(invoice.date)}`),
      el('span', { class: `status ${status.kind}` }, status.label),
      actions,
    )
    list.append(card)
  }
  root.append(list)
  return root
}
