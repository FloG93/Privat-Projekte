/**
 * Büro – Stammdaten: Kunden (Typ, Sperren, Datenauszug, Löschen nach Frist)
 * und Tätigkeiten (Katalog). Die eigenen Firmenangaben stehen in den
 * Einstellungen (`ui/settings.js`). Gespeichert wird beim Tippen (kurz verzögert)
 * und spätestens beim Verlassen eines Feldes – ohne Neuzeichnen, damit der
 * Cursor bleibt.
 */

import { formatDate, formatMoney, parseNum, todayISO } from '../../format.js'
import { emptyCustomer } from '../../model.js'
import { canDeleteCustomer, customerExtract, purgeChanges, quoteChanges, retentionEnds } from '../../privacy.js'
import { KIND_LABELS, catalogForm, newCatalogEntry } from '../baustelle/master-sheet.js'
import { compact, el, once, openSheet } from '../dom.js'
import { debounce, textField } from '../form-fields.js'
import { routeHash } from '../router.js'
import { shareFile } from '../share.js'
import { officeTabs } from './common.js'

/** @typedef {import('../app-state.js').AppState} AppState */
/** @typedef {import('../router.js').Route} Route */
/** @typedef {import('../../model.js').Company} Company */
/** @typedef {import('../../model.js').Customer} Customer */

/**
 * @param {AppState} app
 * @param {Customer} customer
 */
function extractSheet(app, customer) {
  const text = customerExtract(customer, app.data.invoices, app.data.quotes)
  openSheet(el('div', { class: 'stack' },
    el('h2', {}, 'Datenauszug'),
    el('pre', { class: 'extract' }, text),
    el('button', { class: 'btn primary', type: 'button', onclick: () => shareFile(new Blob([text], { type: 'text/plain' }), `Datenauszug-${customer.name.replace(/[^A-Za-z0-9]+/g, '-')}.txt`) }, 'Teilen')))
}

/**
 * Rückfrage vor dem endgültigen Löschen nach Fristablauf.
 * @param {AppState} app
 * @param {Customer} customer
 */
function confirmPurge(app, customer) {
  const count = app.data.invoices.filter((i) => i.customerId === customer.id && i.status === 'issued').length
  const close = openSheet(el('div', { class: 'stack' },
    el('h2', {}, `„${customer.name}“ endgültig löschen?`),
    el('p', {}, `Entfernt den Kunden mit ${count} ${count === 1 ? 'Rechnung' : 'Rechnungen'}, Zahlungen, Erinnerungen, Angeboten und PDFs – auch aus den Zwischenständen. Das lässt sich nicht rückgängig machen.`),
    el('p', { class: 'muted' }, 'Sicherungsdateien und abgelegte PDFs außerhalb der App (Drive, NAS, USB-Stick) musst du selbst löschen.'),
    el('button', {
      class: 'btn danger',
      type: 'button',
      onclick: once(async () => {
        const pdfs = await app.repo.all('pdfs')
        await app.save(purgeChanges(customer, app.data.invoices, app.data.payments, app.data.reminders, pdfs, todayISO(), app.data.quotes), { purge: true })
        close()
      }),
    }, 'Endgültig löschen'),
    el('button', { class: 'btn', type: 'button', onclick: () => close() }, 'Abbrechen')))
}

