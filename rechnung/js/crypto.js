/**
 * Prüfwerte und Verschlüsselung mit WebCrypto (Browser und Node 22).
 *
 * Sicherungsdateien enthalten Kundendaten und werden deshalb immer
 * verschlüsselt: Schlüssel aus dem Passwort per PBKDF2-SHA-256
 * (600 000 Runden), Inhalt mit AES-256-GCM. GCM erkennt jede Veränderung der
 * Datei – ein falsches Passwort und eine beschädigte Datei sehen deshalb
 * gleich aus.
 */

/**
 * @typedef {object} Envelope
 * @property {'rechnung-sicherung'} format
 * @property {1} version
 * @property {{ name: 'PBKDF2', hash: 'SHA-256', iterations: number, salt: string }} kdf
 * @property {{ name: 'AES-GCM', iv: string }} cipher
 * @property {string} data Base64
 */

/** Falsches Passwort oder veränderte Datei. */
export class WrongPasswordError extends Error {
  constructor() {
    super('Das Passwort stimmt nicht, oder die Datei ist beschädigt.')
    this.name = 'WrongPasswordError'
  }
}

/**
 * @param {Uint8Array} bytes
 * @returns {string}
 */
export function bytesToBase64(bytes) {
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(binary)
}

/**
 * @param {string} base64
 * @returns {Uint8Array<ArrayBuffer>}
 */
export function base64ToBytes(base64) {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
  return bytes
}

/**
 * @param {Uint8Array} bytes
 * @returns {Promise<string>} SHA-256 als Hex
 */
export async function sha256Hex(bytes) {
  const digest = await crypto.subtle.digest('SHA-256', /** @type {Uint8Array<ArrayBuffer>} */ (bytes))
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/**
 * @param {string} password
 * @param {Uint8Array<ArrayBuffer>} salt
 * @param {number} iterations
 */
async function deriveKey(password, salt, iterations) {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
}

/**
 * @param {unknown} value JSON-fähig
 * @param {string} password
 * @param {number} [iterations]
 * @returns {Promise<Envelope>}
 */
export async function encryptJson(value, password, iterations = 600000) {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const key = await deriveKey(password, salt, iterations)
  const plain = new TextEncoder().encode(JSON.stringify(value))
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plain))
  return {
    format: 'rechnung-sicherung',
    version: 1,
    kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations, salt: bytesToBase64(salt) },
    cipher: { name: 'AES-GCM', iv: bytesToBase64(iv) },
    data: bytesToBase64(cipher),
  }
}

/**
 * @param {Envelope} envelope
 * @param {string} password
 * @returns {Promise<unknown>}
 */
export async function decryptJson(envelope, password) {
  const key = await deriveKey(password, base64ToBytes(envelope.kdf.salt), envelope.kdf.iterations)
  let plain
  try {
    plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: base64ToBytes(envelope.cipher.iv) }, key, base64ToBytes(envelope.data))
  } catch {
    throw new WrongPasswordError()
  }
  return JSON.parse(new TextDecoder().decode(plain))
}
