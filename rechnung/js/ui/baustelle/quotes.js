/**
 * Angebote im Führungsmodus: Liste, Kunde wählen, Entwurf, verschicktes
 * Angebot mit Antwort des Kunden. Die Regeln stehen in `js/quote.js`.
 */

import { invoiceTotals, lineCents } from '../../calc.js'
import { base64ToBytes } from '../../crypto.js'
import { formatDate, formatMoney, todayISO } from '../../format.js'
import {
  FOLLOW_UP_TEXT, FOLLOW_UP_TEXT_EXPIRED, KIND_NAMES, acceptQuote, copyQuote, issueQuote, needsFollowUp, newQuote, quoteState, quoteValues, validateQuote,
} from '../../quote.js'
import { quoteFileName } from '../../file-names.js'
import { fillTemplate } from '../../share-text.js'
import { taxModeAt } from '../../taxmode.js'
import { compact, el, haptic, once, openSheet } from '../dom.js'
import { icon } from '../icons.js'
import { buildQuotePdf, issueQuoteAndArchive } from '../issue.js'
import { openPdfPreview } from '../pdf-preview.js'
import { routeHash } from '../router.js'
import { pdfBlob, shareFile } from '../share.js'
import { bar, totalsBlock } from './common.js'
import { editPosition, positionDetail, renameSheet } from './invoice.js'
import { chips } from './master-sheet.js'

/** @typedef {import('../app-state.js').AppState} AppState */
/** @typedef {import('../router.js').Route} Route */
/** @typedef {import('../../quote.js').Quote} Quote */

/** @param {string} screen @param {Record<string, string>} [params] */
const hash = (screen, params = {}) => routeHash({ area: 'baustelle', screen, params })
const START = hash('start')
const LIST = hash('angebote')

/** @param {string} href @param {string} label @param {string} [cls] */
const link = (href, label, cls = 'b-btn huge') => el('a', { class: cls, href, style: 'display:grid;place-items:center;text-decoration:none' }, label)

/** @param {AppState} app @param {Quote} quote */
const nameOf = (app, quote) => quote.customer?.name ?? app.data.customers.find((c) => c.id === quote.customerId)?.name ?? 'Kunde'

/** @param {AppState} app @param {Quote} quote */
const grossOfQuote = (app, quote) => quote.totals?.gross ?? invoiceTotals(quote.positions, taxModeAt(app.data.company.taxPeriods, todayISO())).gross

/** @param {Quote} quote @param {string} today */
function stateText(quote, today) {
  switch (quoteState(quote, today)) {
    case 'draft': return 'Entwurf'
    case 'sent': return `Wartet auf Antwort · gültig bis ${formatDate(quote.validUntil)}`
    case 'expired': return `Abgelaufen am ${formatDate(quote.validUntil)}, keine Antwort`
    case 'accepted': return 'Angenommen'
    case 'declined': return 'Abgelehnt'
  }
}

/** @param {AppState} app @param {Quote} quote */
function quoteTile(app, quote) {
  const today = todayISO()
  return el('a', { class: `b-tile${needsFollowUp(quote, today) ? ' open' : ''}`, href: hash('angebot', { id: quote.id }), style: 'text-decoration:none' }, ...compact(
    needsFollowUp(quote, today) ? el('span', { class: 'b-tag' }, 'Nachfassen') : null,
    el('b', {}, nameOf(app, quote)),
    el('span', {}, [quote.number, quote.title, formatMoney(grossOfQuote(app, quote))].filter(Boolean).join(' · ')),
    el('span', {}, stateText(quote, today))))
}

/**
 * Bereich auf der Startseite: neues Angebot, Liste, Nachfassen.
 * @param {AppState} app
 * @returns {HTMLElement}
 */
export function quotesOnStart(app) {
  const today = todayISO()
  const open = app.data.quotes.filter((q) => q.status === 'draft' || q.status === 'sent')
  const due = open.filter((q) => needsFollowUp(q, today))
  return el('div', { class: 'stack' }, ...compact(
    el('div', { class: 'b-label' }, 'Angebote'),
    due.length > 0 ? el('div', { class: 'b-tiles' }, ...due.map((q) => quoteTile(app, q))) : null,
    el('div', { class: app.data.quotes.length > 0 ? 'b-tiles two' : 'b-tiles' }, ...compact(
      app.data.quotes.length > 0 ? link(LIST, open.length > 0 ? `Alle (${open.length} offen)` : 'Alle ansehen', 'b-btn') : null,
      el('a', { class: 'b-btn ghost dashed', href: hash('angebot-neu') }, icon('plus', 24), 'Neues Angebot')))))
}

