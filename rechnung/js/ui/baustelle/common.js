/**
 * Gemeinsame Bausteine des Führungsmodus: Kopfzeile mit Zurück und
 * Stammdaten, Datums-Beschriftungen, Summen einer offenen Rechnung.
 */

import { invoiceTotals, vatCents } from '../../calc.js'
import { addDays, formatDate, formatMoney, todayISO } from '../../format.js'
import { serviceRange } from '../../model.js'
import { taxModeAt } from '../../taxmode.js'
import { el } from '../dom.js'
import { openMasterSheet } from './master-sheet.js'

/** @typedef {import('../app-state.js').AppState} AppState */
/** @typedef {import('../../model.js').Invoice} Invoice */

/**
 * Kopfzeile: Zurück (optional), Titel, Stammdaten.
 * @param {AppState} app
 * @param {string} title
 * @param {string | null} backHash
 * @param {(() => void) | null} [onTitle] Titel antippbar (z. B. umbenennen)
 * @returns {HTMLElement}
 */
export function bar(app, title, backHash, onTitle = null) {
  return el(
    'div',
    { class: 'b-bar' },
    backHash ? el('a', { class: 'b-back', href: backHash, 'aria-label': 'Zurück', style: 'display:grid;place-items:center;text-decoration:none' }, '‹') : null,
    onTitle ? el('h1', {}, el('button', { type: 'button', class: 'b-title-btn', onclick: onTitle }, title)) : el('h1', {}, title),
    el('button', { class: 'b-master', type: 'button', onclick: () => openMasterSheet(app, 'kunden') }, 'Stammdaten'),
  )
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
 * @param {Invoice} invoice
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
 * Summenblock einer offenen Rechnung.
 * @param {AppState} app
 * @param {Invoice} invoice
 * @returns {HTMLElement}
 */
export function totalsBlock(app, invoice) {
  const mode = modeFor(app, invoice)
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
  const from = serviceRange(invoice.positions).from || (invoice.createdAt ?? '').slice(0, 10)
  return from ? formatDate(from).slice(0, 6) : 'heute'
}
