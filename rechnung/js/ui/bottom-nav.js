/**
 * Leiste unten: Baustelle | Büro | Stammdaten. Oben bleiben nur Frage und
 * Zurück. Auf der Baustelle öffnet „Stammdaten“ das Blatt über dem aktuellen
 * Schritt (nach dem Schließen geht es genau dort weiter), im Büro führt es zur
 * Stammdaten-Seite.
 */

import { el } from './dom.js'
import { icon } from './icons.js'
import { openMasterSheet } from './baustelle/master-sheet.js'

/** @typedef {import('./app-state.js').AppState} AppState */
/** @typedef {import('./router.js').Route} Route */

/**
 * @param {AppState} app
 * @param {Route} route
 * @returns {HTMLElement}
 */
export function bottomNav(app, route) {
  const inOffice = route.area === 'buero'
  const inMaster = inOffice && route.screen === 'stammdaten'
  const due = document.documentElement.dataset['backupDue'] === 'true'
  /** @param {boolean} current */
  const cur = (current) => (current ? { 'aria-current': 'page' } : {})
  return el(
    'nav',
    { class: 'rz-nav', 'aria-label': 'Bereiche' },
    el('a', { href: '#/baustelle', ...cur(!inOffice) }, icon('hammer'), 'Baustelle'),
    el('a', { href: '#/buero', ...cur(inOffice && !inMaster) }, icon('briefcase'), 'Büro', due ? el('span', { class: 'dot', 'aria-label': 'Sicherung fällig' }) : null),
    inOffice
      ? el('a', { href: '#/buero/stammdaten/firma', ...cur(inMaster) }, icon('database'), 'Stammdaten')
      : el('button', { type: 'button', onclick: () => openMasterSheet(app, 'kunden') }, icon('database'), 'Stammdaten'),
  )
}
