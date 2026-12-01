import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  buildInvoice, defaultRateFor, emptyCustomer, emptySender, emptyState, revenueByYear,
  senderMissing, suggestNumber, validateDraft,
} from '../js/model-legacy.js'

/** Ein Zustand mit vollständigen Stammdaten und einem Kunden. */
function readyState() {
  const state = emptyState()
  Object.assign(state.sender, {
    name: 'Max Muster', street: 'Hauptstr. 1', zip: '12345', city: 'Musterstadt', taxNumber: '12/345/67890',
  })
  const customer = emptyCustomer()
  Object.assign(customer, { id: 'k1', name: 'Beispiel GmbH', street: 'Weg 2', zip: '54321', city: 'Berlin' })
  state.customers.push(customer)
  return state
}

/**
 * @param {import('../js/model-legacy.js').AppState} state
 * @returns {import('../js/model-legacy.js').Customer} der erste Kunde
 */
function customerOf(state) {
  const customer = state.customers[0]
  if (!customer) throw new Error('kein Kunde')
  return customer
}

/** @returns {import('../js/model-legacy.js').Draft} */
function goodDraft() {
  return {
    number: '2026-001',
    date: '2026-11-29',
    serviceFrom: '2026-11-28',
    serviceTo: '',
    customerId: 'k1',
    items: [{ text: 'Beratung', hours: 2, rateCents: 6500 }],
  }
}

describe('suggestNumber', () => {
  it('beginnt mit 001', () => {
    assert.equal(suggestNumber([], '2026-11-29'), '2026-001')
  })
  it('zählt die höchste Nummer des Jahres hoch', () => {
    const invoices = [{ number: '2026-001' }, { number: '2026-007' }, { number: '2025-099' }]
    assert.equal(suggestNumber(invoices, '2026-11-29'), '2026-008')
    assert.equal(suggestNumber(invoices, '2025-01-02'), '2025-100')
  })
  it('beginnt im neuen Jahr wieder bei 001', () => {
    assert.equal(suggestNumber([{ number: '2026-012' }], '2027-01-03'), '2027-001')
  })
  it('nutzt die Startnummer, wenn es im Jahr noch nichts gibt', () => {
    assert.equal(suggestNumber([], '2026-03-01', 12), '2026-012')
    assert.equal(suggestNumber([{ number: '2026-015' }], '2026-03-01', 12), '2026-016')
  })
  it('ignoriert Nummern in anderem Format', () => {
    assert.equal(suggestNumber([{ number: 'R-17' }, { number: '2026-abc' }], '2026-05-05'), '2026-001')
  })
})

describe('senderMissing', () => {
  it('nennt fehlende Pflichtangaben', () => {
    assert.deepEqual(senderMissing(emptySender()), ['Name', 'Straße und Hausnummer', 'PLZ', 'Ort', 'Steuernummer'])
    assert.deepEqual(senderMissing(readyState().sender), [])
  })
})

describe('validateDraft', () => {
  it('lässt eine vollständige Rechnung durch', () => {
    assert.deepEqual(validateDraft(goodDraft(), readyState()), [])
  })
  it('verlangt einen Kunden', () => {
    const errors = validateDraft({ ...goodDraft(), customerId: '' }, readyState())
    assert.ok(errors.some((e) => e.includes('Kunden')))
  })
  it('verlangt Stammdaten des Absenders', () => {
    const errors = validateDraft(goodDraft(), { ...readyState(), sender: emptySender() })
    assert.ok(errors.some((e) => e.includes('Steuernummer')))
  })
  it('weist doppelte Rechnungsnummern ab', () => {
    const state = readyState()
    state.invoices.push(buildInvoice(goodDraft(), state))
    const errors = validateDraft(goodDraft(), state)
    assert.ok(errors.some((e) => e.includes('gibt es schon')))
  })
  it('prüft jede Position', () => {
    const draft = { ...goodDraft(), items: [{ text: ' ', hours: null, rateCents: 0 }] }
    const errors = validateDraft(draft, readyState())
    assert.equal(errors.filter((e) => e.startsWith('Position 1')).length, 3)
  })
  it('verlangt mindestens eine Position', () => {
    const errors = validateDraft({ ...goodDraft(), items: [] }, readyState())
    assert.ok(errors.some((e) => e.includes('mindestens eine Position')))
  })
  it('weist eine IBAN mit falscher Prüfsumme ab, eine leere nicht', () => {
    const state = readyState()
    state.sender.iban = 'DE89 3704 0044 0532 0130 01'
    assert.ok(validateDraft(goodDraft(), state).some((e) => e.includes('IBAN')))
    state.sender.iban = 'DE89 3704 0044 0532 0130 00'
    assert.deepEqual(validateDraft(goodDraft(), state), [])
    state.sender.iban = ''
    assert.deepEqual(validateDraft(goodDraft(), state), [])
  })
  it('prüft Daten und Zeitraum', () => {
    const base = goodDraft()
    assert.ok(validateDraft({ ...base, date: '2026-02-30' }, readyState()).length > 0)
    assert.ok(validateDraft({ ...base, serviceFrom: '' }, readyState()).length > 0)
    assert.ok(validateDraft({ ...base, serviceTo: '2026-11-01' }, readyState()).length > 0)
    assert.deepEqual(validateDraft({ ...base, serviceTo: '2026-11-30' }, readyState()), [])
  })
})

