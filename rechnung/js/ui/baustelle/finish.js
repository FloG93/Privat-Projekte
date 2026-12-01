/**
 * Tagesabschluss: „Rechnung abgeschlossen?“ → Nein: bleibt offen.
 * Ja → Prüfen (Summen, § 35a, Rechnungsdatum, Fehler, Aufteilen am Stichtag)
 * → Erstellen → Fertig (Teilen, „Jetzt sichern?“).
 */

import { reminderState } from '../../backup.js'
import { invoiceTotals } from '../../calc.js'
import { formatDate, formatMoney, todayISO } from '../../format.js'
import { issueInvoice, newOpenInvoice, nextInvoiceNumber, serviceRange, validateIssue } from '../../model.js'
import { taxModeAt } from '../../taxmode.js'
import { compact, el } from '../dom.js'
import { buildPdfRecord, issueAndArchive } from '../issue.js'
import { routeHash } from '../router.js'
import { openPdf, pdfBlob, pdfFileName, shareFile } from '../share.js'
import { bar, modeFor } from './common.js'

/** @typedef {import('../app-state.js').AppState} AppState */
/** @typedef {import('../router.js').Route} Route */
/** @typedef {import('../../model.js').Invoice} Invoice */

/**
 * @param {string} id
 * @param {string} screen
 */
const hash = (id, screen) => routeHash({ area: 'baustelle', screen, params: { id } })
const START = routeHash({ area: 'baustelle', screen: 'start', params: {} })

/**
 * @param {string} href
 * @param {string} label
 * @param {string} [cls]
 */
const linkButton = (href, label, cls = 'b-btn huge') => el('a', { class: cls, href, style: 'display:grid;place-items:center;text-decoration:none' }, label)

/** @param {AppState} app @param {Route} route */
export function renderDayEnd(app, route) {
  const id = route.params['id'] ?? ''
  const invoice = app.data.invoices.find((i) => i.id === id && i.status === 'open')
  if (!invoice) return el('section', { class: 'view' }, bar(app, 'Rechnung', START), el('p', {}, 'Diese offene Rechnung gibt es nicht mehr.'))
  const customer = app.data.customers.find((c) => c.id === invoice.customerId)
  const mode = modeFor(app, invoice)
  const totals = invoiceTotals(invoice.positions, mode)
  const root = el('section', { class: 'view' })
  root.append(...compact(
    bar(app, customer?.name ?? 'Rechnung', hash(id, 'rechnung')),
    el('p', { class: 'b-q' }, 'Rechnung abgeschlossen?'),
    el('p', { class: 'muted' }, `${invoice.positions.length} ${invoice.positions.length === 1 ? 'Position' : 'Positionen'} · ${formatMoney(totals.gross)}${mode === 'regular' ? ' inkl. USt' : ''}`),
    invoice.positions.length === 0 ? el('p', { class: 'muted' }, 'Ohne Positionen gibt es noch nichts abzurechnen.') : null,
    el('button', { class: 'b-btn primary huge', type: 'button', disabled: invoice.positions.length === 0, onclick: () => { location.hash = hash(id, 'pruefen') } }, 'Ja, Rechnung erstellen'),
    el('button', {
      class: 'b-btn huge',
      type: 'button',
      onclick: () => {
        root.replaceChildren(
          bar(app, customer?.name ?? 'Rechnung', null),
          el('p', { class: 'b-q' }, 'Bleibt offen. Bis morgen!'),
          el('div', { class: 'b-card' }, el('span', {}, 'Morgen einfach wieder den Kunden antippen – die Rechnung steht oben bei „Offene Rechnungen“.')),
          linkButton(START, 'Zur Startseite', 'b-btn primary huge'),
        )
      },
    }, 'Nein, es geht weiter'),
  ))
  return root
}

