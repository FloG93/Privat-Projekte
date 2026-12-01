/**
 * Übernahme der Daten aus der ersten Fassung (`rechnung.v1` im localStorage)
 * in die neue Datenablage. Rein: liefert Änderungen für `repo.apply`, schreibt
 * selbst nichts. Die Archiv-PDFs der Altrechnungen entstehen im Browser
 * (`ui/import-legacy.js`), weil jsPDF dort läuft.
 *
 * Alte Rechnungen bleiben, was sie waren: Kleinunternehmer-Rechnungen mit
 * genau der damaligen Summe.
 */

import { invoiceTotals } from './calc.js'
import { parseHours, parseMoney } from './format.js'
import { parseDraft, parseState } from './legacy-store.js'
import { DEFAULT_COMPANY, newId, newOpenInvoice } from './model.js'

/** @typedef {import('./repo.js').Change} Change */
/** @typedef {import('./model-legacy.js').Invoice} LegacyInvoice */
/** @typedef {import('./model-legacy.js').Sender} LegacySender */
/** @typedef {import('./model-legacy.js').Customer} LegacyCustomer */
/** @typedef {import('./model.js').Company} Company */
/** @typedef {import('./model.js').Customer} Customer */
/** @typedef {import('./model.js').Invoice} Invoice */
/** @typedef {import('./model.js').Position} Position */

/** Wert von `settings.app.migratedFrom` nach der Übernahme. */
export const MIGRATION_MARK = 'rechnung.v1'

/**
 * Firma oder Privatperson? Eine Rechtsform im Namen spricht für eine Firma.
 * @param {string} name
 * @returns {'private' | 'business'}
 */
export function guessCustomerKind(name) {
  return /\b(GmbH|AG|KG|OHG|UG|GbR)\b|e\.\s?K\./i.test(name) ? 'business' : 'private'
}

/**
 * @param {LegacySender} sender
 * @returns {Company}
 */
function toCompany(sender) {
  return {
    ...DEFAULT_COMPANY,
    name: sender.name,
    street: sender.street,
    zip: sender.zip,
    city: sender.city,
    email: sender.email,
    phone: sender.phone,
    taxNumber: sender.taxNumber,
    iban: sender.iban,
    bic: sender.bic,
    bank: sender.bank,
    paymentDays: sender.paymentDays,
    startNumber: sender.startNumber,
    intro: sender.intro,
    closing: sender.closing,
    smallBusinessNote: sender.taxNote,
    taxPeriods: [{ from: '2000-01-01', mode: 'small' }],
  }
}

/**
 * @param {LegacyCustomer} customer
 * @returns {Customer}
 */
function toCustomer(customer) {
  return {
    id: customer.id,
    name: customer.name,
    contact: customer.contact,
    street: customer.street,
    zip: customer.zip,
    city: customer.city,
    customerNumber: customer.customerNumber,
    email: '',
    phone: '',
    kind: guessCustomerKind(customer.name),
    blocked: false,
    paymentDays: customer.paymentDays,
  }
}

/**
 * @param {LegacyInvoice} legacy
 * @returns {Invoice}
 */
function toInvoice(legacy) {
  const date = legacy.serviceTo || legacy.serviceFrom
  /** @type {Position[]} */
  const positions = legacy.items.map((item, index) => ({
    id: `${legacy.id}-p${index + 1}`,
    kind: 'work',
    text: item.text,
    unit: 'Std.',
    quantity: item.hours,
    unitCents: item.rateCents,
    vatRate: 0,
    labor: true,
    date,
    catalogId: null,
    helper: null,
    pairedWith: null,
  }))
  return {
    id: legacy.id,
    status: 'issued',
    customerId: legacy.customer.id,
    title: '',
    positions,
    number: legacy.number,
    date: legacy.date,
    taxMode: 'small',
    paymentDays: legacy.paymentDays,
    company: toCompany(legacy.sender),
    customer: toCustomer(legacy.customer),
    totals: invoiceTotals(positions, 'small'),
    cancels: null,
    legacy: true,
    pdfId: null,
  }
}

