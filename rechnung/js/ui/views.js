/**
 * Verzeichnis der Ansichten: `Bereich/Schritt` → Zeichenfunktion. Jede
 * Funktion bekommt den App-Zustand und die Route und liefert ein Element
 * (oder ein Versprechen darauf).
 */

import { renderDayEnd, renderDone, renderReview } from './baustelle/finish.js'
import { renderInvoice, setPositionEditHandler } from './baustelle/invoice.js'
import { openPositionEdit } from './baustelle/position-edit.js'
import { renderAmount, renderFree, renderHelper, renderKind, renderPick } from './baustelle/position-steps.js'
import { renderQuote, renderQuoteNew, renderQuotes } from './baustelle/quotes.js'
import { renderResume } from './baustelle/resume.js'
import { renderCustomerNew, renderStart } from './baustelle/start.js'
import { renderOfficeBackup } from './buero/backup.js'
import { renderOfficeInvoices } from './buero/invoices.js'
import { renderOfficeMaster } from './buero/master.js'
import { renderOfficeStats } from './buero/stats.js'
import { el } from './dom.js'
import { renderSettings } from './settings.js'

/** @typedef {import('./app-state.js').AppState} AppState */
/** @typedef {import('./router.js').Route} Route */
/** @typedef {(app: AppState, route: Route) => Node | Promise<Node>} View */

/**
 * Vorläufige Ansicht für Schritte, die noch gebaut werden.
 * @param {string} title
 * @returns {View}
 */
function placeholder(title) {
  return () => el('section', { class: 'view' }, el('h1', {}, title), el('p', { class: 'muted' }, 'Dieser Bereich wird gerade gebaut.'))
}

/** @type {Record<string, View>} */
export const VIEWS = {
  'baustelle/start': (app) => renderStart(app),
  'baustelle/neuer-kunde': (app) => renderCustomerNew(app),
  'baustelle/kunde': (app, route) => renderResume(app, route),
  'baustelle/rechnung': (app, route) => renderInvoice(app, route),
  'baustelle/art': (app, route) => renderKind(app, route),
  'baustelle/auswahl': (app, route) => renderPick(app, route),
  'baustelle/neu': (app, route) => renderFree(app, route),
  'baustelle/menge': (app, route) => renderAmount(app, route),
  'baustelle/helfer': (app, route) => renderHelper(app, route),
  'baustelle/abschluss': (app, route) => renderDayEnd(app, route),
  'baustelle/pruefen': (app, route) => renderReview(app, route),
  'baustelle/fertig': (app, route) => renderDone(app, route),
  'baustelle/angebote': (app) => renderQuotes(app),
  'baustelle/angebot-neu': (app) => renderQuoteNew(app),
  'baustelle/angebot-kunde': (app) => renderCustomerNew(app, true),
  'baustelle/angebot': (app, route) => renderQuote(app, route),
  'buero/rechnungen': (app) => renderOfficeInvoices(app),
  'buero/statistik': (app) => renderOfficeStats(app),
  'buero/stammdaten': (app, route) => renderOfficeMaster(app, route),
  'buero/sicherung': (app) => renderOfficeBackup(app),
  'einstellungen/start': (app, route) => renderSettings(app, route),
  'einstellungen/gruppe': (app, route) => renderSettings(app, route),
}

setPositionEditHandler(openPositionEdit)

/**
 * @param {Route} route
 * @returns {View}
 */
export function viewFor(route) {
  return VIEWS[`${route.area}/${route.screen}`] ?? placeholder('Noch nicht verfügbar')
}
