import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { amountCents, fmtEur, fmtQty, stepQty, QTY_MAX, QTY_MIN } from '../js/qty.js'
import { esc, screen01a, screen01b, screen01c, screen06d, screen06e, screen11f, screen11g } from '../js/screens.js'
import { CHECK_INVOICES } from '../js/data.js'

describe('Menge (06)', () => {
  it('Schritte in Halbstunden, begrenzt', () => {
    assert.equal(stepQty(4, 0.5), 4.5)
    assert.equal(stepQty(QTY_MIN, -0.5), QTY_MIN)
    assert.equal(stepQty(QTY_MAX, 0.5), QTY_MAX)
  })
  it('deutsche Formate', () => {
    assert.equal(fmtQty(0.5), '0,5')
    assert.equal(fmtEur(amountCents(4, 4500)), '180,00\u00a0€')
    assert.equal(fmtEur(79730), '797,30\u00a0€')
  })
})

describe('Bildschirme', () => {
  it('Suchfeld erst ab 8 Kunden (01)', () => {
    assert.match(screen01a(), /Kunde suchen/)
    assert.doesNotMatch(screen01a({ open: [], other: [{ name: 'A', meta: '' }] }), /Kunde suchen/)
  })
  it('leerer Zustand und Varianten rendern', () => {
    assert.match(screen01c(), /Noch keine Kunden/)
    assert.match(screen01b(), /Offene Rechnung/)
  })
  it('06: Nein-speichern kostet keinen zusätzlichen Schritt, Undo steht oben', () => {
    const html = screen06d({ qty: 4, day: 0, undo: true })
    assert.match(html, /Nein, speichern/)
    assert.ok(html.indexOf('Rückgängig') < html.indexOf('Wie lange?'), 'Rückgängig steht vor/über der Frage-Überschrift')
    assert.match(screen06e({ qty: 0.5, day: 1 }), /0,5/)
  })
  it('11: § und 35a bleiben zusammen; Firmenkunde ohne § 35a-Betrag', () => {
    assert.match(screen11f(), /§&nbsp;35a&nbsp;EStG/)
    const firma = screen11g(/** @type {any} */ (CHECK_INVOICES[1])).replace(/\s+/g, ' ')
    assert.match(firma, /Entfällt bei Firmenkunden/)
  })
  it('Nutzertext wird escaped', () => {
    assert.equal(esc('<b>"&'), '&lt;b&gt;&quot;&amp;')
    assert.doesNotMatch(screen01a({ open: [{ name: '<img src=x>', since: '', pos: 1 }], other: [] }), /<img/)
  })
})