/**
 * Teilt eine offene Rechnung am Stichtag: Positionen, die in eine andere
 * Besteuerungsart fallen als der erste Leistungstag, wandern in eine neue
 * offene Rechnung.
 * @param {AppState} app
 * @param {Invoice} invoice
 */
async function splitAtCutoff(app, invoice) {
  const periods = app.data.company.taxPeriods
  const first = serviceRange(invoice.positions).from
  const firstMode = taxModeAt(periods, first)
  const keep = invoice.positions.filter((p) => taxModeAt(periods, p.date) === firstMode)
  const move = invoice.positions.filter((p) => taxModeAt(periods, p.date) !== firstMode)
  const other = { ...newOpenInvoice(invoice.customerId, `${invoice.title || 'Rechnung'} ab Stichtag`.trim()), positions: move }
  await app.save([
    { store: 'invoices', op: 'put', record: { ...invoice, positions: keep } },
    { store: 'invoices', op: 'put', record: other },
  ])
  app.notify(`${move.length} Positionen in eine eigene offene Rechnung verschoben.`)
}

/** @param {AppState} app @param {Route} route */
export function renderReview(app, route) {
  const id = route.params['id'] ?? ''
  const invoice = app.data.invoices.find((i) => i.id === id && i.status === 'open')
  if (!invoice) return el('section', { class: 'view' }, bar(app, 'Rechnung prüfen', START), el('p', {}, 'Diese offene Rechnung gibt es nicht mehr.'))
  const customer = app.data.customers.find((c) => c.id === invoice.customerId)
  const root = el('section', { class: 'view' })
  const range = serviceRange(invoice.positions)
  const date = el('input', { type: 'date', value: todayISO() < range.to ? range.to : todayISO(), min: range.to, 'aria-label': 'Rechnungsdatum' })
  const busy = { on: false }

  const draw = () => {
    const ctx = { company: app.data.company, customer, invoices: app.data.invoices, issueDate: date.value }
    const errors = validateIssue(invoice, ctx)
    const mode = taxModeAt(app.data.company.taxPeriods, range.to)
    const t = invoiceTotals(invoice.positions, mode)
    const split = errors.some((e) => e.includes('Stichtag'))
    root.replaceChildren(...compact(
      bar(app, 'Rechnung prüfen', hash(id, 'abschluss')),
      el(
        'div',
        { class: 'b-card' },
        el('div', { class: 'b-label' }, `Rechnung ${nextInvoiceNumber(app.data.invoices, date.value || todayISO(), app.data.company.startNumber)} · ${customer?.name ?? ''}`),
        el(
          'div',
          { class: 'b-sum' },
          ...(mode === 'regular'
            ? [el('span', {}, 'Netto'), el('span', { class: 'num' }, formatMoney(t.net)), ...t.byRate.flatMap((r) => [el('span', {}, `${r.rate} % USt`), el('span', { class: 'num' }, formatMoney(r.vat))])]
            : [el('span', { class: 'muted' }, 'Kleinunternehmer, ohne USt'), el('span', {})]),
          el('span', { class: 'total' }, 'Gesamt'),
          el('span', { class: 'num total' }, formatMoney(t.gross)),
        ),
        customer?.kind === 'private' && app.data.company.show35a && t.labor.net > 0
          ? el('span', { class: 'muted' }, `Arbeits- und Fahrtkosten nach § 35a EStG: ${formatMoney(t.labor.gross)} – steht auf der Rechnung, damit dein Kunde sie absetzen kann.`)
          : null,
      ),
      el('label', { class: 'field' }, el('span', { class: 'field-label' }, `Rechnungsdatum (frühestens ${formatDate(range.to)})`), date),
      errors.length > 0 ? el('div', { class: 'card error stack', role: 'alert' }, el('b', {}, 'Das fehlt noch:'), el('ul', {}, ...errors.map((e) => el('li', {}, e)))) : null,
      split ? el('button', { class: 'b-btn huge', type: 'button', onclick: () => splitAtCutoff(app, invoice) }, 'Aufteilen') : null,
      el('button', {
        class: 'b-btn',
        type: 'button',
        disabled: errors.length > 0,
        onclick: async () => {
          const preview = issueInvoice(invoice, ctx)
          openPdf(pdfBlob(await buildPdfRecord(preview)))
        },
      }, 'Vorschau ansehen'),
      el('button', {
        class: 'b-btn primary huge',
        type: 'button',
        disabled: errors.length > 0,
        onclick: async (/** @type {Event} */ event) => {
          if (busy.on) return
          busy.on = true
          const button = /** @type {HTMLButtonElement} */ (event.currentTarget)
          button.disabled = true
          button.textContent = 'Wird erstellt …'
          try {
            await issueAndArchive(app, id, date.value)
            location.hash = hash(id, 'fertig')
          } catch (error) {
            busy.on = false
            app.notify(`Nicht erstellt: ${error instanceof Error ? error.message : String(error)}`)
            draw()
          }
        },
      }, 'Rechnung erstellen'),
      el('p', { class: 'muted' }, 'Danach ist die Rechnung festgeschrieben. Korrekturen nur noch per Storno im Büro.'),
    ))
  }
  date.addEventListener('change', draw)
  draw()
  return root
}

