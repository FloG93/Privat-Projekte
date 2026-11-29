import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { buildInvoice, emptyCustomer, emptyState } from '../js/model.js'
import { STORAGE_KEY, exportJson, importJson, loadState, parseState, saveState } from '../js/store.js'

/** Speicher im Arbeitsspeicher, wie localStorage. */
function memoryStorage(/** @type {Record<string, string>} */ initial = {}) {
  /** @type {Record<string, string>} */
  const data = { ...initial }
  return {
    data,
    getItem: (/** @type {string} */ key) => data[key] ?? null,
    setItem: (/** @type {string} */ key, /** @type {string} */ value) => { data[key] = value },
  }
}

function stateWithInvoice() {
  const state = emptyState()
  Object.assign(state.sender, { name: 'Max Muster', street: 'A 1', zip: '1', city: 'B', taxNumber: '1' })
  const customer = emptyCustomer()
  Object.assign(customer, { id: 'k1', name: 'Firma', street: 'S', zip: '2', city: 'C' })
  state.customers.push(customer)
  state.templates.push({ id: 't1', title: 'Beratung', text: 'Beratung vor Ort' })
  state.invoices.push(
    buildInvoice(
      { number: '2026-001', date: '2026-11-29', serviceFrom: '2026-11-28', serviceTo: '', customerId: 'k1',
        items: [{ text: 'Beratung', hours: 1.5, rateCents: 6500 }] },
      state,
    ),
  )
  return state
}

describe('Speichern und Laden', () => {
  it('ohne gespeicherte Daten startet die App leer', () => {
    const { state, persistent } = loadState(memoryStorage())
    assert.deepEqual(state, emptyState())
    assert.equal(persistent, true)
  })
  it('gibt zurück, was gespeichert wurde', () => {
    const storage = memoryStorage()
    const state = stateWithInvoice()
    assert.equal(saveState(state, storage), true)
    assert.deepEqual(loadState(storage).state, state)
  })
  it('ohne Speicher läuft die App weiter, meldet aber „nicht dauerhaft“', () => {
    const { state, persistent } = loadState(null)
    assert.deepEqual(state, emptyState())
    assert.equal(persistent, false)
    assert.equal(saveState(state, null), false)
  })
  it('meldet voll gelaufenen Speicher mit false statt zu werfen', () => {
    const full = { getItem: () => null, setItem: () => { throw new Error('QuotaExceededError') } }
    assert.equal(saveState(emptyState(), full), false)
  })
  it('sichert kaputte Daten, statt sie zu überschreiben', () => {
    const storage = memoryStorage({ [STORAGE_KEY]: '{kaputt' })
    const result = loadState(storage)
    assert.equal(result.recovered, true)
    assert.deepEqual(result.state, emptyState())
    assert.equal(storage.data[`${STORAGE_KEY}.broken`], '{kaputt')
  })
})

describe('Export und Import', () => {
  it('Export und Import sind verlustfrei', () => {
    const state = stateWithInvoice()
    assert.deepEqual(importJson(exportJson(state)), state)
  })
  it('lehnt Unsinn mit verständlicher Meldung ab', () => {
    assert.throws(() => importJson('kein json'), /kein gültiges JSON/)
    assert.throws(() => importJson('[]'), /keine Rechnungs-Sicherung/)
    assert.throws(() => importJson('{"version":2}'), /Version/)
  })
  it('prüft Rechnungen streng', () => {
    const good = JSON.parse(exportJson(stateWithInvoice()))
    const bad = (/** @type {(inv: any) => void} */ mutate) => {
      const copy = structuredClone(good)
      mutate(copy.invoices[0])
      return () => parseState(copy)
    }
    assert.throws(bad((inv) => { inv.number = '' }), /keine Nummer/)
    assert.throws(bad((inv) => { inv.date = '2026-13-01' }), /Datum/)
    assert.throws(bad((inv) => { inv.items = [] }), /keine Positionen/)
    assert.throws(bad((inv) => { inv.items[0].hours = 'viel' }), /ungültigen Stunden/)
    assert.throws(bad((inv) => { inv.items[0].rateCents = 65.5 }), /ungültigen Stunden/)
  })
  it('lehnt doppelte Rechnungsnummern ab', () => {
    const good = JSON.parse(exportJson(stateWithInvoice()))
    good.invoices.push(structuredClone(good.invoices[0]))
    assert.throws(() => parseState(good), /doppelt/)
  })
  it('rechnet die Summe neu, statt einem gespeicherten Wert zu trauen', () => {
    const good = JSON.parse(exportJson(stateWithInvoice()))
    good.invoices[0].totalCents = 1
    assert.equal(parseState(good).invoices[0]?.totalCents, 9750)
  })
  it('ergänzt neue Felder älterer Sicherungen mit Vorgaben', () => {
    const old = { version: 1, sender: { name: 'Max' }, customers: [], templates: [], invoices: [] }
    const state = parseState(old)
    assert.equal(state.sender.name, 'Max')
    assert.equal(state.sender.paymentDays, 14)
    assert.match(state.sender.taxNote, /§ 19 UStG/)
  })
})
