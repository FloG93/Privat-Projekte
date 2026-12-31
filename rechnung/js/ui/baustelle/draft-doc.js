/**
 * Das Dokument, an dem gerade Positionen erfasst werden: eine offene Rechnung
 * oder ein Angebots-Entwurf. Beide nutzen dieselben Schritte (Art, Eintrag,
 * Menge, Helfer) unter derselben Adresse; unterschieden werden sie an der id.
 */

import { routeHash } from '../router.js'

/** @typedef {import('../app-state.js').AppState} AppState */
/** @typedef {import('../../model.js').Invoice} Invoice */
/** @typedef {import('../../quote.js').Quote} Quote */
/** @typedef {{ store: 'invoices' | 'quotes', record: Invoice | Quote, isQuote: boolean, home: string }} DraftDoc `home`: Ansicht mit allen Positionen */

/** @param {AppState} app @param {string} id @returns {DraftDoc | null} */
export function draftDoc(app, id) {
  const invoice = app.data.invoices.find((i) => i.id === id && i.status === 'open')
  if (invoice) return { store: 'invoices', record: invoice, isQuote: false, home: routeHash({ area: 'baustelle', screen: 'rechnung', params: { id } }) }
  const quote = app.data.quotes.find((q) => q.id === id && q.status === 'draft')
  if (quote) return { store: 'quotes', record: quote, isQuote: true, home: routeHash({ area: 'baustelle', screen: 'angebot', params: { id } }) }
  return null
}