/** @param {AppState} app @param {Route} route */
export async function renderDone(app, route) {
  const id = route.params['id'] ?? ''
  const invoice = app.data.invoices.find((i) => i.id === id && i.status === 'issued')
  if (!invoice) return el('section', { class: 'view' }, bar(app, 'Fertig', START), el('p', {}, 'Diese Rechnung gibt es nicht.'))
  const pdf = invoice.pdfId ? await app.repo.get('pdfs', invoice.pdfId) : null
  const reminder = reminderState(app.data.app?.lastBackupAt ?? null, todayISO())
  const days = app.data.app?.lastBackupAt ? Math.round((Date.parse(todayISO()) - Date.parse(app.data.app.lastBackupAt.slice(0, 10))) / 86_400_000) : null
  const backupCard = el(
    'div',
    { class: 'b-card' },
    el('b', {}, 'Jetzt sichern?'),
    el('span', { class: 'muted' }, days === null ? 'Es gibt noch keine Sicherung.' : days <= 0 ? 'Letzte Sicherung heute.' : `Letzte Sicherung vor ${days} ${days === 1 ? 'Tag' : 'Tagen'}.`),
    el('span', { class: 'muted' }, 'Die verschlüsselte Sicherungsdatei kannst du in die Cloud, per Mail oder auf einen USB-Stick legen.'),
    el('div', { class: 'b-tiles two' },
      linkButton(routeHash({ area: 'buero', screen: 'sicherung', params: {} }), 'Jetzt sichern', 'b-btn'),
      el('button', { class: 'b-btn', type: 'button', onclick: () => backupCard.remove() }, 'Später')),
  )
  const shareButton = el('button', {
    class: 'b-btn primary huge',
    type: 'button',
    onclick: async () => {
      if (!pdf) return
      const result = await shareFile(pdfBlob(pdf), pdfFileName(invoice))
      if (result !== 'cancelled') shareButton.textContent = result === 'shared' ? '✓ Geteilt' : '✓ Heruntergeladen'
    },
  }, 'PDF teilen (Mail, WhatsApp …)')
  return el(
    'section',
    { class: 'view' },
    bar(app, 'Fertig', null),
    el('p', { class: 'b-q' }, `Rechnung ${invoice.number} ist fertig.`),
    el('p', { class: 'muted' }, `${invoice.customer?.name ?? ''} · ${formatMoney(invoice.totals?.gross ?? 0)}`),
    pdf ? shareButton : el('p', { class: 'card error' }, 'Das PDF fehlt im Archiv.'),
    reminder === 'ok' ? null : backupCard,
    linkButton(START, 'Zur Startseite'),
  )
}
