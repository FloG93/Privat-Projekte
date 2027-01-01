/**
 * Gemeinsame Bausteine des Führungsmodus: Kopfzeile mit Zurück und
 * Stammdaten, Datums-Beschriftungen, Summen einer offenen Rechnung.
 */

import { invoiceTotals, vatCents } from '../../calc.js'
import { addDays, formatDate, formatHours, formatMoney, localDate, parseAmount, todayISO } from '../../format.js'
import { serviceRange } from '../../model.js'
import { taxModeAt } from '../../taxmode.js'
import { el } from '../dom.js'
import { icon } from '../icons.js'

/** @typedef {import('../app-state.js').AppState} AppState */
/** @typedef {import('../../model.js').Invoice} Invoice */

/**
 * Kopfzeile: Zurück (optional, mit Wort) und Titel. Stammdaten stehen in der
 * Leiste unten.
 * @param {AppState} _app unbenutzt, bleibt für die Aufrufer
 * @param {string} title
 * @param {string | null} backHash
 * @param {(() => void) | null} [onTitle] Titel antippbar (z. B. umbenennen)
 * @returns {HTMLElement}
 */
export function bar(_app, title, backHash, onTitle = null) {
  return el(
    'div',
    { class: 'b-bar' },
    backHash ? el('a', { class: 'b-back', href: backHash }, icon('back', 22), 'Zurück') : null,
    onTitle ? el('h1', {}, el('button', { type: 'button', class: 'b-title-btn', onclick: onTitle }, title)) : el('h1', {}, title),
  )
}

/**
 * Menge mit − / + und eintippbarer Zahl in der Mitte. Das Feld zeichnet sich
 * nie selbst neu: Wer eintippt und gleich „Speichern“ antippt, trifft den Knopf.
 * @param {{ value: number, unit: string, step: number, label?: string, onChange: (value: number) => void }} o
 *   `label`: Text unter der Zahl, sonst die Einheit; `onChange` bekommt 0 bei leerem oder unlesbarem Feld
 * @returns {{ node: HTMLElement, set: (value: number) => void }}
 */
export function amountField({ value, unit, step, label = unit, onChange }) {
  let current = value
  const input = el('input', { type: 'text', inputmode: 'decimal', enterkeyhint: 'done', autocomplete: 'off', maxlength: '8', 'aria-label': `Menge in ${label}` })
  const show = () => {
    input.value = formatHours(current)
    input.removeAttribute('aria-invalid')
  }
  /** @param {number} n */
  const set = (n) => {
    current = Math.max(0, Math.round(Number((n * 100).toFixed(6))) / 100)
    show()
    onChange(current)
  }
  input.addEventListener('focus', () => input.select())
  input.addEventListener('input', () => {
    const typed = parseAmount(input.value, unit)
    current = typed ?? 0
    input.setAttribute('aria-invalid', String(typed === null))
    onChange(current)
  })
  input.addEventListener('blur', () => { if (input.getAttribute('aria-invalid') !== 'true') show() })
  input.addEventListener('keydown', (event) => { if (event.key === 'Enter') input.blur() })
  show()
  return {
    node: el('div', { class: 'b-stepper' },
      el('button', { type: 'button', 'aria-label': 'weniger', onclick: () => set(current - step) }, '−'),
      el('label', { class: 'b-amount' }, input, el('span', {}, label)),
      el('button', { type: 'button', 'aria-label': 'mehr', onclick: () => set(current + step) }, '+')),
    set,
  }
}

/**
 * „Heute“, „Gestern“ oder „Fr 27.11.“
 * @param {string} dateISO
 * @param {string} [today]
 */
export function dayLabel(dateISO, today = todayISO()) {
  if (dateISO === today) return 'Heute'
  if (dateISO === addDays(today, -1)) return 'Gestern'
  const weekday = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'][new Date(`${dateISO}T12:00:00Z`).getUTCDay()]
  return `${weekday} ${formatDate(dateISO).slice(0, 6)}`
}

/**
 * Besteuerungsart, die für diese offene Rechnung gelten würde.
 * @param {AppState} app
 * @param {Pick<Invoice, 'positions'>} invoice
 */
export function modeFor(app, invoice) {
  return taxModeAt(app.data.company.taxPeriods, serviceRange(invoice.positions).to || todayISO())
}

/**
 * Bruttopreis für die Anzeige („Kunde zahlt“), bei Kleinunternehmer = netto.
 * @param {number} netCents
 * @param {number} rate
 * @param {'small' | 'regular'} mode
 */
export function grossOf(netCents, rate, mode) {
  return mode === 'regular' ? netCents + vatCents(netCents, rate) : netCents
}

/**
 * Summenblock einer offenen Rechnung oder eines Angebots.
 * @param {AppState} app
 * @param {Pick<Invoice, 'positions'>} invoice
 * @param {import('../../taxmode.js').TaxMode} [mode]
 * @returns {HTMLElement}
 */
export function totalsBlock(app, invoice, mode = modeFor(app, invoice)) {
  const t = invoiceTotals(invoice.positions, mode)
  const lines = mode === 'regular'
    ? [
        el('span', {}, 'Netto'), el('span', { class: 'num' }, formatMoney(t.net)),
        ...t.byRate.flatMap((r) => [el('span', {}, `${r.rate} % USt`), el('span', { class: 'num' }, formatMoney(r.vat))]),
      ]
    : []
  return el(
    'div',
    { class: 'b-sum' },
    ...lines,
    el('span', { class: 'total' }, 'Kunde zahlt'),
    el('span', { class: 'num total' }, formatMoney(t.gross)),
  )
}

/**
 * Seit wann ist die Rechnung offen (erster Leistungstag, sonst Anlage)?
 * @param {Invoice & { createdAt?: string }} invoice
 */
export function openSince(invoice) {
  const from = serviceRange(invoice.positions).from || localDate(invoice.createdAt ?? '')
  return from ? formatDate(from).slice(0, 6) : 'heute'
}
