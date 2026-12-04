/**
 * Position erfassen in Schritten: Art → Eintrag (oder neu) → Menge und Datum
 * → bei Arbeit „Hat jemand geholfen?“ → (Helfer) → Speichern. Jeder Schritt
 * hat eine eigene Adresse; die Auswahl liegt im Positions-Entwurf.
 */

import { lineCents } from '../../calc.js'
import { addDays, formatHours, formatMoney, moneyInput, parseMoney, todayISO } from '../../format.js'
import { defaultsForKind, helperPosition, helperRate, newId, positionFromEntry, quantityStep, quickQuantities } from '../../model.js'
import { taxModeAt } from '../../taxmode.js'
import { el, haptic, once } from '../dom.js'
import { routeHash } from '../router.js'
import { bar, grossOf } from './common.js'
import { KIND_LABELS, UNITS } from './master-sheet.js'
import { clearPositionDraft, loadPositionDraft, savePositionDraft } from './position-draft.js'

/** @typedef {import('../app-state.js').AppState} AppState */
/** @typedef {import('../router.js').Route} Route */
/** @typedef {import('../../model.js').PositionKind} PositionKind */
/** @typedef {import('../../model.js').CatalogEntry} CatalogEntry */
/** @typedef {import('./position-draft.js').PositionDraft} PositionDraft */

const KINDS = /** @type {const} */ ([
  ['work', '⏱', 'Stunden'],
  ['material', '▦', 'Menge × Preis'],
  ['travel', '➜', 'Pauschale oder km'],
  ['disposal', '♲', 'm³ oder Pauschale'],
])

/**
 * @param {string} id
 * @param {string} screen
 * @param {Record<string, string>} [extra]
 */
const hash = (id, screen, extra = {}) => routeHash({ area: 'baustelle', screen, params: { id, ...extra } })

/**
 * @param {AppState} app
 * @param {string} id
 */
function openInvoice(app, id) {
  return app.data.invoices.find((i) => i.id === id && i.status === 'open') ?? null
}

/**
 * Fehlt die Rechnung, gibt es nichts zu erfassen.
 * @param {AppState} app
 */
function missing(app) {
  return el('section', { class: 'view' }, bar(app, 'Position', routeHash({ area: 'baustelle', screen: 'start', params: {} })), el('p', {}, 'Diese offene Rechnung gibt es nicht mehr.'))
}

/** @param {AppState} app @param {Route} route */
export function renderKind(app, route) {
  const id = route.params['id'] ?? ''
  const invoice = openInvoice(app, id)
  if (!invoice) return missing(app)
  const customer = app.data.customers.find((c) => c.id === invoice.customerId)
  return el(
    'section',
    { class: 'view' },
    bar(app, customer?.name ?? 'Position', hash(id, 'rechnung')),
    el('p', { class: 'b-q' }, 'Was möchtest du erfassen?'),
    el('div', { class: 'b-tiles two' }, ...KINDS.map(([kind, icon, hint]) =>
      el('a', { class: 'b-tile', href: hash(id, 'auswahl', { kind }), style: 'text-decoration:none;min-height:calc(var(--tile) + 1rem)' },
        el('span', { class: 'ico', 'aria-hidden': 'true' }, icon), el('b', {}, KIND_LABELS[kind]), el('span', {}, hint)))),
  )
}

/** @param {AppState} app @param {Route} route */
export function renderPick(app, route) {
  const id = route.params['id'] ?? ''
  const kind = /** @type {PositionKind} */ (route.params['kind'])
  if (!openInvoice(app, id) || !Object.hasOwn(KIND_LABELS, kind)) return missing(app)
  const mode = taxModeAt(app.data.company.taxPeriods, todayISO())
  const entries = app.data.catalog.filter((e) => e.kind === kind).sort((a, b) => a.text.localeCompare(b.text, 'de'))
  return el(
    'section',
    { class: 'view' },
    bar(app, KIND_LABELS[kind], hash(id, 'art')),
    el('p', { class: 'b-q' }, kind === 'work' ? 'Welche Tätigkeit?' : kind === 'material' ? 'Welches Material?' : 'Was genau?'),
    el(
      'div',
      { class: 'b-tiles' },
      ...entries.map((entry) =>
        el('button', {
          class: 'b-tile',
          type: 'button',
          onclick: () => {
            savePositionDraft({ invoiceId: id, entry, newEntry: false, quantity: 1, date: todayISO(), helperCount: 1, helperHours: 1 })
            location.hash = hash(id, 'menge')
          },
        },
        el('b', {}, entry.text),
        el('span', {}, `${formatMoney(entry.unitCents)} netto je ${entry.unit}${mode === 'regular' ? ` · ${formatMoney(grossOf(entry.unitCents, entry.vatRate, mode))} brutto` : ''}`)),
      ),
      el('a', { class: 'b-tile add', href: hash(id, 'neu', { kind }), style: 'text-decoration:none' },
        el('b', {}, kind === 'material' ? '+ Anderes Material' : '+ Neuer Eintrag'), el('span', {}, 'wird in den Stammdaten gemerkt')),
    ),
  )
}

