/**
 * Büro – Stammdaten: Firma (Angaben, Besteuerung mit Stichtag, Helfer-Satz,
 * Hinweise, Texte), Kunden (Typ, Sperren, Datenauszug, Löschen nach Frist)
 * und Tätigkeiten (Katalog). Gespeichert wird beim Tippen (kurz verzögert)
 * und spätestens beim Verlassen eines Feldes – ohne Neuzeichnen, damit der
 * Cursor bleibt.
 */

import { formatDate, formatIban, formatMoney, isValidIban, moneyInput, parseMoney, parseNum, todayISO } from '../../format.js'
import { emptyCustomer } from '../../model.js'
import { canDeleteCustomer, customerExtract, purgeChanges, retentionEnds } from '../../privacy.js'
import { KIND_LABELS, catalogForm, newCatalogEntry } from '../baustelle/master-sheet.js'
import { compact, el, openSheet } from '../dom.js'
import { routeHash } from '../router.js'
import { shareFile } from '../share.js'
import { officeTabs } from './common.js'

/** @typedef {import('../app-state.js').AppState} AppState */
/** @typedef {import('../router.js').Route} Route */
/** @typedef {import('../../model.js').Company} Company */
/** @typedef {import('../../model.js').Customer} Customer */

/**
 * Speichert verzögert; `flush` sofort (beim Verlassen des Feldes).
 * @param {() => Promise<void>} run
 * @param {number} [ms]
 */
function debounce(run, ms = 400) {
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timer
  return {
    schedule() {
      clearTimeout(timer)
      timer = setTimeout(() => void run(), ms)
    },
    flush() {
      clearTimeout(timer)
      void run()
    },
  }
}

/**
 * Textfeld, das in ein Objekt schreibt und verzögert speichert.
 * @param {string} label
 * @param {string} value
 * @param {(text: string) => void} write
 * @param {{ schedule: () => void, flush: () => void }} saver
 * @param {{ mode?: string, hint?: string, multiline?: boolean, describedBy?: string, rows?: number }} [opts]
 */
function textField(label, value, write, saver, opts = {}) {
  const input = opts.multiline ? el('textarea', { rows: opts.rows ?? 2 }) : el('input', { type: 'text', inputmode: opts.mode ?? false, autocomplete: 'off' })
  input.value = value
  input.addEventListener('input', () => {
    write(input.value)
    saver.schedule()
  })
  input.addEventListener('blur', () => saver.flush())
  return el('label', { class: 'field' }, el('span', { class: 'field-label' }, label), input, opts.hint ? el('small', {}, opts.hint) : null)
}

