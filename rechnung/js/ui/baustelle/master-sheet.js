/**
 * Stammdaten-Blatt im Führungsmodus: Kunden und Tätigkeiten ansehen, anlegen
 * und ändern, ohne den aktuellen Schritt zu verlassen. Nach dem Schließen
 * geht es genau dort weiter, wo man war (die Route ändert sich nicht).
 */

import { formatMoney, moneyInput, parseMoney } from '../../format.js'
import { defaultsForKind, emptyCustomer, newId } from '../../model.js'
import { currentTheme, toggleTheme } from '../../../../shared/js/theme.js'
import { el, haptic, openSheet } from '../dom.js'

/** @typedef {import('../app-state.js').AppState} AppState */
/** @typedef {import('../../model.js').Customer} Customer */
/** @typedef {import('../../model.js').CatalogEntry} CatalogEntry */
/** @typedef {import('../../model.js').PositionKind} PositionKind */

/** @type {Record<PositionKind, string>} */
export const KIND_LABELS = { work: 'Arbeit', material: 'Material', travel: 'Anfahrt', disposal: 'Entsorgung' }
export const UNITS = ['Std.', 'Stück', 'Sack', 'm²', 'm³', 'kg', 'psch.', 'km']

/**
 * Auswahl als Chips; liefert das Element und eine Funktion für den Wert.
 * @template {string} T
 * @param {string} label
 * @param {readonly [T, string][]} options
 * @param {T} value
 * @param {(value: T) => void} [onChange]
 * @returns {{ node: HTMLElement, get: () => T, set: (value: T) => void }}
 */
export function chips(label, options, value, onChange) {
  let current = value
  const group = el('div', { class: 'b-chips', role: 'group', 'aria-label': label })
  const draw = () =>
    group.replaceChildren(
      ...options.map(([v, text]) =>
        el('button', {
          type: 'button',
          'aria-pressed': String(v === current),
          onclick: () => {
            current = v
            draw()
            onChange?.(v)
          },
        }, text),
      ),
    )
  draw()
  return {
    node: el('div', { class: 'stack' }, el('span', { class: 'b-label' }, label), group),
    get: () => current,
    set: (v) => {
      current = v
      draw()
    },
  }
}

/**
 * @param {string} label
 * @param {string} value
 * @param {{ mode?: string, placeholder?: string }} [opts]
 */
function input(label, value, opts = {}) {
  const field = el('input', { type: 'text', value, inputmode: opts.mode ?? false, placeholder: opts.placeholder ?? false, autocomplete: 'off' })
  return { node: el('label', { class: 'field' }, el('span', { class: 'field-label' }, label), field), field }
}

/**
 * Formular für einen Kunden (neu oder ändern).
 * @param {AppState} app
 * @param {Customer} customer
 * @param {() => void} done
 */
function customerForm(app, customer, done) {
  const kind = chips('Kundentyp', [['private', 'Privat'], ['business', 'Firma']], customer.kind)
  const name = input('Name', customer.name)
  const street = input('Straße und Hausnummer', customer.street)
  const zip = input('PLZ', customer.zip, { mode: 'numeric' })
  const city = input('Ort', customer.city)
  const error = el('p', { class: 'card error', role: 'alert', hidden: true })
  return el(
    'div',
    { class: 'stack' },
    kind.node,
    name.node,
    street.node,
    el('div', { class: 'fields' }, zip.node, city.node),
    error,
    el('button', {
      class: 'b-btn primary',
      type: 'button',
      onclick: async () => {
        if (name.field.value.trim() === '') {
          error.textContent = 'Bitte einen Namen eintragen.'
          error.hidden = false
          return
        }
        await app.save([{ store: 'customers', op: 'put', record: { ...customer, kind: kind.get(), name: name.field.value.trim(), street: street.field.value.trim(), zip: zip.field.value.trim(), city: city.field.value.trim() } }])
        done()
      },
    }, 'Speichern'),
  )
}

/**
 * Formular für einen Katalogeintrag (neu oder ändern).
 * @param {AppState} app
 * @param {CatalogEntry} entry
 * @param {() => void} done
 */
export function catalogForm(app, entry, done) {
  const text = input('Bezeichnung (steht so auf der Rechnung)', entry.text)
  const price = input('Preis netto je Einheit (€)', entry.unitCents > 0 ? moneyInput(entry.unitCents) : '', { mode: 'decimal', placeholder: 'z. B. 45' })
  const unit = chips('Einheit', UNITS.map((u) => /** @type {[string, string]} */ ([u, u])), entry.unit)
  const labor = chips('Zählt als Arbeitskosten (§ 35a)', [['ja', 'ja'], ['nein', 'nein']], entry.labor ? 'ja' : 'nein')
  // Ein Wechsel der Art setzt Einheit und Arbeitskosten auf deren Vorgabe –
  // sonst bliebe z. B. Material als Arbeitskosten (§ 35a) markiert.
  const kind = chips('Art', /** @type {[PositionKind, string][]} */ (Object.entries(KIND_LABELS)), entry.kind, (k) => {
    const defaults = defaultsForKind(k)
    unit.set(defaults.unit)
    labor.set(defaults.labor ? 'ja' : 'nein')
  })
  const vat = chips('Umsatzsteuer', [['19', '19 %'], ['7', '7 %'], ['0', '0 %']], String(entry.vatRate))
  const helper = input('Helfer-Satz netto (€, leer = allgemeiner Satz)', entry.helperRateCents ? moneyInput(entry.helperRateCents) : '', { mode: 'decimal' })
  const error = el('p', { class: 'card error', role: 'alert', hidden: true })
  return el(
    'div',
    { class: 'stack' },
    kind.node,
    text.node,
    price.node,
    unit.node,
    vat.node,
    labor.node,
    helper.node,
    error,
    el('button', {
      class: 'b-btn primary',
      type: 'button',
      onclick: async () => {
        const cents = parseMoney(price.field.value)
        const helperCents = helper.field.value.trim() === '' ? null : parseMoney(helper.field.value)
        if (text.field.value.trim() === '' || cents === null) {
          error.textContent = 'Bitte Bezeichnung und Preis eintragen.'
          error.hidden = false
          return
        }
        await app.save([{
          store: 'catalog',
          op: 'put',
          record: { ...entry, kind: kind.get(), text: text.field.value.trim(), unit: unit.get(), unitCents: cents, vatRate: /** @type {0 | 7 | 19} */ (Number(vat.get())), labor: labor.get() === 'ja', helperRateCents: kind.get() === 'work' ? helperCents : null },
        }])
        done()
      },
    }, 'Speichern'),
  )
}

