/**
 * ALTBESTAND: Datenmodell der ersten Fassung (Kleinunternehmer, nur Stunden).
 * Wird nur noch für die Übernahme alter Daten gebraucht; neu: model.js.
 *
 * Datenmodell der Rechnungs-App: Typen, Startwerte, Rechnungsnummern und die
 * Prüfung vor dem Erstellen. Kein DOM, kein Speicher – alles testbar.
 *
 * Eine fertige Rechnung (`Invoice`) trägt eine **Kopie** von Absender und
 * Kunde. Ändert sich später eine Adresse oder die Bankverbindung, bleibt die
 * alte Rechnung beim erneuten Herunterladen trotzdem genau so, wie sie
 * verschickt wurde.
 */

import { totalCents } from './calc-legacy.js'
import { isValidDate, isValidIban, roundHours } from './format.js'

/**
 * Stammdaten des Absenders (du selbst).
 * @typedef {object} Sender
 * @property {string} name Name oder Firmierung
 * @property {string} street
 * @property {string} zip
 * @property {string} city
 * @property {string} email
 * @property {string} phone
 * @property {string} taxNumber Steuernummer oder USt-IdNr. (Pflichtangabe nach § 14 UStG)
 * @property {string} iban
 * @property {string} bic
 * @property {string} bank
 * @property {number} paymentDays Zahlungsziel in Tagen, 0 = sofort
 * @property {number} startNumber erste laufende Nummer eines Jahres (für den Umstieg von einer anderen Lösung)
 * @property {number} defaultRateCents Standard-Stundensatz in Cent, 0 = keiner
 * @property {string} intro Satz über der Tabelle
 * @property {string} closing Satz unter der Zahlungsangabe
 * @property {string} taxNote Hinweis zur Umsatzsteuer
 */

/**
 * @typedef {object} Customer
 * @property {string} id
 * @property {string} name Firma oder Person
 * @property {string} contact Ansprechpartner (Zeile „z. H.“), darf leer sein
 * @property {string} street
 * @property {string} zip
 * @property {string} city
 * @property {string} customerNumber
 * @property {number | null} rateCents Stundensatz dieses Kunden, null = Standard
 * @property {number | null} paymentDays Zahlungsziel dieses Kunden, null = Standard
 */

/**
 * Tätigkeitsvorlage für das Auswahlfeld bei den Positionen.
 * @typedef {object} Template
 * @property {string} id
 * @property {string} title Kurzname im Auswahlfeld
 * @property {string} text Text, der in die Position übernommen wird
 */

/**
 * @typedef {object} Invoice
 * @property {string} id
 * @property {string} number Rechnungsnummer, z. B. „2026-007“
 * @property {string} date Rechnungsdatum, JJJJ-MM-TT
 * @property {string} serviceFrom Leistungsdatum bzw. Beginn des Zeitraums
 * @property {string} serviceTo Ende des Zeitraums, leer = nur ein Tag
 * @property {Sender} sender Kopie zum Zeitpunkt der Rechnung
 * @property {Customer} customer Kopie zum Zeitpunkt der Rechnung
 * @property {import('./calc-legacy.js').Item[]} items
 * @property {number} paymentDays
 * @property {number} totalCents
 * @property {string} paidOn Zahlungseingang, JJJJ-MM-TT, leer = offen
 * @property {string} createdAt ISO-Zeitstempel
 */

/**
 * @typedef {object} AppState
 * @property {1} version
 * @property {Sender} sender
 * @property {Customer[]} customers
 * @property {Template[]} templates
 * @property {Invoice[]} invoices
 */

/** Hinweis für Kleinunternehmer nach § 19 UStG. */
export const DEFAULT_TAX_NOTE = 'Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.'

/** @returns {Sender} */
export function emptySender() {
  return {
    name: '',
    street: '',
    zip: '',
    city: '',
    email: '',
    phone: '',
    taxNumber: '',
    iban: '',
    bic: '',
    bank: '',
    paymentDays: 14,
    startNumber: 1,
    defaultRateCents: 0,
    intro: 'Für meine Leistungen berechne ich Ihnen:',
    closing: 'Vielen Dank für die gute Zusammenarbeit.',
    taxNote: DEFAULT_TAX_NOTE,
  }
}

