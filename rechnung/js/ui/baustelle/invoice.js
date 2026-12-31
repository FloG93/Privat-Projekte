/**
 * Rechnungsansicht im Führungsmodus: Positionen nach Tagen, Summen,
 * „+ Position erfassen“, „Wie beim letzten Mal“, „Für heute fertig“.
 */

import { invoiceTotals, lineCents } from '../../calc.js'
import { formatHours, formatMoney, todayISO } from '../../format.js'
import { lastIssuedFor, repeatPositions } from '../../model.js'
import { compareWithQuote } from '../../quote.js'
import { el, once, openSheet } from '../dom.js'
import { routeHash } from '../router.js'
import { bar, dayLabel, modeFor, totalsBlock } from './common.js'

/** @typedef {import('../app-state.js').AppState} AppState */
/** @typedef {import('../router.js').Route} Route */
/** @typedef {import('../../model.js').Invoice} Invoice */
/** @typedef {import('../../model.js').Position} Position */

/** Wird in Task 11 gesetzt: öffnet das Blatt „Position ändern“. */
/** @typedef {import('../../quote.js').Quote} Quote */
/** @type {((app: AppState, invoice: Invoice | Quote, position: Position) => void) | null} */
let editHandler = null
/** @param {(app: AppState, invoice: Invoice | Quote, position: Position) => void} handler */
export function setPositionEditHandler(handler) {
  editHandler = handler
}
/** @param {AppState} app @param {Invoice | Quote} doc @param {Position} position */
export const editPosition = (app, doc, position) => editHandler?.(app, doc, position)

/**
 * Beschreibung der Menge einer Position für Listen.
 * @param {Position} p
 */
export function positionDetail(p) {
  const qty = p.helper ? `${p.helper.count} × ${formatHours(p.helper.hoursEach)} = ${formatHours(p.quantity)} Std.` : `${formatHours(p.quantity)} ${p.unit}`
  return `${qty} × ${formatMoney(p.unitCents)} netto${p.labor ? ' · Arbeitskosten' : ''}`
}

/**
 * @param {AppState} app
 * @param {Invoice | Quote} invoice
 * @param {'invoices' | 'quotes'} [store]
 */
export function renameSheet(app, invoice, store = 'invoices') {
  const field = el('input', { type: 'text', value: invoice.title, placeholder: 'z. B. Hecke November', autocomplete: 'off' })
  const close = openSheet(
    el(
      'div',
      { class: 'stack' },
      el('h2', {}, store === 'quotes' ? 'Name des Angebots' : 'Name der Rechnung'),
      el('p', { class: 'muted' }, 'Nur für dich, damit du sie auseinanderhältst. Steht nicht auf dem PDF.'),
      el('label', { class: 'field' }, el('span', { class: 'field-label' }, 'Name (optional)'), field),
      el('button', {
        class: 'b-btn primary',
        type: 'button',
        onclick: once(async () => {
          // Frisch lesen: Die Rechnung kann sich seit dem Öffnen geändert haben.
          const current = app.data[store].find((i) => i.id === invoice.id) ?? invoice
          await app.save([{ store, op: 'put', record: { ...current, title: field.value.trim() } }])
          close()
        }, { keep: true }),
      }, 'Speichern'),
    ),
  )
}

/**
 * @param {AppState} app
 * @param {Route} route
 * @returns {HTMLElement}
 */
