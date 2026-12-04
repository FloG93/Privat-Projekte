import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { once } from '../js/ui/dom.js'

describe('once (Doppeltipp-Schutz)', () => {
  it('zwei Tipps während des Speicherns: nur einmal ausgeführt', async () => {
    let runs = 0
    /** @type {() => void} */
    let finish = () => {}
    const action = once(() => new Promise((resolve) => { runs++; finish = () => resolve(undefined) }))
    const first = action()
    const second = action()
    finish()
    await Promise.all([first, second])
    assert.equal(runs, 1)
    const third = action()
    finish()
    await third
    assert.equal(runs, 2, 'danach wieder frei')
  })
  it('„false“ (Eingabe fehlt) gibt sofort wieder frei, auch mit keep', async () => {
    let runs = 0
    const action = once(() => { runs++; return false }, { keep: true })
    await action()
    await action()
    assert.equal(runs, 2)
  })
  it('keep: nach Erfolg gesperrt (die Seite wechselt)', async () => {
    let runs = 0
    const action = once(() => { runs++ }, { keep: true })
    await action()
    await action()
    assert.equal(runs, 1)
  })
  it('ein Fehler gibt wieder frei, damit man es nochmal versuchen kann', async () => {
    let runs = 0
    const action = once(() => { runs++; throw new Error('Speicher voll') }, { keep: true })
    await assert.rejects(action(), /Speicher voll/)
    await assert.rejects(action(), /Speicher voll/)
    assert.equal(runs, 2)
  })
})