describe('buildInvoice', () => {
  it('rechnet die Summe und kopiert Absender und Kunde', () => {
    const state = readyState()
    const invoice = buildInvoice(
      { ...goodDraft(), items: [{ text: ' Beratung ', hours: 1.5, rateCents: 6500 }, { text: 'Doku', hours: 1, rateCents: 5000 }] },
      state,
      new Date('2026-11-29T10:00:00Z'),
    )
    assert.equal(invoice.totalCents, 9750 + 5000)
    assert.equal(invoice.items[0]?.text, 'Beratung')
    assert.equal(invoice.createdAt, '2026-11-29T10:00:00.000Z')
    // Kopie: spätere Änderung am Stammsatz verändert die Rechnung nicht.
    state.sender.name = 'Anderer Name'
    customerOf(state).name = 'Andere Firma'
    assert.equal(invoice.sender.name, 'Max Muster')
    assert.equal(invoice.customer.name, 'Beispiel GmbH')
  })
  it('rundet Stunden auf zwei Stellen, damit die Tabelle nachrechenbar bleibt', () => {
    const invoice = buildInvoice({ ...goodDraft(), items: [{ text: 'A', hours: 4 / 3, rateCents: 6500 }] }, readyState())
    assert.equal(invoice.items[0]?.hours, 1.33)
    assert.equal(invoice.totalCents, 8645)
  })
  it('nimmt das Zahlungsziel des Kunden, sonst das Standard-Ziel', () => {
    const state = readyState()
    assert.equal(buildInvoice(goodDraft(), state).paymentDays, 14)
    customerOf(state).paymentDays = 30
    assert.equal(buildInvoice(goodDraft(), state).paymentDays, 30)
    customerOf(state).paymentDays = 0
    assert.equal(buildInvoice(goodDraft(), state).paymentDays, 0)
  })
})

describe('defaultRateFor', () => {
  it('bevorzugt den festen Satz des Kunden', () => {
    const state = readyState()
    customerOf(state).rateCents = 7000
    state.sender.defaultRateCents = 5000
    assert.equal(defaultRateFor(state, 'k1'), 7000)
  })
  it('nimmt sonst den Satz der letzten Rechnung an diesen Kunden', () => {
    const state = readyState()
    state.sender.defaultRateCents = 5000
    state.invoices.push(buildInvoice(goodDraft(), state))
    assert.equal(defaultRateFor(state, 'k1'), 6500)
  })
  it('nimmt sonst den Standardsatz, sonst 0', () => {
    const state = readyState()
    assert.equal(defaultRateFor(state, 'k1'), 0)
    state.sender.defaultRateCents = 5000
    assert.equal(defaultRateFor(state, 'k1'), 5000)
  })
})

describe('revenueByYear', () => {
  it('summiert je Jahr, neueste zuerst', () => {
    const rows = revenueByYear([
      { date: '2025-12-30', totalCents: 1000 },
      { date: '2026-01-02', totalCents: 2000 },
      { date: '2026-05-05', totalCents: 500 },
    ])
    assert.deepEqual(rows, [{ year: '2026', cents: 2500 }, { year: '2025', cents: 1000 }])
  })
})
