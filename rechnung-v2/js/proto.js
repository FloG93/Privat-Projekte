/**
 * Klickbarer Prototyp der Baustellen-Strecke 01–12 (Daten nur im Browser,
 * localStorage „rechnung-v2.proto“). Neuladen stellt den Schritt wieder her.
 * Zustand → Bildschirm (proto-screens.js); Ereignisse über data-act.
 */
import { buildPositions, isoDay, newId, shiftDay, totals, UNDO_MS, withoutGroup, fmtNum } from './flow.js'
import { stepQty } from './qty.js'
import * as S from './proto-screens.js'

const KEY = 'rechnung-v2.proto'
const today = () => isoDay(new Date())

/** @typedef {import('./proto-screens.js').Customer} Customer */
/** @typedef {import('./proto-screens.js').Invoice} Invoice */
/** @typedef {import('./flow.js').CatalogEntry} CatalogEntry */
/** @typedef {import('./flow.js').Kind} Kind */

/**
 * @typedef {object} State
 * @property {'hell'|'dunkel'} theme
 * @property {Customer[]} customers
 * @property {Invoice[]} invoices
 * @property {CatalogEntry[]} catalog
 * @property {number} nextNo
 * @property {string[]} stack  Verlauf der Bildschirme (Zurück)
 * @property {string} route
 * @property {string} customerId
 * @property {string} invoiceId
 * @property {{ type: string, name: string, street: string, zip: string, city: string }} draftCustomer
 * @property {string} custError
 * @property {{ kind: Kind, entryId: string, qty: number, day: string, editId: string, helpers: number, hours: number, newEntry: { text: string, price: string, unit: string } | null }} draft
 * @property {{ group: string, text: string, at: number } | null} undo
 * @property {'' | 'stamm' | 'edit'} sheet
 * @property {'kunden'|'taetigkeiten'} tab
 * @property {string} editPos
 * @property {string} message
 */

