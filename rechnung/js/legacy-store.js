/**
 * ALTBESTAND: Speicher der ersten Fassung (`rechnung.v1` im localStorage).
 * Bleibt zum Lesen und Prüfen alter Daten und Sicherungen (Übernahme).
 *
 * Speichern, Laden, Export und Import.
 *
 * Alles liegt in einem Dokument unter `rechnung.v1` im localStorage. Gespeichert
 * wird bei jeder Änderung. Nichts hier wirft nach außen, wo die App weiterlaufen
 * muss (kein Speicher, Quota voll, kaputte Daten): Kaputte Daten bleiben unter
 * `rechnung.v1.broken` gesichert, statt überschrieben zu werden.
 *
 * Das Datenformat darf nur abwärtskompatibel wachsen (neue Felder mit
 * Vorgabewert in `parseState`), sonst verlieren Nutzer ihre Rechnungen.
 */

import { totalCents } from './calc-legacy.js'
import { isValidDate } from './format.js'
import { emptyCustomer, emptySender, emptyState } from './model-legacy.js'

/** @typedef {import('./model-legacy.js').AppState} AppState */
/** @typedef {import('./model-legacy.js').Sender} Sender */
/** @typedef {import('./model-legacy.js').Customer} Customer */
/** @typedef {import('./model-legacy.js').Invoice} Invoice */
/** @typedef {Pick<Storage, 'getItem' | 'setItem'>} StorageLike */
/** @typedef {Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>} DraftStorage */

export const STORAGE_KEY = 'rechnung.v1'
const BROKEN_KEY = `${STORAGE_KEY}.broken`
/** Halb ausgefülltes Formular „Neue Rechnung“ – getrennt von den Rechnungen. */
export const DRAFT_KEY = 'rechnung.draft.v1'

/** @returns {(StorageLike & DraftStorage) | null} */
function defaultStorage() {
  try {
    return globalThis.localStorage ?? null
  } catch {
    // Privates Fenster oder blockierte Website-Daten.
    return null
  }
}

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * @param {unknown} value
 * @param {string} fallback
 * @returns {string}
 */
function str(value, fallback = '') {
  return typeof value === 'string' ? value : fallback
}

/**
 * @param {unknown} value
 * @param {number} fallback
 * @returns {number}
 */
function num(value, fallback) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : fallback
}

/**
 * @param {unknown} value
 * @returns {number | null}
 */
function numOrNull(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null
}

/**
 * @param {unknown} raw
 * @returns {Sender}
 */
function parseSender(raw) {
  const base = emptySender()
  if (!isRecord(raw)) return base
  return {
    name: str(raw['name']),
    street: str(raw['street']),
    zip: str(raw['zip']),
    city: str(raw['city']),
    email: str(raw['email']),
    phone: str(raw['phone']),
    taxNumber: str(raw['taxNumber']),
    iban: str(raw['iban']),
    bic: str(raw['bic']),
    bank: str(raw['bank']),
    paymentDays: Math.round(num(raw['paymentDays'], base.paymentDays)),
    startNumber: Math.max(1, Math.round(num(raw['startNumber'], base.startNumber))),
    defaultRateCents: Math.round(num(raw['defaultRateCents'], 0)),
    intro: str(raw['intro'], base.intro),
    closing: str(raw['closing'], base.closing),
    taxNote: str(raw['taxNote'], base.taxNote),
  }
}

/**
 * @param {unknown} raw
 * @returns {Customer}
 */
function parseCustomer(raw) {
  const base = emptyCustomer()
  if (!isRecord(raw)) throw new Error('Ein Kunde ist kein Objekt.')
  const rate = numOrNull(raw['rateCents'])
  const days = numOrNull(raw['paymentDays'])
  return {
    id: str(raw['id'], base.id) || base.id,
    name: str(raw['name']),
    contact: str(raw['contact']),
    street: str(raw['street']),
    zip: str(raw['zip']),
    city: str(raw['city']),
    customerNumber: str(raw['customerNumber']),
    rateCents: rate === null ? null : Math.round(rate),
    paymentDays: days === null ? null : Math.round(days),
  }
}

