import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { describe, it } from 'node:test'
import vm from 'node:vm'

const root = new URL('../', import.meta.url)
const script = await readFile(new URL('js/greeting.js', root), 'utf8')
const html = await readFile(new URL('index.html', root), 'utf8')

/**
 * Führt js/greeting.js wie im Browser aus – mit nachgebautem Startbildschirm.
 * @param {{ stored?: Record<string, string>, broken?: boolean }} [o]
 */
function load({ stored = {}, broken = false } = {}) {
  const store = new Map(Object.entries(stored))
  const boxes = { 'splash-title': { textContent: '' }, 'splash-line': { textContent: '' } }
  const localStorage = {
    /** @param {string} k */ getItem: (k) => { if (broken) throw new Error('gesperrt'); return store.get(k) ?? null },
    /** @param {string} k @param {string} v */ setItem: (k, v) => { if (broken) throw new Error('gesperrt'); store.set(k, v) },
    /** @param {string} k */ removeItem: (k) => { store.delete(k) },
  }
  /** @type {any} */
  const window = {}
  vm.runInNewContext(script, { window, localStorage, document: { getElementById: (/** @type {string} */ id) => /** @type {any} */ (boxes)[id] ?? null } })
  return { api: /** @type {{ greet: (d: Date, n: string) => { title: string, line: string }, readName: () => string, saveName: (n: string) => void }} */ (window.rechnungGreeting), boxes, store }
}

const { api } = load()
/** @param {number} y @param {number} m @param {number} d @param {number} [h] */
const at = (y, m, d, h = 9) => new Date(y, m - 1, d, h, 0)

