/**
 * Hash-Routen. Jeder Schritt des Führungsmodus hat eine eigene Adresse, damit
 * die Zurück-Taste des Handys einen Schritt zurückgeht, statt die App zu
 * verlassen, und ein Neuladen an derselben Stelle weitermacht.
 */

/** @typedef {'baustelle' | 'buero' | 'einstellungen'} Area */
/** @typedef {{ area: Area, screen: string, params: Record<string, string> }} Route */

/** @type {readonly { area: Area, screen: string, parts: string[] }[]} */
export const ROUTES = [
  { area: 'baustelle', screen: 'start', parts: [] },
  { area: 'baustelle', screen: 'neuer-kunde', parts: ['neuer-kunde'] },
  { area: 'baustelle', screen: 'kunde', parts: ['kunde', ':customerId'] },
  { area: 'baustelle', screen: 'rechnung', parts: ['rechnung', ':id'] },
  { area: 'baustelle', screen: 'art', parts: ['rechnung', ':id', 'art'] },
  { area: 'baustelle', screen: 'auswahl', parts: ['rechnung', ':id', 'auswahl', ':kind'] },
  { area: 'baustelle', screen: 'neu', parts: ['rechnung', ':id', 'neu', ':kind'] },
  { area: 'baustelle', screen: 'menge', parts: ['rechnung', ':id', 'menge'] },
  { area: 'baustelle', screen: 'helfer', parts: ['rechnung', ':id', 'helfer'] },
  { area: 'baustelle', screen: 'abschluss', parts: ['rechnung', ':id', 'abschluss'] },
  { area: 'baustelle', screen: 'pruefen', parts: ['rechnung', ':id', 'pruefen'] },
  { area: 'baustelle', screen: 'fertig', parts: ['rechnung', ':id', 'fertig'] },
  { area: 'baustelle', screen: 'angebote', parts: ['angebote'] },
  { area: 'baustelle', screen: 'angebot-neu', parts: ['angebot-neu'] },
  { area: 'baustelle', screen: 'angebot-kunde', parts: ['angebot-neu', 'kunde'] },
  { area: 'baustelle', screen: 'angebot', parts: ['angebot', ':id'] },
  { area: 'buero', screen: 'rechnungen', parts: ['rechnungen'] },
  { area: 'buero', screen: 'statistik', parts: ['statistik'] },
  { area: 'buero', screen: 'stammdaten', parts: ['stammdaten', ':tab'] },
  { area: 'buero', screen: 'sicherung', parts: ['sicherung'] },
  { area: 'einstellungen', screen: 'start', parts: [] },
  { area: 'einstellungen', screen: 'gruppe', parts: [':section'] },
]

const MASTER_TABS = ['kunden', 'taetigkeiten']
/** @type {Route} */
const START = { area: 'baustelle', screen: 'start', params: {} }

/**
 * @param {string} hash z. B. `#/baustelle/rechnung/abc/menge`
 * @returns {Route}
 */
export function parseRoute(hash) {
  const segments = hash.replace(/^#\/?/, '').split('/').filter((s) => s !== '').map((s) => decodeURIComponent(s))
  const [area, ...rest] = segments
  if (area === 'buero' && rest.length === 0) return { area: 'buero', screen: 'rechnungen', params: {} }
  // Alte Adresse (Lesezeichen): die Firmenangaben stehen jetzt in den Einstellungen.
  if (area === 'buero' && rest[0] === 'stammdaten' && rest[1] === 'firma') return { area: 'einstellungen', screen: 'gruppe', params: { section: 'firma' } }
  if (area === 'buero' && rest[0] === 'stammdaten' && (rest.length === 1 || !MASTER_TABS.includes(rest[1] ?? ''))) {
    return { area: 'buero', screen: 'stammdaten', params: { tab: 'kunden' } }
  }
  for (const route of ROUTES) {
    if (route.area !== area || route.parts.length !== rest.length) continue
    /** @type {Record<string, string>} */
    const params = {}
    const matches = route.parts.every((part, index) => {
      const segment = rest[index] ?? ''
      if (part.startsWith(':')) {
        params[part.slice(1)] = segment
        return segment !== ''
      }
      return part === segment
    })
    if (matches) return { area: route.area, screen: route.screen, params }
  }
  return { ...START, params: {} }
}

/**
 * @param {Route} route
 * @returns {string}
 */
export function routeHash(route) {
  const match = ROUTES.find((r) => r.area === route.area && r.screen === route.screen)
  if (!match) return '#/baustelle'
  const parts = match.parts.map((part) => (part.startsWith(':') ? encodeURIComponent(route.params[part.slice(1)] ?? '') : part))
  return `#/${[route.area, ...parts].join('/')}`
}

/**
 * Kurzform zum Wechseln.
 * @param {Area} area
 * @param {string} screen
 * @param {Record<string, string>} [params]
 */
export function go(area, screen, params = {}) {
  location.hash = routeHash({ area, screen, params })
}
