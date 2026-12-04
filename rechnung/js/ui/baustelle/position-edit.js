/**
 * Blatt „Position ändern“: Menge, Datum, Helferzahl; „Position löschen“ mit
 * Rückfrage im Blatt, wenn eine Helferzeile daran hängt. Geht nur, solange
 * die Rechnung offen ist.
 */

import { lineCents } from '../../calc.js'
import { addDays, formatHours, formatMoney, todayISO } from '../../format.js'
import { quantityStep, roundQuantity } from '../../model.js'
import { el, openSheet } from '../dom.js'
import { positionDetail } from './invoice.js'

/** @typedef {import('../app-state.js').AppState} AppState */
/** @typedef {import('../../model.js').Invoice} Invoice */
/** @typedef {import('../../model.js').Position} Position */

/**
 * @param {AppState} app
 * @param {Invoice} invoice
 * @param {Position} position
 */
export function openPositionEdit(app, invoice, position) {
  const p = structuredClone(position)
  const partner = invoice.positions.find((q) => q.pairedWith === p.id) ?? null
  const body = el('div', { class: 'stack' })
  let confirming = false
  const today = todayISO()

  const save = async () => {
    const current = app.data.invoices.find((i) => i.id === invoice.id)
    if (!current || current.status !== 'open') return close()
    await app.save([{ store: 'invoices', op: 'put', record: { ...current, positions: current.positions.map((q) => (q.id === p.id ? p : q)) } }])
    close()
  }
  const remove = async () => {
    const current = app.data.invoices.find((i) => i.id === invoice.id)
    if (!current || current.status !== 'open') return close()
    const gone = new Set([p.id, ...(partner ? [partner.id] : [])])
    await app.save([{ store: 'invoices', op: 'put', record: { ...current, positions: current.positions.filter((q) => !gone.has(q.id)) } }])
    close()
  }

  const draw = () => {
    const step = p.helper ? 0.25 : quantityStep(p.unit)
    const value = p.helper ? p.helper.hoursEach : p.quantity
    /** @param {number} n */
    const set = (n) => {
      const v = Math.max(0, roundQuantity(n))
      if (p.helper) {
        p.helper = { ...p.helper, hoursEach: v }
        p.quantity = roundQuantity(p.helper.count * v)
      } else p.quantity = v
      draw()
    }
    body.replaceChildren(
      el('div', { class: 'b-bar' }, el('h1', {}, 'Position ändern'), el('button', { class: 'b-back', type: 'button', onclick: () => close() }, 'Abbrechen')),
      el('div', { class: 'b-card' }, el('b', {}, p.text), el('span', { class: 'muted' }, positionDetail(p))),
      ...(p.helper
        ? [el('div', { class: 'b-tiles three', role: 'group', 'aria-label': 'Helfer' }, ...(/** @type {const} */ ([1, 2, 3])).map((n) =>
            el('button', { class: 'b-tile', type: 'button', style: 'min-height:3.25rem', 'aria-pressed': String(p.helper?.count === n), onclick: () => { if (p.helper) { p.helper = { ...p.helper, count: n }; p.quantity = roundQuantity(n * p.helper.hoursEach) } draw() } }, el('b', {}, `${n} Helfer`))))]
        : []),
      el('div', { class: 'b-stepper' },
        el('button', { type: 'button', 'aria-label': 'weniger', onclick: () => set(value - step) }, '−'),
        el('output', {}, `${formatHours(value)} ${p.helper ? 'Std. je Helfer' : p.unit}`),
        el('button', { type: 'button', 'aria-label': 'mehr', onclick: () => set(value + step) }, '+')),
      el('div', { class: 'b-chips', role: 'group', 'aria-label': 'Datum' },
        el('button', { type: 'button', 'aria-pressed': String(p.date === today), onclick: () => { p.date = today; draw() } }, 'Heute'),
        el('button', { type: 'button', 'aria-pressed': String(p.date === addDays(today, -1)), onclick: () => { p.date = addDays(today, -1); draw() } }, 'Gestern')),
      el('p', { class: 'muted' }, `Betrag netto: ${formatMoney(lineCents(p.quantity, p.unitCents))}`),
      el('button', { class: 'b-btn primary', type: 'button', disabled: p.quantity <= 0, onclick: save }, 'Fertig'),
      confirming
        ? el('div', { class: 'card error stack' },
            el('span', {}, `Die Helferzeile „${partner?.text ?? ''}“ wird mit gelöscht.`),
            el('button', { class: 'b-btn danger', type: 'button', onclick: remove }, 'Beide löschen'),
            el('button', { class: 'b-btn', type: 'button', onclick: () => { confirming = false; draw() } }, 'Abbrechen'))
        : el('button', { class: 'b-btn danger', type: 'button', onclick: () => { if (partner) { confirming = true; draw() } else void remove() } }, 'Position löschen'),
    )
  }
  draw()
  const close = openSheet(body)
}