export function renderInvoice(app, route) {
  const start = routeHash({ area: 'baustelle', screen: 'start', params: {} })
  const invoice = app.data.invoices.find((i) => i.id === route.params['id'])
  if (!invoice) return el('section', { class: 'view' }, bar(app, 'Rechnung', start), el('p', {}, 'Diese Rechnung gibt es nicht mehr.'))
  if (invoice.status !== 'open') {
    return el('section', { class: 'view' }, bar(app, 'Rechnung', start),
      el('div', { class: 'b-card' }, el('b', {}, `Rechnung ${invoice.number} ist erstellt.`), el('span', { class: 'muted' }, 'Erstellte Rechnungen findest du im Büro.')),
      el('a', { class: 'b-btn', href: routeHash({ area: 'buero', screen: 'rechnungen', params: {} }), style: 'display:grid;place-items:center;text-decoration:none' }, 'Zum Büro'))
  }
  const customer = app.data.customers.find((c) => c.id === invoice.customerId)
  const title = `${customer?.name ?? 'Kunde'}${invoice.title ? ` · ${invoice.title}` : ''}`
  const link = (/** @type {string} */ screen) => routeHash({ area: 'baustelle', screen, params: { id: invoice.id } })
  const last = invoice.positions.length === 0 ? lastIssuedFor(invoice.customerId, app.data.invoices) : null

  const today = todayISO()
  const planned = invoice.positions.filter((p) => p.planned)
  const done = invoice.positions.filter((p) => !p.planned)
  /** @param {Position} p */
  const row = (p) => el('button', { class: 'b-pos', type: 'button', 'data-position': p.id, onclick: () => editHandler?.(app, invoice, p) },
    el('b', {}, p.text), el('span', { class: 'num' }, formatMoney(lineCents(p.quantity, p.unitCents))), el('small', { class: 'muted' }, positionDetail(p)))
  const quote = invoice.quoteId ? app.data.quotes.find((q) => q.id === invoice.quoteId) : undefined
  const compared = quote ? compareWithQuote(quote, invoiceTotals(invoice.positions, modeFor(app, invoice)).gross) : null
  const days = [...new Set(done.map((p) => p.date))].sort()
  const list =
    invoice.positions.length === 0
      ? el('div', { class: 'b-card' }, el('span', { class: 'muted' }, 'Noch keine Positionen. Erfasse sie gleich bei der Arbeit oder am Abend alles auf einmal.'))
      : el(
          'div',
          { class: 'b-card' },
          ...days.flatMap((day) => [
            el('div', { class: 'b-label' }, dayLabel(day, today)),
            ...done.filter((p) => p.date === day).map(row),
          ]),
          ...(planned.length === 0 ? [] : [
            el('div', { class: 'b-label' }, 'Aus dem Angebot – noch zu bestätigen'),
            ...planned.map(row),
            el('p', { class: 'muted' }, 'Nach der Arbeit antippen und Menge und Tag eintragen.'),
            el('button', {
              class: 'b-btn',
              type: 'button',
              onclick: once(async () => {
                const ids = new Set(planned.map((p) => p.id))
                const change = async (/** @type {(p: Position) => Position} */ fn) => {
                  const current = app.data.invoices.find((i) => i.id === invoice.id && i.status === 'open')
                  if (current) await app.save([{ store: 'invoices', op: 'put', record: { ...current, positions: current.positions.map((p) => (ids.has(p.id) ? fn(p) : p)) } }])
                }
                await change(({ planned: _p, ...p }) => { void _p; return { ...p, date: todayISO() } })
                app.notify('Alle Positionen mit heutigem Datum bestätigt.', () => change((p) => ({ ...p, planned: true })))
              }, { keep: true }),
            }, 'Alles heute wie angeboten erledigt'),
          ]),
          totalsBlock(app, invoice),
        )

  return el(
    'section',
    { class: 'view' },
    bar(app, title, start, () => renameSheet(app, invoice)),
    el('a', { class: 'b-btn primary huge', href: link('art'), style: 'display:grid;place-items:center;text-decoration:none' }, '+ Position erfassen'),
    last
      ? el('button', {
          class: 'b-btn huge',
          type: 'button',
          onclick: once(async () => {
            const copies = repeatPositions(last, app.data.catalog, today)
            await app.save([{ store: 'invoices', op: 'put', record: { ...invoice, positions: copies } }])
            app.notify(`${copies.length} Positionen wie beim letzten Mal übernommen – Mengen prüfen.`, async () => {
              const current = app.data.invoices.find((i) => i.id === invoice.id)
              if (current) await app.save([{ store: 'invoices', op: 'put', record: { ...current, positions: current.positions.filter((p) => !copies.some((c) => c.id === p.id)) } }])
            })
          }, { keep: true }),
        }, '↻ Wie beim letzten Mal')
      : null,
    compared ? el('div', { class: `b-card${compared.over ? ' card error' : ''}` }, el('b', {}, compared.text), compared.over ? el('span', {}, compared.hint) : null) : null,
    list,
    invoice.positions.length > 0 ? el('p', { class: 'muted' }, 'Position antippen zum Ändern oder Löschen – geht, solange die Rechnung offen ist.') : null,
    el('a', { class: 'b-btn huge', href: link('abschluss'), style: 'display:grid;place-items:center;text-decoration:none' }, 'Für heute fertig'),
  )
}
