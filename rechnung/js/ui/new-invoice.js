/**
 * Ansicht „Neue Rechnung“: Kunde wählen, Positionen mit Tätigkeit, Stunden und
 * Stundensatz eintragen, PDF erstellen. Alles andere kommt aus den Stammdaten.
 *
 * Das Formular hält seine Eingaben als Text (`FormDraft`), gelesen wird erst
 * beim Erstellen. Es wird bei jeder Eingabe als Entwurf gespeichert und
 * übersteht so den Wechsel der Ansicht und ein Neuladen der Seite (etwa wenn
 * das Handy den Tab im Hintergrund entlädt).
 *
 * Was man nicht selbst angefasst hat (Kunde bei nur einem Kunden, Stundensatz,
 * Rechnungsnummer, Rechnungsdatum), wird bei jedem Zeichnen neu aus den
 * Stammdaten vorbelegt – sonst blieben Vorgaben vom ersten Besuch hängen.
 */

import { lineCents, totalCents } from '../calc-legacy.js'
import { formatHours, formatMoney, moneyInput, parseHours, parseMoney, todayISO } from '../format.js'
import { buildInvoice, defaultRateFor, senderMissing, suggestNumber, validateDraft } from '../model-legacy.js'
import { createInvoicePdf, invoiceFileName } from '../pdf-legacy.js'
import { clearDraft, loadDraft, saveDraft } from '../legacy-store.js'
import { el, field, jsPdf, textArea, textInput } from './dom.js'

/** @typedef {import('./types.js').Ctx} Ctx */
/** @typedef {import('../legacy-store.js').FormDraft} FormDraft */
/** @typedef {FormDraft['items'][number]} ItemForm */

/** @type {FormDraft | null} */
let form = null

/** @returns {ItemForm} */
function emptyItem() {
  return { text: '', hours: '', rate: '', rateTouched: false }
}

/** @returns {FormDraft} */
function freshForm() {
  const today = todayISO()
  return {
    customerId: '',
    number: '',
    numberTouched: false,
    date: today,
    dateTouched: false,
    serviceFrom: today,
    serviceTo: '',
    items: [emptyItem()],
  }
}

/**
 * Kunden, die man auswählen kann: nur solche mit Namen. Ein gerade angelegter,
 * noch leerer Kunde taucht so nicht als „(ohne Namen)“ auf.
 * @param {Ctx} ctx
 */
function selectableCustomers(ctx) {
  return ctx.state.customers.filter((c) => c.name.trim() !== '')
}

/**
 * Belegt alles neu vor, was man nicht selbst geändert hat.
 * @param {Ctx} ctx
 * @param {FormDraft} f
 */
function syncDefaults(ctx, f) {
  const { state } = ctx
  const customers = selectableCustomers(ctx)
  if (!customers.some((c) => c.id === f.customerId)) f.customerId = ''
  if (f.customerId === '' && customers.length === 1) f.customerId = customers[0]?.id ?? ''
  const today = todayISO()
  if (!f.dateTouched) f.date = today
  if (!f.numberTouched) f.number = suggestNumber(state.invoices, f.date, state.sender.startNumber)
  applyDefaultRate(ctx, f)
}

/**
 * Setzt den Stundensatz der Positionen, die man noch nicht selbst angefasst hat.
 * @param {Ctx} ctx
 * @param {FormDraft} f
 */
function applyDefaultRate(ctx, f) {
  const cents = f.customerId === '' ? ctx.state.sender.defaultRateCents : defaultRateFor(ctx.state, f.customerId)
  for (const item of f.items) {
    if (!item.rateTouched) item.rate = cents > 0 ? moneyInput(cents) : ''
  }
}

/**
 * @param {FormDraft} f
 * @returns {import('../model-legacy.js').Draft}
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
 * Hat jemand schon etwas Eigenes eingetragen?
 * @param {FormDraft} f
 */
function hasContent(f) {
  return f.items.some((item) => item.text.trim() !== '' || item.hours.trim() !== '')
}

/**
 * @param {Ctx} ctx
 * @returns {HTMLElement}
 */