/**
 * Rechnungen werden streng geprüft: Sie sind rechtlich relevant, eine kaputte
 * Zeile darf nicht stillschweigend zu einer falschen Rechnung werden.
 * @param {unknown} raw
 * @param {number} index
 * @returns {Invoice}
 */
function parseInvoice(raw, index) {
  const where = `Rechnung ${index + 1}`
  if (!isRecord(raw)) throw new Error(`${where} ist kein Objekt.`)
  const number = str(raw['number'])
  if (number === '') throw new Error(`${where} hat keine Nummer.`)
  const date = str(raw['date'])
  if (!isValidDate(date)) throw new Error(`${where} (${number}) hat kein gültiges Datum.`)
  const serviceFrom = str(raw['serviceFrom'], date)
  const serviceTo = str(raw['serviceTo'])
  if (!isValidDate(serviceFrom) || (serviceTo !== '' && !isValidDate(serviceTo))) {
    throw new Error(`${where} (${number}) hat ein ungültiges Leistungsdatum.`)
  }
  const rawItems = raw['items']
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    throw new Error(`${where} (${number}) hat keine Positionen.`)
  }
  const items = rawItems.map((item) => {
    if (!isRecord(item)) throw new Error(`${where} (${number}) hat eine ungültige Position.`)
    const hours = item['hours']
    const rateCents = item['rateCents']
    if (
      typeof hours !== 'number' || !Number.isFinite(hours) || hours < 0 ||
      typeof rateCents !== 'number' || !Number.isInteger(rateCents) || rateCents < 0
    ) {
      throw new Error(`${where} (${number}) hat eine Position mit ungültigen Stunden oder Satz.`)
    }
    return { text: str(item['text']), hours, rateCents }
  })
  const paidOn = str(raw['paidOn'])
  if (paidOn !== '' && !isValidDate(paidOn)) throw new Error(`${where} (${number}) hat ein ungültiges Zahlungsdatum.`)
  const sender = parseSender(raw['sender'])
  return {
    id: str(raw['id']) || `import-${index}`,
    number,
    date,
    serviceFrom,
    serviceTo,
    sender,
    customer: parseCustomer(raw['customer']),
    items,
    paymentDays: Math.round(num(raw['paymentDays'], sender.paymentDays)),
    // Die Summe wird neu gerechnet: ein falsch gespeicherter Wert darf nicht
    // von der PDF abweichen.
    totalCents: totalCents(items),
    paidOn,
    createdAt: str(raw['createdAt']),
  }
}

/**
 * Prüft ein Dokument und macht daraus einen Zustand. Wirft bei Unsinn einen
 * Fehler mit verständlicher Meldung (für den Import). Fehlende neue Felder
 * werden mit Vorgaben ergänzt.
 * @param {unknown} raw
 * @returns {AppState}
 */
export function parseState(raw) {
  if (!isRecord(raw)) throw new Error('Das ist keine Rechnungs-Sicherung.')
  if (raw['version'] !== 1) throw new Error('Unbekannte Version der Sicherung.')
  const customers = Array.isArray(raw['customers']) ? raw['customers'].map(parseCustomer) : []
  const templates = Array.isArray(raw['templates'])
    ? raw['templates'].filter(isRecord).map((t, i) => ({
        id: str(t['id']) || `vorlage-${i}`,
        title: str(t['title']),
        text: str(t['text']),
      }))
    : []
  const invoices = Array.isArray(raw['invoices']) ? raw['invoices'].map(parseInvoice) : []
  const numbers = new Set()
  for (const invoice of invoices) {
    if (numbers.has(invoice.number)) throw new Error(`Die Rechnungsnummer ${invoice.number} kommt doppelt vor.`)
    numbers.add(invoice.number)
  }
  return { version: 1, sender: parseSender(raw['sender']), customers, templates, invoices }
}

/**
 * Lädt den Zustand. Ohne Speicher oder bei kaputten Daten startet die App
 * leer; kaputter Text bleibt unter `rechnung.v1.broken` gesichert.
 * @param {StorageLike | null} [storage] Standard: localStorage
 * @returns {{ state: AppState, persistent: boolean, recovered: boolean }}
 */