/** @param {AppState} app */
export function renderQuotes(app) {
  const byNewest = [...app.data.quotes].sort((a, b) => String(/** @type {any} */ (b).createdAt ?? '').localeCompare(String(/** @type {any} */ (a).createdAt ?? '')))
  const open = byNewest.filter((q) => q.status === 'draft' || q.status === 'sent')
  const done = byNewest.filter((q) => q.status === 'accepted' || q.status === 'declined')
  return el('section', { class: 'view' }, ...compact(
    bar(app, 'Angebote', START),
    link(hash('angebot-neu'), '+ Neues Angebot', 'b-btn primary huge'),
    open.length > 0 ? el('div', { class: 'b-label' }, 'Offen') : null,
    open.length > 0 ? el('div', { class: 'b-tiles' }, ...open.map((q) => quoteTile(app, q))) : el('p', { class: 'muted' }, 'Keine offenen Angebote.'),
    done.length > 0 ? el('details', {}, el('summary', {}, `Erledigt (${done.length})`), el('div', { class: 'b-tiles', style: 'margin-top:12px' }, ...done.map((q) => quoteTile(app, q)))) : null))
}

/** @param {AppState} app @param {string} customerId */
export async function startQuote(app, customerId) {
  const quote = newQuote(customerId, todayISO())
  await app.save([{ store: 'quotes', op: 'put', record: quote }], { redraw: false })
  location.hash = hash('angebot', { id: quote.id })
}

/** @param {AppState} app */
export function renderQuoteNew(app) {
  const customers = app.data.customers.filter((c) => !c.blocked).sort((a, b) => a.name.localeCompare(b.name, 'de'))
  const tiles = el('div', { class: 'b-tiles two' }, ...customers.map((c) =>
    el('button', { class: 'b-tile', type: 'button', 'data-name': c.name.toLowerCase(), onclick: once(() => startQuote(app, c.id), { keep: true }) }, el('b', {}, c.name), el('span', {}, `${c.zip} ${c.city}`.trim()))))
  const search = el('input', { type: 'search', placeholder: 'Kunde suchen', 'aria-label': 'Kunde suchen' })
  search.addEventListener('input', () => {
    const query = search.value.trim().toLowerCase()
    for (const node of tiles.children) /** @type {HTMLElement} */ (node).hidden = !(node.getAttribute('data-name') ?? '').includes(query)
  })
  return el('section', { class: 'view' }, ...compact(
    bar(app, 'Neues Angebot', app.data.quotes.length > 0 ? LIST : START),
    el('p', { class: 'b-q' }, 'Für wen ist das Angebot?'),
    el('a', { class: 'b-btn ghost dashed', href: hash('angebot-kunde') }, icon('plus', 24), 'Neuer Kunde'),
    customers.length > 8 ? search : null,
    tiles))
}

/** @param {AppState} app @param {Route} route */
export async function renderQuote(app, route) {
  const quote = app.data.quotes.find((q) => q.id === route.params['id'])
  if (!quote) return el('section', { class: 'view' }, bar(app, 'Angebot', LIST), el('p', {}, 'Dieses Angebot gibt es nicht mehr.'))
  return quote.status === 'draft' ? draftView(app, quote) : await sentView(app, quote)
}

