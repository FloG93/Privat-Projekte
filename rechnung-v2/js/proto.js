/**
 * Klickbarer Prototyp der Baustellen-Strecke 01–12. Daten kommen aus der
 * gemeinsamen Ablage (db.js) – dieselben wie im Büro. Nur der Bedienzustand
 * (Schritt, Entwurf, Rückgängig) liegt in localStorage „rechnung-v2.ui“, damit
 * Neuladen den Schritt wiederherstellt.
 * Zustand → Bildschirm (proto-screens.js); Ereignisse über data-act.
 */
import { buildPositions, isoDay, shiftDay, totalsFor, UNDO_MS, fmtNum } from './flow.js'
import { stepQty } from './qty.js'
import { emptyCustomer, helperRate, lastIssuedFor, newId, newOpenInvoice, nextInvoiceNumber, repeatPositions, validateIssue, defaultsForKind } from '../../rechnung/js/model.js'
import { openApp, resetDemo } from './db.js'
import { issueAndArchive, archivedPdf, previewPdf } from './issue-v2.js'
import { openPdfPreview } from '../../rechnung/js/ui/pdf-preview.js'
import { getTheme, setTheme } from './theme.js'
import * as S from './proto-screens.js'

const KEY = 'rechnung-v2.ui'
const today = () => isoDay(new Date())

/** @typedef {import('../../rechnung/js/model.js').Customer} Customer */
/** @typedef {import('../../rechnung/js/model.js').Invoice} Invoice */
/** @typedef {import('../../rechnung/js/model.js').Position} Position */
/** @typedef {import('../../rechnung/js/model.js').CatalogEntry} CatalogEntry */
/** @typedef {import('../../rechnung/js/model.js').PositionKind} Kind */

/**
 * Bedienzustand (kein Fachdatum).
 * @typedef {object} UiState
 * @property {string[]} stack
 * @property {string} route
 * @property {string} customerId
 * @property {string} invoiceId
 * @property {{ type: string, name: string, street: string, zip: string, city: string }} draftCustomer
 * @property {string} custError
 * @property {{ kind: Kind, entryId: string, qty: number, day: string, editId: string, helpers: 1 | 2 | 3, hours: number, newEntry: { text: string, price: string, unit: string } | null }} draft
 * @property {{ invoiceId: string, before: Position[], text: string, at: number } | null} undo
 * @property {'' | 'stamm' | 'edit'} sheet
 * @property {'kunden'|'taetigkeiten'} tab
 * @property {string} editPos
 * @property {string} message
 * @property {string} createError
 */

/** @returns {UiState} */
function freshUi() {
  return {
    stack: [], route: 'start', customerId: '', invoiceId: '',
    draftCustomer: { type: 'privat', name: '', street: '', zip: '', city: '' }, custError: '',
    draft: { kind: 'work', entryId: '', qty: 4, day: today(), editId: '', helpers: 1, hours: 4, newEntry: null },
    undo: null, sheet: '', tab: 'kunden', editPos: '', message: '', createError: '',
  }
}

/** @returns {UiState} */
function loadUi() {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const s = /** @type {UiState} */ (JSON.parse(raw))
      if (s && typeof s.route === 'string' && s.draft) return { ...freshUi(), ...s, sheet: '' }
    }
  } catch { /* ohne Wiederherstellung */ }
  return freshUi()
}

let ui = loadUi()
/** @type {import('../../rechnung/js/ui/app-state.js').AppState} */
let app
/** @type {number | undefined} */
let timer
/** @type {Map<string, number>} */
const catTimers = new Map()

const D = () => app.data
const cust = () => D().customers.find((c) => c.id === ui.customerId)
const inv = () => D().invoices.find((i) => i.id === ui.invoiceId)
const entry = () => D().catalog.find((e) => e.id === ui.draft.entryId)

function saveUi() { try { localStorage.setItem(KEY, JSON.stringify(ui)) } catch { /* ignorieren */ } }

