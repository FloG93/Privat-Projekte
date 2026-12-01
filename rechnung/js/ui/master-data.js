/**
 * Ansicht „Stammdaten“: einmal ausfüllen, danach kommt alles per Auswahlfeld.
 * Deine Angaben, Texte auf der Rechnung, Kunden, Tätigkeitsvorlagen, Sicherung.
 * Gespeichert wird bei jeder Eingabe.
 */

import { formatIban, isValidIban, moneyInput, parseMoney, parseNum } from '../format.js'
import { emptyCustomer, newId } from '../model-legacy.js'
import { exportJson, importJson } from '../legacy-store.js'
import { downloadBlob, el, field, textArea, textInput } from './dom.js'

/** @typedef {import('./types.js').Ctx} Ctx */

/**
 * Zahlenfeld mit Prüfung: leer ist erlaubt, Unsinn wird rot markiert und nicht gespeichert.
 * @param {object} options
 * @param {string} options.value Startwert als Text
 * @param {(text: string) => boolean} options.accept Nimmt den Text an (true) oder lehnt ihn ab (false)
 * @param {string} [options.placeholder]
 * @returns {HTMLInputElement}
 */
function numberInput({ value, accept, placeholder }) {
  const input = textInput({
    value,
    mode: 'decimal',
    ...(placeholder === undefined ? {} : { placeholder }),
    onInput: (text) => input.setAttribute('aria-invalid', String(!accept(text))),
  })
  return input
}

/**
 * Ganze Tage (Zahlungsziel) oder `null` bei leerem Feld.
 * @param {string} text
 * @returns {number | null | undefined} undefined = ungültig
 */
function parseDays(text) {
  if (text.trim() === '') return null
  const value = parseNum(text)
  return value !== null && value >= 0 && Number.isInteger(value) ? value : undefined
}

/**
 * @param {Ctx} ctx
 * @returns {HTMLElement}
 */
