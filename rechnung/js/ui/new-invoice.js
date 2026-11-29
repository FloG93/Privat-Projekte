/**
 * Ansicht „Neue Rechnung“: Kunde wählen, Positionen mit Tätigkeit, Stunden und
 * Stundensatz eintragen, PDF erstellen. Alles andere kommt aus den Stammdaten.
 *
 * Das Formular hält seine Eingaben als Text (`form`), gelesen wird erst beim
 * Erstellen. So geht beim Tippen nichts verloren, und ein halb ausgefülltes
 * Formular überlebt den Wechsel in eine andere Ansicht.
 */

import { lineCents, totalCents } from '../calc.js'
import { formatMoney, moneyInput, parseHours, parseMoney, todayISO } from '../format.js'
import { buildInvoice, defaultRateFor, senderMissing, suggestNumber, validateDraft } from '../model.js'
import { createInvoicePdf, invoiceFileName } from '../pdf.js'
import { el, field, jsPdf, textArea, textInput } from './dom.js'

/** @typedef {import('./types.js').Ctx} Ctx */
/** @typedef {{ text: string, hours: string, rate: string, rateTouched: boolean }} ItemForm */
/**
 * @typedef {object} Form
 * @property {string} customerId
 * @property {string} number
 * @property {boolean} numberTouched
 * @property {string} date
 * @property {string} serviceFrom
 * @property {string} serviceTo
 * @property {ItemForm[]} items
 */

/** @type {Form | null} */
let form = null

/** @returns {ItemForm} */
function emptyItem() {
  return { text: '', hours: '', rate: '', rateTouched: false }
}

/**
 * @param {Ctx} ctx
 * @returns {Form}
 */
function freshForm(ctx) {
  const today = todayISO()
  return {
    customerId: ctx.state.customers.length === 1 ? (ctx.state.customers[0]?.id ?? '') : '',
    number: suggestNumber(ctx.state.invoices, today, ctx.state.sender.startNumber),
    numberTouched: false,
    date: today,
    serviceFrom: today,
    serviceTo: '',
    items: [emptyItem()],
  }
}

/**
 * Setzt den Stundensatz der Positionen, die man noch nicht selbst angefasst hat.
 * @param {Ctx} ctx
 * @param {Form} f
 */
function applyDefaultRate(ctx, f) {
  const cents = f.customerId === '' ? ctx.state.sender.defaultRateCents : defaultRateFor(ctx.state, f.customerId)
  for (const item of f.items) {
    if (!item.rateTouched) item.rate = cents > 0 ? moneyInput(cents) : ''
  }
}

/**
 * @param {Form} f
 * @returns {import('../model.js').Draft}
 */
function toDraft(f) {
  return {
    number: f.number,
    date: f.date,
    serviceFrom: f.serviceFrom,
    serviceTo: f.serviceTo,
    customerId: f.customerId,
    items: f.items.map((item) => ({
      text: item.text,
      hours: parseHours(item.hours),
      rateCents: parseMoney(item.rate),
    })),
  }
}

/**
 * @param {Ctx} ctx
 * @returns {HTMLElement}
 */
