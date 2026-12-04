/**
 * Tagesabschluss: „Rechnung abgeschlossen?“ → Nein: bleibt offen.
 * Ja → Prüfen (Summen, § 35a, Rechnungsdatum, Fehler, Aufteilen am Stichtag)
 * → Erstellen → Fertig (Teilen, „Jetzt sichern?“).
 */

import { reminderState } from '../../backup.js'
import { invoiceTotals } from '../../calc.js'
import { addDays, formatDate, formatMoney, localDate, todayISO } from '../../format.js'
import { issueInvoice, newOpenInvoice, nextInvoiceNumber, serviceRange, validateIssue } from '../../model.js'
import { taxModeAt } from '../../taxmode.js'
import { compact, el, haptic, once } from '../dom.js'
import { icon } from '../icons.js'
import { buildPdfRecord, issueAndArchive } from '../issue.js'
import { routeHash } from '../router.js'
import { openPdfPreview } from '../pdf-preview.js'
import { pdfBlob, pdfFileName, shareFile } from '../share.js'
import { fileInvoices, filedText } from '../filing-ui.js'
import { fillTemplate, textValues } from '../../share-text.js'
import { base64ToBytes } from '../../crypto.js'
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

/**
 * Statt „gibt es nicht mehr“: Ist die Rechnung inzwischen erstellt (gerade eben
 * oder in einem anderen Tab), dorthin weisen. Sonst ist sie gelöscht.
 * @param {AppState} app
 * @param {string} id
 * @param {string} title
 */
function notOpen(app, id, title) {
  const issued = app.data.invoices.find((i) => i.id === id && i.status === 'issued')
  if (!issued) return el('section', { class: 'view' }, bar(app, title, START), el('p', {}, 'Diese offene Rechnung gibt es nicht mehr.'))
  return el('section', { class: 'view' },
    bar(app, title, START),
    el('p', { class: 'b-q' }, `Rechnung ${issued.number ?? ''} ist erstellt.`),
    linkButton(hash(id, 'fertig'), 'Zur fertigen Rechnung', 'b-btn primary huge'),
    linkButton(START, 'Zur Startseite'))
}

