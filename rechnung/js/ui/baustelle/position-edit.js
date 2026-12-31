/**
 * Blatt „Position ändern“: Text, Menge, Preis, Datum, Helferzahl; „Position löschen“ mit
 * Rückfrage im Blatt, wenn eine Helferzeile daran hängt. Geht nur, solange
 * die Rechnung offen ist.
 */

import { lineCents } from '../../calc.js'
import { addDays, formatMoney, isValidDate, moneyInput, parseMoney, todayISO } from '../../format.js'
import { changePosition, quantityStep, roundQuantity } from '../../model.js'
import { compact, el, once, openSheet } from '../dom.js'
import { amountField } from './common.js'
import { draftDoc } from './draft-doc.js'
import { positionDetail } from './invoice.js'

/** @typedef {import('../app-state.js').AppState} AppState */
/** @typedef {import('../../model.js').Invoice} Invoice */
/** @typedef {import('../../model.js').Position} Position */

/**
 * @param {AppState} app
 * @param {Invoice | import('../../quote.js').Quote} invoice offene Rechnung oder Angebots-Entwurf
 * @param {Position} position
 */
export function openPositionEdit(app, invoice, position) {
  const p = structuredClone(position)
  const partner = invoice.positions.find((q) => q.pairedWith === p.id) ?? null
  const body = el('div', { class: 'stack' })
  let confirming = false
  const isQuote = draftDoc(app, invoice.id)?.isQuote ?? false
  const today = todayISO()

  const save = async () => {
    const current = draftDoc(app, invoice.id)
    if (!current) return close()
    // Wer die Position ansieht und „Fertig“ tippt, bestätigt damit Menge und Tag aus dem Angebot.
    const { planned: _planned, ...confirmed } = p
    void _planned
    await app.save([{ store: current.store, op: 'put', record: { ...current.record, positions: changePosition(current.record.positions, { ...confirmed, text: p.text.trim() }) } }])
    close()
  }
  const remove = async () => {
    const current = draftDoc(app, invoice.id)
    if (!current) return close()
    const gone = new Set([p.id, ...(partner ? [partner.id] : [])])
    await app.save([{ store: current.store, op: 'put', record: { ...current.record, positions: current.record.positions.filter((q) => !gone.has(q.id)) } }])
    close()
  }

  const text = el('input', { type: 'text', autocomplete: 'off', value: p.text })
  const price = el('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', value: moneyInput(p.unitCents) })
  const date = el('input', { type: 'date', max: today, value: p.date, 'aria-label': 'Datum' })
  const summary = el('p', { class: 'muted', 'aria-live': 'polite' })
  const error = el('p', { class: 'card error', role: 'alert', hidden: true })
  const saveButton = el('button', { class: 'b-btn primary', type: 'button', onclick: once(save) }, 'Fertig')
  const days = el('div', { class: 'b-chips', role: 'group', 'aria-label': 'Datum' })
  const helpers = el('div', { class: 'b-tiles three', role: 'group', 'aria-label': 'Helfer' })
  const deleteBox = el('div', { class: 'stack' })
  let priceOk = true

  /** Zeichnet nur, was sich aus den Feldern ergibt – die Felder selbst behalten Fokus und Cursor. */
  const refresh = () => {
    const problem = p.text.trim() === '' ? 'Die Bezeichnung fehlt.' : !priceOk ? 'Der Preis ist nicht lesbar.' : p.quantity <= 0 ? 'Die Menge fehlt.' : ''
    error.textContent = problem
    error.hidden = problem === ''
    saveButton.disabled = problem !== ''
    summary.textContent = `${positionDetail(p)} · Betrag netto: ${formatMoney(lineCents(p.quantity, p.unitCents))}`
    /** @param {string} iso */
    const pick = (iso) => { p.date = date.value = iso; refresh() }
    days.replaceChildren(
      el('button', { type: 'button', 'aria-pressed': String(p.date === today), onclick: () => pick(today) }, 'Heute'),
      el('button', { type: 'button', 'aria-pressed': String(p.date === addDays(today, -1)), onclick: () => pick(addDays(today, -1)) }, 'Gestern'))
    if (p.helper) {
      helpers.replaceChildren(...(/** @type {const} */ ([1, 2, 3])).map((n) =>
        el('button', { class: 'b-tile', type: 'button', style: 'min-height:3.25rem', 'aria-pressed': String(p.helper?.count === n), onclick: () => { if (p.helper) { p.helper = { ...p.helper, count: n }; p.quantity = roundQuantity(n * p.helper.hoursEach) } refresh() } }, el('b', {}, `${n} Helfer`))))
    }
  }
  const drawDelete = () => deleteBox.replaceChildren(
    confirming
      ? el('div', { class: 'card error stack' },
          el('span', {}, `Die Helferzeile „${partner?.text ?? ''}“ wird mit gelöscht.`),
          el('button', { class: 'b-btn danger', type: 'button', onclick: once(remove) }, 'Beide löschen'),
          el('button', { class: 'b-btn', type: 'button', onclick: () => { confirming = false; drawDelete() } }, 'Abbrechen'))
      : el('button', { class: 'b-btn danger', type: 'button', onclick: once(async () => { if (partner) { confirming = true; drawDelete() } else await remove() }) }, 'Position löschen'))
  const amount = amountField({
    value: p.helper ? p.helper.hoursEach : p.quantity,
    unit: p.helper ? 'Std.' : p.unit,
    step: p.helper ? 0.25 : quantityStep(p.unit),
    label: p.helper ? 'Std. je Helfer' : p.unit,
    onChange: (n) => {
      if (p.helper) {
        p.helper = { ...p.helper, hoursEach: n }
        p.quantity = roundQuantity(p.helper.count * n)
      } else p.quantity = n
      refresh()
    },
  })
  text.addEventListener('input', () => { p.text = text.value; refresh() })
  price.addEventListener('input', () => {
    const cents = parseMoney(price.value)
    priceOk = cents !== null
    if (cents !== null) p.unitCents = cents
    refresh()
  })
  date.addEventListener('change', () => { if (isValidDate(date.value)) { p.date = date.value; refresh() } })
  body.append(...compact(
    el('div', { class: 'b-bar' }, el('h1', {}, 'Position ändern'), el('button', { class: 'b-back', type: 'button', onclick: () => close() }, 'Abbrechen')),
    el('label', { class: 'field' }, el('span', { class: 'field-label' }, 'Bezeichnung (steht so auf der Rechnung)'), text),
    p.helper ? helpers : null,
    amount.node,
    el('label', { class: 'field' }, el('span', { class: 'field-label' }, `Preis netto je ${p.unit} (€)`), price),
    isQuote ? null : el('span', { class: 'b-label' }, 'Wann?'),
    isQuote ? null : days,
    isQuote ? null : date,
    summary,
    error,
    saveButton,
    deleteBox,
    el('small', { class: 'muted' }, partner ? 'Datum und Bezeichnung gelten auch für die Helferzeile. Die Stammdaten bleiben unverändert.' : 'Gilt nur für diese Position, die Stammdaten bleiben unverändert.'),
  ))
  refresh()
  drawDelete()
  const close = openSheet(body)
}