/** @returns {State} */
function seed() {
  const d = (/** @type {number} */ n) => shiftDay(today(), -n)
  /** @type {Customer[]} */
  const customers = [
    { id: 'k1', type: 'privat', name: 'Familie Yılmaz', street: 'Lindenweg 4', zip: '53115', city: 'Bonn', last: d(1) },
    { id: 'k2', type: 'firma', name: 'Schulz Immobilien GmbH', street: 'Hafenstraße 12', zip: '53111', city: 'Bonn', last: d(2) },
    { id: 'k3', type: 'privat', name: 'Ute Hofmann', street: 'Rosenweg 9', zip: '53129', city: 'Bonn', last: d(5) },
    { id: 'k4', type: 'privat', name: 'Peter Becker', street: 'Am Hang 2', zip: '53173', city: 'Bonn', last: d(8) },
    { id: 'k5', type: 'privat', name: 'Familie Weber', street: 'Birkenallee 15', zip: '53175', city: 'Bonn', last: d(14) },
    { id: 'k6', type: 'privat', name: 'Inge Lange', street: 'Gartenstraße 7', zip: '53113', city: 'Bonn', last: d(21) },
    { id: 'k7', type: 'firma', name: 'Krüger Hausverwaltung', street: 'Markt 3', zip: '53111', city: 'Bonn', last: d(34) },
    { id: 'k8', type: 'privat', name: 'Familie Neumann', street: 'Kastanienweg 21', zip: '53117', city: 'Bonn', last: d(42) },
    { id: 'k9', type: 'privat', name: 'Jonas Schmidt', street: 'Ringstraße 8', zip: '53119', city: 'Bonn', last: d(55) },
  ]
  /** @type {CatalogEntry[]} */
  const catalog = [
    { id: 'c1', kind: 'arbeit', text: 'Heckenschnitt', unit: 'Std.', cents: 4500 },
    { id: 'c2', kind: 'arbeit', text: 'Rasen mähen', unit: 'Std.', cents: 4000 },
    { id: 'c3', kind: 'arbeit', text: 'Pflaster verlegen', unit: 'Std.', cents: 5500 },
    { id: 'c4', kind: 'material', text: 'Pflastersand', unit: 'm³', cents: 3800 },
    { id: 'c5', kind: 'material', text: 'Rindenmulch', unit: 'Sack', cents: 650 },
    { id: 'c6', kind: 'anfahrt', text: 'Anfahrt Pauschale', unit: 'Fahrt', cents: 2500 },
    { id: 'c7', kind: 'entsorgung', text: 'Grünschnitt', unit: 'Fuhre', cents: 3500 },
  ]
  const [c1, c2, c3] = [catalog[0], catalog[3], catalog[5]]
  const pos = (/** @type {string} */ g, /** @type {CatalogEntry|undefined} */ e, /** @type {number} */ qty, /** @type {string} */ day) =>
    e ? [{ id: newId('p'), kind: e.kind, text: e.text, qty, unit: e.unit, unitCents: e.cents, day, group: g }] : []
  /** @type {Invoice[]} */
  const invoices = [
    { id: 'i1', customerId: 'k1', title: 'Hecke November', positions: [...pos('s1', c1, 4, d(1)), ...pos('s2', c1, 3, d(0)), ...pos('s3', c3, 1, d(1)), ...pos('s4', c2, 2, d(0))] },
    { id: 'i2', customerId: 'k2', title: '', positions: [...pos('s5', c1, 6, d(2)), ...pos('s6', c3, 1, d(2)), ...pos('s7', c2, 1, d(2))] },
    { id: 'i3', customerId: 'k3', title: '', positions: [...pos('s8', c1, 2, d(5)), ...pos('s9', c3, 1, d(5))] },
    { id: 'i0', customerId: 'k4', title: 'Terrasse', number: '2026-040', date: d(10), positions: pos('s10', c1, 3, d(10)) },
  ]
  return {
    theme: 'hell', customers, invoices, catalog, nextNo: 49, stack: [], route: 'start', customerId: '', invoiceId: '',
    draftCustomer: { type: 'privat', name: '', street: '', zip: '', city: '' }, custError: '',
    draft: { kind: 'arbeit', entryId: '', qty: 4, day: today(), editId: '', helpers: 1, hours: 4, newEntry: null },
    undo: null, sheet: '', tab: 'kunden', editPos: '', message: '',
  }
}

/** @returns {State} */
function load() {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const s = /** @type {State} */ (JSON.parse(raw))
      if (s && Array.isArray(s.customers) && Array.isArray(s.invoices) && typeof s.route === 'string') return s
    }
  } catch { /* Speicher nicht verfügbar: ohne Wiederherstellung weiter */ }
  return seed()
}

let state = load()
/** @type {number | undefined} */
let timer

function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)) } catch { /* ignorieren */ }
}

const cust = () => state.customers.find((c) => c.id === state.customerId) ?? state.customers[0]
const inv = () => state.invoices.find((i) => i.id === state.invoiceId)
const entry = () => state.catalog.find((e) => e.id === state.draft.entryId)

/** @param {string} route */
function go(route) {
  state.stack.push(state.route)
  state.route = route
  state.message = ''
}
function back() {
  const r = state.stack.pop()
  state.route = r ?? 'start'
}
function home() {
  state.stack = []
  state.route = 'start'
  state.sheet = ''
}

/** @param {Invoice} i */
const lastPreviousFor = (i) => state.invoices.filter((x) => x.customerId === i.customerId && x.number && x.positions.length).sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''))[0]

function undoView() {
  if (!state.undo) return null
  const elapsed = Date.now() - state.undo.at
  if (elapsed >= UNDO_MS) { state.undo = null; return null }
  return { text: state.undo.text, elapsed }
}

function armUndo() {
  clearTimeout(timer)
  if (!state.undo) return
  timer = window.setTimeout(() => { state.undo = null; render() }, Math.max(0, UNDO_MS - (Date.now() - state.undo.at)))
}

