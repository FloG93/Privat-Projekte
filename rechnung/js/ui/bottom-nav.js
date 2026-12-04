/**
 * Leiste unten: Baustelle | Büro | Stammdaten | Einstellungen. Oben bleiben
 * nur Frage und Zurück. Auf der Baustelle öffnen „Stammdaten“ und
 * „Einstellungen“ ein Blatt über dem aktuellen Schritt (nach dem Schließen geht
 * es genau dort weiter), sonst führen sie zur jeweiligen Seite.
 */

import { el } from './dom.js'
import { icon } from './icons.js'
import { openMasterSheet } from './baustelle/master-sheet.js'
import { openSettingsSheet } from './settings.js'

/** @typedef {import('./app-state.js').AppState} AppState */
/** @typedef {import('./router.js').Route} Route */

/**
 * @param {AppState} app
 * @param {Route} route
 * @returns {HTMLElement}
 */
export function bottomNav(app, route) {
  /** Volle Beschriftung, auf sehr schmalen Handys die kurze (CSS). @param {string} full @param {string} short */
  const label = (full, short) => el('span', { class: 'nav-label', 'data-short': short }, el('span', { class: 'nav-full' }, full))
  const onSite = route.area === 'baustelle'
  const inSettings = route.area === 'einstellungen'
  const inMaster = route.area === 'buero' && route.screen === 'stammdaten'
  const due = document.documentElement.dataset['backupDue'] === 'true'
  /** @param {boolean} current */
  const cur = (current) => (current ? { 'aria-current': 'page' } : {})
  return el(
    'nav',
    { class: 'rz-nav', 'aria-label': 'Bereiche' },
    el('a', { href: '#/baustelle', ...cur(onSite) }, icon('hammer'), 'Baustelle'),
    el('a', { href: '#/buero', ...cur(route.area === 'buero' && !inMaster) }, icon('briefcase'), 'Büro', due ? el('span', { class: 'dot', 'aria-label': 'Sicherung fällig' }) : null),
    onSite
      ? el('button', { type: 'button', onclick: () => openMasterSheet(app, 'kunden') }, icon('database'), label('Stammdaten', 'Daten'))
      : el('a', { href: '#/buero/stammdaten/kunden', ...cur(inMaster) }, icon('database'), label('Stammdaten', 'Daten')),
    onSite
      ? el('button', { type: 'button', onclick: () => openSettingsSheet(app) }, icon('settings'), label('Einstellungen', 'Optionen'))
      : el('a', { href: '#/einstellungen', ...cur(inSettings) }, icon('settings'), label('Einstellungen', 'Optionen')),
  )
}
