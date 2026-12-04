import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { archiveFileName, archiveInvoices, archiveYears, buildArchive, csvField, csvMoney } from '../js/archive.js'
import { bytesToBase64, sha256Hex } from '../js/crypto.js'
import { readZip } from './zip-reader.mjs'

const enc = new TextEncoder()
/** @param {string} id @param {string} number @param {string} date @param {Record<string, any>} [extra] */
const inv = (id, number, date, extra = {}) => /** @type {any} */ ({
  id, number, date, status: 'issued', pdfId: `pdf-${id}`, cancels: null, taxMode: 'regular', paymentDays: 14,
  customer: { name: 'Familie Müller', customerNumber: 'K-1' }, totals: { net: 10000, vat: 1900, gross: 11900 }, ...extra,
})

describe('CSV', () => {
  it('Beträge mit Komma, auch negativ', () => {
    assert.equal(csvMoney(123456), '1234,56')
    assert.equal(csvMoney(-5), '-0,05')
    assert.equal(csvMoney(0), '0,00')
  })
  it('Felder: Semikolon und Anführungszeichen, keine Formeln', () => {
    assert.equal(csvField('a;b'), '"a;b"')
    assert.equal(csvField('Sag "hallo"'), '"Sag ""hallo"""')
    assert.equal(csvField('=HYPERLINK("x")'), '"\'=HYPERLINK(""x"")"')
    assert.equal(csvField('-12,00', false), '-12,00')
  })
})

describe('Archiv', () => {
  const invoices = [
    inv('a', '2026-002', '2026-03-01'),
    inv('b', '2026-010', '2026-11-01'),
    inv('c', '2026-011', '2026-11-02', { cancels: 'b', totals: { net: -10000, vat: -1900, gross: -11900 } }),
    inv('d', '2025-007', '2025-12-30', { taxMode: 'small', totals: { net: 5000, vat: 0, gross: 5000 } }),
    inv('o', '', '', { status: 'open', pdfId: null }),
  ]
  const payments = [{ id: 'z', invoiceId: 'a', date: '2026-03-10', cents: 11900 }]
  /** @param {Record<string, string | null>} [override] Inhalt je PDF, null = fehlt */
  const pdfStore = async (override = {}) => {
    /** @type {Map<string, any>} */
    const map = new Map()
    for (const i of invoices.filter((x) => x.pdfId)) {
      const bytes = enc.encode(`%PDF-1.3 ${i.number}`)
      const data = override[i.id] === undefined ? bytes : override[i.id] === null ? null : enc.encode(String(override[i.id]))
      if (data) map.set(i.pdfId, { id: i.pdfId, invoiceId: i.id, sha256: await sha256Hex(bytes), data: bytesToBase64(data) })
    }
    return (/** @type {string} */ id) => Promise.resolve(map.get(id))
  }

  it('Jahre und Auswahl', () => {
    assert.deepEqual(archiveYears(invoices), ['2026', '2025'])
    assert.deepEqual(archiveInvoices(invoices, '2026').map((i) => i.number), ['2026-002', '2026-010', '2026-011'])
    assert.deepEqual(archiveInvoices(invoices, null).map((i) => i.number), ['2025-007', '2026-002', '2026-010', '2026-011'])
    assert.equal(archiveFileName('2026', '2026-12-04'), 'Rechnungen_2026_Stand_2026-12-04.zip')
    assert.equal(archiveFileName(null, '2026-12-04'), 'Rechnungen_alle_Stand_2026-12-04.zip')
  })

  it('packt PDFs, Liste, Prüfsummen und Hinweis', async () => {
    const archive = await buildArchive({ invoices, payments, year: '2026', today: '2026-12-04', getPdf: await pdfStore() })
    assert.deepEqual(archive.problems, [])
    assert.deepEqual(archive.included, ['a', 'b', 'c'])
    const files = readZip(archive.bytes)
    assert.deepEqual(files.map((f) => f.name), [
      'Rechnungen_2026/Rechnung_2026-002_Familie-Muller.pdf',
      'Rechnungen_2026/Rechnung_2026-010_Familie-Muller.pdf',
      'Rechnungen_2026/Stornorechnung_2026-011_Familie-Muller.pdf',
      'Rechnungsliste.csv',
      'Pruefsummen.txt',
      'LIESMICH.txt',
    ])
    const text = (/** @type {string} */ name) => new TextDecoder('utf-8', { ignoreBOM: true }).decode(files.find((f) => f.name === name)?.bytes)
    const csv = text('Rechnungsliste.csv')
    assert.ok(csv.startsWith('﻿Nummer;Datum;Kunde'))
    const lines = csv.trim().split('\r\n')
    assert.equal(lines.length, 4)
    assert.match(lines[1] ?? '', /^2026-002;01\.03\.2026;Familie Müller;K-1;100,00;19,00;119,00;regulär;bezahlt;119,00;10\.03\.2026;;Rechnungen_2026\//)
    assert.match(lines[2] ?? '', /;storniert;0,00;;;/)
    assert.match(lines[3] ?? '', /^2026-011;.*;-100,00;-19,00;-119,00;regulär;Stornorechnung;0,00;;2026-010;/)
    const sums = text('Pruefsummen.txt').trim().split('\n')
    assert.equal(sums.length, 3)
    assert.equal(sums[0], `${await sha256Hex(enc.encode('%PDF-1.3 2026-002'))}  Rechnungen_2026/Rechnung_2026-002_Familie-Muller.pdf`)
    assert.match(text('LIESMICH.txt'), /NICHT verschlüsselt/)
  })

  it('fehlende oder veränderte PDFs werden gemeldet, nicht gepackt', async () => {
    const archive = await buildArchive({ invoices, payments, year: null, today: '2026-12-04', getPdf: await pdfStore({ a: null, b: '%PDF-1.3 gefälscht' }) })
    assert.deepEqual(archive.included, ['d', 'c'])
    assert.equal(archive.problems.length, 2)
    assert.match(archive.problems.join('\n'), /2026-002: Das PDF fehlt/)
    assert.match(archive.problems.join('\n'), /2026-010: Das PDF passt nicht/)
    const names = readZip(archive.bytes).map((f) => f.name)
    assert.ok(names.includes('PROBLEME.txt'))
    assert.ok(names.includes('Rechnungen_2025/Rechnung_2025-007_Familie-Muller.pdf'))
    assert.ok(!names.some((n) => n.includes('2026-002') || n.includes('2026-010')))
  })
})