/** @returns {string} */
function screen() {
  const c = cust()
  const i = inv()
  const e = entry()
  const nr = `${new Date().getFullYear()}-${String(state.nextNo).padStart(3, '0')}`
  switch (state.route) {
    case 'newCustomer': return S.s02({ draftCustomer: state.draftCustomer, error: state.custError })
    case 'invoice': return c && i ? S.s03({ customer: c, invoice: i, hasPrevious: !!lastPreviousFor(i), undo: undoView() }) : S.s01(state)
    case 'kind': return S.s04()
    case 'entry': return S.s05({ kind: state.draft.kind, entries: state.catalog.filter((x) => x.kind === state.draft.kind), newEntry: state.draft.newEntry })
    case 'qty': return c && e ? S.s06({ customer: c, kind: state.draft.kind, entry: e, qty: state.draft.qty, day: state.draft.day, today: today(), editing: !!state.draft.editId }) : S.s01(state)
    case 'helpers': return e ? S.s08({ entry: e, qty: state.draft.qty, helpers: state.draft.helpers, hours: state.draft.hours }) : S.s01(state)
    case 'close': return S.s10()
    case 'closeNo': return S.s10b()
    case 'check': return c && i ? S.s11({ customer: c, invoice: i, number: i.number ?? nr, today: today() }) : S.s01(state)
    case 'preview': return c && i ? S.sPreview({ customer: c, invoice: i, number: i.number ?? nr, today: today() }) : S.s01(state)
    case 'done': return c && i ? S.s12({ customer: c, invoice: i, message: state.message }) : S.s01(state)
    case 'office': return S.sOffice()
    default: return S.s01(state)
  }
}

const root = /** @type {HTMLElement} */ (document.querySelector('#app'))

function render() {
  const scroller = root.querySelector('.rz-body')
  const top = scroller instanceof HTMLElement ? scroller.scrollTop : 0
  const route = root.dataset['route']
  root.dataset['rt'] = `bs-${state.theme}`
  let html = screen()
  if (state.sheet === 'stamm') html += S.s09({ tab: state.tab, customers: state.customers, catalog: state.catalog, theme: state.theme })
  if (state.sheet === 'edit') {
    const p = inv()?.positions.find((x) => x.id === state.editPos)
    if (p) html += S.sEditSheet({ position: p })
  }
  root.innerHTML = `<div class="rz-sbar"><span>${new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}</span><span class="rz-batt"></span></div><div class="rz-screen rz-live" style="flex:1;position:relative">${html}</div>`
  root.dataset['route'] = state.route
  const b = root.querySelector('.rz-live > .rz-body')
  if (b instanceof HTMLElement && route === state.route) b.scrollTop = top
  document.documentElement.dataset['rt'] = `bs-${state.theme}`
  save()
  armUndo()
}

/** Nach Klick: neu zeichnen. */
function done() { render() }