/** @param {AppState} app */
function customersTab(app) {
  const today = todayISO()
  const customers = [...app.data.customers].sort((a, b) => Number(a.blocked) - Number(b.blocked) || a.name.localeCompare(b.name, 'de'))
  const cards = customers.map((original) => {
    const customer = structuredClone(original)
    const saver = debounce(() => app.save([{ store: 'customers', op: 'put', record: customer }], { redraw: false }))
    /** @param {'name' | 'contact' | 'street' | 'zip' | 'city' | 'customerNumber' | 'email' | 'phone'} key @param {string} label @param {{ mode?: string }} [opts] */
    const text = (key, label, opts) => textField(label, customer[key], (v) => { customer[key] = v; if (key === 'name') summary.textContent = v || 'Neuer Kunde' }, saver, opts)
    const summary = el('span', {}, customer.name || 'Neuer Kunde')
    const kind = el('select', { 'aria-label': 'Kundentyp' }, el('option', { value: 'private' }, 'Privat'), el('option', { value: 'business' }, 'Firma'))
    kind.value = customer.kind
    kind.addEventListener('change', () => { customer.kind = /** @type {'private' | 'business'} */ (kind.value); saver.flush() })
    const days = textField('Zahlungsziel in Tagen (leer = Vorgabe)', customer.paymentDays === null ? '' : String(customer.paymentDays), (v) => {
      const n = parseNum(v)
      customer.paymentDays = v.trim() === '' ? null : n !== null && n >= 0 && Number.isInteger(n) ? n : customer.paymentDays
    }, saver, { mode: 'numeric' })
    const deletable = canDeleteCustomer(customer, app.data.invoices, today)
    const confirm = el('div')
    return el('details', { class: 'card', open: customer.name === '' },
      el('summary', {}, summary, ' ', el('span', { class: `status ${customer.blocked ? 'cancel' : 'open'}` }, customer.blocked ? 'gesperrt' : customer.kind === 'business' ? 'Firma' : 'Privat')),
      el('label', { class: 'field' }, el('span', { class: 'field-label' }, 'Kundentyp'), kind),
      text('name', 'Name / Firma'),
      text('contact', 'Ansprechpartner (optional)'),
      el('div', { class: 'fields' }, text('street', 'Straße und Hausnummer'), text('zip', 'PLZ', { mode: 'numeric' }), text('city', 'Ort')),
      el('div', { class: 'fields' }, text('customerNumber', 'Kundennummer (optional)'), text('email', 'E-Mail (freiwillig)', { mode: 'email' }), text('phone', 'Telefon (freiwillig)', { mode: 'tel' })),
      days,
      el('div', { class: 'invoice-actions' },
        el('button', { class: 'btn small', type: 'button', onclick: () => app.save([{ store: 'customers', op: 'put', record: { ...customer, blocked: !customer.blocked } }]) }, customer.blocked ? 'Entsperren' : 'Sperren'),
        el('button', { class: 'btn small', type: 'button', onclick: () => extractSheet(app, customer) }, 'Datenauszug'),
        deletable
          ? el('button', {
              class: 'btn small danger',
              type: 'button',
              onclick: () => {
                // Frist abgelaufen: samt Rechnungen, sonst blieben sie ohne Kunden liegen.
                if (app.data.invoices.some((i) => i.customerId === customer.id && i.status === 'issued')) {
                  confirmPurge(app, customer)
                  return
                }
                const opens = app.data.invoices.filter((i) => i.customerId === customer.id && i.status === 'open')
                confirm.replaceChildren(el('div', { class: 'card error stack' },
                  el('span', {}, `Kunde „${customer.name || 'Neuer Kunde'}“ löschen?${opens.length > 0 ? ` Seine ${opens.length} offene(n) Rechnung(en) werden mitgelöscht.` : ''}${app.data.quotes.some((q) => q.customerId === customer.id) ? ' Angebote an ihn auch.' : ''}`),
                  el('div', { class: 'row' },
                    el('button', { class: 'btn small danger', type: 'button', onclick: () => app.save([{ store: 'customers', op: 'delete', id: customer.id }, ...quoteChanges(customer.id, app.data.quotes), ...opens.map((i) => ({ store: /** @type {const} */ ('invoices'), op: /** @type {const} */ ('delete'), id: i.id }))], { forget: true }) }, 'Löschen'),
                    el('button', { class: 'btn small', type: 'button', onclick: () => confirm.replaceChildren() }, 'Abbrechen'))))
              },
            }, 'Löschen')
          : el('small', {}, `Hat Rechnungen – löschbar ab ${formatDate(retentionEnds(app.data.invoices.filter((i) => i.customerId === customer.id && i.status === 'issued').map((i) => i.date ?? '').sort().pop() ?? today))}. Bis dahin sperren.`)),
      confirm)
  })

  const purgeable = customers.filter((c) => c.blocked && app.data.invoices.some((i) => i.customerId === c.id && i.status === 'issued') && canDeleteCustomer(c, app.data.invoices, today))
  return compact(
    el('div', { class: 'stack' }, ...cards),
    el('button', { class: 'btn', type: 'button', onclick: once(() => app.save([{ store: 'customers', op: 'put', record: emptyCustomer() }])) }, '+ Kunde hinzufügen'),
    el('small', {}, 'Kunden mit Rechnungen lassen sich nur sperren, nicht löschen – Rechnungen sind 8 Jahre aufzubewahren. Gesperrte Kunden erscheinen nicht mehr im Führungsmodus.'),
    purgeable.length > 0
      ? el('div', { class: 'card stack' },
          el('h2', {}, 'Kann gelöscht werden'),
          el('p', { class: 'muted' }, 'Die Aufbewahrungsfrist ist abgelaufen. Löschen entfernt Kunde, Rechnungen, Zahlungen und PDFs endgültig.'),
          ...purgeable.map((c) => el('div', { class: 'row' }, el('span', { style: 'flex:1' }, c.name),
            el('button', {
              class: 'btn small danger',
              type: 'button',
              onclick: () => confirmPurge(app, c),
            }, 'Endgültig löschen'))))
      : null,
  )
}

