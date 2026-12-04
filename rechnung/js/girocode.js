/**
 * GiroCode (EPC-QR-Code, „SEPA-Überweisung per Scan“): Der Kunde scannt den
 * Code mit seiner Banking-App, Empfänger, IBAN, Betrag und Verwendungszweck
 * sind dann ausgefüllt. Inhalt nach EPC069-12, Version 002, Zeichensatz UTF-8,
 * Fehlerkorrektur M.
 *
 * Reine Funktionen; die QR-Bibliothek (vendor/qrcode, global `qrcode`) wird
 * übergeben. Kein DOM-Zugriff.
 */

import { compactIban, isValidIban } from './format.js'

/** Höchstbetrag laut Standard: 999.999.999,99 €. */
export const MAX_CENTS = 99_999_999_999
/** Feldlängen laut Standard (Zeichen). */
export const MAX_NAME = 70
export const MAX_REFERENCE = 140
/** Höchstlänge des gesamten Inhalts in Byte (UTF-8). */
export const MAX_BYTES = 331

/**
 * Kürzt auf höchstens `max` Zeichen (nicht UTF-16-Einheiten) und entfernt
 * Zeilenumbrüche, die das Format zerstören würden.
 * @param {string} text
 * @param {number} max
 */
export function epcField(text, max) {
  const clean = text.replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim()
  return [...clean].slice(0, max).join('').trim()
}

/**
 * Inhalt des GiroCodes, oder `null`, wenn keiner gedruckt werden darf
 * (keine gültige IBAN, kein Name, Betrag 0, negativ oder zu groß).
 * @param {{ name: string, iban: string, bic: string, cents: number, reference: string }} input
 * @returns {string | null}
 */
export function epcPayload({ name, iban, bic, cents, reference }) {
  const holder = epcField(name, MAX_NAME)
  if (holder === '' || !isValidIban(iban)) return null
  if (!Number.isInteger(cents) || cents < 1 || cents > MAX_CENTS) return null
  const amount = `EUR${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, '0')}`
  const lines = [
    'BCD',
    '002',
    '1', // UTF-8
    'SCT',
    bic.replace(/\s+/g, '').toUpperCase(), // darf im EWR leer bleiben
    holder,
    compactIban(iban),
    amount,
    '', // Zweck-Code
    '', // strukturierte Referenz (nicht zusammen mit Freitext)
    epcField(reference, MAX_REFERENCE),
  ]
  // Umlaute zählen in UTF-8 doppelt: notfalls erst den Verwendungszweck, dann
  // den Namen kürzen, bis die Höchstlänge eingehalten ist.
  const bytes = () => new TextEncoder().encode(lines.join('\n')).length
  for (const index of [10, 5]) {
    while (bytes() > MAX_BYTES && [...(lines[index] ?? '')].length > 1) lines[index] = [...(lines[index] ?? '')].slice(0, -1).join('').trim()
  }
  return lines.join('\n')
}

/**
 * Text als UTF-8, verpackt als Zeichen 0–255: Die QR-Bibliothek nimmt je
 * Zeichen das untere Byte, so kommen die UTF-8-Bytes unverändert an.
 * @param {string} text
 */
export function utf8ByteString(text) {
  return Array.from(new TextEncoder().encode(text), (b) => String.fromCharCode(b)).join('')
}

/**
 * QR-Matrix (true = dunkel) für den Inhalt.
 * @param {string} payload
 * @param {any} qrcodeLib die Funktion `qrcode` aus vendor/qrcode
 * @returns {boolean[][]}
 */
export function qrMatrix(payload, qrcodeLib) {
  const qr = qrcodeLib(0, 'M')
  qr.addData(utf8ByteString(payload), 'Byte')
  qr.make()
  const count = qr.getModuleCount()
  return Array.from({ length: count }, (_, row) => Array.from({ length: count }, (_, col) => Boolean(qr.isDark(row, col))))
}
