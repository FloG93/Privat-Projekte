/**
 * Startseite des Führungsmodus: „Für wen arbeitest du heute?“
 * Kunden mit offenen Rechnungen zuerst, dann die übrigen nach letzter Nutzung.
 */

import { emptyCustomer, newOpenInvoice } from '../../model.js'
import { el, once } from '../dom.js'
import { icon } from '../icons.js'
import { routeHash } from '../router.js'
import { bar, openSince } from './common.js'
import { quotesOnStart, startQuote } from './quotes.js'

/** @typedef {import('../app-state.js').AppState} AppState */
/** @typedef {import('../../model.js').Customer} Customer */
/** @typedef {import('../../model.js').Invoice} Invoice */

/** Ab so vielen Kunden erscheint ein Suchfeld. */
const SEARCH_FROM = 8

/**
 * Öffnet eine neue offene Rechnung für den Kunden.
 * @param {AppState} app
 * @param {string} customerId
 */
export async function startInvoice(app, customerId) {
  const invoice = newOpenInvoice(customerId)
  await app.save([{ store: 'invoices', op: 'put', record: invoice }])
  location.hash = routeHash({ area: 'baustelle', screen: 'rechnung', params: { id: invoice.id } })
}

/**
 * @param {AppState} app
 * @returns {HTMLElement}
 */
export function renderStart(app) {
  const { customers, invoices } = app.data
  const open = invoices.filter((i) => i.status === 'open')
  /** @param {Customer} c */
  const lastUse = (c) => invoices.filter((i) => i.customerId === c.id).map((i) => String(/** @type {any} */ (i).updatedAt ?? '')).sort().pop() ?? ''
  const active = customers.filter((c) => !c.blocked)
  const withOpen = active.filter((c) => open.some((i) => i.customerId === c.id)).sort((a, b) => a.name.localeCompare(b.name, 'de'))
  const rest = active.filter((c) => !withOpen.includes(c)).sort((a, b) => lastUse(b).localeCompare(lastUse(a)) || a.name.localeCompare(b.name, 'de'))

  /** @param {Customer} c @param {Invoice[]} opens */
  const go = (c, opens) => {
    if (opens.length > 0) location.hash = routeHash({ area: 'baustelle', screen: 'kunde', params: { customerId: c.id } })
    else return startInvoice(app, c.id)
  }
  /** Kunde mit offener Rechnung: große Kachel mit Pfeil (Entwurf 1b). @param {Customer} c */
  const openTile = (c) => {
    const opens = open.filter((i) => i.customerId === c.id)
    return el(
      'button',
      { class: 'b-tile open', type: 'button', 'data-name': c.name.toLowerCase(), onclick: once(() => go(c, opens), { keep: true }) },
      el('span', { class: 'b-tag' }, opens.length > 1 ? `${opens.length} offene Rechnungen` : 'Offene Rechnung'),
      el('b', {}, c.name),
      ...opens.map((i) => el('span', { class: 'b-sub' }, `seit ${openSince(i)}${i.title ? ` · ${i.title}` : ''} · ${i.positions.length} ${i.positions.length === 1 ? 'Position' : 'Positionen'}`)),
      el('i', { class: 'b-go' }, icon('chevron', 28)),
    )
  }
  /** Übriger Kunde: kleine Kachel. @param {Customer} c */
  const tile = (c) =>
    el(
      'button',
      { class: 'b-tile', type: 'button', 'data-name': c.name.toLowerCase(), onclick: once(() => go(c, []), { keep: true }) },
      el('b', {}, c.name),
      el('span', {}, `${c.kind === 'business' ? 'Firma · ' : ''}${`${c.zip} ${c.city}`.trim()}`),
    )
  const newCustomer = el('a', { class: 'b-btn ghost dashed', href: routeHash({ area: 'baustelle', screen: 'neuer-kunde', params: {} }) }, icon('plus', 24), 'Neuer Kunde')
  const lists = el(
    'div',
    { class: 'stack' },
    withOpen.length > 0 ? el('div', { class: 'b-label' }, 'Offene Rechnungen') : null,
    withOpen.length > 0 ? el('div', { class: 'b-tiles' }, ...withOpen.map(openTile)) : null,
    el('div', { class: 'b-label' }, withOpen.length > 0 ? 'Andere Kunden' : 'Kunden'),
    newCustomer,
    rest.length > 0 ? el('div', { class: 'b-tiles two' }, ...rest.map(tile)) : null,
  )
  const search =
    active.length > SEARCH_FROM
      ? el('input', {
          type: 'search',
          placeholder: 'Kunde suchen',
          'aria-label': 'Kunde suchen',
          oninput: (/** @type {Event} */ event) => {
            const query = /** @type {HTMLInputElement} */ (event.target).value.trim().toLowerCase()
            lists.querySelectorAll('[data-name]').forEach((node) => {
              /** @type {HTMLElement} */ (node).hidden = query !== '' && !(node.getAttribute('data-name') ?? '').includes(query)
            })
          },
        })
      : null
  return el(
    'section',
    { class: 'view' },
    bar(app, 'Rechnung', null),
    el('p', { class: 'b-q' }, 'Für wen arbeitest du heute?'),
    search,
    lists,
    quotesOnStart(app),
  )
}

