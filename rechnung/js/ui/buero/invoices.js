/**
 * Büro – Rechnungen: offene und erstellte Rechnungen mit Zustand, PDF aus
 * dem Archiv, Teilen, Zahlung erfassen, Stornieren.
 */

import { invoiceTotals } from '../../calc.js'
import { formatDate, formatMoney, isValidDate, moneyInput, parseMoney, todayISO } from '../../format.js'
import { copyPositions, dueDate, invoiceState, matchesSearch, newId, newOpenInvoice, paidCents } from '../../model.js'
import { modeFor, openSince } from '../baustelle/common.js'
import { compact, el, haptic, once } from '../dom.js'
import { cancelAndArchive } from '../issue.js'
import { routeHash } from '../router.js'
import { openPdfPreview } from '../pdf-preview.js'
import { pdfBlob, pdfFileName, shareFile } from '../share.js'
import { fillTemplate, textValues } from '../../share-text.js'
import { base64ToBytes } from '../../crypto.js'
import { officeTabs } from './common.js'
import { fileInvoices, filedText, unfiledBanner } from '../filing-ui.js'

/** @typedef {import('../app-state.js').AppState} AppState */
/** @typedef {import('../../model.js').Invoice} Invoice */

/** Ab so vielen Rechnungen erscheint das Suchfeld. */
const SEARCH_FROM = 6

/** @type {{ filter: 'alle' | 'offen' | 'unbezahlt' | 'bezahlt', year: string, query: string }} */
const view = { filter: 'alle', year: todayISO().slice(0, 4), query: '' }

/**
 * @param {AppState} app
 * @param {Invoice} invoice
 * @returns {{ label: string, cls: string }}
 */
function statusOf(app, invoice) {
  const state = invoiceState(invoice, app.data.invoices, app.data.payments, todayISO())
  const original = invoice.cancels ? app.data.invoices.find((i) => i.id === invoice.cancels) : null
  const small = invoice.taxMode === 'small' ? ' · Kleinunternehmer' : ''
  switch (state) {
    case 'paid': {
      const last = app.data.payments.filter((p) => p.invoiceId === invoice.id).map((p) => p.date).sort().pop() ?? ''
      return { label: `bezahlt ${formatDate(last)}${small}`, cls: 'paid' }
    }
    case 'overdue':
      return { label: `überfällig seit ${formatDate(dueDate(invoice))}${small}`, cls: 'late' }
    case 'cancelled':
      return { label: `storniert${small}`, cls: 'cancel' }
    case 'cancellation':
      return { label: `Storno zu ${original?.number ?? ''}`, cls: 'cancellation' }
    default:
      if (paidCents(invoice.id, app.data.payments) > 0) return { label: `teilweise bezahlt, fällig am ${formatDate(dueDate(invoice))}${small}`, cls: 'issued' }
      return { label: `erstellt, fällig am ${formatDate(dueDate(invoice))}${small}`, cls: 'issued' }
  }
}

/**
 * @param {AppState} app
 * @param {Invoice} invoice
 * @param {HTMLElement} slot
 */