export function loadState(storage = defaultStorage()) {
  if (!storage) return { state: emptyState(), persistent: false, recovered: false }
  let text = null
  try {
    text = storage.getItem(STORAGE_KEY)
  } catch {
    return { state: emptyState(), persistent: false, recovered: false }
  }
  if (text === null) return { state: emptyState(), persistent: true, recovered: false }
  try {
    return { state: parseState(JSON.parse(text)), persistent: true, recovered: false }
  } catch {
    try {
      storage.setItem(BROKEN_KEY, text)
    } catch {
      // Die Sicherung ist ein Extra – ohne sie geht es trotzdem weiter.
    }
    return { state: emptyState(), persistent: true, recovered: true }
  }
}

/**
 * @param {AppState} state
 * @param {StorageLike | null} [storage] Standard: localStorage
 * @returns {boolean} false, wenn nicht gespeichert werden konnte
 */
export function saveState(state, storage = defaultStorage()) {
  if (!storage) return false
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(state))
    return true
  } catch {
    return false
  }
}

/**
 * @param {AppState} state
 * @returns {string} lesbares JSON für die Sicherungsdatei
 */
export function exportJson(state) {
  return JSON.stringify(state, null, 2)
}

/**
 * Liest eine Sicherungsdatei. Wirft bei Fehlern mit verständlicher Meldung.
 * @param {string} text
 * @returns {AppState}
 */
export function importJson(text) {
  let raw
  try {
    raw = JSON.parse(text)
  } catch {
    throw new Error('Die Datei ist kein gültiges JSON.')
  }
  return parseState(raw)
}

/**
 * Formular „Neue Rechnung“ als Text, so wie es getippt wurde. `…Touched` merkt,
 * was jemand selbst geändert hat – nur das Übrige wird aus den Stammdaten
 * vorbelegt.
 * @typedef {object} FormDraft
 * @property {string} customerId
 * @property {string} number
 * @property {boolean} numberTouched
 * @property {string} date
 * @property {boolean} dateTouched
 * @property {string} serviceFrom
 * @property {string} serviceTo
 * @property {{ text: string, hours: string, rate: string, rateTouched: boolean }[]} items
 */

/**
 * @param {unknown} raw
 * @returns {FormDraft | null} null, wenn es kein brauchbarer Entwurf ist
 */
export function parseDraft(raw) {
  if (!isRecord(raw) || !Array.isArray(raw['items']) || raw['items'].length === 0) return null
  const items = raw['items'].filter(isRecord).map((item) => ({
    text: str(item['text']),
    hours: str(item['hours']),
    rate: str(item['rate']),
    rateTouched: item['rateTouched'] === true,
  }))
  if (items.length === 0) return null
  return {
    customerId: str(raw['customerId']),
    number: str(raw['number']),
    numberTouched: raw['numberTouched'] === true,
    date: str(raw['date']),
    dateTouched: raw['dateTouched'] === true,
    serviceFrom: str(raw['serviceFrom']),
    serviceTo: str(raw['serviceTo']),
    items,
  }
}

/**
 * @param {DraftStorage | null} [storage] Standard: localStorage
 * @returns {FormDraft | null}
 */
export function loadDraft(storage = defaultStorage()) {
  try {
    const text = storage?.getItem(DRAFT_KEY) ?? null
    return text === null ? null : parseDraft(JSON.parse(text))
  } catch {
    return null
  }
}

/**
 * @param {FormDraft} draft
 * @param {DraftStorage | null} [storage] Standard: localStorage
 */
export function saveDraft(draft, storage = defaultStorage()) {
  try {
    storage?.setItem(DRAFT_KEY, JSON.stringify(draft))
  } catch {
    // Der Entwurf ist eine Bequemlichkeit – ohne ihn geht nichts verloren, was gespeichert war.
  }
}

/** @param {DraftStorage | null} [storage] Standard: localStorage */
export function clearDraft(storage = defaultStorage()) {
  try {
    storage?.removeItem(DRAFT_KEY)
  } catch {
    // siehe saveDraft
  }
}