/**
 * Wandelt die alten Daten in Änderungen für die neue Ablage um.
 * @param {unknown} raw Inhalt von `rechnung.v1` (geparstes JSON)
 * @param {unknown} draftRaw Inhalt von `rechnung.draft.v1` oder null
 * @param {{ deviceId: string, now: Date }} opts
 * @returns {{ changes: Change[], legacyInvoices: LegacyInvoice[], warnings: string[] }}
 */
export function migrateLegacy(raw, draftRaw, { deviceId, now }) {
  const state = parseState(raw)
  /** @type {string[]} */
  const warnings = []
  /** @type {Change[]} */
  const changes = []
  const at = now.toISOString()

  changes.push({ store: 'settings', op: 'put', record: { id: 'company', ...toCompany(state.sender) } })
  for (const customer of state.customers) {
    changes.push({ store: 'customers', op: 'put', record: toCustomer(customer) })
    if (customer.rateCents !== null) {
      warnings.push(`${customer.name || 'Ein Kunde'} hatte einen eigenen Stundensatz. Den gibt es so nicht mehr – bei Bedarf eine eigene Tätigkeit mit diesem Preis anlegen.`)
    }
  }
  for (const template of state.templates) {
    if (template.text.trim() === '') continue
    changes.push({
      store: 'catalog',
      op: 'put',
      record: { id: template.id, kind: 'work', text: template.text, unit: 'Std.', unitCents: state.sender.defaultRateCents, vatRate: 19, labor: true, helperRateCents: null },
    })
  }
  if (state.templates.length > 0 && state.sender.defaultRateCents === 0) {
    warnings.push('Die übernommenen Tätigkeiten haben noch keinen Preis. Bitte unter „Stammdaten → Tätigkeiten“ ergänzen.')
  }
  for (const legacy of state.invoices) {
    const invoice = toInvoice(legacy)
    changes.push({ store: 'invoices', op: 'put', record: { ...invoice, createdAt: legacy.createdAt || at } })
    if (legacy.items.some((item) => Math.round(item.hours * 100) !== item.hours * 100)) {
      warnings.push(`Rechnung ${legacy.number} enthält Stunden mit mehr als zwei Nachkommastellen. Sie bleibt unverändert, wie sie verschickt wurde.`)
    }
    if (invoice.totals?.gross !== legacy.totalCents) {
      warnings.push(`Rechnung ${legacy.number}: Die neu gerechnete Summe weicht von der gespeicherten ab. Bitte prüfen.`)
    }
    if (legacy.paidOn !== '') {
      changes.push({ store: 'payments', op: 'put', record: { id: `${legacy.id}-zahlung`, invoiceId: legacy.id, date: legacy.paidOn, cents: legacy.totalCents } })
    }
  }

  const draft = draftRaw === null || draftRaw === undefined ? null : parseDraft(draftRaw)
  if (draft && draft.items.some((item) => item.text.trim() !== '' || item.hours.trim() !== '')) {
    const open = newOpenInvoice(draft.customerId)
    for (const item of draft.items) {
      if (item.text.trim() === '' && item.hours.trim() === '') continue
      open.positions.push({
        id: newId(),
        kind: 'work',
        text: item.text.trim(),
        unit: 'Std.',
        quantity: parseHours(item.hours) ?? 0,
        unitCents: parseMoney(item.rate) ?? 0,
        vatRate: 19,
        labor: true,
        date: draft.serviceTo || draft.serviceFrom || at.slice(0, 10),
        catalogId: null,
        helper: null,
        pairedWith: null,
      })
    }
    changes.push({ store: 'invoices', op: 'put', record: open })
  }

  changes.push({ store: 'settings', op: 'put', record: { id: 'app', deviceId, migratedFrom: MIGRATION_MARK, migratedAt: at } })
  return { changes, legacyInvoices: state.invoices, warnings }
}