/** @param {string} route */
function go(route) { ui.stack.push(ui.route); ui.route = route; ui.message = ''; ui.createError = '' }
function back() { ui.route = ui.stack.pop() ?? 'start' }
function home() { ui.stack = []; ui.route = 'start'; ui.sheet = ''; ui.createError = '' }

/** Zuletzt genutzt je Kunde (letzter Leistungs- oder Rechnungstag). */
function lastUsed() {
  /** @type {Record<string, string>} */
  const m = {}
  for (const i of D().invoices) {
    const day = [i.date ?? '', ...i.positions.map((p) => p.date)].sort().pop() ?? ''
    if (day > (m[i.customerId] ?? '')) m[i.customerId] = day
  }
  return m
}

const sumsFor = (/** @type {Invoice} */ i) => totalsFor(D().company, i.positions, today())

function undoView() {
  if (!ui.undo) return null
  const elapsed = Date.now() - ui.undo.at
  if (elapsed >= UNDO_MS) { ui.undo = null; return null }
  return { text: ui.undo.text, elapsed }
}

function armUndo() {
  clearTimeout(timer)
  if (!ui.undo) return
  timer = window.setTimeout(() => { ui.undo = null; render() }, Math.max(0, UNDO_MS - (Date.now() - ui.undo.at)))
}

/** @returns {string} */
function screen() {
  const c = cust()
  const i = inv()
  const e = entry()
  const nr = i?.number ?? nextInvoiceNumber(D().invoices, today(), D().company.startNumber)
  switch (ui.route) {
    case 'newCustomer': return S.s02({ draftCustomer: ui.draftCustomer, error: ui.custError })
    case 'invoice': return c && i ? S.s03({ customer: c, invoice: i, hasPrevious: !!lastIssuedFor(i.customerId, D().invoices), sums: sumsFor(i), undo: undoView() }) : S.s01({ ...D(), last: lastUsed() })
    case 'kind': return S.s04()
    case 'entry': return S.s05({ kind: ui.draft.kind, entries: D().catalog.filter((x) => x.kind === ui.draft.kind), newEntry: ui.draft.newEntry })
    case 'qty': return c && e ? S.s06({ customer: c, kind: ui.draft.kind, entry: e, qty: ui.draft.qty, day: ui.draft.day, today: today(), editing: !!ui.draft.editId }) : S.s01({ ...D(), last: lastUsed() })
    case 'helpers': return e ? S.s08({ entry: e, qty: ui.draft.qty, helpers: ui.draft.helpers, hours: ui.draft.hours, rateCents: helperRate(e, D().company) }) : S.s01({ ...D(), last: lastUsed() })
    case 'close': return S.s10()
    case 'closeNo': return S.s10b()
    case 'check':
    case 'preview': {
      if (!c || !i) return S.s01({ ...D(), last: lastUsed() })
      const sums = sumsFor(i)
      if (ui.route === 'preview') return S.sPreview({ customer: c, invoice: i, number: nr, sums })
      const problems = i.status === 'open' ? validateIssue(i, { company: D().company, customer: c, invoices: D().invoices, issueDate: today() }) : []
      return S.s11({ customer: c, invoice: i, number: nr, today: today(), sums, problems: [...problems, ...(ui.createError ? [ui.createError] : [])], paymentDays: c.paymentDays ?? D().company.paymentDays })
    }
    case 'done': return c && i ? S.s12({ customer: c, invoice: i, sums: sumsFor(i), message: ui.message }) : S.s01({ ...D(), last: lastUsed() })
    case 'office': return S.sOffice()
    default: return S.s01({ ...D(), last: lastUsed() })
  }
}

const root = /** @type {HTMLElement} */ (document.querySelector('#app'))