/** @param {AppState} app @param {Route} route */
export function renderFree(app, route) {
  const id = route.params['id'] ?? ''
  const kind = /** @type {PositionKind} */ (route.params['kind'])
  if (!openInvoice(app, id) || !Object.hasOwn(KIND_LABELS, kind)) return missing(app)
  const defaults = defaultsForKind(kind)
  let unit = defaults.unit
  const text = el('input', { type: 'text', autocomplete: 'off' })
  const price = el('input', { type: 'text', inputmode: 'decimal', placeholder: 'z. B. 5,90', autocomplete: 'off' })
  const remember = el('input', { type: 'checkbox', checked: true, style: 'width:1.6em;height:1.6em' })
  const units = el('div', { class: 'b-chips', role: 'group', 'aria-label': 'Einheit' })
  const drawUnits = () => units.replaceChildren(...UNITS.map((u) => el('button', { type: 'button', 'aria-pressed': String(u === unit), onclick: () => { unit = u; drawUnits() } }, u)))
  drawUnits()
  const error = el('p', { class: 'card error', role: 'alert', hidden: true })
  return el(
    'section',
    { class: 'view' },
    bar(app, KIND_LABELS[kind], hash(id, 'auswahl', { kind })),
    el('p', { class: 'b-q' }, kind === 'material' ? 'Was hast du verbaut?' : 'Was hast du gemacht?'),
    el('label', { class: 'field' }, el('span', { class: 'field-label' }, 'Bezeichnung'), text),
    el('label', { class: 'field' }, el('span', { class: 'field-label' }, 'Preis netto je Einheit (€)'), price),
    el('span', { class: 'b-label' }, 'Einheit'),
    units,
    el('label', { class: 'field', style: 'display:flex;align-items:center;gap:0.6rem' }, remember, 'In Stammdaten merken'),
    error,
    el('button', {
      class: 'b-btn primary huge',
      type: 'button',
      onclick: () => {
        const cents = parseMoney(price.value)
        if (text.value.trim() === '' || cents === null) {
          error.textContent = 'Bitte Bezeichnung und Preis eintragen.'
          error.hidden = false
          return
        }
        /** @type {CatalogEntry} */
        const entry = { id: newId(), kind, text: text.value.trim(), unit, unitCents: cents, vatRate: 19, labor: defaults.labor, helperRateCents: null }
        savePositionDraft({ invoiceId: id, entry, newEntry: remember.checked, quantity: 1, date: todayISO(), helperCount: 1, helperHours: 1 })
        location.hash = hash(id, 'menge')
      },
    }, 'Weiter zur Menge'),
  )
}

/**
 * Speichert die Position (und bei Helfern die Helferzeile) in einem Schritt,
 * mit „Rückgängig“.
 * @param {AppState} app
 * @param {PositionDraft} draft
 * @param {boolean} withHelper
 */
async function savePositions(app, draft, withHelper) {
  // Doppeltipp: Nach dem Speichern zeichnet die App den Schritt kurz neu, bevor
  // sie zur Rechnung wechselt – ein zweiter Tipp darf die Position nicht
  // ein zweites Mal anhängen. Der Entwurf ist nach dem Speichern gelöscht.
  if (positionSaving || !loadPositionDraft(draft.invoiceId)) return
  const invoice = openInvoice(app, draft.invoiceId)
  if (!invoice) return
  positionSaving = true
  try {
    await savePositionsNow(app, draft, withHelper, invoice)
  } finally {
    positionSaving = false
  }
}

/** Läuft gerade ein Speichern einer Position? */
let positionSaving = false

/**
 * @param {AppState} app
 * @param {PositionDraft} draft
 * @param {boolean} withHelper
 * @param {import('../../model.js').Invoice} invoice
 */
