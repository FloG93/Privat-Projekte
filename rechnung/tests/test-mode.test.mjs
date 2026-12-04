import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { isTestMode, testFileName, withTestMode } from '../js/test-mode.js'

describe('Testmodus', () => {
  it('erkennt ?test, egal mit welchem Wert', () => {
    assert.equal(isTestMode('?test'), true)
    assert.equal(isTestMode('?x=1&test=1'), true)
    assert.equal(isTestMode(''), false)
    assert.equal(isTestMode('?testen'), false)
  })
  it('Adresse ein und aus, der Hash bleibt', () => {
    const base = 'https://example.org/Privat-Projekte/rechnung/#/buero/rechnungen'
    const on = withTestMode(base, true)
    assert.equal(on, 'https://example.org/Privat-Projekte/rechnung/?test#/buero/rechnungen')
    assert.equal(withTestMode(on, false), base)
  })
  it('Dateien bekommen TEST_ vorne, nur einmal', () => {
    assert.equal(testFileName('Rechnung_2026-001.pdf', true), 'TEST_Rechnung_2026-001.pdf')
    assert.equal(testFileName('TEST_a.pdf', true), 'TEST_a.pdf')
    assert.equal(testFileName('a.pdf', false), 'a.pdf')
  })
})