/** @param {AppState} app @param {Quote} quote */
function draftView(app, quote) {
  const today = todayISO()
  const customer = app.data.customers.find((c) => c.id === quote.customerId)
  const mode = taxModeAt(app.data.company.taxPeriods, today)
  const context = () => ({ company: app.data.company, customer, quotes: app.data.quotes, today })
  /** Stand mit den gerade gewählten Angaben. @returns {Quote} */
  const current = () => ({ ...(app.data.quotes.find((q) => q.id === quote.id) ?? quote), kind: kind.get(), validUntil: until.value })
  const keep = () => app.save([{ store: 'quotes', op: 'put', record: current() }], { redraw: false })
  const hint = el('p', { class: 'muted' })
  const problems = el('div')
  const until = el('input', { type: 'date', value: quote.validUntil, min: today, 'aria-label': 'Gültig bis' })
  const kind = chips('Was soll es sein?', /** @type {const} */ ([['estimate', 'Kostenvoranschlag'], ['fixed', 'Festpreis']]), quote.kind, () => { refresh(); void keep() })
  until.addEventListener('change', () => { refresh(); void keep() })

  const create = once(async () => {
    createButton.textContent = 'Wird erstellt …'
    try {
      await keep()
      await issueQuoteAndArchive(app, quote.id, today)
      haptic(app)
    } catch (error) {
      createButton.textContent = 'Fertigstellen'
      app.notify(`Nicht erstellt: ${error instanceof Error ? error.message : String(error)}`)
      return false
    }
  }, { keep: true })
  const createButton = el('button', { class: 'b-btn primary huge', type: 'button', onclick: create }, 'Fertigstellen')
  const preview = el('button', {
    class: 'b-btn b-btn-preview',
    type: 'button',
    onclick: () => {
      const issued = issueQuote(current(), context())
      void openPdfPreview({ bytes: async () => (await buildQuotePdf(issued)).bytes, fileName: quoteFileName(issued), title: 'Vorschau', hint: 'So sieht es für den Kunden aus. Noch ist nichts erstellt.' })
    },
  }, el('span', { class: 'b-btn-icon' }, icon('eye', 22), 'Vorschau'))

  const refresh = () => {
    hint.textContent = kind.get() === 'estimate'
      ? 'Unverbindliche Schätzung: Abgerechnet wird, was wirklich anfällt. Wird es deutlich teurer, musst du vorher Bescheid sagen.'
      : 'Verbindlich: An diesen Preis bist du gebunden, solange das Angebot gilt.'
    const errors = quote.positions.length === 0 ? [] : validateQuote(current(), context())
    problems.replaceChildren(...(errors.length > 0 ? [el('div', { class: 'card error stack', role: 'alert' }, el('b', {}, 'Das fehlt noch:'), el('ul', {}, ...errors.map((e) => el('li', {}, e))))] : []))
    createButton.disabled = preview.disabled = quote.positions.length === 0 || errors.length > 0
  }
  refresh()

  const list = quote.positions.length === 0
    ? el('div', { class: 'b-card' }, el('span', { class: 'muted' }, 'Noch keine Positionen. Schätze Stunden und Material wie bei einer Rechnung.'))
    : el('div', { class: 'b-card' },
        ...quote.positions.map((p) => el('button', { class: 'b-pos', type: 'button', 'data-position': p.id, onclick: () => editPosition(app, quote, p) },
          el('b', {}, p.text), el('span', { class: 'num' }, formatMoney(lineCents(p.quantity, p.unitCents))), el('small', { class: 'muted' }, positionDetail(p)))),
        totalsBlock(app, quote, mode))
  return el('section', { class: 'view' }, ...compact(
    bar(app, `${customer?.name ?? 'Kunde'}${quote.title ? ` · ${quote.title}` : ''}`, LIST, () => renameSheet(app, quote, 'quotes')),
    link(hash('art', { id: quote.id }), '+ Position erfassen', `b-btn huge${quote.positions.length === 0 ? ' primary' : ''}`),
    list,
    ...(quote.positions.length === 0 ? [] : [
      kind.node, hint,
      el('label', { class: 'field' }, el('span', { class: 'field-label' }, 'Gültig bis'), until),
      problems,
      el('div', { class: 'b-foot' }, el('div', { class: 'b-foot-row' }, preview, createButton)),
    ]),
    el('button', { class: 'b-btn danger', type: 'button', onclick: () => confirmDelete(app, quote) }, 'Entwurf löschen')))
}

/** @param {AppState} app @param {Quote} quote */
function confirmDelete(app, quote) {
  const close = openSheet(el('div', { class: 'stack' },
    el('h2', {}, 'Entwurf löschen?'),
    el('p', {}, `${nameOf(app, quote)}, ${quote.positions.length} ${quote.positions.length === 1 ? 'Position' : 'Positionen'}.`),
    el('button', { class: 'b-btn danger', type: 'button', onclick: once(async () => {
      close()
      await app.save([{ store: 'quotes', op: 'delete', id: quote.id }], { redraw: false })
      location.hash = LIST
      app.notify('Entwurf gelöscht.', () => app.save([{ store: 'quotes', op: 'put', record: quote }]))
    }) }, 'Löschen'),
    el('button', { class: 'b-btn', type: 'button', onclick: () => close() }, 'Abbrechen')))
}