function render() {
  const scroller = root.querySelector('.rz-body')
  const top = scroller instanceof HTMLElement ? scroller.scrollTop : 0
  const route = root.dataset['route']
  const theme = getTheme()
  root.dataset['rt'] = `bs-${theme}`
  let html = screen()
  if (ui.sheet === 'stamm') html += S.s09({ tab: ui.tab, customers: D().customers, catalog: D().catalog, theme })
  if (ui.sheet === 'edit') {
    const p = inv()?.positions.find((x) => x.id === ui.editPos)
    if (p) html += S.sEditSheet({ position: p })
  }
  root.innerHTML = `<div class="rz-sbar"><span>${new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}</span><span class="rz-batt"></span></div><div class="rz-screen rz-live" style="flex:1;position:relative">${html}</div>`
  root.dataset['route'] = ui.route
  const b = root.querySelector('.rz-live > .rz-body')
  if (b instanceof HTMLElement && route === ui.route) b.scrollTop = top
  document.documentElement.dataset['rt'] = `bs-${theme}`
  saveUi()
  armUndo()
}

/** Offene Rechnung schreiben (offene sind änderbar). @param {Invoice} i @param {Position[]} positions */
const putPositions = (i, positions) => app.save([{ store: 'invoices', op: 'put', record: { ...i, positions } }], { redraw: false })

/** @param {string} customerId */
async function startInvoice(customerId) {
  ui.customerId = customerId
  let i = D().invoices.find((x) => x.customerId === customerId && x.status === 'open')
  if (!i) { i = newOpenInvoice(customerId); await app.save([{ store: 'invoices', op: 'put', record: i }], { redraw: false }) }
  ui.invoiceId = i.id
  ui.stack = ['start']
  ui.route = 'invoice'
}

/** @param {boolean} withHelpers */
async function commit(withHelpers) {
  const i = inv(); const e = entry(); if (!i || !e) return
  const d = ui.draft
  const before = i.positions
  if (d.editId) {
    await putPositions(i, i.positions.map((p) => (p.id === d.editId ? { ...p, quantity: d.qty, date: d.day } : p)))
    ui.undo = null
  } else {
    const ps = buildPositions({ entry: e, qty: d.qty, day: d.day, company: D().company, helpers: withHelpers ? { count: d.helpers, hoursEach: d.hours } : undefined })
    await putPositions(i, [...i.positions, ...ps])
    ui.undo = { invoiceId: i.id, before, text: `Gespeichert: ${e.text}, ${fmtNum(d.qty)} ${e.unit}${withHelpers ? ' + Helfer' : ''}`, at: Date.now() }
  }
  ui.stack = ['start']
  ui.route = 'invoice'
}