/** @param {AppState} app */
function companyTab(app) {
  /** @type {Company & { id: string }} */
  const company = { ...structuredClone(app.data.company), id: 'company' }
  const saver = debounce(() => app.save([{ store: 'settings', op: 'put', record: company }], { redraw: false }))
  /** @param {keyof Company} key @param {string} label @param {{ mode?: string, hint?: string, multiline?: boolean, rows?: number }} [opts] */
  const text = (key, label, opts) => textField(label, String(company[key] ?? ''), (v) => { /** @type {any} */ (company)[key] = v }, saver, opts)
  /** @param {keyof Company} key @param {string} label @param {(t: string) => number | null} parse @param {string} [hint] */
  const number = (key, label, parse, hint) => {
    const field = textField(label, key === 'helperRateCents' ? (company.helperRateCents > 0 ? moneyInput(company.helperRateCents) : '') : String(company[key]), (v) => {
      const n = parse(v)
      if (n !== null) /** @type {any} */ (company)[key] = n
    }, saver, { mode: 'decimal', ...(hint ? { hint } : {}) })
    return field
  }

  const ibanHint = el('small', { id: 'iban-hint', 'aria-live': 'polite' })
  const iban = el('input', { type: 'text', autocomplete: 'off', 'aria-label': 'IBAN', 'aria-describedby': 'iban-hint' })
  iban.value = company.iban
  const ibanState = () => {
    const bad = company.iban.trim() !== '' && !isValidIban(company.iban)
    iban.setAttribute('aria-invalid', String(bad))
    ibanHint.textContent = bad ? 'Die Prüfsumme stimmt nicht – bitte auf Tippfehler prüfen.' : ''
  }
  iban.addEventListener('input', () => { company.iban = iban.value; ibanState(); saver.schedule() })
  iban.addEventListener('blur', () => {
    if (isValidIban(company.iban)) iban.value = company.iban = formatIban(company.iban)
    saver.flush()
  })
  ibanState()

  // Besteuerung -------------------------------------------------------------
  const periodsBox = el('div', { class: 'stack' })
  const drawPeriods = () => {
    const sorted = [...company.taxPeriods].sort((a, b) => a.from.localeCompare(b.from))
    const from = el('input', { type: 'date', value: todayISO(), 'aria-label': 'Ab Leistungsdatum' })
    const mode = el('select', { 'aria-label': 'Besteuerung' }, el('option', { value: 'regular' }, 'Regelbesteuerung (19 % / 7 %)'), el('option', { value: 'small' }, 'Kleinunternehmer (§ 19 UStG)'))
    periodsBox.replaceChildren(
      ...(sorted.length === 0 ? [el('p', { class: 'muted' }, 'Kein Zeitraum eingetragen – es gilt Kleinunternehmer.')] : []),
      ...sorted.map((p) =>
        el('div', { class: 'row' },
          el('span', { style: 'flex:1' }, `ab ${p.from === '2000-01-01' ? 'Beginn' : formatDate(p.from)}: `, el('b', {}, p.mode === 'regular' ? 'Regelbesteuerung' : 'Kleinunternehmer')),
          el('button', { class: 'btn small', type: 'button', 'aria-label': `Zeitraum ab ${formatDate(p.from)} entfernen`, onclick: () => { company.taxPeriods = company.taxPeriods.filter((q) => q !== p); drawPeriods(); saver.flush() } }, 'Entfernen'))),
      el('div', { class: 'fields' }, el('label', { class: 'field' }, el('span', { class: 'field-label' }, 'Ab Leistungsdatum'), from), el('label', { class: 'field' }, el('span', { class: 'field-label' }, 'Besteuerung'), mode)),
      el('button', {
        class: 'btn small',
        type: 'button',
        onclick: () => {
          if (!from.value) return
          company.taxPeriods = [...company.taxPeriods.filter((q) => q.from !== from.value), { from: from.value, mode: /** @type {'small' | 'regular'} */ (mode.value) }]
          drawPeriods()
          saver.flush()
        },
      }, '+ Zeitraum hinzufügen'),
      el('small', {}, 'Maßgeblich ist das Leistungsdatum. Erstellte Rechnungen bleiben unverändert.'),
    )
  }
  drawPeriods()

  /** @param {'retentionNotice' | 'show35a' | 'giroCode'} key @param {string} label */
  const check = (key, label) => {
    const box = el('input', { type: 'checkbox', checked: company[key] })
    box.addEventListener('change', () => { company[key] = box.checked; saver.flush() })
    return el('label', { class: 'field check' }, box, label)
  }

  return [
    el('p', { class: 'muted save-hint' }, 'Alles wird bei jeder Eingabe gespeichert – einen Speichern-Knopf gibt es nicht.'),
    el('div', { class: 'card' },
      el('h2', {}, 'Deine Angaben'),
      text('name', 'Name / Firmierung'),
      el('div', { class: 'fields' }, text('street', 'Straße und Hausnummer'), text('zip', 'PLZ', { mode: 'numeric' }), text('city', 'Ort')),
      el('div', { class: 'fields' }, text('email', 'E-Mail', { mode: 'email' }), text('phone', 'Telefon', { mode: 'tel' }), text('taxNumber', 'Steuernummer (oder USt-IdNr.)')),
      el('div', { class: 'fields' }, el('label', { class: 'field' }, el('span', { class: 'field-label' }, 'IBAN'), iban, ibanHint), text('bic', 'BIC'), text('bank', 'Bank'))),
    el('div', { class: 'card' }, el('h2', {}, 'Besteuerung'), periodsBox),
    el('div', { class: 'card' },
      el('h2', {}, 'Voreinstellungen'),
      el('div', { class: 'fields' },
        number('paymentDays', 'Zahlungsziel in Tagen', (t) => { const n = parseNum(t); return n !== null && n >= 0 && Number.isInteger(n) ? n : null }, '0 = sofort fällig'),
        number('startNumber', 'Erste Rechnungsnummer im Jahr', (t) => { const n = parseNum(t); return n !== null && n >= 1 && Number.isInteger(n) ? n : null }),
        number('helperRateCents', 'Stundensatz Helfer, netto (€)', (t) => parseMoney(t), 'Gilt, solange eine Tätigkeit keinen eigenen Helfer-Satz hat.'))),
    el('div', { class: 'card' },
      el('h2', {}, 'Hinweise und Texte auf der Rechnung'),
      check('retentionNotice', 'Aufbewahrungshinweis bei Privatkunden (§ 14 Abs. 4 Nr. 9 UStG)'),
      check('show35a', 'Arbeitskosten nach § 35a EStG ausweisen'),
      check('giroCode', 'GiroCode (QR-Code zum Bezahlen per Banking-App) neben der Bankverbindung'),
      text('intro', 'Satz über der Tabelle', { multiline: true }),
      text('smallBusinessNote', 'Hinweis bei Kleinunternehmer-Rechnungen', { multiline: true }),
      text('closing', 'Schlusssatz', { multiline: true })),
    el('div', { class: 'card' },
      el('h2', {}, 'Texte beim Teilen'),
      el('p', { class: 'muted' }, 'Geht beim Teilen mit dem PDF mit und liegt zusätzlich in der Zwischenablage. Platzhalter: {kunde} {nummer} {datum} {betrag} {offen} {faellig} {tage} {firma}'),
      text('shareText', 'Begleittext zur Rechnung', { multiline: true, rows: 6 }),
      text('reminderText', 'Text der Zahlungserinnerung (bei überfälligen Rechnungen)', { multiline: true, rows: 9 })),
  ]
}