export function renderMasterData(ctx) {
  const { state } = ctx
  const { sender } = state
  const root = el(
    'section',
    { class: 'view' },
    el('h1', {}, 'Stammdaten'),
    el('p', { class: 'muted save-hint' }, 'Alles wird bei jeder Eingabe sofort gespeichert – einen Speichern-Knopf gibt es nicht.'),
  )

  /**
   * @param {'name' | 'street' | 'zip' | 'city' | 'email' | 'phone' | 'taxNumber' | 'iban' | 'bic' | 'bank'} key
   * @param {string} label
   * @param {{ mode?: 'text' | 'email' | 'tel', placeholder?: string, hint?: string, autocomplete?: string }} [opts]
   */
  const senderText = (key, label, opts = {}) =>
    field(
      label,
      textInput({
        value: sender[key],
        mode: opts.mode ?? 'text',
        ...(opts.placeholder === undefined ? {} : { placeholder: opts.placeholder }),
        ...(opts.autocomplete === undefined ? {} : { autocomplete: opts.autocomplete }),
        onInput: (text) => {
          sender[key] = text
          ctx.save()
        },
      }),
      opts.hint,
    )

  // IBAN: Prüfsumme beim Tippen kontrollieren, beim Verlassen in Vierergruppen schreiben.
  const ibanHint = el('small', { id: 'iban-hint', 'aria-live': 'polite' })
  const ibanInput = textInput({
    value: sender.iban,
    autocomplete: 'off',
    onInput: (text) => {
      sender.iban = text
      ctx.save()
      showIbanState()
    },
  })
  // Fester Name und Hinweis als Beschreibung: sonst würde der Fehlertext Teil des Feldnamens.
  ibanInput.setAttribute('aria-label', 'IBAN')
  ibanInput.setAttribute('aria-describedby', 'iban-hint')
  const showIbanState = () => {
    const bad = sender.iban.trim() !== '' && !isValidIban(sender.iban)
    ibanInput.setAttribute('aria-invalid', String(bad))
    ibanHint.textContent = bad ? 'Die Prüfsumme stimmt nicht – bitte auf Tippfehler prüfen.' : ''
  }
  ibanInput.addEventListener('blur', () => {
    if (!isValidIban(sender.iban)) return
    sender.iban = formatIban(sender.iban)
    ibanInput.value = sender.iban
    ctx.save()
  })
  showIbanState()

  // Absender ----------------------------------------------------------------
  const rateInput = numberInput({
    value: sender.defaultRateCents > 0 ? moneyInput(sender.defaultRateCents) : '',
    placeholder: 'z. B. 65',
    accept: (text) => {
      const cents = text.trim() === '' ? 0 : parseMoney(text)
      if (cents === null) return false
      sender.defaultRateCents = cents
      ctx.save()
      return true
    },
  })
  const daysInput = numberInput({
    value: String(sender.paymentDays),
    accept: (text) => {
      const days = parseDays(text)
      if (days === undefined || days === null) return false
      sender.paymentDays = days
      ctx.save()
      return true
    },
  })
  const startInput = numberInput({
    value: String(sender.startNumber),
    accept: (text) => {
      const value = parseNum(text)
      if (value === null || !Number.isInteger(value) || value < 1) return false
      sender.startNumber = value
      ctx.save()
      return true
    },
  })

  root.append(
    el(
      'div',
      { class: 'card' },
      el('h2', {}, 'Deine Angaben'),
      el('p', { class: 'muted' }, 'Erscheinen als Briefkopf und Fußzeile. Steuernummer ist Pflicht auf einer Rechnung.'),
      senderText('name', 'Name / Firmierung', { autocomplete: 'name' }),
      el(
        'div',
        { class: 'fields' },
        senderText('street', 'Straße und Hausnummer', { autocomplete: 'street-address' }),
        senderText('zip', 'PLZ', { autocomplete: 'postal-code' }),
        senderText('city', 'Ort', { autocomplete: 'address-level2' }),
      ),
      el(
        'div',
        { class: 'fields' },
        senderText('email', 'E-Mail', { mode: 'email', autocomplete: 'email' }),
        senderText('phone', 'Telefon', { mode: 'tel', autocomplete: 'tel' }),
        senderText('taxNumber', 'Steuernummer (oder USt-IdNr.)', { placeholder: '12/345/67890' }),
      ),
      el(
        'div',
        { class: 'fields' },
        el('label', { class: 'field' }, el('span', { class: 'field-label' }, 'IBAN'), ibanInput, ibanHint),
        senderText('bic', 'BIC'),
        senderText('bank', 'Bank'),
      ),
    ),
    el(
      'div',
      { class: 'card' },
      el('h2', {}, 'Voreinstellungen'),
      el(
        'div',
        { class: 'fields' },
        field('Standard-Stundensatz (€)', rateInput, 'Wird vorbelegt, wenn der Kunde keinen eigenen hat.'),
        field('Zahlungsziel in Tagen', daysInput, '0 = sofort fällig'),
        field('Erste Rechnungsnummer im Jahr', startInput, 'Nur nötig, wenn du schon Rechnungen woanders geschrieben hast.'),
      ),
      el('h2', {}, 'Texte auf der Rechnung'),
      field(
        'Satz über der Tabelle',
        textArea({ value: sender.intro, rows: 2, onInput: (text) => { sender.intro = text; ctx.save() } }),
      ),
      field(
        'Umsatzsteuer-Hinweis',
        textArea({ value: sender.taxNote, rows: 2, onInput: (text) => { sender.taxNote = text; ctx.save() } }),
        'Als Kleinunternehmer: Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.',
      ),
      field(
        'Schlusssatz',
        textArea({ value: sender.closing, rows: 2, onInput: (text) => { sender.closing = text; ctx.save() } }),
      ),
    ),
  )

  // Kunden ------------------------------------------------------------------
  const customerList = el('div', { class: 'customers' })
  for (const customer of state.customers) {
    /**
     * @param {'name' | 'contact' | 'street' | 'zip' | 'city' | 'customerNumber'} key
     * @param {string} label
     * @param {string} [autocomplete]
     */
    const text = (key, label, autocomplete) =>
      field(
        label,
        textInput({
          value: customer[key],
          ...(autocomplete === undefined ? {} : { autocomplete }),
          onInput: (value) => {
            customer[key] = value
            ctx.save()
            if (key === 'name') summary.textContent = value.trim() || 'Neuer Kunde'
          },
        }),
      )
    const customerRate = numberInput({
      value: customer.rateCents === null ? '' : moneyInput(customer.rateCents),
      placeholder: 'Standard',
      accept: (value) => {
        if (value.trim() === '') customer.rateCents = null
        else {
          const cents = parseMoney(value)
          if (cents === null) return false
          customer.rateCents = cents
        }
        ctx.save()
        return true
      },
    })
    const customerDays = numberInput({
      value: customer.paymentDays === null ? '' : String(customer.paymentDays),
      placeholder: 'Standard',
      accept: (value) => {
        const days = parseDays(value)
        if (days === undefined) return false
        customer.paymentDays = days
        ctx.save()
        return true
      },
    })
    const blank = customer.name.trim() === ''
    const summary = el('summary', {}, customer.name.trim() || 'Neuer Kunde')
    customerList.append(
      el(
        'details',
        { class: 'card', open: blank, 'data-blank': blank },
        summary,
        text('name', 'Name / Firma'),
        text('contact', 'Ansprechpartner (optional)'),
        el('div', { class: 'fields' }, text('street', 'Straße und Hausnummer'), text('zip', 'PLZ', 'off'), text('city', 'Ort')),
        el(
          'div',
          { class: 'fields' },
          text('customerNumber', 'Kundennummer (optional)'),
          field('Stundensatz (€)', customerRate),
          field('Zahlungsziel (Tage)', customerDays),
        ),
        el(
          'button',
          {
            class: 'btn small danger',
            type: 'button',
            onclick: () => {
              if (!confirm(`Kunde „${customer.name || 'Neuer Kunde'}“ löschen? Bereits erstellte Rechnungen bleiben unverändert.`)) return
              state.customers = state.customers.filter((c) => c.id !== customer.id)
              ctx.save()
              ctx.refresh()
            },
          },
          'Kunde löschen',
        ),
      ),
    )
  }
  root.append(
    el('h2', {}, 'Kunden'),
    ...(state.customers.length === 0 ? [el('p', { class: 'muted' }, 'Noch kein Kunde angelegt.')] : []),
    customerList,
    el(
      'button',
      {
        class: 'btn',
        type: 'button',
        onclick: () => {
          // Gibt es schon einen leeren Kunden, wird der ausgefüllt statt ein zweiter angelegt.
          if (!state.customers.some((c) => c.name.trim() === '')) {
            state.customers.push(emptyCustomer())
            ctx.save()
            ctx.refresh()
          }
          const input = document.querySelector('details[data-blank] input')
          if (input instanceof HTMLInputElement) {
            input.focus()
            input.scrollIntoView({ block: 'center' })
          }
        },
      },
      '+ Kunde hinzufügen',
    ),
  )

  // Tätigkeitsvorlagen -------------------------------------------------------
  const templateList = el('div', { class: 'templates' })
  for (const template of state.templates) {
    templateList.append(
      el(
        'div',
        { class: 'card' },
        field('Name im Auswahlfeld', textInput({ value: template.title, placeholder: 'z. B. Beratung vor Ort', onInput: (v) => { template.title = v; ctx.save() } })),
        field('Text für die Rechnung', textArea({ value: template.text, rows: 2, onInput: (v) => { template.text = v; ctx.save() } })),
        el(
          'button',
          {
            class: 'btn small danger',
            type: 'button',
            onclick: () => {
              state.templates = state.templates.filter((t) => t.id !== template.id)
              ctx.save()
              ctx.refresh()
            },
          },
          'Vorlage löschen',
        ),
      ),
    )
  }
  root.append(
    el('h2', {}, 'Tätigkeitsvorlagen'),
    el('p', { class: 'muted' }, 'Wiederkehrende Tätigkeiten: Bei der Rechnung wählst du sie aus, statt sie jedes Mal zu tippen. Optional.'),
    templateList,
    el(
      'button',
      {
        class: 'btn',
        type: 'button',
        onclick: () => {
          state.templates.push({ id: newId(), title: '', text: '' })
          ctx.save()
          ctx.refresh()
        },
      },
      '+ Vorlage hinzufügen',
    ),
  )

  // Sicherung ---------------------------------------------------------------
  const importInput = el('input', { type: 'file', accept: 'application/json,.json', hidden: true })
  importInput.addEventListener('change', async () => {
    const file = importInput.files?.[0]
    importInput.value = ''
    if (!file) return
    try {
      const imported = importJson(await file.text())
      if (!confirm('Die Sicherung ersetzt alle Daten in diesem Browser (Stammdaten und Rechnungen). Fortfahren?')) return
      state.sender = imported.sender
      state.customers = imported.customers
      state.templates = imported.templates
      state.invoices = imported.invoices
      ctx.save()
      ctx.notify('Sicherung eingespielt.')
      ctx.refresh()
    } catch (error) {
      alert(`Import abgebrochen: ${error instanceof Error ? error.message : String(error)}\n\nEs wurde nichts verändert.`)
    }
  })
  root.append(
    el('h2', {}, 'Sicherung'),
    el(
      'div',
      { class: 'card' },
      el(
        'p',
        {},
        'Alles liegt nur in diesem Browser. Gehen die Browserdaten verloren (Cache leeren, Gerätewechsel), sind auch die Rechnungen weg. Lade deshalb ab und zu eine Sicherung herunter.',
      ),
      el(
        'div',
        { class: 'row' },
        el(
          'button',
          {
            class: 'btn',
            type: 'button',
            onclick: () => downloadBlob(new Blob([exportJson(state)], { type: 'application/json' }), `rechnung-sicherung-${new Date().toISOString().slice(0, 10)}.json`),
          },
          'Sicherung herunterladen',
        ),
        el('button', { class: 'btn', type: 'button', onclick: () => importInput.click() }, 'Sicherung einspielen'),
        importInput,
      ),
    ),
  )
  return root
}