function paymentForm(app, invoice, slot) {
  const rest = (invoice.totals?.gross ?? 0) - paidCents(invoice.id, app.data.payments)
  const date = el('input', { type: 'date', value: todayISO(), 'aria-label': 'Bezahlt am' })
  const amount = el('input', { type: 'text', inputmode: 'decimal', value: moneyInput(Math.max(rest, 0)), 'aria-label': 'Betrag' })
  const error = el('small', { class: 'pay-error', 'aria-live': 'polite' })
  slot.replaceChildren(
    el(
      'div',
      { class: 'pay-form stack' },
      el('div', { class: 'fields' }, el('label', { class: 'field' }, el('span', { class: 'field-label' }, 'Bezahlt am'), date), el('label', { class: 'field' }, el('span', { class: 'field-label' }, 'Betrag (€)'), amount)),
      error,
      el('div', { class: 'row' },
        el('button', {
          class: 'btn small primary',
          type: 'button',
          onclick: once(async () => {
            const cents = parseMoney(amount.value)
            if (!isValidDate(date.value) || cents === null || cents === 0) {
              error.textContent = 'Bitte Datum und Betrag eintragen.'
              return false
            }
            await app.save([{ store: 'payments', op: 'put', record: { id: newId(), invoiceId: invoice.id, date: date.value, cents } }])
            const left = rest - cents
            app.notify(left > 0 ? `Teilzahlung zu ${invoice.number} erfasst, offen sind noch ${formatMoney(left)}.` : left < 0 ? `Zahlung zu ${invoice.number} erfasst – ${formatMoney(-left)} mehr als offen war.` : `${invoice.number} ist bezahlt.`)
          }, { keep: true }),
        }, 'Speichern'),
        el('button', { class: 'btn small', type: 'button', onclick: () => slot.replaceChildren() }, 'Abbrechen')),
    ),
  )
}

/**
 * Nimmt Zahlungen zurück. Ein Fehltipp darf keine kosten: mit Rückgängig.
 * @param {AppState} app
 * @param {Invoice} invoice
 * @param {readonly import('../../model.js').Payment[]} removed
 */
async function takeBack(app, invoice, removed) {
  await app.save(removed.map((p) => ({ store: 'payments', op: 'delete', id: p.id })))
  app.notify(`Zahlung zu ${invoice.number} zurückgenommen.`, async () => {
    await app.save(removed.map((p) => ({ store: 'payments', op: 'put', record: p })))
  })
}

/**
 * Teilzahlungen einzeln, mit Restbetrag. Nichts, wenn es keine gibt oder eine
 * einzige Zahlung alles beglichen hat (die nimmt der Knopf unten zurück).
 * @param {AppState} app
 * @param {Invoice} invoice
 * @returns {HTMLElement | null}
 */
function paymentList(app, invoice) {
  const own = app.data.payments.filter((p) => p.invoiceId === invoice.id).sort((a, b) => a.date.localeCompare(b.date))
  const rest = (invoice.totals?.gross ?? 0) - paidCents(invoice.id, app.data.payments)
  if (own.length === 0 || (own.length === 1 && rest <= 0)) return null
  return el('ul', { class: 'pay-list', 'aria-label': 'Zahlungen' },
    ...own.map((p) => el('li', {},
      el('span', {}, `${formatDate(p.date)}: ${formatMoney(p.cents)}`),
      el('button', { class: 'btn small', type: 'button', 'aria-label': `Zahlung vom ${formatDate(p.date)} zurücknehmen`, onclick: once(() => takeBack(app, invoice, [p]), { keep: true }) }, 'Zurücknehmen'))),
    rest > 0 ? el('li', {}, el('b', {}, 'Noch offen'), el('b', {}, formatMoney(rest))) : null)
}

/**
 * @param {AppState} app
 * @param {Invoice} invoice
 * @param {HTMLElement} slot
 */
function cancelForm(app, invoice, slot) {
  const busy = el('span', { class: 'muted' })
  const run = once(async (/** @type {boolean} */ recreate) => {
    busy.textContent = 'Wird erstellt …'
    try {
      await cancelAndArchive(app, invoice, todayISO())
      if (recreate) {
        const open = { ...newOpenInvoice(invoice.customerId, `Korrektur zu ${invoice.number}`), positions: copyPositions(invoice.positions, todayISO()).map((p, i) => ({ ...p, date: invoice.positions[i]?.date ?? p.date })) }
        await app.save([{ store: 'invoices', op: 'put', record: open }])
        location.hash = routeHash({ area: 'baustelle', screen: 'rechnung', params: { id: open.id } })
      }
    } catch (error) {
      busy.textContent = `Nicht storniert: ${error instanceof Error ? error.message : String(error)}`
      return false
    }
  }, { keep: true })
  slot.replaceChildren(
    el(
      'div',
      { class: 'card error stack' },
      el('span', {}, `Rechnung ${invoice.number} stornieren? Es entsteht eine Stornorechnung mit der nächsten Nummer und negativen Beträgen. Das Original bleibt unverändert erhalten.`),
      el('div', { class: 'row' },
        el('button', { class: 'btn small', type: 'button', onclick: () => run(false) }, 'Nur stornieren'),
        el('button', { class: 'btn small primary', type: 'button', onclick: () => run(true) }, 'Stornieren und neu erstellen'),
        el('button', { class: 'btn small', type: 'button', onclick: () => slot.replaceChildren() }, 'Abbrechen')),
      busy,
    ),
  )
}