/** @type {Record<string, (el: HTMLElement) => void | Promise<void>>} */
const actions = {
  goStart: home,
  goOffice() { ui.sheet = ''; ui.stack = []; ui.route = 'office' },
  back,
  sheet() { ui.sheet = ui.sheet === 'stamm' ? '' : 'stamm' },
  sheetClose() { ui.sheet = '' },
  tab(el) { ui.tab = el.dataset['v'] === 'taetigkeiten' ? 'taetigkeiten' : 'kunden' },
  theme(el) { setTheme(el.dataset['v'] === 'dunkel' ? 'dunkel' : 'hell') },
  async resetDemo() { clearTimeout(timer); ui = freshUi(); await resetDemo(app) },
  sheetNewCustomer() { ui.sheet = ''; actions['newCustomer']?.(root) },
  newCustomer() { ui.draftCustomer = { type: 'privat', name: '', street: '', zip: '', city: '' }; ui.custError = ''; go('newCustomer') },
  custType(el) { ui.draftCustomer.type = el.dataset['v'] ?? 'privat' },
  async saveCustomer() {
    const dc = ui.draftCustomer
    if (!dc.name.trim() || !dc.street.trim() || !dc.zip.trim() || !dc.city.trim()) { ui.custError = 'Bitte Name, Straße, PLZ und Ort ausfüllen.'; return }
    const c = { ...emptyCustomer(), kind: /** @type {'business' | 'private'} */ (dc.type === 'firma' ? 'business' : 'private'), name: dc.name.trim(), street: dc.street.trim(), zip: dc.zip.trim(), city: dc.city.trim() }
    await app.save([{ store: 'customers', op: 'put', record: c }], { redraw: false })
    await startInvoice(c.id)
  },
  async pickCustomer(el) { await startInvoice(el.dataset['id'] ?? '') },
  openInvoice(el) {
    const i = D().invoices.find((x) => x.id === el.dataset['id']); if (!i) return
    ui.customerId = i.customerId; ui.invoiceId = i.id; ui.stack = ['start']; ui.route = 'invoice'
  },
  async repeatLast() {
    const i = inv(); if (!i) return
    const prev = lastIssuedFor(i.customerId, D().invoices); if (!prev) return
    await putPositions(i, repeatPositions(prev, D().catalog, today()))
  },
  addPosition() { go('kind') },
  pickKind(el) { ui.draft.kind = /** @type {Kind} */ (el.dataset['v'] ?? 'work'); ui.draft.newEntry = null; go('entry') },
  pickEntry(el) {
    ui.draft.entryId = el.dataset['id'] ?? ''
    ui.draft.qty = ui.draft.kind === 'work' ? 4 : 1
    ui.draft.day = today(); ui.draft.editId = ''
    go('qty')
  },
  newEntry() { ui.draft.newEntry = { text: '', price: '', unit: defaultsForKind(ui.draft.kind).unit } },
  async saveEntry() {
    const n = ui.draft.newEntry; if (!n) return
    const cents = Math.round(parseFloat(n.price.replace(',', '.')) * 100)
    if (!n.text.trim() || !Number.isFinite(cents) || cents <= 0) { ui.message = 'Bitte Bezeichnung und Preis angeben.'; return }
    const e = /** @type {CatalogEntry} */ ({ id: newId(), kind: ui.draft.kind, text: n.text.trim(), unit: n.unit.trim() || defaultsForKind(ui.draft.kind).unit, unitCents: cents, vatRate: 19, labor: defaultsForKind(ui.draft.kind).labor, helperRateCents: null })
    await app.save([{ store: 'catalog', op: 'put', record: e }], { redraw: false })
    ui.draft.newEntry = null
    await actions['pickEntry']?.(Object.assign(document.createElement('i'), { dataset: { id: e.id } }))
  },
  dec() { ui.draft.qty = stepQty(ui.draft.qty, -0.5) },
  inc() { ui.draft.qty = stepQty(ui.draft.qty, 0.5) },
  quick(el) { ui.draft.qty = Number(el.dataset['v']) },
  day(el) {
    if (el.dataset['i'] === '2') { if (ui.draft.day === today() || ui.draft.day === shiftDay(today(), -1)) ui.draft.day = shiftDay(today(), -2) }
    else ui.draft.day = el.dataset['v'] ?? today()
  },
  helpers() { ui.draft.helpers = 1; ui.draft.hours = ui.draft.qty; go('helpers') },
  helperCount(el) { ui.draft.helpers = /** @type {1|2|3} */ (Number(el.dataset['v'])) },
  hdec() { ui.draft.hours = stepQty(ui.draft.hours, -0.5) },
  hinc() { ui.draft.hours = stepQty(ui.draft.hours, 0.5) },
  async save() { await commit(false) },
  async saveWithHelpers() { await commit(true) },
  async undo() {
    const u = ui.undo; if (!u) return
    const i = D().invoices.find((x) => x.id === u.invoiceId)
    if (i && i.status === 'open') await putPositions(i, u.before)
    ui.undo = null
  },
  editPosition(el) { ui.editPos = el.dataset['id'] ?? ''; ui.sheet = 'edit' },
  async deletePosition() {
    const i = inv(); if (!i) return
    await putPositions(i, i.positions.filter((p) => p.id !== ui.editPos && p.pairedWith !== ui.editPos))
    ui.sheet = ''
  },
  changePosition() {
    const i = inv(); const p = i?.positions.find((x) => x.id === ui.editPos); if (!p) return
    const e = D().catalog.find((x) => x.id === p.catalogId) ?? D().catalog.find((x) => x.text === p.text && x.kind === p.kind)
    if (!e) { ui.sheet = ''; return }
    Object.assign(ui.draft, { kind: p.kind, entryId: e.id, qty: p.quantity, day: p.date, editId: p.id })
    ui.sheet = ''
    go('qty')
  },
  dayDone() { go('close') },
  closeNo() { ui.stack = []; ui.route = 'closeNo' },
  closeYes() { go('check') },
  async preview() {
    const i = inv(); if (!i) return
    await openPdfPreview({
      bytes: async () => (await previewPdf(app, i.id, today())).bytes,
      fileName: `Rechnung-${i.id}.pdf`,
      title: 'Vorschau',
      hint: 'So sieht die Rechnung als PDF aus. Sie ist noch nicht erstellt.',
      confirm: { label: 'Passt – Rechnung erstellen', run: async () => { await actions['create']?.(root); render() } },
    })
  },
  async create() {
    const i = inv(); if (!i) return
    try {
      await issueAndArchive(app, i.id, today())
      ui.stack = []; ui.route = 'done'; ui.message = ''
    } catch (e) { ui.createError = e instanceof Error ? e.message : 'Erstellen ging nicht.' }
  },
  async share() {
    const i = inv(); if (!i) return
    try {
      const { blob, name } = await archivedPdf(app, i)
      const file = new File([blob], name, { type: 'application/pdf' })
      if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) await navigator.share({ files: [file], title: name }).catch(() => {})
      else {
        const url = URL.createObjectURL(blob)
        window.open(url, '_blank')
        setTimeout(() => URL.revokeObjectURL(url), 60_000)
      }
      ui.message = 'PDF bereit zum Teilen.'
    } catch (e) { ui.message = e instanceof Error ? e.message : 'PDF ging nicht.' }
  },
}

