import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { DEFAULT_COMPANY } from '../js/model.js'
import { PLACEHOLDERS, fillTemplate, textValues } from '../js/share-text.js'

const E = '\u00a0€'
const invoice = /** @type {import('../js/model.js').Invoice} */ (/** @type {unknown} */ ({
  id: 'r1', status: 'issued', number: '2026-007', date: '2026-11-02', paymentDays: 14,
  totals: { gross: 35105 }, customer: { name: 'Familie Berger' }, company: { name: 'Felix GmbH' },
}))

describe('Begleittexte', () => {
  it('Werte: Betrag, Offen (nach Teilzahlung), Fälligkeit, Tage überfällig', () => {
    const v = textValues(invoice, [{ id: 'z', invoiceId: 'r1', date: '2026-11-20', cents: 10000 }], '2026-11-26')
    assert.deepEqual(v, {
      kunde: 'Familie Berger', nummer: '2026-007', datum: '02.11.2026', betrag: `351,05${E}`,
      offen: `251,05${E}`, faellig: '16.11.2026', tage: '10', firma: 'Felix GmbH',
    })
  })
  it('noch nicht fällig: 0 Tage statt negativ', () => {
    assert.equal(textValues(invoice, [], '2026-11-03').tage, '0')
  })
  it('setzt ein, lässt Unbekanntes stehen, groß/klein egal', () => {
    assert.equal(fillTemplate('Rechnung {nummer} über {Betrag} {unbekannt}\n\n', { nummer: '1', betrag: '2' }), 'Rechnung 1 über 2 {unbekannt}')
  })
  it('die Vorgabetexte benutzen nur bekannte Platzhalter', () => {
    for (const text of [DEFAULT_COMPANY.shareText, DEFAULT_COMPANY.reminderText]) {
      for (const [, key] of text.matchAll(/\{([^}]+)\}/g)) assert.ok(PLACEHOLDERS.includes(/** @type {any} */ (key)), key)
    }
  })
  it('Namen aus dem Objekt-Unterbau sind keine Platzhalter', () => {
    assert.equal(fillTemplate('{constructor} {toString} {kunde}', { kunde: 'Berger' }), '{constructor} {toString} Berger')
  })
})