/**
 * @param {AppState} app
 * @returns {HTMLElement}
 */
export function renderOfficeInvoices(app) {
  const { invoices } = app.data
  const root = el('section', { class: 'view' })
  const results = el('div', { class: 'stack' })
  const search = el('input', { type: 'search', placeholder: 'Suchen: Kunde, Nummer, Tätigkeit', 'aria-label': 'Rechnungen durchsuchen', autocomplete: 'off', enterkeyhint: 'search', value: view.query })
  search.addEventListener('input', () => { view.query = search.value; draw(true) })
  const nameOf = (/** @type {Invoice} */ i) => i.customer?.name ?? app.data.customers.find((c) => c.id === i.customerId)?.name ?? ''
  /** @param {boolean} [resultsOnly] beim Tippen in der Suche: sonst verlöre das Feld den Fokus */
  const draw = (resultsOnly = false) => {
    const query = view.query.trim()
    const found = query === '' ? invoices : invoices.filter((i) => matchesSearch(i, nameOf(i), query))
    const years = [...new Set([todayISO().slice(0, 4), ...invoices.filter((i) => i.date).map((i) => (i.date ?? '').slice(0, 4))])].sort().reverse()
    const open = found.filter((i) => i.status === 'open')
    const issued = found
      // Suche und Unbezahlte immer aus allen Jahren – sonst wären sie am 1. Januar weg.
      .filter((i) => i.status === 'issued' && (view.filter === 'unbezahlt' || query !== '' || (i.date ?? '').startsWith(view.year)))
      .filter((i) => {
        const state = invoiceState(i, invoices, app.data.payments, todayISO())
        if (view.filter === 'unbezahlt') return state === 'issued' || state === 'overdue'
        if (view.filter === 'bezahlt') return state === 'paid'
        return view.filter === 'alle'
      })
      .sort((a, b) => (b.number ?? '').localeCompare(a.number ?? '', 'de', { numeric: true }))

    const openCards = open.map((i) => {
      const customer = app.data.customers.find((c) => c.id === i.customerId)
      const slot = el('div')
      return el(
        'div',
        { class: 'card invoice' },
        el('div', { class: 'invoice-head' }, el('strong', {}, `${customer?.name ?? 'Kunde'}${i.title ? ` · ${i.title}` : ''}`), el('span', { class: 'amount' }, formatMoney(invoiceTotals(i.positions, modeFor(app, i)).gross))),
        el('span', { class: 'status open' }, `offen seit ${openSince(i)} · ${i.positions.length} ${i.positions.length === 1 ? 'Position' : 'Positionen'}`),
        el('div', { class: 'invoice-actions' },
          el('a', { class: 'btn small', href: routeHash({ area: 'baustelle', screen: 'rechnung', params: { id: i.id } }) }, 'Fortsetzen'),
          el('button', {
            class: 'btn small danger',
            type: 'button',
            onclick: () => slot.replaceChildren(el('div', { class: 'card error stack' }, el('span', {}, 'Diese offene Rechnung mit allen Positionen löschen?'),
              el('div', { class: 'row' },
                el('button', { class: 'btn small danger', type: 'button', onclick: once(() => app.save([{ store: 'invoices', op: 'delete', id: i.id }]), { keep: true }) }, 'Löschen'),
                el('button', { class: 'btn small', type: 'button', onclick: () => slot.replaceChildren() }, 'Abbrechen')))),
          }, 'Löschen')),
        slot,
      )
    })

    const issuedCards = issued.map((i) => {
      const status = statusOf(app, i)
      const state = invoiceState(i, invoices, app.data.payments, todayISO())
      const slot = el('div')
      const pdfRecord = async () => (i.pdfId ? app.repo.get('pdfs', i.pdfId) : null)
      // Teilen muss direkt aus dem Tipp heraus starten (Safari lehnt sonst ab):
      // das PDF schon beim Berühren des Knopfs laden, beim Tipp liegt es dann bereit.
      /** @type {{ data: string } | null | undefined} */
      let ready
      const prefetch = () => { if (ready === undefined) void pdfRecord().then((r) => { ready = r ?? null }) }
      /** @param {(record: { data: string }) => void | Promise<void>} use */
      const withPdf = (use) => {
        if (ready) return use(ready)
        return pdfRecord().then((r) => (r ? use(r) : app.notify('Das PDF fehlt im Archiv.')))
      }
      const filed = filedText(app, i)
      const reminders = app.data.reminders.filter((r) => r.invoiceId === i.id).map((r) => r.date).sort()
      const lastReminder = reminders[reminders.length - 1]
      const remind = once(() => withPdf(async (r) => {
        const text = fillTemplate(app.data.company.reminderText, textValues(i, app.data.payments, todayISO()))
        const result = await shareFile(pdfBlob(r), pdfFileName(i), text)
        if (result === 'cancelled') return
        const reminder = { id: newId(), invoiceId: i.id, date: todayISO() }
        await app.save([{ store: 'reminders', op: 'put', record: reminder }])
        haptic(app)
        app.notify(`Erinnerung zu ${i.number} vermerkt. Der Text liegt auch in der Zwischenablage.`, async () => {
          await app.save([{ store: 'reminders', op: 'delete', id: reminder.id }])
        })
      }))
      return el(
        'div',
        { class: 'card invoice' },
        el('div', { class: 'invoice-head' }, el('strong', {}, i.number ?? ''), el('span', { class: 'amount' }, formatMoney(i.totals?.gross ?? 0))),
        el('div', { class: 'muted' }, `${i.customer?.name ?? ''} · ${formatDate(i.date ?? '')}`),
        el('span', { class: `status ${status.cls}` }, status.label),
        state === 'cancelled' || state === 'cancellation' ? null : paymentList(app, i),
        filed ? null : el('div', { class: 'unfiled-note' }, 'noch nicht abgelegt'),
        lastReminder ? el('div', { class: 'muted reminder-note' }, reminders.length === 1 ? `Erinnert am ${formatDate(lastReminder)}` : `${reminders.length}× erinnert, zuletzt am ${formatDate(lastReminder)}`) : null,
        el('div', { class: 'invoice-actions' },
          ...compact(
            el('button', { class: 'btn small', type: 'button', onclick: () => void openPdfPreview({ bytes: async () => { const r = await pdfRecord(); if (!r) throw new Error('Das PDF fehlt im Archiv.'); return base64ToBytes(r.data) }, fileName: pdfFileName(i), title: `Rechnung ${i.number ?? ''}`, actions: true, shareText: fillTemplate(app.data.company.shareText, textValues(i, app.data.payments, todayISO())) }) }, 'Vorschau'),
            el('button', {
              class: 'btn small',
              type: 'button',
              onpointerdown: prefetch,
              onclick: once(() => withPdf(async (r) => {
                const result = await shareFile(pdfBlob(r), pdfFileName(i), fillTemplate(app.data.company.shareText, textValues(i, app.data.payments, todayISO())))
                if (result !== 'cancelled') app.notify('Der Begleittext liegt auch in der Zwischenablage – falls er fehlt, einfach einfügen.')
              })),
            }, 'Teilen'),
            filed ? null : el('button', { class: 'btn small', type: 'button', onpointerdown: prefetch, onclick: once(() => withPdf((r) => fileInvoices(app, [{ invoice: i, pdf: r }]).then(() => undefined))) }, 'Ablegen'),
            state === 'overdue' ? el('button', { class: 'btn small primary', type: 'button', onpointerdown: prefetch, onclick: remind }, lastReminder ? 'Nochmal erinnern' : 'Erinnerung schicken') : null,
            state === 'issued' || state === 'overdue' ? el('button', { class: 'btn small', type: 'button', onclick: () => paymentForm(app, i, slot) }, 'Zahlung erfassen') : null,
            state === 'paid' && app.data.payments.filter((p) => p.invoiceId === i.id).length === 1 ? el('button', {
              class: 'btn small',
              type: 'button',
              onclick: once(() => takeBack(app, i, app.data.payments.filter((p) => p.invoiceId === i.id)), { keep: true }),
            }, 'Zahlung zurücknehmen') : null,
            state !== 'cancelled' && state !== 'cancellation' ? el('button', { class: 'btn small danger', type: 'button', onclick: () => cancelForm(app, i, slot) }, 'Stornieren') : null,
          )),
        slot,
      )
    })

    const unpaidEarlier = invoices.filter((i) => i.status === 'issued' && (i.date ?? '') < view.year && ['issued', 'overdue'].includes(invoiceState(i, invoices, app.data.payments, todayISO()))).length

    const filters = /** @type {const} */ ([['alle', 'Alle'], ['offen', 'Offen'], ['unbezahlt', 'Unbezahlt'], ['bezahlt', 'Bezahlt']])
    const yearSelect = el('select', { 'aria-label': 'Jahr' }, ...years.map((y) => el('option', { value: y }, y)))
    yearSelect.value = view.year
    yearSelect.addEventListener('change', () => { view.year = yearSelect.value; draw() })
    const yearless = view.filter === 'unbezahlt' || query !== ''
    results.replaceChildren(...compact(
      view.filter === 'alle' && query === '' && unpaidEarlier > 0
        ? el('button', { class: 'btn small', type: 'button', onclick: () => { view.filter = 'unbezahlt'; draw() } }, `${unpaidEarlier} unbezahlt aus früheren Jahren – anzeigen`)
        : null,
      view.filter === 'alle' || view.filter === 'offen' ? (openCards.length > 0 ? el('div', { class: 'stack' }, el('h2', {}, 'Offen'), ...openCards) : null) : null,
      view.filter !== 'offen' ? el('div', { class: 'stack' }, el('h2', {}, `${view.filter === 'unbezahlt' ? 'Unbezahlt' : 'Erstellt'} ${yearless ? '(alle Jahre)' : view.year}`), ...(issuedCards.length > 0 ? issuedCards : [el('p', { class: 'muted' }, query === '' ? 'Keine Rechnungen für diese Auswahl.' : `Nichts gefunden zu „${query}“.`)])) : null,
      view.filter === 'offen' && openCards.length === 0 && query !== '' ? el('p', { class: 'muted' }, `Nichts gefunden zu „${query}“.`) : null,
    ))
    yearSelect.hidden = yearless
    if (resultsOnly) return
    root.replaceChildren(...compact(
      officeTabs('rechnungen'),
      el('h1', {}, 'Rechnungen'),
      unfiledBanner(app),
      el('div', { class: 'row' },
        el('div', { class: 'chips', role: 'group', 'aria-label': 'Filter' }, ...filters.map(([value, label]) =>
          el('button', { class: 'chip', type: 'button', 'aria-pressed': String(view.filter === value), onclick: () => { view.filter = value; draw() } }, label))),
        yearSelect),
      invoices.length >= SEARCH_FROM || query !== '' ? search : null,
      app.data.quotes.length > 0 ? el('a', { class: 'btn', href: routeHash({ area: 'baustelle', screen: 'angebote', params: {} }) }, 'Zu den Angeboten') : null,
      results,
    ))
  }
  draw()
  return root
}
