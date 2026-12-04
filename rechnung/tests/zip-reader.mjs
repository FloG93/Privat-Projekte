import assert from 'node:assert/strict'

/**
 * Minimaler Leser fürs Gegenprüfen: zentrales Verzeichnis lesen, Daten über
 * den lokalen Kopf holen.
 * @param {Uint8Array} zip
 */
export function readZip(zip) {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength)
  const end = zip.length - 22
  assert.equal(view.getUint32(end, true), 0x06054b50)
  const count = view.getUint16(end + 10, true)
  let p = view.getUint32(end + 16, true)
  const decoder = new TextDecoder()
  /** @type {{ name: string, bytes: Uint8Array, crc: number, flags: number }[]} */
  const out = []
  for (let i = 0; i < count; i++) {
    assert.equal(view.getUint32(p, true), 0x02014b50)
    const flags = view.getUint16(p + 8, true)
    const crc = view.getUint32(p + 16, true)
    const size = view.getUint32(p + 20, true)
    const nameLen = view.getUint16(p + 28, true)
    const offset = view.getUint32(p + 42, true)
    const name = decoder.decode(zip.subarray(p + 46, p + 46 + nameLen))
    assert.equal(view.getUint32(offset, true), 0x04034b50)
    const localName = view.getUint16(offset + 26, true) + view.getUint16(offset + 28, true)
    const start = offset + 30 + localName
    out.push({ name, bytes: zip.subarray(start, start + size), crc, flags })
    p += 46 + nameLen
  }
  return out
}

