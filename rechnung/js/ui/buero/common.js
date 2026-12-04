/**
 * Gemeinsames im Büro: Reiterleiste der Bereiche.
 */

import { el } from '../dom.js'
import { routeHash } from '../router.js'

/**
 * @param {'rechnungen' | 'statistik' | 'stammdaten' | 'sicherung'} active
 * @returns {HTMLElement}
 */
export function officeTabs(active) {
  const due = document.documentElement.dataset['backupDue'] === 'true'
  /** @type {[string, string, Record<string, string>][]} */
  const tabs = [['rechnungen', 'Rechnungen', {}], ['statistik', 'Statistik', {}], ['stammdaten', 'Stammdaten', { tab: 'kunden' }], ['sicherung', 'Sicherung', {}]]
  return el(
    'nav',
    { class: 'office-tabs', 'aria-label': 'Büro' },
    ...tabs.map(([screen, label, params]) =>
      el('a', { href: routeHash({ area: 'buero', screen, params }), ...(screen === active ? { 'aria-current': 'page' } : {}) }, label, screen === 'sicherung' && due ? el('span', { class: 'dot', 'aria-label': 'Sicherung fällig' }) : null),
    ),
  )
}
