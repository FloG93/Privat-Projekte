import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { WrongPasswordError, base64ToBytes, bytesToBase64, decryptJson, encryptJson, sha256Hex } from '../js/crypto.js'

describe('sha256Hex', () => {
  it('liefert den bekannten Prüfwert', async () => {
    assert.equal(await sha256Hex(new TextEncoder().encode('abc')), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
  })
})

describe('Base64', () => {
  it('Hin- und Rückweg auch für große Daten', () => {
    const bytes = new Uint8Array(100_000).map((_, i) => i % 251)
    assert.deepEqual(base64ToBytes(bytesToBase64(bytes)), bytes)
  })
})

describe('Verschlüsselung', () => {
  const value = { kunden: ['Familie Berger', 'Herr Yılmaz'], summe: 24395 }
  it('Hin- und Rückweg', async () => {
    const envelope = await encryptJson(value, 'geheim', 1000)
    assert.equal(envelope.format, 'rechnung-sicherung')
    assert.deepEqual([envelope.kdf.name, envelope.kdf.hash, envelope.kdf.iterations, envelope.cipher.name], ['PBKDF2', 'SHA-256', 1000, 'AES-GCM'])
    assert.ok(!JSON.stringify(envelope).includes('Berger'), 'Klartext in der Hülle')
    assert.deepEqual(await decryptJson(envelope, 'geheim'), value)
  })
  it('Standard sind 600 000 Runden', async () => {
    const envelope = await encryptJson({ a: 1 }, 'x')
    assert.equal(envelope.kdf.iterations, 600000)
  })
  it('falsches Passwort wird erkannt', async () => {
    const envelope = await encryptJson(value, 'geheim', 1000)
    await assert.rejects(() => decryptJson(envelope, 'falsch'), WrongPasswordError)
  })
  it('ein verändertes Byte wird erkannt', async () => {
    const envelope = await encryptJson(value, 'geheim', 1000)
    const bytes = base64ToBytes(envelope.data)
    bytes[5] = (bytes[5] ?? 0) ^ 1
    await assert.rejects(() => decryptJson({ ...envelope, data: bytesToBase64(bytes) }, 'geheim'), WrongPasswordError)
  })
})