/** @returns {AppState} */
export function emptyState() {
  return { version: 1, sender: emptySender(), customers: [], templates: [], invoices: [] }
}

/** @returns {string} eine zufällige Kennung */
export function newId() {
  const crypto = globalThis.crypto
  if (crypto && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

/** @returns {Customer} */
export function emptyCustomer() {
  return {
    id: newId(),
    name: '',
    contact: '',
    street: '',
    zip: '',
    city: '',
    customerNumber: '',
    rateCents: null,
    paymentDays: null,
  }
}

/**
 * Schlägt die nächste Rechnungsnummer vor: `JJJJ-NNN`, fortlaufend je Jahr.
 * Es zählt die höchste vorhandene Nummer dieses Jahres, nicht die Anzahl –
 * so bleibt es richtig, wenn jemand eine Nummer von Hand vergeben hat.
 * @param {readonly Pick<Invoice, 'number'>[]} invoices
 * @param {string} dateISO Rechnungsdatum (bestimmt das Jahr)
 * @param {number} [startNumber] erste Nummer, wenn es in diesem Jahr noch keine gibt
 * @returns {string}
 */
export function suggestNumber(invoices, dateISO, startNumber = 1) {
  const year = dateISO.slice(0, 4)
  const pattern = new RegExp(`^${year}-(\\d+)$`)
  let highest = startNumber - 1
  for (const invoice of invoices) {
    const match = pattern.exec(invoice.number)
    if (match) highest = Math.max(highest, Number(match[1]))
  }
  return `${year}-${String(highest + 1).padStart(3, '0')}`
}

/**
 * Welche Pflichtangaben des Absenders fehlen noch?
 * @param {Sender} sender
 * @returns {string[]} Beschriftungen der fehlenden Felder
 */
export function senderMissing(sender) {
  /** @type {[string, string][]} */
  const required = [
    ['Name', sender.name],
    ['Straße und Hausnummer', sender.street],
    ['PLZ', sender.zip],
    ['Ort', sender.city],
    ['Steuernummer', sender.taxNumber],
  ]
  return required.filter(([, value]) => value.trim() === '').map(([label]) => label)
}

/**
 * Die Eingaben im Formular „Neue Rechnung“, schon gelesen (Zahlen als Zahlen).
 * `null` bedeutet: das Feld war leer oder nicht lesbar.
 * @typedef {object} Draft
 * @property {string} number
 * @property {string} date
 * @property {string} serviceFrom
 * @property {string} serviceTo
 * @property {string} customerId
 * @property {{ text: string, hours: number | null, rateCents: number | null }[]} items
 */

/**
 * Prüft den Entwurf. Leer heißt: alles in Ordnung.
 * @param {Draft} draft
 * @param {AppState} state
 * @returns {string[]} verständliche Fehlermeldungen
 */
export function validateDraft(draft, state) {
  /** @type {string[]} */
  const errors = []
  const missing = senderMissing(state.sender)
  if (missing.length > 0) {
    errors.push(`Unter „Stammdaten“ fehlen noch Angaben zu dir: ${missing.join(', ')}.`)
  }
  if (state.sender.iban.trim() !== '' && !isValidIban(state.sender.iban)) {
    errors.push('Die IBAN unter „Stammdaten“ ist ungültig (Tippfehler?). Bitte prüfen, bevor sie auf der Rechnung steht.')
  }
  const customer = state.customers.find((c) => c.id === draft.customerId)
  if (!customer) errors.push('Bitte einen Kunden auswählen.')
  else if (customer.name.trim() === '' || customer.street.trim() === '' || customer.city.trim() === '') {
    errors.push('Beim Kunden fehlen Name, Straße oder Ort (unter „Stammdaten“).')
  }
  if (draft.number.trim() === '') errors.push('Die Rechnungsnummer fehlt.')
  else if (state.invoices.some((invoice) => invoice.number === draft.number.trim())) {
    errors.push(`Die Rechnungsnummer ${draft.number.trim()} gibt es schon.`)
  }
  if (!isValidDate(draft.date)) errors.push('Das Rechnungsdatum ist kein gültiges Datum.')
  if (!isValidDate(draft.serviceFrom)) errors.push('Das Leistungsdatum ist kein gültiges Datum.')
  if (draft.serviceTo !== '') {
    if (!isValidDate(draft.serviceTo)) errors.push('Das Ende des Leistungszeitraums ist kein gültiges Datum.')
    else if (draft.serviceTo < draft.serviceFrom) {
      errors.push('Das Ende des Leistungszeitraums liegt vor dem Beginn.')
    }
  }
  if (draft.items.length === 0) errors.push('Es fehlt mindestens eine Position.')
  draft.items.forEach((item, index) => {
    const label = `Position ${index + 1}`
    if (item.text.trim() === '') errors.push(`${label}: Die Tätigkeitsbeschreibung fehlt.`)
    if (item.hours === null || item.hours <= 0) errors.push(`${label}: Bitte Stunden größer als 0 eintragen.`)
    if (item.rateCents === null || item.rateCents <= 0) errors.push(`${label}: Bitte einen Stundensatz eintragen.`)
  })
  return errors
}

/**
 * Macht aus einem geprüften Entwurf die fertige Rechnung (mit Kopien von
 * Absender und Kunde).
 * @param {Draft} draft muss `validateDraft` bestanden haben
 * @param {AppState} state
 * @param {Date} [now]
 * @returns {Invoice}
 */
export function buildInvoice(draft, state, now = new Date()) {
  const customer = state.customers.find((c) => c.id === draft.customerId)
  if (!customer) throw new Error('Kunde nicht gefunden')
  const items = draft.items.map((item) => ({
    text: item.text.trim(),
    hours: roundHours(item.hours ?? 0),
    rateCents: item.rateCents ?? 0,
  }))
  return {
    id: newId(),
    number: draft.number.trim(),
    date: draft.date,
    serviceFrom: draft.serviceFrom,
    serviceTo: draft.serviceTo,
    sender: structuredClone(state.sender),
    customer: structuredClone(customer),
    items,
    paymentDays: customer.paymentDays ?? state.sender.paymentDays,
    totalCents: totalCents(items),
    paidOn: '',
    createdAt: now.toISOString(),
  }
}

/**
 * Stundensatz, der bei einem Kunden vorbelegt wird: sein fester Satz, sonst der
 * Satz der letzten Rechnung an ihn, sonst dein Standardsatz.
 * @param {AppState} state
 * @param {string} customerId
 * @returns {number} Cent, 0 = keiner bekannt
 */
export function defaultRateFor(state, customerId) {
  const customer = state.customers.find((c) => c.id === customerId)
  if (customer?.rateCents) return customer.rateCents
  const last = [...state.invoices]
    .reverse()
    .find((invoice) => invoice.customer.id === customerId && invoice.items.length > 0)
  const lastRate = last?.items[last.items.length - 1]?.rateCents
  if (lastRate) return lastRate
  return state.sender.defaultRateCents
}

/**
 * Umsatz je Rechnungsjahr in Cent (nach Rechnungsdatum), neueste Jahre zuerst.
 * @param {readonly Pick<Invoice, 'date' | 'totalCents'>[]} invoices
 * @returns {{ year: string, cents: number }[]}
 */
export function revenueByYear(invoices) {
  /** @type {Map<string, number>} */
  const sums = new Map()
  for (const invoice of invoices) {
    const year = invoice.date.slice(0, 4)
    sums.set(year, (sums.get(year) ?? 0) + invoice.totalCents)
  }
  return [...sums.entries()]
    .map(([year, cents]) => ({ year, cents }))
    .sort((a, b) => b.year.localeCompare(a.year))
}