/** @param {AppState} app */
function catalogTab(app) {
  const entries = [...app.data.catalog].sort((a, b) => a.kind.localeCompare(b.kind) || a.text.localeCompare(b.text, 'de'))
  /** @param {import('../../model.js').CatalogEntry} entry */
  const edit = (entry) => {
    const exists = app.data.catalog.some((e) => e.id === entry.id)
    const close = openSheet(el('div', { class: 'stack' },
      el('h2', {}, exists ? 'Tätigkeit ändern' : 'Neue Tätigkeit'),
      catalogForm(app, entry, () => close()),
      exists ? el('button', { class: 'btn danger', type: 'button', onclick: async () => { await app.save([{ store: 'catalog', op: 'delete', id: entry.id }]); close() } }, 'Löschen') : null,
      el('small', {}, 'Ändern und Löschen wirkt sich nicht auf bereits erfasste Positionen aus.')))
  }
  return [
    el('div', { class: 'card scroll' }, el('table', { class: 'tbl' },
      el('thead', {}, el('tr', {}, el('th', {}, 'Eintrag'), el('th', {}, 'Einheit'), el('th', { class: 'r' }, 'Netto'), el('th', { class: 'r' }, 'USt'), el('th', {}, '§ 35a'))),
      el('tbody', {}, ...entries.map((e) => el('tr', { class: 'clickable', tabindex: '0', onclick: () => edit(e), onkeydown: (/** @type {KeyboardEvent} */ ev) => { if (ev.key === 'Enter') edit(e) } },
        el('td', {}, el('b', {}, e.text), el('br'), el('span', { class: 'muted' }, `${KIND_LABELS[e.kind]}${e.helperRateCents ? ` · Helfer ${formatMoney(e.helperRateCents)}` : ''}`)),
        el('td', {}, e.unit), el('td', { class: 'r' }, formatMoney(e.unitCents)), el('td', { class: 'r' }, `${e.vatRate} %`), el('td', {}, e.labor ? 'ja' : 'nein')))))),
    entries.length === 0 ? el('p', { class: 'muted' }, 'Noch keine Tätigkeiten.') : el('span'),
    el('button', { class: 'btn', type: 'button', onclick: () => edit(newCatalogEntry('work')) }, '+ Eintrag'),
  ]
}

/**
 * @param {AppState} app
 * @param {Route} route
 * @returns {HTMLElement}
 */
export function renderOfficeMaster(app, route) {
  // Die Firmenangaben sind in die Einstellungen umgezogen (Router leitet „firma“ dorthin um).
  const tab = route.params['tab'] === 'taetigkeiten' ? 'taetigkeiten' : 'kunden'
  const tabs = /** @type {const} */ ([['kunden', 'Kunden'], ['taetigkeiten', 'Tätigkeiten']])
  const body = tab === 'taetigkeiten' ? catalogTab(app) : customersTab(app)
  return el(
    'section',
    { class: 'view' },
    officeTabs('stammdaten'),
    el('h1', {}, 'Stammdaten'),
    el('div', { class: 'chips', role: 'group', 'aria-label': 'Stammdaten' }, ...tabs.map(([id, label]) =>
      el('a', { class: 'chip', href: routeHash({ area: 'buero', screen: 'stammdaten', params: { tab: id } }), 'aria-pressed': String(tab === id), style: 'display:inline-flex;align-items:center;text-decoration:none' }, label))),
    ...body,
  )
}