/**
 * @param {AppState} app
 * @param {Customer} customer
 */
function extractSheet(app, customer) {
  const text = customerExtract(customer, app.data.invoices)
  openSheet(el('div', { class: 'stack' },
    el('h2', {}, 'Datenauszug'),
    el('pre', { class: 'extract' }, text),
    el('button', { class: 'btn primary', type: 'button', onclick: () => shareFile(new Blob([text], { type: 'text/plain' }), `Datenauszug-${customer.name.replace(/[^A-Za-z0-9]+/g, '-')}.txt`) }, 'Teilen')))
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
                const opens = app.data.invoices.filter((i) => i.customerId === customer.id && i.status === 'open')
                confirm.replaceChildren(el('div', { class: 'card error stack' },
                  el('span', {}, `Kunde „${customer.name || 'Neuer Kunde'}“ löschen?${opens.length > 0 ? ` Seine ${opens.length} offene(n) Rechnung(en) werden mitgelöscht.` : ''}`),
                  el('div', { class: 'row' },
                    el('button', { class: 'btn small danger', type: 'button', onclick: () => app.save([{ store: 'customers', op: 'delete', id: customer.id }, ...opens.map((i) => ({ store: /** @type {const} */ ('invoices'), op: /** @type {const} */ ('delete'), id: i.id }))]) }, 'Löschen'),
                    el('button', { class: 'btn small', type: 'button', onclick: () => confirm.replaceChildren() }, 'Abbrechen'))))
              },
            }, 'Löschen')
          : el('small', {}, `Hat Rechnungen – löschbar ab ${formatDate(retentionEnds(app.data.invoices.filter((i) => i.customerId === customer.id && i.status === 'issued').map((i) => i.date ?? '').sort().pop() ?? today))}. Bis dahin sperren.`)),
      confirm)
  })

  const purgeable = customers.filter((c) => c.blocked && app.data.invoices.some((i) => i.customerId === c.id && i.status === 'issued') && canDeleteCustomer(c, app.data.invoices, today))
  return compact(
    el('div', { class: 'stack' }, ...cards),
    el('button', { class: 'btn', type: 'button', onclick: () => app.save([{ store: 'customers', op: 'put', record: emptyCustomer() }]) }, '+ Kunde hinzufügen'),
    el('small', {}, 'Kunden mit Rechnungen lassen sich nur sperren, nicht löschen – Rechnungen sind 8 Jahre aufzubewahren. Gesperrte Kunden erscheinen nicht mehr im Führungsmodus.'),
    purgeable.length > 0
      ? el('div', { class: 'card stack' },
          el('h2', {}, 'Kann gelöscht werden'),
          el('p', { class: 'muted' }, 'Die Aufbewahrungsfrist ist abgelaufen. Löschen entfernt Kunde, Rechnungen, Zahlungen und PDFs endgültig.'),
          ...purgeable.map((c) => el('div', { class: 'row' }, el('span', { style: 'flex:1' }, c.name),
            el('button', {
              class: 'btn small danger',
              type: 'button',
              onclick: async () => {
                const pdfs = await app.repo.all('pdfs')
                await app.save(purgeChanges(c, app.data.invoices, app.data.payments, pdfs, today), { purge: true })
              },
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
  const tab = route.params['tab'] ?? 'firma'
  const tabs = /** @type {const} */ ([['firma', 'Firma'], ['kunden', 'Kunden'], ['taetigkeiten', 'Tätigkeiten']])
  const body = tab === 'kunden' ? customersTab(app) : tab === 'taetigkeiten' ? catalogTab(app) : companyTab(app)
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