/** @type {Record<string, (el: HTMLElement) => void>} */
const actions = {
  goStart: home,
  goOffice() { state.sheet = ''; state.stack = []; state.route = 'office' },
  back,
  sheet() { state.sheet = state.sheet === 'stamm' ? '' : 'stamm' },
  sheetClose() { state.sheet = '' },
  tab(el) { state.tab = el.dataset['v'] === 'taetigkeiten' ? 'taetigkeiten' : 'kunden' },
  theme(el) { state.theme = el.dataset['v'] === 'dunkel' ? 'dunkel' : 'hell' },
  resetDemo() { state = seed(); clearTimeout(timer) },
  sheetNewCustomer() { state.sheet = ''; actions['newCustomer']?.(root) },
  newCustomer() { state.draftCustomer = { type: 'privat', name: '', street: '', zip: '', city: '' }; state.custError = ''; go('newCustomer') },
  custType(el) { state.draftCustomer.type = el.dataset['v'] ?? 'privat' },
  saveCustomer() {
    const d = state.draftCustomer
    if (!d.name.trim() || !d.street.trim() || !d.zip.trim() || !d.city.trim()) { state.custError = 'Bitte Name, Straße, PLZ und Ort ausfüllen.'; return }
    const c = /** @type {Customer} */ ({ id: newId('k'), type: d.type === 'firma' ? 'firma' : 'privat', name: d.name.trim(), street: d.street.trim(), zip: d.zip.trim(), city: d.city.trim(), last: today() })
    state.customers.push(c)
    startInvoice(c.id)
  },
  pickCustomer(el) { startInvoice(el.dataset['id'] ?? '') },
  openInvoice(el) {
    const i = state.invoices.find((x) => x.id === el.dataset['id'])
    if (!i) return
    state.customerId = i.customerId; state.invoiceId = i.id; state.stack = ['start']; state.route = 'invoice'
  },
  repeatLast() {
    const i = inv(); if (!i) return
    const prev = lastPreviousFor(i); if (!prev) return
    const g = newId('g')
    i.positions = prev.positions.filter((p) => !p.text.includes('Helfer')).map((p) => ({ ...p, id: newId('p'), group: g, day: today() }))
  },
  addPosition() { go('kind') },
  pickKind(el) { state.draft.kind = /** @type {Kind} */ (el.dataset['v'] ?? 'arbeit'); state.draft.newEntry = null; go('entry') },
  pickEntry(el) {
    state.draft.entryId = el.dataset['id'] ?? ''
    state.draft.qty = state.draft.kind === 'arbeit' ? 4 : 1
    state.draft.day = today(); state.draft.editId = ''
    go('qty')
  },
  newEntry() { state.draft.newEntry = { text: '', price: '', unit: state.draft.kind === 'arbeit' ? 'Std.' : 'Stk.' } },
  saveEntry() {
    const n = state.draft.newEntry; if (!n) return
    const cents = Math.round(parseFloat(n.price.replace(',', '.')) * 100)
    if (!n.text.trim() || !Number.isFinite(cents) || cents <= 0) { state.message = 'Bitte Bezeichnung und Preis angeben.'; return }
    const e = /** @type {CatalogEntry} */ ({ id: newId('c'), kind: state.draft.kind, text: n.text.trim(), unit: n.unit.trim() || 'Stk.', cents })
    state.catalog.push(e)
    state.draft.newEntry = null
    actions['pickEntry']?.(Object.assign(document.createElement('i'), { dataset: { id: e.id } }))
  },
  dec() { state.draft.qty = stepQty(state.draft.qty, -0.5) },
  inc() { state.draft.qty = stepQty(state.draft.qty, 0.5) },
  quick(el) { state.draft.qty = Number(el.dataset['v']) },
  day(el) {
    if (el.dataset['i'] === '2') { if (state.draft.day === today() || state.draft.day === shiftDay(today(), -1)) state.draft.day = shiftDay(today(), -2) }
    else state.draft.day = el.dataset['v'] ?? today()
  },
  helpers() { state.draft.helpers = 1; state.draft.hours = state.draft.qty; go('helpers') },
  helperCount(el) { state.draft.helpers = Number(el.dataset['v']) },
  hdec() { state.draft.hours = stepQty(state.draft.hours, -0.5) },
  hinc() { state.draft.hours = stepQty(state.draft.hours, 0.5) },
  save() { commit(false) },
  saveWithHelpers() { commit(true) },
  undo() {
    const i = inv(); if (!i || !state.undo) return
    i.positions = withoutGroup(i.positions, state.undo.group)
    state.undo = null
  },
  editPosition(el) { state.editPos = el.dataset['id'] ?? ''; state.sheet = 'edit' },
  deletePosition() {
    const i = inv(); if (!i) return
    i.positions = i.positions.filter((p) => p.id !== state.editPos)
    state.sheet = ''
  },
  changePosition() {
    const i = inv(); const p = i?.positions.find((x) => x.id === state.editPos); if (!p) return
    const e = state.catalog.find((x) => x.text === p.text && x.kind === p.kind)
    if (!e) { state.sheet = ''; return }
    Object.assign(state.draft, { kind: p.kind, entryId: e.id, qty: p.qty, day: p.day, editId: p.id })
    state.sheet = ''
    go('qty')
  },
  dayDone() { go('close') },
  closeNo() { state.stack = []; state.route = 'closeNo' },
  closeYes() { go('check') },
  preview() { go('preview') },
  create() {
    const i = inv(); const c = cust(); if (!i || !c) return
    i.number = `${new Date().getFullYear()}-${String(state.nextNo).padStart(3, '0')}`
    i.date = today()
    state.nextNo += 1
    c.last = today()
    state.stack = []; state.route = 'done'; state.message = ''
  },
  share() {
    const i = inv(); const c = cust(); if (!i || !c) return
    const t = totals(i.positions)
    const text = `Rechnung ${i.number} · ${c.name} · ${(t.gross / 100).toLocaleString('de-DE', { minimumFractionDigits: 2 })} €`
    if (typeof navigator.share === 'function') navigator.share({ title: `Rechnung ${i.number}`, text }).catch(() => {})
    state.message = 'Im Prototyp gibt es noch kein PDF. Das Teilen-Menü bekommt dann die Datei.'
  },
  backup() { state.message = 'Sicherung folgt mit Bildschirm 18.' },
}

