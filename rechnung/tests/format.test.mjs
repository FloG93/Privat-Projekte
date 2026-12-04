import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  addDays, daysText, formatDate, formatHours, formatIban, formatMoney, isValidDate, isValidIban, moneyInput,
  parseHours, parseMoney, parseNum, roundHours, todayISO, localDate,
} from '../js/format.js'

describe('parseNum', () => {
  it('liest deutsches Komma und englischen Punkt', () => {
    assert.equal(parseNum('12,5'), 12.5)
    assert.equal(parseNum('12.5'), 12.5)
    assert.equal(parseNum('1.234,5'), 1234.5)
  })
  it('liest einen Punkt vor genau drei Ziffern als Tausenderpunkt', () => {
    assert.equal(parseNum('1.234'), 1234)
    assert.equal(parseNum('1.234.567'), 1234567)
  })
  it('liefert null bei leer und Unsinn', () => {
    assert.equal(parseNum(''), null)
    assert.equal(parseNum('  '), null)
    assert.equal(parseNum('abc'), null)
    assert.equal(parseNum('1,2,3'), null)
  })
})

describe('parseHours', () => {
  it('liest Dezimalstunden und h:mm', () => {
    assert.equal(parseHours('1,5'), 1.5)
    assert.equal(parseHours('1:30'), 1.5)
    assert.equal(parseHours('0:45'), 0.75)
    assert.equal(parseHours('8'), 8)
  })
  it('rundet auf zwei Nachkommastellen, damit Tabelle und Summe zusammenpassen', () => {
    assert.equal(parseHours('1:20'), 1.33)
    assert.equal(parseHours('0:10'), 0.17)
    assert.equal(parseHours('0,333'), 0.33)
    assert.equal(roundHours(1 / 3), 0.33)
  })
  it('liest einen einzelnen Punkt immer als Komma (Stunden haben keine Tausender)', () => {
    assert.equal(parseHours('1.250'), 1.25)
    assert.equal(parseHours('1.5'), 1.5)
    assert.equal(parseHours('.5'), 0.5)
  })
  it('lehnt negative Werte und ungültige Minuten ab', () => {
    assert.equal(parseHours('-1'), null)
    assert.equal(parseHours('1:75'), null)
    assert.equal(parseHours('x'), null)
  })
})

describe('parseMoney', () => {
  it('liefert Cent', () => {
    assert.equal(parseMoney('65'), 6500)
    assert.equal(parseMoney('65,5'), 6550)
    assert.equal(parseMoney('1.234,56 €'), 123456)
    assert.equal(parseMoney('0,07'), 7)
  })
  it('rundet ohne Gleitkomma-Fehler (1,15 € = 115 Cent)', () => {
    assert.equal(parseMoney('1,15'), 115)
    assert.equal(parseMoney('4,35'), 435)
  })
  it('lehnt negative Beträge und Unsinn ab', () => {
    assert.equal(parseMoney('-5'), null)
    assert.equal(parseMoney('abc'), null)
  })
})

describe('Anzeige', () => {
  it('formatMoney setzt Tausenderpunkt, Komma und €', () => {
    assert.equal(formatMoney(0), '0,00 €')
    assert.equal(formatMoney(5), '0,05 €')
    assert.equal(formatMoney(123456), '1.234,56 €')
    assert.equal(formatMoney(100000000), '1.000.000,00 €')
    assert.equal(formatMoney(-250), '−2,50 €')
  })
  it('moneyInput schreibt für Eingabefelder', () => {
    assert.equal(moneyInput(6500), '65,00')
    assert.equal(moneyInput(6550), '65,50')
  })
  it('formatHours kürzt überflüssige Nullen', () => {
    assert.equal(formatHours(1.5), '1,5')
    assert.equal(formatHours(8), '8')
    assert.equal(formatHours(7.25), '7,25')
    assert.equal(formatHours(1 / 3), '0,33')
  })
})

describe('Datum', () => {
  it('formatDate dreht um', () => {
    assert.equal(formatDate('2026-11-29'), '29.11.2026')
    assert.equal(formatDate(''), '')
  })
  it('todayISO nimmt die Ortszeit', () => {
    assert.equal(todayISO(new Date(2026, 0, 5, 23, 30)), '2026-01-05')
  })
  it('addDays rechnet über Monats- und Jahresgrenzen', () => {
    assert.equal(addDays('2026-11-29', 14), '2026-12-13')
    assert.equal(addDays('2026-12-25', 14), '2027-01-08')
    assert.equal(addDays('2028-02-28', 1), '2028-02-29')
    assert.equal(addDays('2026-03-01', 0), '2026-03-01')
  })
  it('isValidDate erkennt Scheindaten', () => {
    assert.equal(isValidDate('2026-02-28'), true)
    assert.equal(isValidDate('2026-02-30'), false)
    assert.equal(isValidDate('29.11.2026'), false)
    assert.equal(isValidDate(''), false)
  })
})

describe('IBAN', () => {
  it('erkennt gültige IBANs mit und ohne Leerzeichen', () => {
    assert.equal(isValidIban('DE89 3704 0044 0532 0130 00'), true)
    assert.equal(isValidIban('de89370400440532013000'), true)
    assert.equal(isValidIban('AT61 1904 3002 3457 3201'), true)
  })
  it('erkennt Tippfehler über die Prüfsumme', () => {
    assert.equal(isValidIban('DE89 3704 0044 0532 0130 01'), false)
    assert.equal(isValidIban('DE98 3704 0044 0532 0130 00'), false)
  })
  it('erkennt falsche Länge und Unsinn', () => {
    assert.equal(isValidIban('DE89 3704 0044 0532 0130'), false)
    assert.equal(isValidIban('12345'), false)
    assert.equal(isValidIban(''), false)
  })
  it('formatiert in Vierergruppen', () => {
    assert.equal(formatIban('de89370400440532013000'), 'DE89 3704 0044 0532 0130 00')
    assert.equal(formatIban(' DE89 3704 0044 0532 0130 00 '), 'DE89 3704 0044 0532 0130 00')
  })
})

describe('daysText', () => {
  it('unterscheidet Einzahl und Mehrzahl', () => {
    assert.equal(daysText(1), '1 Tag')
    assert.equal(daysText(14), '14 Tage')
  })
})

describe('localDate', () => {
  it('Zeitpunkt kurz nach Mitternacht (Berlin) ist schon der neue Tag', () => {
    // Läuft in jeder Zeitzone: Erwartung aus derselben Umrechnung wie die App.
    const at = '2026-12-04T23:30:00.000Z'
    const local = new Date(at)
    const expected = `${local.getFullYear()}-${String(local.getMonth() + 1).padStart(2, '0')}-${String(local.getDate()).padStart(2, '0')}`
    assert.equal(localDate(at), expected)
    if (new Date('2026-12-04T23:30:00Z').getTimezoneOffset() === -60) assert.equal(localDate(at), '2026-12-05')
  })
  it('reines Datum bleibt, Unsinn wird gekürzt', () => {
    assert.equal(localDate('2026-12-04'), '2026-12-04')
    assert.equal(localDate('kaputt-und-lang'), 'kaputt-und')
  })
})