describe('Begrüßung auf dem Startbildschirm', () => {
  it('richtet sich nach der Tageszeit', () => {
    const day = (/** @type {number} */ h, /** @type {number} */ min = 0) => api.greet(new Date(2026, 11, 8, h, min), 'Max').title
    assert.equal(day(4, 59), 'Noch wach, Max?')
    assert.equal(day(5), 'Guten Morgen, Max!')
    assert.equal(day(10, 59), 'Guten Morgen, Max!')
    assert.equal(day(11, 30), 'Guten Tag, Max!')
    assert.equal(day(12), 'Mahlzeit, Max!')
    assert.equal(day(13, 59), 'Mahlzeit, Max!')
    assert.equal(day(14), 'Guten Tag, Max!')
    assert.equal(day(18), 'Guten Abend, Max!')
    assert.equal(day(22, 59), 'Guten Abend, Max!')
    assert.equal(day(23), 'Noch wach, Max?')
  })

  it('kommt ohne Namen aus und räumt den Namen auf', () => {
    assert.equal(api.greet(at(2026, 12, 8), '').title, 'Guten Morgen!')
    assert.equal(api.greet(at(2026, 12, 8, 2), '   ').title, 'Noch wach?')
    assert.equal(api.greet(at(2026, 12, 8), '  Max \n Mustermann ').title, 'Guten Morgen, Max Mustermann!')
    assert.equal(api.greet(at(2026, 12, 8), 'x'.repeat(80)).title, `Guten Morgen, ${'x'.repeat(40)}!`)
  })

  it('hat für jeden Wochentag einen eigenen Satz', () => {
    // 7.–13. Dezember 2026: Montag bis Sonntag (der 13. ist der 3. Advent, daher der 14. Juni)
    assert.equal(api.greet(at(2026, 12, 7), '').line, 'Guten Start in die Woche!')
    assert.equal(api.greet(at(2026, 12, 8), '').line, 'Schönen Dienstag!')
    assert.equal(api.greet(at(2026, 12, 9), '').line, 'Bergfest – die halbe Woche ist geschafft.')
    assert.equal(api.greet(at(2026, 12, 10), '').line, 'Schönen Donnerstag!')
    assert.equal(api.greet(at(2026, 12, 11), '').line, 'Fast geschafft – bald ist Wochenende.')
    assert.equal(api.greet(at(2026, 12, 11, 15), '').line, 'Schönes Wochenende!')
    assert.equal(api.greet(at(2026, 12, 12), '').line, 'Schönen Samstag!')
    assert.equal(api.greet(at(2026, 6, 14), '').line, 'Schönen Sonntag!')
    assert.equal(api.greet(at(2026, 12, 8, 23), '').line, 'Mach heute nicht mehr zu lange.')
  })

  it('kennt Feiertage, Ostern und die Adventssonntage', () => {
    /** @param {Date} d */
    const line = (d) => api.greet(d, '').line
    assert.equal(line(at(2027, 1, 1, 0)), 'Frohes neues Jahr!')
    assert.equal(line(at(2026, 12, 31)), 'Guten Rutsch ins neue Jahr!')
    assert.equal(line(at(2026, 12, 24)), 'Frohe Weihnachten!')
    assert.equal(line(at(2026, 12, 26)), 'Frohe Weihnachten!')
    assert.equal(line(at(2026, 12, 6)), 'Schönen Nikolaustag!')
    assert.equal(line(at(2026, 5, 1)), 'Schönen 1. Mai!')
    assert.equal(line(at(2026, 10, 3)), 'Schönen Feiertag!')
    // Ostern: 2026 am 5. April, 2027 am 28. März, 2025 am 20. April
    assert.equal(line(at(2026, 4, 3)), 'Frohe Ostern!')
    assert.equal(line(at(2026, 4, 6)), 'Frohe Ostern!')
    assert.notEqual(line(at(2026, 4, 7)), 'Frohe Ostern!')
    assert.notEqual(line(at(2026, 4, 2)), 'Frohe Ostern!')
    assert.equal(line(at(2027, 3, 28)), 'Frohe Ostern!')
    assert.equal(line(at(2025, 4, 20)), 'Frohe Ostern!')
    // Advent 2026: 29.11., (6.12. Nikolaus), 13.12., 20.12.; 2027: 28.11. bis 19.12.
    assert.equal(line(at(2026, 11, 29)), 'Schönen 1. Advent!')
    assert.equal(line(at(2026, 12, 13)), 'Schönen 3. Advent!')
    assert.equal(line(at(2026, 12, 20)), 'Schönen 4. Advent!')
    assert.equal(line(at(2026, 11, 22)), 'Schönen Sonntag!')
    assert.equal(line(at(2027, 11, 28)), 'Schönen 1. Advent!')
    assert.equal(line(at(2027, 12, 19)), 'Schönen 4. Advent!')
    // Heiligabend an einem Sonntag (2028) bleibt Weihnachten.
    assert.equal(line(at(2028, 12, 24)), 'Frohe Weihnachten!')
    assert.equal(line(at(2028, 12, 3)), 'Schönen 1. Advent!')
  })

  it('setzt die Begrüßung beim Laden in den Startbildschirm, mit gespeichertem Namen', () => {
    const { boxes } = load({ stored: { 'rechnung.greeting-name': 'Max' } })
    assert.match(boxes['splash-title'].textContent, /, Max[!?]$/)
    assert.ok(boxes['splash-line'].textContent.length > 5)
  })

  it('speichert den Namen nur auf diesem Gerät, leer = gelöscht', () => {
    const { api: own, store } = load()
    own.saveName('  Max  ')
    assert.equal(store.get('rechnung.greeting-name'), 'Max')
    assert.equal(own.readName(), 'Max')
    own.saveName('   ')
    assert.equal(store.has('rechnung.greeting-name'), false)
  })

  it('läuft auch ohne Speicher (privates Fenster)', () => {
    const { api: own, boxes } = load({ broken: true })
    assert.equal(own.readName(), '')
    own.saveName('Max')
    assert.match(boxes['splash-title'].textContent, /^(Guten Morgen|Guten Tag|Mahlzeit|Guten Abend)!$|^Noch wach\?$/)
  })

  it('steht direkt hinter dem Startbildschirm, vor dem Startschutz', () => {
    const splashEnd = html.indexOf('<header class="appbar">')
    const pos = html.indexOf('<script src="js/greeting.js"></script>')
    assert.ok(pos > html.indexOf('id="splash-line"') && pos < splashEnd, 'greeting.js muss direkt nach #splash stehen')
    assert.ok(pos < html.indexOf('js/boot-guard.js'))
  })
})