/** @param {string} customerId */
function startInvoice(customerId) {
  state.customerId = customerId
  let i = state.invoices.find((x) => x.customerId === customerId && !x.number)
  if (!i) { i = { id: newId('i'), customerId, title: '', positions: [] }; state.invoices.push(i) }
  state.invoiceId = i.id
  state.stack = ['start']
  state.route = 'invoice'
}

/** @param {boolean} withHelpers */
function commit(withHelpers) {
  const i = inv(); const e = entry(); if (!i || !e) return
  const d = state.draft
  if (d.editId) {
    const p = i.positions.find((x) => x.id === d.editId)
    if (p) { p.qty = d.qty; p.day = d.day }
    state.undo = null
  } else {
    const ps = buildPositions({ entry: e, qty: d.qty, day: d.day, ...(withHelpers ? { helpers: { count: d.helpers, hoursEach: d.hours } } : {}) })
    i.positions.push(...ps)
    state.undo = { group: ps[0]?.group ?? '', text: `Gespeichert: ${e.text}, ${fmtNum(d.qty)} ${e.unit}${withHelpers ? ' + Helfer' : ''}`, at: Date.now() }
  }
  state.stack = ['start']
  state.route = 'invoice'
}

root.addEventListener('click', (ev) => {
  const el = ev.target instanceof Element ? ev.target.closest('[data-act]') : null
  if (!(el instanceof HTMLElement) || el.hasAttribute('disabled')) return
  const fn = actions[el.dataset['act'] ?? '']
  if (!fn) return
  fn(el)
  done()
})

root.addEventListener('input', (ev) => {
  const el = ev.target
  if (!(el instanceof HTMLInputElement)) return
  const key = el.dataset['bind'] ?? ''
  const [ns, field = ''] = key.split('.')
  if (ns === 'cust') /** @type {Record<string, string>} */ (state.draftCustomer)[field] = el.value
  else if (ns === 'new' && state.draft.newEntry) /** @type {Record<string, string>} */ (state.draft.newEntry)[field] = el.value
  else if (ns === 'inv') { const i = inv(); if (i) i.title = el.value }
  else if (key === 'day' && el.value) state.draft.day = el.value
  else if (ns === 'cat') {
    const e = state.catalog.find((x) => x.id === field)
    const c = Math.round(parseFloat(el.value.replace(',', '.')) * 100)
    if (e && Number.isFinite(c) && c > 0) e.cents = c
  } else if (key === 'search') {
    const term = el.value.trim().toLowerCase()
    for (const t of root.querySelectorAll('[data-list="customers"] > [data-name]')) if (t instanceof HTMLElement) t.hidden = !(t.dataset['name'] ?? '').includes(term)
    return
  }
  if (key === 'day') render()
  else save()
})

render()
