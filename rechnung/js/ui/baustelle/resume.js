/**
 * „Offene Rechnung weiterführen?“ – für einen Kunden mit offenen Rechnungen.
 */

import { invoiceTotals } from '../../calc.js'
import { formatMoney } from '../../format.js'
import { el } from '../dom.js'
import { routeHash } from '../router.js'
import { bar, modeFor, openSince } from './common.js'
import { startInvoice } from './start.js'

/** @typedef {import('../app-state.js').AppState} AppState */
/** @typedef {import('../router.js').Route} Route */

/**
 * @param {AppState} app
 * @param {Route} route
 * @returns {HTMLElement}
 */
export function renderResume(app, route) {
  const customer = app.data.customers.find((c) => c.id === route.params['customerId'])
  const start = routeHash({ area: 'baustelle', screen: 'start', params: {} })
  if (!customer) return el('section', { class: 'view' }, bar(app, 'Kunde', start), el('p', {}, 'Diesen Kunden gibt es nicht mehr.'))
  const opens = app.data.invoices.filter((i) => i.status === 'open' && i.customerId === customer.id)
  return el(
    'section',
    { class: 'view' },
    bar(app, customer.name, start),
    el('p', { class: 'b-q' }, 'Offene Rechnung weiterführen?'),
    el(
      'div',
      { class: 'b-tiles' },
      ...opens.map((i) =>
        el('a', { class: 'b-tile', href: routeHash({ area: 'baustelle', screen: 'rechnung', params: { id: i.id } }), style: 'text-decoration:none' },
          el('b', {}, i.title || 'Rechnung ohne Namen'),
          el('span', {}, `Seit ${openSince(i)} · ${i.positions.length} ${i.positions.length === 1 ? 'Position' : 'Positionen'} · ${formatMoney(invoiceTotals(i.positions, modeFor(app, i)).gross)}`)),
      ),
    ),
    el('button', { class: 'b-btn', type: 'button', onclick: () => startInvoice(app, customer.id) }, 'Neue Rechnung beginnen'),
  )
}