/** @param {AppState} app @param {Route} route */
export function renderDayEnd(app, route) {
  const id = route.params['id'] ?? ''
  const invoice = app.data.invoices.find((i) => i.id === id && i.status === 'open')
  if (!invoice) return notOpen(app, id, 'Rechnung')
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
  if (!invoice) return notOpen(app, id, 'Rechnung prüfen')
  const customer = app.data.customers.find((c) => c.id === invoice.customerId)
  const root = el('section', { class: 'view' })
  const range = serviceRange(invoice.positions)
  const date = el('input', { type: 'date', value: todayISO() < range.to ? range.to : todayISO(), min: range.to, max: todayISO(), 'aria-label': 'Rechnungsdatum' })
  const busy = { on: false }

  /** Erstellt die Rechnung; ein zweiter Tipp während des Erstellens wird ignoriert. @param {HTMLButtonElement} button */
  const create = async (button) => {
    if (busy.on) return
    busy.on = true
    button.disabled = true
    button.textContent = 'Wird erstellt …'
    try {
      await issueAndArchive(app, id, date.value)
      haptic(app)
      location.hash = hash(id, 'fertig')
    } catch (error) {
      busy.on = false
      app.notify(`Nicht erstellt: ${error instanceof Error ? error.message : String(error)}`)
      draw()
    }
  }

  const draw = () => {
    const ctx = { company: app.data.company, customer, invoices: app.data.invoices, issueDate: date.value }
    // Ein Datum nach heute (Tippfehler wie 2062) ergäbe eine Nummer aus der
    // Zukunft und eine Lücke in der Nummernfolge.
    const errors = [...validateIssue(invoice, ctx), ...(date.value > todayISO() ? ['Das Rechnungsdatum liegt in der Zukunft. Eine Rechnung trägt das Datum, an dem sie erstellt wird.'] : [])]
    const mode = taxModeAt(app.data.company.taxPeriods, range.to)
    const t = invoiceTotals(invoice.positions, mode)
    const split = errors.some((e) => e.includes('Stichtag'))
    const days = customer?.paymentDays ?? app.data.company.paymentDays
    const customerBad = errors.some((e) => e.startsWith('Beim Kunden') || e.startsWith('Der Kunde'))
    /** @type {[boolean, boolean, string, string][]} ok, entfällt, Titel, Text */
    const rows = [
      [!customerBad, false, 'Kunde', customer ? [customer.name, customer.street, `${customer.zip} ${customer.city}`.trim()].filter((x) => x !== '').join(', ') : ''],
      [invoice.positions.length > 0, false, 'Leistung', `${formatDate(range.from)} – ${formatDate(range.to)} · ${invoice.positions.length} ${invoice.positions.length === 1 ? 'Position' : 'Positionen'}`],
      [!errors.some((e) => e.includes('Rechnungsdatum')), false, 'Rechnung', `Nr. ${nextInvoiceNumber(app.data.invoices, date.value || todayISO(), app.data.company.startNumber)} · ${formatDate(date.value || todayISO())}`],
      [true, false, 'Zahlungsziel', days > 0 ? `${days} Tage, bis ${formatDate(addDays(date.value || todayISO(), days))}` : 'sofort fällig'],
      ...(customer?.kind === 'business'
        ? /** @type {[boolean, boolean, string, string][]} */ ([[true, true, '§\u00a035a EStG', 'Entfällt bei Firmenkunden']])
        : customer?.kind === 'private' && app.data.company.show35a && t.labor.net > 0
          ? /** @type {[boolean, boolean, string, string][]} */ ([[true, false, '§\u00a035a EStG', `${formatMoney(t.labor.gross)} Arbeits- und Fahrtkosten, steht auf der Rechnung`]])
          : []),
    ]
    const checkRows = rows.map(([ok, na, title, text]) =>
      el('div', { class: 'b-check' },
        el('span', { class: `b-dot${na ? ' na' : ok ? '' : ' warn'}` }, icon(na ? 'minus' : ok ? 'check' : 'warn', 16)),
        el('span', {}, el('span', { class: 'b-label' }, title), el('span', { class: 'b-val' }, text))),
    )
    const createButton = el('button', {
      class: 'b-btn primary huge',
      type: 'button',
      disabled: errors.length > 0,
      onclick: () => create(createButton),
    }, 'Rechnung erstellen')
    const previewButton = el('button', {
      class: 'b-btn b-btn-preview',
      type: 'button',
      disabled: errors.length > 0,
      onclick: () => {
        const preview = issueInvoice(invoice, ctx)
        void openPdfPreview({
          bytes: async () => (await buildPdfRecord(preview)).bytes,
          fileName: pdfFileName(preview),
          title: 'Vorschau',
          hint: 'So sieht die Rechnung als PDF aus. Sie ist noch nicht erstellt.',
          confirm: { label: 'Passt – Rechnung erstellen', run: () => create(createButton) },
        })
      },
    }, el('span', { class: 'b-btn-icon' }, icon('eye', 22), 'Vorschau'))
    root.replaceChildren(...compact(
      bar(app, 'Rechnung prüfen', hash(id, 'abschluss')),
      el(
        'div',
        { class: 'b-hero' },
        el('span', { class: 'b-label' }, 'Kunde zahlt'),
        // Lange Beträge kleiner, damit sie einzeilig auf jedes Handy passen.
        el('b', { class: 'num', style: `--chars:${formatMoney(t.gross).length}` }, formatMoney(t.gross)),
        el('span', {}, mode === 'regular' ? `${formatMoney(t.net)} netto + ${formatMoney(t.vat)} USt${t.byRate.length === 1 ? ` (${t.byRate[0]?.rate} %)` : ''}` : 'Kleinunternehmer, ohne USt'),
      ),
      el('div', { class: 'b-checks' }, ...checkRows),
      el('label', { class: 'field' }, el('span', { class: 'field-label' }, `Rechnungsdatum (frühestens ${formatDate(range.to)})`), date),
      errors.length > 0 ? el('div', { class: 'card error stack', role: 'alert' }, el('b', {}, 'Das fehlt noch:'), el('ul', {}, ...errors.map((e) => el('li', {}, e)))) : null,
      split ? el('button', { class: 'b-btn huge', type: 'button', onclick: () => splitAtCutoff(app, invoice) }, 'Aufteilen') : null,
      el('div', { class: 'b-foot' }, el('div', { class: 'b-foot-row' }, previewButton, createButton),
      el('p', { class: 'b-note' }, icon('lock', 18), 'Danach nicht mehr änderbar, nur Storno.')),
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
  const shareText = fillTemplate(app.data.company.shareText, textValues(invoice, app.data.payments, todayISO()))
  const reminder = reminderState(app.data.app?.lastBackupAt ?? null, todayISO(), app.data.app?.backupEveryDays)
  const days = app.data.app?.lastBackupAt ? Math.round((Date.parse(todayISO()) - Date.parse(localDate(app.data.app.lastBackupAt))) / 86_400_000) : null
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
    onclick: once(async () => {
      if (!pdf) return
      const result = await shareFile(pdfBlob(pdf), pdfFileName(invoice), shareText)
      if (result === 'cancelled') return
      shareButton.textContent = result === 'shared' ? '✓ Geteilt' : '✓ Heruntergeladen'
      app.notify('Der Begleittext liegt auch in der Zwischenablage – falls er fehlt, einfach einfügen.')
    }),
  }, 'PDF teilen (Mail, WhatsApp …)')
  // Zweite Ebene: das PDF an einen Ort außerhalb des Handys (Drive o. Ä.).
  const filed = filedText(app, invoice)
  const fileButton = el('button', {
    class: 'b-btn',
    type: 'button',
    disabled: filed !== null,
    onclick: once(async () => {
      if (!pdf) return false
      if (!(await fileInvoices(app, [{ invoice, pdf }]))) return false
      fileButton.replaceChildren(el('span', { class: 'b-btn-icon' }, icon('check', 22), 'Abgelegt'))
    }, { keep: true }),
  }, el('span', { class: 'b-btn-icon' }, icon(filed ? 'check' : 'folder', 22), filed ? 'Abgelegt' : 'Im Archiv ablegen (z. B. Drive)'))
  const fileHint = el('p', { class: 'muted b-file-hint' }, filed ? `Liegt außerhalb des Handys (${filed}).` : 'Damit die Rechnung nicht nur auf diesem Handy liegt: einmal in Google Drive o. Ä. speichern.')
  return el(
    'section',
    { class: 'view' },
    bar(app, 'Fertig', null),
    el('p', { class: 'b-q' }, `Rechnung ${invoice.number} ist fertig.`),
    el('p', { class: 'muted' }, `${invoice.customer?.name ?? ''} · ${formatMoney(invoice.totals?.gross ?? 0)}`),
    pdf ? shareButton : el('p', { class: 'card error' }, 'Das PDF fehlt im Archiv.'),
    pdf ? fileButton : null,
    pdf ? fileHint : null,
    pdf ? el('button', { class: 'b-btn', type: 'button', onclick: () => void openPdfPreview({ bytes: base64ToBytes(pdf.data), fileName: pdfFileName(invoice), title: `Rechnung ${invoice.number}`, actions: true, shareText }) }, el('span', { class: 'b-btn-icon' }, icon('eye', 22), 'Vorschau')) : null,
    reminder === 'ok' ? null : backupCard,
    linkButton(START, 'Zur Startseite'),
  )
}