async function savePositionsNow(app, draft, withHelper, invoice) {
  const own = positionFromEntry(draft.entry, draft.quantity, draft.date)
  const catalogEntry = app.data.catalog.find((e) => e.id === draft.entry.id) ?? null
  const added = withHelper ? [own, helperPosition(own, draft.helperCount, draft.helperHours, helperRate(catalogEntry, app.data.company))] : [own]
  /** @type {import('../../repo.js').Change[]} */
  const changes = [{ store: 'invoices', op: 'put', record: { ...invoice, positions: [...invoice.positions, ...added] } }]
  if (draft.newEntry) changes.push({ store: 'catalog', op: 'put', record: draft.entry })
  await app.save(changes, { redraw: false })
  haptic(app)
  clearPositionDraft()
  location.hash = hash(draft.invoiceId, 'rechnung')
  app.notify(`Gespeichert: ${draft.entry.text}, ${formatHours(draft.quantity)} ${draft.entry.unit}${withHelper ? ' + Helfer' : ''}`, async () => {
    const current = openInvoice(app, draft.invoiceId)
    if (current) await app.save([{ store: 'invoices', op: 'put', record: { ...current, positions: current.positions.filter((p) => !added.some((a) => a.id === p.id)) } }])
  })
}

/**
 * Stepper mit − / + und Anzeige.
 * @param {string} text
 * @param {() => void} less
 * @param {() => void} more
 */
function stepper(text, less, more) {
  return el('div', { class: 'b-stepper' },
    el('button', { type: 'button', 'aria-label': 'weniger', onclick: less }, '−'),
    el('output', { 'aria-live': 'polite' }, text),
    el('button', { type: 'button', 'aria-label': 'mehr', onclick: more }, '+'))
}

/** @param {AppState} app @param {Route} route */
export function renderAmount(app, route) {
  const id = route.params['id'] ?? ''
  const draft = loadPositionDraft(id)
  if (!openInvoice(app, id) || !draft) {
    location.replace(hash(id, 'art'))
    return el('section', { class: 'view' })
  }
  const root = el('section', { class: 'view' })
  const today = todayISO()
  const step = quantityStep(draft.entry.unit)
  const draw = () => {
    savePositionDraft(draft)
    const mode = taxModeAt(app.data.company.taxPeriods, draft.date)
    const net = lineCents(draft.quantity, draft.entry.unitCents)
    /** @param {number} n */
    const set = (n) => {
      draft.quantity = Math.max(0, Math.round(n * 100) / 100)
      draw()
    }
    const other = draft.date !== today && draft.date !== addDays(today, -1)
    const dateInput = el('input', { type: 'date', value: draft.date, max: today, 'aria-label': 'Datum' })
    dateInput.addEventListener('change', () => {
      if (dateInput.value) {
        draft.date = dateInput.value
        draw()
      }
    })
    const work = draft.entry.kind === 'work'
    root.replaceChildren(
      bar(app, draft.entry.text, hash(id, 'auswahl', { kind: draft.entry.kind })),
      el('p', { class: 'b-q' }, draft.entry.unit === 'Std.' ? 'Wie lange?' : draft.entry.unit === 'psch.' ? 'Wie oft?' : 'Wie viel?'),
      stepper(`${formatHours(draft.quantity)} ${draft.entry.unit}`, () => set(draft.quantity - step), () => set(draft.quantity + step)),
      el('div', { class: 'b-chips', role: 'group', 'aria-label': 'Schnellwahl' },
        ...quickQuantities(draft.entry.unit).map((q) => el('button', { type: 'button', 'aria-pressed': String(draft.quantity === q), onclick: () => set(q) }, formatHours(q)))),
      el('span', { class: 'b-label' }, 'Wann?'),
      el('div', { class: 'b-chips', role: 'group', 'aria-label': 'Datum' },
        el('button', { type: 'button', 'aria-pressed': String(draft.date === today), onclick: () => { draft.date = today; draw() } }, 'Heute'),
        el('button', { type: 'button', 'aria-pressed': String(draft.date === addDays(today, -1)), onclick: () => { draft.date = addDays(today, -1); draw() } }, 'Gestern'),
        el('button', { type: 'button', 'aria-pressed': String(other), onclick: () => { draft.date = addDays(today, -2); draw() } }, 'Anderes …')),
      ...(other ? [dateInput] : []),
      el('div', { class: 'b-card' }, el('div', { class: 'b-sum' },
        el('span', {}, `${formatHours(draft.quantity)} ${draft.entry.unit} × ${formatMoney(draft.entry.unitCents)}`), el('span', { class: 'num' }, `${formatMoney(net)} netto`),
        ...(mode === 'regular' ? [el('span', { class: 'muted' }, `Kunde zahlt (inkl. ${draft.entry.vatRate} % USt)`), el('span', { class: 'num muted' }, formatMoney(grossOf(net, draft.entry.vatRate, mode)))] : []))),
      ...(work
        ? [el('div', { class: 'b-foot' },
            el('p', { class: 'b-q' }, 'Hat jemand geholfen?'),
            el('div', { class: 'b-tiles two' },
              el('button', { class: 'b-btn primary huge', type: 'button', disabled: draft.quantity <= 0, onclick: () => savePositions(app, draft, false) }, 'Nein, speichern'),
              el('button', { class: 'b-btn huge', type: 'button', disabled: draft.quantity <= 0, onclick: () => { draft.helperHours = draft.quantity; savePositionDraft(draft); location.hash = hash(id, 'helfer') } }, 'Ja')))]
        : [el('div', { class: 'b-foot' }, el('button', { class: 'b-btn primary huge', type: 'button', disabled: draft.quantity <= 0, onclick: () => savePositions(app, draft, false) }, 'Speichern'))]),
    )
  }
  draw()
  return root
}