/**
 * „Wer ist der Kunde?“ – nur das Nötigste, dann sofort eine offene Rechnung
 * (oder ein Angebots-Entwurf).
 * @param {AppState} app
 * @param {boolean} [forQuote]
 * @returns {HTMLElement}
 */
export function renderCustomerNew(app, forQuote = false) {
  const customer = emptyCustomer()
  /** @type {'private' | 'business'} */
  let kind = 'private'
  const kindGroup = el('div', { class: 'b-tiles two', role: 'group', 'aria-label': 'Kundentyp' })
  const drawKind = () =>
    kindGroup.replaceChildren(
      ...(/** @type {const} */ ([['private', 'Privat'], ['business', 'Firma']])).map(([value, label]) =>
        el('button', { class: 'b-tile', type: 'button', style: 'min-height:3.25rem', 'aria-pressed': String(kind === value), onclick: () => { kind = value; drawKind() } }, el('b', {}, label)),
      ),
    )
  drawKind()
  /** @param {string} label @param {string} [mode] */
  const input = (label, mode) => {
    const field = el('input', { type: 'text', inputmode: mode ?? false, autocomplete: 'off' })
    return { node: el('label', { class: 'field' }, el('span', { class: 'field-label' }, label), field), field }
  }
  const name = input('Name')
  const street = input('Straße und Hausnummer')
  const zip = input('PLZ', 'numeric')
  const city = input('Ort')
  const error = el('p', { class: 'card error', role: 'alert', hidden: true })
  return el(
    'section',
    { class: 'view' },
    bar(app, 'Neuer Kunde', routeHash({ area: 'baustelle', screen: forQuote ? 'angebot-neu' : 'start', params: {} })),
    el('p', { class: 'b-q' }, 'Wer ist der Kunde?'),
    kindGroup,
    name.node,
    street.node,
    el('div', { class: 'fields' }, zip.node, city.node),
    el('p', { class: 'muted' }, 'Telefon und E-Mail sind freiwillig und können später im Büro ergänzt werden.'),
    error,
    el('button', {
      class: 'b-btn primary huge',
      type: 'button',
      onclick: once(async () => {
        if (name.field.value.trim() === '' || street.field.value.trim() === '' || city.field.value.trim() === '') {
          error.textContent = 'Bitte Name, Straße und Ort eintragen – sie gehören auf die Rechnung.'
          error.hidden = false
          return false
        }
        const record = { ...customer, kind, name: name.field.value.trim(), street: street.field.value.trim(), zip: zip.field.value.trim(), city: city.field.value.trim() }
        if (forQuote) {
          await app.save([{ store: 'customers', op: 'put', record }], { redraw: false })
          await startQuote(app, record.id)
          return
        }
        const invoice = newOpenInvoice(record.id)
        await app.save([{ store: 'customers', op: 'put', record }, { store: 'invoices', op: 'put', record: invoice }])
        location.hash = routeHash({ area: 'baustelle', screen: 'rechnung', params: { id: invoice.id } })
      }, { keep: true }),
    }, 'Anlegen und loslegen'),
  )
}
