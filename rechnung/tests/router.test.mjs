import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { ROUTES, parseRoute, routeHash } from '../js/ui/router.js'

describe('parseRoute', () => {
  it('liest Bereich, Schritt und Parameter', () => {
    assert.deepEqual(parseRoute('#/baustelle/rechnung/abc/menge'), { area: 'baustelle', screen: 'menge', params: { id: 'abc' } })
    assert.deepEqual(parseRoute('#/baustelle/rechnung/abc/auswahl/work'), { area: 'baustelle', screen: 'auswahl', params: { id: 'abc', kind: 'work' } })
    assert.deepEqual(parseRoute('#/buero/stammdaten/kunden'), { area: 'buero', screen: 'stammdaten', params: { tab: 'kunden' } })
  })
  it('Start und Kurzformen', () => {
    assert.deepEqual(parseRoute('#/baustelle'), { area: 'baustelle', screen: 'start', params: {} })
    assert.deepEqual(parseRoute(''), { area: 'baustelle', screen: 'start', params: {} })
    assert.deepEqual(parseRoute('#/buero'), { area: 'buero', screen: 'rechnungen', params: {} })
    assert.deepEqual(parseRoute('#/buero/stammdaten'), { area: 'buero', screen: 'stammdaten', params: { tab: 'kunden' } })
    assert.deepEqual(parseRoute('#/einstellungen'), { area: 'einstellungen', screen: 'start', params: {} })
    assert.deepEqual(parseRoute('#/einstellungen/rechnung'), { area: 'einstellungen', screen: 'gruppe', params: { section: 'rechnung' } })
  })
  it('Unbekanntes führt zum Start', () => {
    assert.deepEqual(parseRoute('#/irgendwas'), { area: 'baustelle', screen: 'start', params: {} })
    assert.deepEqual(parseRoute('#/buero/stammdaten/hack'), { area: 'buero', screen: 'stammdaten', params: { tab: 'kunden' } })
  })
  it('alte Adresse der Firmenangaben führt in die Einstellungen', () => {
    assert.deepEqual(parseRoute('#/buero/stammdaten/firma'), { area: 'einstellungen', screen: 'gruppe', params: { section: 'firma' } })
  })
  it('Sonderzeichen in Kennungen', () => {
    const route = { area: /** @type {const} */ ('baustelle'), screen: 'kunde', params: { customerId: 'a/b c' } }
    assert.deepEqual(parseRoute(routeHash(route)), route)
  })
})

describe('routeHash', () => {
  it('ist die Umkehrung für alle Routen', () => {
    for (const r of ROUTES) {
      const params = Object.fromEntries(r.parts.filter((p) => p.startsWith(':')).map((p) => [p.slice(1), p === ':tab' ? 'kunden' : 'x1']))
      const route = { area: r.area, screen: r.screen, params }
      assert.deepEqual(parseRoute(routeHash(route)), route, routeHash(route))
    }
  })
})