/** @param {AppState} app @param {Route} route */
export function renderHelper(app, route) {
  const id = route.params['id'] ?? ''
  const draft = loadPositionDraft(id)
  if (!openInvoice(app, id) || !draft) {
    location.replace(hash(id, 'art'))
    return el('section', { class: 'view' })
  }
  const root = el('section', { class: 'view' })
  const catalogEntry = app.data.catalog.find((e) => e.id === draft.entry.id) ?? null
  const rateInput = el('input', { type: 'text', inputmode: 'decimal', placeholder: 'z. B. 35', autocomplete: 'off' })
  const error = el('p', { class: 'card error', role: 'alert', hidden: true })
  const draw = () => {
    savePositionDraft(draft)
    const rate = helperRate(catalogEntry, app.data.company)
    const hours = Math.round(draft.helperCount * draft.helperHours * 100) / 100
    /** @param {number} n */
    const set = (n) => {
      draft.helperHours = Math.max(0, Math.round(n * 100) / 100)
      draw()
    }
    root.replaceChildren(
      bar(app, `${draft.entry.text} – Helfer`, hash(id, 'menge')),
      el('p', { class: 'b-q' }, 'Wie viele Helfer?'),
      el('div', { class: 'b-tiles three' }, ...(/** @type {const} */ ([1, 2, 3])).map((n) =>
        el('button', { class: 'b-tile', type: 'button', 'aria-pressed': String(draft.helperCount === n), onclick: () => { draft.helperCount = n; draw() } }, el('b', {}, `${n} Helfer`)))),
      el('p', { class: 'b-q' }, 'Wie lange je Helfer?'),
      stepper(`${formatHours(draft.helperHours)} Std.`, () => set(draft.helperHours - 0.25), () => set(draft.helperHours + 0.25)),
      el('p', { class: 'muted' }, 'Vorbelegt mit deiner Zeit. Nur ändern, wenn die Helfer kürzer oder länger da waren.'),
      rate === 0
        ? el('label', { class: 'field' }, el('span', { class: 'field-label' }, 'Stundensatz Helfer, netto (€) – wird gemerkt'), rateInput)
        : el('div', { class: 'b-card' }, el('div', { class: 'b-sum' },
            el('span', {}, `${draft.helperCount} × ${formatHours(draft.helperHours)} Std. = ${formatHours(hours)} Std. × ${formatMoney(rate)}`),
            el('span', { class: 'num' }, `${formatMoney(lineCents(hours, rate))} netto`))),
      error,
      el('button', {
        class: 'b-btn primary huge',
        type: 'button',
        disabled: hours <= 0,
        onclick: once(async () => {
          if (rate === 0) {
            const cents = parseMoney(rateInput.value)
            if (cents === null || cents === 0) {
              error.textContent = 'Bitte den Stundensatz für Helfer eintragen.'
              error.hidden = false
              return false
            }
            await app.save([{ store: 'settings', op: 'put', record: { ...app.data.company, id: 'company', helperRateCents: cents } }], { redraw: false })
          }
          await savePositions(app, draft, true)
        }, { keep: true }),
      }, 'Speichern'),
    )
    if (rate === 0 && app.data.company.helperRateCents > 0) rateInput.value = moneyInput(app.data.company.helperRateCents)
  }
  draw()
  return root
}
