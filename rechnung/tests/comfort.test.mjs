import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { parseAmount } from '../js/format.js'
import { byUsage, changePosition, helperPosition, matchesSearch, newOpenInvoice, positionFromEntry } from '../js/model.js'

/** @param {string} id @param {string} text @returns {import('../js/model.js').CatalogEntry} */
const entry = (id, text) => ({ id, kind: 'work', text, unit: 'Std.', unitCents: 4500, vatRate: 19, labor: true, helperRateCents: null })
const hecke = entry('h', 'Heckenschnitt')
const rasen = entry('r', 'Rasen mähen')
const baum = entry('b', 'Baum fällen')

describe('Menge eintippen', () => {
  it('liest Komma, Punkt und Uhrzeit, rundet auf zwei Stellen', () => {
    assert.equal(parseAmount('137', 'km'), 137)
    assert.equal(parseAmount('12,75', 'm²'), 12.75)
    assert.equal(parseAmount('12.75', 'm²'), 12.75)
    assert.equal(parseAmount('1:30', 'Std.'), 1.5)
    assert.equal(parseAmount('0,333', 'm³'), 0.33)
  })
  it('weist Unsinn, Leeres und Negatives ab', () => {
    for (const text of ['', 'abc', '-3', '1:30']) assert.equal(parseAmount(text, 'km'), null, text)
  })
})

describe('Position ändern', () => {
  const own = positionFromEntry(hecke, 4, '2026-12-01')
  const helper = helperPosition(own, 2, 4, 3500)
  it('Helferzeile zieht bei Datum und Text mit, Menge und Preis bleiben ihre eigenen', () => {
    const [a, b] = changePosition([own, helper], { ...own, text: 'Hecke hinten', date: '2026-11-28', quantity: 3, unitCents: 5000 })
    assert.deepEqual([a?.text, a?.date, a?.quantity, a?.unitCents], ['Hecke hinten', '2026-11-28', 3, 5000])
    assert.deepEqual([b?.text, b?.date, b?.quantity, b?.unitCents], ['Hecke hinten – Helfer', '2026-11-28', 8, 3500])
  })
  it('eine eigens geänderte Helferzeile bleibt, wie sie ist', () => {
    const other = { ...helper, text: 'Aushilfe', date: '2026-12-02' }
    assert.deepEqual(changePosition([own, other], { ...own, date: '2026-11-28', text: 'X' })[1], other)
  })
})

describe('Häufiges zuerst', () => {
  it('zählt das letzte Jahr, ohne Stornos und Helfer, sonst alphabetisch', () => {
    const at = (/** @type {typeof hecke} */ e, /** @type {string} */ date) => positionFromEntry(e, 1, date)
    const invoices = [
      { cancels: null, positions: [at(rasen, '2026-10-01'), at(rasen, '2026-11-01'), at(hecke, '2026-11-01')] },
      { cancels: null, positions: [at(baum, '2024-01-01'), at(baum, '2024-01-02'), at(baum, '2024-01-03')] },
      { cancels: 'x', positions: [at(hecke, '2026-11-01'), at(hecke, '2026-11-02')] },
    ]
    assert.deepEqual(byUsage([hecke, rasen, baum], invoices, '2026-12-01').map((e) => e.id), ['r', 'h', 'b'])
    assert.deepEqual(byUsage([hecke, rasen, baum], [], '2026-12-01').map((e) => e.id), ['b', 'h', 'r'])
  })
})

describe('Suche im Büro', () => {
  const invoice = { ...newOpenInvoice('k1', 'Garten hinten'), number: '2026-007', positions: [positionFromEntry(hecke, 1, '2026-12-01')] }
  it('findet Kunde, Nummer, Name und Tätigkeit, jedes Wort muss passen', () => {
    for (const query of ['berger', '007', 'GARTEN', 'hecken', 'berger 2026']) assert.equal(matchesSearch(invoice, 'Familie Berger', query), true, query)
    assert.equal(matchesSearch(invoice, 'Familie Berger', 'berger 2025'), false)
  })
})
