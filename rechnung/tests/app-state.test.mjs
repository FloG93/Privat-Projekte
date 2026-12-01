import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { createMemoryRepo } from '../js/repo.js'
import { createAppState } from '../js/ui/app-state.js'

describe('App-Zustand', () => {
  it('ein gescheiterter Schreibvorgang wird gemeldet, nicht verschluckt', async () => {
    // Speicher voll oder Safari hat die Datenbank-Verbindung gekappt: Wer auf
    // der Baustelle eine Position speichert, muss sehen, dass sie fehlt.
    const repo = createMemoryRepo({ deviceId: 'handy' })
    repo.apply = async () => {
      throw new Error('QuotaExceededError')
    }
    /** @type {unknown[]} */
    const reported = []
    const app = await createAppState({ repo, persistent: true, redraw: () => {}, notify: () => {}, onError: (error) => reported.push(error) })
    await assert.rejects(app.save([{ store: 'customers', op: 'put', record: { id: 'k1' } }]), /QuotaExceeded/)
    assert.equal(reported.length, 1)
    assert.match(String(reported[0]), /QuotaExceeded/)
    app.close()
  })
})