/** @param {AppState} app @param {Quote} quote */
async function sentView(app, quote) {
  const today = todayISO()
  const state = quoteState(quote, today)
  const pdf = quote.pdfId ? await app.repo.get('pdfs', quote.pdfId) : null
  const invoice = quote.invoiceId ? app.data.invoices.find((i) => i.id === quote.invoiceId) : undefined
  const waiting = quote.status === 'sent'
  const values = quoteValues(quote)

  /** @param {string} template */
  const share = (template) => async () => {
    if (!pdf) return
    const result = await shareFile(pdfBlob(pdf), quoteFileName(quote), fillTemplate(template, values))
    if (result !== 'cancelled') app.notify('Der Begleittext liegt auch in der Zwischenablage – falls er fehlt, einfach einfügen.')
  }
  /** @param {Quote} record @param {string} text */
  const answer = async (record, text) => {
    await app.save([{ store: 'quotes', op: 'put', record }])
    haptic(app)
    app.notify(text, () => app.save([{ store: 'quotes', op: 'put', record: quote }]))
  }
  const accept = once(async () => {
    const next = acceptQuote(quote, today)
    await app.save([{ store: 'quotes', op: 'put', record: next.quote }, { store: 'invoices', op: 'put', record: next.invoice }], { redraw: false })
    haptic(app)
    location.hash = hash('rechnung', { id: next.invoice.id })
    app.notify('Zugesagt. Die Positionen stehen in einer offenen Rechnung.', async () => {
      // Ist an der Rechnung schon gearbeitet worden, darf „Rückgängig“ sie nicht mitnehmen.
      const now = app.data.invoices.find((i) => i.id === next.invoice.id)
      if (now && (now.status !== 'open' || JSON.stringify(now.positions) !== JSON.stringify(next.invoice.positions))) {
        app.notify('Die Rechnung ist schon bearbeitet und bleibt. Löschen geht im Büro.')
        return
      }
      await app.save([{ store: 'quotes', op: 'put', record: quote }, { store: 'invoices', op: 'delete', id: next.invoice.id }], { redraw: false })
      location.hash = hash('angebot', { id: quote.id })
    })
  }, { keep: true })
  const again = once(async () => {
    const copy = copyQuote(quote, today)
    await app.save([{ store: 'quotes', op: 'put', record: copy }], { redraw: false })
    location.hash = hash('angebot', { id: copy.id })
  }, { keep: true })

  return el('section', { class: 'view' }, ...compact(
    bar(app, nameOf(app, quote), LIST),
    el('p', { class: 'b-q' }, `${KIND_NAMES[quote.kind]} ${quote.number ?? ''}`),
    el('p', { class: 'muted' }, `${formatMoney(quote.totals?.gross ?? 0)} · vom ${formatDate(quote.date ?? '')} · ${stateText(quote, today)}`),
    !pdf ? el('p', { class: 'card error' }, 'Das PDF fehlt im Archiv.') : null,
    pdf && waiting ? el('button', { class: 'b-btn primary huge', type: 'button', onclick: once(share(app.data.company.quoteShareText)) }, 'PDF teilen (Mail, WhatsApp …)') : null,
    pdf && needsFollowUp(quote, today) ? el('button', { class: 'b-btn', type: 'button', onclick: once(share(state === 'expired' ? FOLLOW_UP_TEXT_EXPIRED : FOLLOW_UP_TEXT)) }, 'Freundlich nachfragen') : null,
    pdf ? el('button', { class: 'b-btn', type: 'button', onclick: () => void openPdfPreview({ bytes: base64ToBytes(pdf.data), fileName: quoteFileName(quote), title: `${KIND_NAMES[quote.kind]} ${quote.number ?? ''}`, actions: true, shareText: fillTemplate(app.data.company.quoteShareText, values) }) }, el('span', { class: 'b-btn-icon' }, icon('eye', 22), 'Ansehen')) : null,
    waiting ? el('p', { class: 'b-q' }, 'Was sagt der Kunde?') : null,
    waiting ? el('div', { class: 'b-tiles two' },
      el('button', { class: 'b-btn huge primary', type: 'button', onclick: accept }, 'Zugesagt'),
      el('button', { class: 'b-btn huge', type: 'button', onclick: once(() => answer({ ...quote, status: 'declined' }, 'Als abgelehnt vermerkt.'), { keep: true }) }, 'Abgelehnt')) : null,
    quote.status === 'accepted' && invoice ? link(invoice.status === 'open' ? hash('rechnung', { id: invoice.id }) : hash('fertig', { id: invoice.id }), invoice.status === 'open' ? 'Zur offenen Rechnung' : `Zur Rechnung ${invoice.number ?? ''}`, 'b-btn primary huge') : null,
    quote.status === 'accepted' && !invoice ? el('p', { class: 'muted' }, 'Die Rechnung dazu wurde gelöscht.') : null,
    quote.status === 'accepted' && !invoice ? el('button', { class: 'b-btn primary huge', type: 'button', onclick: accept }, 'Rechnung neu anlegen') : null,
    quote.status === 'declined' ? el('button', { class: 'b-btn', type: 'button', onclick: once(() => answer({ ...quote, status: 'sent' }, 'Wieder offen.'), { keep: true }) }, 'Doch noch offen') : null,
    el('button', { class: 'b-btn', type: 'button', onclick: again }, 'Kopieren und ändern'),
    el('p', { class: 'muted' }, 'Ein fertiges Angebot bleibt, wie der Kunde es hat. „Kopieren und ändern“ macht daraus ein neues mit eigener Nummer.')))
}