export function renderNewInvoice(ctx) {
  const { state } = ctx
  const root = el('section', { class: 'view' })
  const missing = senderMissing(state.sender)
  const customers = selectableCustomers(ctx)

  if (missing.length > 0 || customers.length === 0) {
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
          customers.length === 0 ? el('li', {}, 'Mindestens ein Kunde mit Namen') : null,
        ),
        el('button', { class: 'btn primary', type: 'button', onclick: () => ctx.go('stammdaten') }, 'Stammdaten ausfüllen'),
      ),
    )
    return root
  }

  // Erst jetzt, mit vollständigen Stammdaten, das Formular anlegen.
  form ??= loadDraft() ?? freshForm()
  const f = form
  syncDefaults(ctx, f)
  const persist = () => saveDraft(f)
  root.addEventListener('input', persist)
  root.addEventListener('change', persist)

  const errorBox = el('div', { class: 'card error', role: 'alert', hidden: true })
  const totalOut = el('output', { class: 'total-sum' })

  // Kopf: Kunde, Nummer, Datum ----------------------------------------------
  const customerSelect = el(
    'select',
    { 'aria-label': 'Kunde' },
    el('option', { value: '' }, '– Kunde wählen –'),
    ...customers.map((c) => el('option', { value: c.id }, c.name)),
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
    f.dateTouched = true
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
    // Zeigt, mit welchem Wert gerechnet wird, wenn er anders aussieht als die
    // Eingabe („1:20“ → „= 1,33 Std.“) – so überrascht die Rechnung nicht.
    itemsBox.querySelectorAll('[data-hours-hint]').forEach((hint, index) => {
      const hours = draft.items[index]?.hours ?? null
      const typed = f.items[index]?.hours.trim() ?? ''
      hint.textContent = hours !== null && typed !== formatHours(hours) ? `= ${formatHours(hours)} Std.` : ''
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
        area.setAttribute('aria-label', `Tätigkeitsbeschreibung Position ${index + 1}`)
        hoursInput.setAttribute('aria-label', 'Stunden')
        hoursInput.setAttribute('aria-describedby', `hours-hint-${index}`)
        const templatePicker =
          state.templates.length === 0
            ? null
            : (() => {
                const select = el(
                  'select',
                  { 'aria-label': `Vorlage für Position ${index + 1}` },
                  el('option', { value: '' }, 'Vorlage einfügen …'),
                  ...state.templates
                    .filter((t) => t.text.trim() !== '')
                    .map((t) => el('option', { value: t.id }, t.title.trim() || t.text.slice(0, 40))),
                )
                select.addEventListener('change', () => {
                  const template = state.templates.find((t) => t.id === select.value)
                  select.value = ''
                  if (!template) return
                  item.text = item.text.trim() === '' ? template.text : `${item.text.trimEnd()}\n${template.text}`
                  area.value = item.text
                  persist()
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
                      persist()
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
            el(
              'label',
              { class: 'field' },
              el('span', { class: 'field-label' }, 'Stunden'),
              hoursInput,
              el('small', { class: 'hours-hint', id: `hours-hint-${index}`, 'data-hours-hint': true, 'aria-live': 'polite' }),
            ),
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
    clearDraft()
    ctx.notify(`Rechnung ${invoice.number} erstellt (${formatMoney(invoice.totalCents)}).`)
    ctx.refresh()
  }

  const reset = () => {
    if (hasContent(f) && !confirm('Alle Eingaben dieser Rechnung verwerfen?')) return
    form = null
    clearDraft()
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
    el(
      'button',
      {
        class: 'btn',
        type: 'button',
        onclick: () => {
          f.items.push(emptyItem())
          applyDefaultRate(ctx, f)
          persist()
          renderItems()
        },
      },
      '+ Position',
    ),
    el(
      'div',
      { class: 'card total' },
      el('div', { class: 'total-row' }, el('span', {}, 'Gesamtbetrag'), totalOut),
      el('small', {}, state.sender.taxNote),
    ),
    errorBox,
    el('button', { class: 'btn primary big', type: 'button', onclick: submit }, 'PDF erstellen'),
    el('div', { class: 'form-foot' }, el('button', { class: 'btn small', type: 'button', onclick: reset }, 'Formular leeren')),
  )
  return root
}
