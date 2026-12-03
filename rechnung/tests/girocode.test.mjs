import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { describe, it } from 'node:test'
import { MAX_CENTS, epcField, epcPayload, qrMatrix, utf8ByteString } from '../js/girocode.js'

// Die QR-Bibliothek ist eine UMD-Datei; so laden wie im Browser per <script>.
const code = await readFile(new URL('../vendor/qrcode/qrcode-generator.js', import.meta.url), 'utf8')
/** @param {string} src */
const load = (src) => { const mod = { exports: /** @type {any} */ ({}) }; new Function('module', 'exports', src)(mod, mod.exports); return mod.exports }
const qrcode = load(code)

const BASE = { name: 'Felix GmbH', iban: 'DE89 3704 0044 0532 0130 00', bic: 'cobadeffxxx', cents: 35105, reference: 'Rechnung 2026-001' }

describe('GiroCode: Inhalt nach EPC069-12', () => {
  it('baut die elf Zeilen in der vorgeschriebenen Reihenfolge', () => {
    assert.equal(epcPayload(BASE), ['BCD', '002', '1', 'SCT', 'COBADEFFXXX', 'Felix GmbH', 'DE89370400440532013000', 'EUR351.05', '', '', 'Rechnung 2026-001'].join('\n'))
  })

  it('Beträge: immer zwei Nachkommastellen mit Punkt, Cent-genau', () => {
    const amount = (/** @type {number} */ cents) => epcPayload({ ...BASE, cents })?.split('\n')[7]
    assert.equal(amount(1), 'EUR0.01')
    assert.equal(amount(100), 'EUR1.00')
    assert.equal(amount(123456), 'EUR1234.56')
    assert.equal(amount(MAX_CENTS), 'EUR999999999.99')
  })

  it('ohne BIC bleibt die Zeile leer (im EWR erlaubt)', () => {
    assert.equal(epcPayload({ ...BASE, bic: '' })?.split('\n')[4], '')
  })

  it('kein Code bei 0 €, negativ, zu groß, Bruchteilen, ungültiger IBAN oder ohne Namen', () => {
    for (const cents of [0, -100, MAX_CENTS + 1, 10.5]) assert.equal(epcPayload({ ...BASE, cents }), null, `cents ${cents}`)
    assert.equal(epcPayload({ ...BASE, iban: 'DE89 3704 0044 0532 0130 01' }), null)
    assert.equal(epcPayload({ ...BASE, iban: '' }), null)
    assert.equal(epcPayload({ ...BASE, name: '  ' }), null)
  })

  it('kürzt Name (70) und Verwendungszweck (140) nach Zeichen und entfernt Zeilenumbrüche', () => {
    const lines = epcPayload({ ...BASE, reference: `Zeile1\nZeile2 ${'x'.repeat(200)}` })?.split('\n') ?? []
    assert.equal(lines.length, 11, 'Umbruch im Text darf keine Zeile erzeugen')
    assert.equal([...(lines[10] ?? '')].length, 140)
    assert.equal([...(epcPayload({ ...BASE, name: 'Ä'.repeat(80) })?.split('\n')[5] ?? '')].length, 70)
    assert.ok(lines[10]?.startsWith('Zeile1 Zeile2'))
    assert.equal(epcField('  a \r\n b  ', 10), 'a b')
    assert.equal(epcField('😀😀😀', 2), '😀😀', 'zählt Zeichen, nicht UTF-16-Einheiten')
  })

  it('bleibt unter der Höchstlänge von 331 Byte, auch mit Umlauten', () => {
    const payload = epcPayload({ ...BASE, name: 'Ü'.repeat(70), reference: 'ß'.repeat(140), bic: 'COBADEFFXXX' })
    assert.ok(payload)
    assert.ok(new TextEncoder().encode(payload).length <= 331)
    assert.equal(payload.split('\n').length, 11)
    assert.ok((payload.split('\n')[10] ?? '').length > 0, 'Verwendungszweck bleibt, nur gekürzt')
  })

  it('normale Rechnungen werden nicht gekürzt', () => {
    assert.equal(epcPayload({ ...BASE, name: 'Garten- und Landschaftsbau Müller & Söhne GmbH', reference: 'Rechnung 2026-123' })?.split('\n')[10], 'Rechnung 2026-123')
  })
})

describe('GiroCode: QR-Matrix', () => {
  it('übergibt UTF-8: „ü“ wird zu den Bytes C3 BC', () => {
    assert.deepEqual([...utf8ByteString('ü')].map((c) => c.charCodeAt(0)), [0xc3, 0xbc])
  })

  it('Umlaute: gleiche Matrix wie mit der UTF-8-Umwandlung der Bibliothek selbst', () => {
    const payload = epcPayload({ ...BASE, name: 'Müller & Söhne GmbH', reference: 'Rechnung 2026-007 Straße' }) ?? ''
    const reference = load(code)
    reference.stringToBytes = reference.stringToBytesFuncs['UTF-8']
    const qr = reference(0, 'M')
    qr.addData(payload)
    qr.make()
    const expected = Array.from({ length: qr.getModuleCount() }, (_, r) => Array.from({ length: qr.getModuleCount() }, (_, c) => qr.isDark(r, c)))
    assert.deepEqual(qrMatrix(payload, qrcode), expected)
  })

  it('verändert die Bibliothek nicht (der Poster-Generator teilt sie)', () => {
    const before = qrcode.stringToBytes
    qrMatrix('BCD', qrcode)
    assert.equal(qrcode.stringToBytes, before)
  })

  it('ist quadratisch und klein genug zum Scannen (höchstens Version 13 laut EPC)', () => {
    const matrix = qrMatrix(epcPayload({ ...BASE, name: 'Ü'.repeat(70), reference: 'ß'.repeat(140) }) ?? '', qrcode)
    assert.ok(matrix.every((row) => row.length === matrix.length))
    assert.ok(matrix.length <= 13 * 4 + 17, `Version zu groß: ${matrix.length} Module`)
  })
})