export function renderNewInvoice(ctx) {
  const { state } = ctx
  if (!form) {
    form = freshForm(ctx)
    applyDefaultRate(ctx, form)
  }
  const f = form

  const root = el('section', { class: 'view' })
  const missing = senderMissing(state.sender)

  if (missing.length > 0 || state.customers.length === 0) {
    root.append(
      el('h1', {}, 'Neue Rechnung'),
      el(
        'div',
        { class: 'card notice' },
        el('p', {}, 'Bevor es losgeht, brauche ich einmalig deine Stammdaten:'),
        el(
          'ul',
          {},
          missing.length > 0 ? el('li', {}, `Deine Angaben (es fehlt: ${missing.join(', ')})`) : null,
          state.customers.length === 0 ? el('li', {}, 'Mindestens ein Kunde') : null,
        ),
        el('button', { class: 'btn primary', type: 'button', onclick: () => ctx.go('stammdaten') }, 'Stammdaten ausfüllen'),
      ),
    )
    return root
  }

  const errorBox = el('div', { class: 'card error', role: 'alert', hidden: true })
  const totalOut = el('output', { class: 'total-sum' })

  // Kopf: Kunde, Nummer, Datum ----------------------------------------------
  const customerSelect = el(
    'select',
    { 'aria-label': 'Kunde' },
    el('option', { value: '' }, '– Kunde wählen –'),
    ...state.customers.map((c) => el('option', { value: c.id }, c.name || '(ohne Namen)')),
  )
  customerSelect.value = f.customerId
  customerSelect.addEventListener('change', () => {
    f.customerId = customerSelect.value
    applyDefaultRate(ctx, f)
    renderItems()
  })

  const numberInput = textInput({
    value: f.number,
    onInput: (text) => {
      f.number = text
      f.numberTouched = true
    },
  })
  const dateInput = el('input', { type: 'date', value: f.date })
  dateInput.addEventListener('input', () => {
    f.date = dateInput.value
    if (!f.numberTouched && /^\d{4}-\d{2}-\d{2}$/.test(f.date)) {
      f.number = suggestNumber(state.invoices, f.date, state.sender.startNumber)
      numberInput.value = f.number
    }
  })
  const fromInput = el('input', { type: 'date', value: f.serviceFrom })
  fromInput.addEventListener('input', () => {
    f.serviceFrom = fromInput.value
  })
  const toInput = el('input', { type: 'date', value: f.serviceTo })
  toInput.addEventListener('input', () => {
    f.serviceTo = toInput.value
  })

  // Positionen ---------------------------------------------------------------
  const itemsBox = el('div', { class: 'items' })

  const updateTotals = () => {
    const draft = toDraft(f)
    const valid = draft.items.filter((item) => item.hours !== null && item.rateCents !== null)
    const sum = totalCents(valid.map((item) => ({ hours: item.hours ?? 0, rateCents: item.rateCents ?? 0 })))
    totalOut.textContent = formatMoney(sum)
    itemsBox.querySelectorAll('[data-amount]').forEach((out, index) => {
      const item = draft.items[index]
      out.textContent =
        item && item.hours !== null && item.rateCents !== null ? formatMoney(lineCents(item.hours, item.rateCents)) : '–'
    })
  }

  const renderItems = () => {
    itemsBox.replaceChildren(
      ...f.items.map((item, index) => {
        const hoursInput = textInput({
          value: item.hours,
          mode: 'decimal',
          placeholder: 'z. B. 1,5 oder 1:30',
          onInput: (text) => {
            item.hours = text
            hoursInput.setAttribute('aria-invalid', String(text.trim() !== '' && parseHours(text) === null))
            updateTotals()
          },
        })
        const rateInput = textInput({
          value: item.rate,
          mode: 'decimal',
          placeholder: 'z. B. 65',
          onInput: (text) => {
            item.rate = text
            item.rateTouched = true
            rateInput.setAttribute('aria-invalid', String(text.trim() !== '' && parseMoney(text) === null))
            updateTotals()
          },
        })
        const area = textArea({
          value: item.text,
          rows: 3,
          placeholder: 'Tätigkeitsbeschreibung',
          onInput: (text) => {
            item.text = text
          },
        })
        const templatePicker =
          state.templates.length === 0
            ? null
            : (() => {
                const select = el(
                  'select',
                  { 'aria-label': `Vorlage für Position ${index + 1}` },
                  el('option', { value: '' }, 'Vorlage einfügen …'),
                  ...state.templates.map((t) => el('option', { value: t.id }, t.title || t.text.slice(0, 40))),
                )
                select.addEventListener('change', () => {
                  const template = state.templates.find((t) => t.id === select.value)
                  select.value = ''
                  if (!template) return
                  item.text = item.text.trim() === '' ? template.text : `${item.text.trimEnd()}\n${template.text}`
                  area.value = item.text
                  area.focus()
                })
                return select
              })()
        return el(
          'div',
          { class: 'card item' },
          el(
            'div',
            { class: 'item-head' },
            el('strong', {}, `Position ${index + 1}`),
            templatePicker,
            f.items.length > 1
              ? el(
                  'button',
                  {
                    class: 'btn small',
                    type: 'button',
                    'aria-label': `Position ${index + 1} entfernen`,
                    onclick: () => {
                      f.items.splice(index, 1)
                      renderItems()
                    },
                  },
                  'Entfernen',
                )
              : null,
          ),
          area,
          el(
            'div',
            { class: 'item-nums' },
            field('Stunden', hoursInput),
            field('Stundensatz (€)', rateInput),
            el('div', { class: 'field' }, el('span', { class: 'field-label' }, 'Betrag'), el('output', { class: 'amount', 'data-amount': true }, '–')),
          ),
        )
      }),
    )
    updateTotals()
  }
  renderItems()

  // Erstellen ----------------------------------------------------------------
  const submit = () => {
    errorBox.hidden = true
    const draft = toDraft(f)
    const errors = validateDraft(draft, state)
    if (errors.length > 0) {
      errorBox.replaceChildren(el('strong', {}, 'Das fehlt noch:'), el('ul', {}, ...errors.map((e) => el('li', {}, e))))
      errorBox.hidden = false
      errorBox.scrollIntoView({ block: 'center', behavior: 'smooth' })
      return
    }
    const invoice = buildInvoice(draft, state)
    try {
      const doc = createInvoicePdf(invoice, jsPdf())
      // Erst speichern, dann herunterladen: Die Rechnungsnummer gilt als
      // vergeben, sobald das PDF den Rechner verlässt.
      state.invoices.push(invoice)
      ctx.save()
      doc.save(invoiceFileName(invoice))
    } catch (error) {
      errorBox.replaceChildren(el('strong', {}, 'Das PDF konnte nicht erstellt werden:'), el('p', {}, String(error instanceof Error ? error.message : error)))
      errorBox.hidden = false
      return
    }
    form = null
    ctx.notify(`Rechnung ${invoice.number} erstellt (${formatMoney(invoice.totalCents)}).`)
    ctx.refresh()
  }

  root.append(
    el('h1', {}, 'Neue Rechnung'),
    el(
      'div',
      { class: 'card' },
      field('Kunde', customerSelect),
      el(
        'div',
        { class: 'fields' },
        field('Rechnungsnummer', numberInput),
        field('Rechnungsdatum', dateInput),
        field('Leistungsdatum / von', fromInput),
        field('bis (leer = nur ein Tag)', toInput),
      ),
    ),
    itemsBox,
    el('button', { class: 'btn', type: 'button', onclick: () => { f.items.push(emptyItem()); applyDefaultRate(ctx, f); renderItems() } }, '+ Position'),
    el(
      'div',
      { class: 'card total' },
      el('div', { class: 'total-row' }, el('span', {}, 'Gesamtbetrag'), totalOut),
      el('small', {}, state.sender.taxNote),
    ),
    errorBox,
    el('button', { class: 'btn primary big', type: 'button', onclick: submit }, 'PDF erstellen'),
  )
  return root
}