/**
 * Neuer, leerer Katalogeintrag mit Vorgaben je Art.
 * @param {PositionKind} kind
 * @returns {CatalogEntry}
 */
export function newCatalogEntry(kind) {
  const defaults = defaultsForKind(kind)
  return { id: newId(), kind, text: '', unit: defaults.unit, unitCents: 0, vatRate: 19, labor: defaults.labor, helperRateCents: null }
}

/**
 * Öffnet das Stammdaten-Blatt.
 * @param {AppState} app
 * @param {'kunden' | 'taetigkeiten'} tab
 */
export function openMasterSheet(app, tab) {
  const body = el('div', { class: 'stack' })
  let current = tab
  /** @type {(() => void) | null} */
  let editing = null
  const draw = () => {
    const header = el('div', { class: 'b-bar' }, el('h1', {}, 'Stammdaten'), el('button', { class: 'b-back', type: 'button', onclick: () => close() }, 'Schließen'))
    const tabs = el(
      'div',
      { class: 'b-tiles two' },
      ...(/** @type {const} */ ([['kunden', 'Kunden'], ['taetigkeiten', 'Tätigkeiten']])).map(([id, label]) =>
        el('button', { class: 'b-tile', type: 'button', 'aria-pressed': String(current === id), style: 'min-height:3.25rem', onclick: () => { current = id; editing = null; draw() } }, el('b', {}, label)),
      ),
    )
    if (editing) {
      body.replaceChildren(header, tabs)
      editing()
      return
    }
    const list = el('div', { class: 'b-card' })
    if (current === 'kunden') {
      const customers = [...app.data.customers].filter((c) => !c.blocked).sort((a, b) => a.name.localeCompare(b.name, 'de'))
      if (customers.length === 0) list.append(el('span', { class: 'muted' }, 'Noch keine Kunden.'))
      for (const c of customers) {
        list.append(el('button', { class: 'b-pos', type: 'button', onclick: () => edit(() => body.append(customerForm(app, c, back))) },
          el('b', {}, c.name), el('span', { class: 'muted' }, c.kind === 'business' ? 'Firma' : 'Privat'), el('small', {}, `${c.street}, ${`${c.zip} ${c.city}`.trim()}`)))
      }
      body.replaceChildren(header, tabs, list, el('button', { class: 'b-btn', type: 'button', onclick: () => edit(() => body.append(customerForm(app, emptyCustomer(), back))) }, '+ Kunde anlegen'))
    } else {
      const entries = [...app.data.catalog].sort((a, b) => a.kind.localeCompare(b.kind) || a.text.localeCompare(b.text, 'de'))
      if (entries.length === 0) list.append(el('span', { class: 'muted' }, 'Noch keine Tätigkeiten.'))
      for (const e of entries) {
        list.append(el('button', { class: 'b-pos', type: 'button', onclick: () => edit(() => body.append(catalogForm(app, e, back))) },
          el('b', {}, e.text), el('span', { class: 'num' }, `${formatMoney(e.unitCents)}/${e.unit}`),
          el('small', {}, `${KIND_LABELS[e.kind]} · ${e.vatRate} % USt${e.labor ? ' · Arbeitskosten' : ''}`)))
      }
      body.replaceChildren(header, tabs, list, el('button', { class: 'b-btn', type: 'button', onclick: () => edit(() => body.append(catalogForm(app, newCatalogEntry('work'), back))) }, '+ Tätigkeit anlegen'))
    }
    // Hell/Dunkel wohnt hier statt in der Kopfzeile (Entwurf: oben nur Frage und Zurück).
    body.append(
      chips('Darstellung', [['light', 'Hell'], ['dark', 'Dunkel']], currentTheme(), (value) => {
        if (currentTheme() !== value) toggleTheme()
      }).node,
      // Vibrieren können nur Android-Handys; auf anderen Geräten gar nicht erst anbieten.
      'vibrate' in navigator
        ? chips('Vibrieren beim Speichern', [['an', 'An'], ['aus', 'Aus']], app.data.app?.haptics === false ? 'aus' : 'an', (value) => {
            void app.save([{ store: 'settings', op: 'put', record: { ...app.data.app, id: 'app', haptics: value === 'an' } }], { redraw: false })
            if (value === 'an') haptic({ data: { app: { haptics: true } } })
          }).node
        : '',
      el('p', { class: 'muted' }, 'Nach dem Schließen geht es genau dort weiter, wo du warst.'),
    )
  }
  /** @param {() => void} show */
  const edit = (show) => {
    editing = show
    draw()
  }
  const back = () => {
    editing = null
    draw()
  }
  draw()
  const close = openSheet(body)
}
