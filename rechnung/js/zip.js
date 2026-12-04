/**
 * Kleiner ZIP-Packer ohne Kompression („stored“). PDFs sind schon gepackt,
 * Kompression brächte kaum etwas. Dateinamen in UTF-8 (Bit 11), kein ZIP64:
 * höchstens 65 535 Dateien und 4 GB – für ein Rechnungsarchiv weit genug.
 */

/** @typedef {{ name: string, bytes: Uint8Array }} ZipEntry */

/** @type {Uint32Array | null} */
let table = null

/**
 * CRC-32 (IEEE), wie ZIP sie verlangt.
 * @param {Uint8Array} bytes
 * @returns {number}
 */
export function crc32(bytes) {
  if (!table) {
    table = new Uint32Array(256)
    for (let n = 0; n < 256; n++) {
      let c = n
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
      table[n] = c >>> 0
    }
  }
  let crc = 0xffffffff
  for (let i = 0; i < bytes.length; i++) crc = /** @type {number} */ (table[(crc ^ /** @type {number} */ (bytes[i])) & 0xff]) ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}

/**
 * Datum und Uhrzeit im DOS-Format (Ortszeit, 2-Sekunden-Schritte).
 * @param {Date} date
 * @returns {{ time: number, date: number }}
 */
export function dosDateTime(date) {
  const year = Math.min(Math.max(date.getFullYear(), 1980), 2107)
  return {
    time: (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2),
    date: ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate(),
  }
}

/**
 * Packt Dateien zu einem ZIP.
 * @param {readonly ZipEntry[]} entries Namen mit `/` für Ordner, eindeutig
 * @param {Date} [now] Zeitstempel aller Dateien
 * @returns {Uint8Array<ArrayBuffer>}
 */
export function zipStore(entries, now = new Date()) {
  if (entries.length > 0xffff) throw new Error('Zu viele Dateien für ein ZIP.')
  const names = new Set()
  const encoder = new TextEncoder()
  const stamp = dosDateTime(now)
  /** @type {{ name: Uint8Array, crc: number, size: number, offset: number }[]} */
  const parts = []
  let offset = 0
  let total = 22
  for (const entry of entries) {
    if (names.has(entry.name)) throw new Error(`Doppelter Dateiname im ZIP: ${entry.name}`)
    names.add(entry.name)
    const name = encoder.encode(entry.name)
    parts.push({ name, crc: crc32(entry.bytes), size: entry.bytes.length, offset })
    offset += 30 + name.length + entry.bytes.length
    total += 30 + 46 + 2 * name.length + entry.bytes.length
  }
  if (offset > 0xffffffff) throw new Error('Das ZIP würde zu groß.')
  const out = new Uint8Array(total)
  const view = new DataView(out.buffer)
  let p = 0
  const u16 = (/** @type {number} */ v) => { view.setUint16(p, v, true); p += 2 }
  const u32 = (/** @type {number} */ v) => { view.setUint32(p, v, true); p += 4 }
  const bytes = (/** @type {Uint8Array} */ b) => { out.set(b, p); p += b.length }

  entries.forEach((entry, i) => {
    const part = /** @type {(typeof parts)[number]} */ (parts[i])
    u32(0x04034b50) // lokaler Kopf
    u16(20) // benötigte Version 2.0
    u16(0x0800) // UTF-8-Namen
    u16(0) // keine Kompression
    u16(stamp.time)
    u16(stamp.date)
    u32(part.crc)
    u32(part.size)
    u32(part.size)
    u16(part.name.length)
    u16(0)
    bytes(part.name)
    bytes(entry.bytes)
  })
  const centralStart = p
  for (const part of parts) {
    u32(0x02014b50) // zentrales Verzeichnis
    u16(20) // erstellt mit 2.0
    u16(20)
    u16(0x0800)
    u16(0)
    u16(stamp.time)
    u16(stamp.date)
    u32(part.crc)
    u32(part.size)
    u32(part.size)
    u16(part.name.length)
    u16(0) // Extra
    u16(0) // Kommentar
    u16(0) // Disk
    u16(0) // interne Attribute
    u32(0) // externe Attribute
    u32(part.offset)
    bytes(part.name)
  }
  const centralSize = p - centralStart
  u32(0x06054b50) // Ende
  u16(0)
  u16(0)
  u16(parts.length)
  u16(parts.length)
  u32(centralSize)
  u32(centralStart)
  u16(0)
  return out
}
