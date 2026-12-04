import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { crc32, dosDateTime, zipStore } from '../js/zip.js'
import { readZip } from './zip-reader.mjs'

describe('ZIP', () => {
  it('CRC-32 nach Norm', () => {
    assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926)
    assert.equal(crc32(new Uint8Array(0)), 0)
  })
  it('DOS-Zeit', () => {
    assert.deepEqual(dosDateTime(new Date(2026, 11, 4, 13, 45, 31)), { time: (13 << 11) | (45 << 5) | 15, date: (46 << 9) | (12 << 5) | 4 })
  })
  it('packt und liest zurück, Umlaute in UTF-8', () => {
    const enc = new TextEncoder()
    const zip = zipStore([{ name: 'Rechnungen_2026/Rechnung_2026-001_Müller.pdf', bytes: enc.encode('%PDF-1.3 a') }, { name: 'leer.txt', bytes: new Uint8Array(0) }])
    const files = readZip(zip)
    assert.deepEqual(files.map((f) => f.name), ['Rechnungen_2026/Rechnung_2026-001_Müller.pdf', 'leer.txt'])
    assert.equal(new TextDecoder().decode(files[0]?.bytes), '%PDF-1.3 a')
    for (const f of files) {
      assert.equal(f.crc, crc32(f.bytes))
      assert.equal(f.flags & 0x0800, 0x0800)
    }
  })
  it('lehnt doppelte Namen ab', () => {
    assert.throws(() => zipStore([{ name: 'a', bytes: new Uint8Array(1) }, { name: 'a', bytes: new Uint8Array(1) }]), /Doppelter/)
  })
})