root.addEventListener('click', async (ev) => {
  const el = ev.target instanceof Element ? ev.target.closest('[data-act]') : null
  if (!(el instanceof HTMLElement) || el.hasAttribute('disabled')) return
  const fn = actions[el.dataset['act'] ?? '']
  if (!fn) return
  try { await fn(el) } catch (e) { ui.message = e instanceof Error ? e.message : 'Das ging nicht.' }
  render()
})

root.addEventListener('input', (ev) => {
  const el = ev.target
  if (!(el instanceof HTMLInputElement)) return
  const key = el.dataset['bind'] ?? ''
  const [ns = '', field = ''] = key.split('.')
  if (ns === 'cust') /** @type {Record<string, string>} */ (ui.draftCustomer)[field] = el.value
  else if (ns === 'new' && ui.draft.newEntry) /** @type {Record<string, string>} */ (ui.draft.newEntry)[field] = el.value
  else if (ns === 'inv') {
    const i = inv(); if (!i) return
    i.title = el.value
    clearTimeout(catTimers.get('inv'))
    catTimers.set('inv', window.setTimeout(() => void app.save([{ store: 'invoices', op: 'put', record: i }], { redraw: false }), 500))
  } else if (key === 'day' && el.value) { ui.draft.day = el.value; render() }
  else if (ns === 'cat') {
    const e = D().catalog.find((x) => x.id === field)
    const c = Math.round(parseFloat(el.value.replace(',', '.')) * 100)
    if (!e || !Number.isFinite(c) || c <= 0) return
    e.unitCents = c
    clearTimeout(catTimers.get(field))
    catTimers.set(field, window.setTimeout(() => void app.save([{ store: 'catalog', op: 'put', record: e }], { redraw: false }), 500))
  } else if (key === 'search') {
    const term = el.value.trim().toLowerCase()
    for (const t of root.querySelectorAll('[data-list="customers"] > [data-name]')) if (t instanceof HTMLElement) t.hidden = !(t.dataset['name'] ?? '').includes(term)
    return
  }
  saveUi()
})

const opened = await openApp({ redraw: () => render() })
app = opened.app
render()
