/**
 * Testmodus in der Oberfläche: Testdaten anlegen und zurücksetzen, Streifen
 * oben mit „Zurücksetzen“ und „Beenden“. Siehe `../test-mode.js`.
 */

import { seedChanges, seedData, seedQuotes } from '../demo-data.js'
import { withTestMode } from '../test-mode.js'
import { el, openSheet } from './dom.js'
import { buildPdfRecord, buildQuotePdf } from './issue.js'

/** @typedef {import('./app-state.js').AppState} AppState */

/**
 * Füllt die (leere) Test-Datenbank mit den Testdaten.
 * @param {AppState} app
 * @param {string} deviceId
 */
export async function seedTestData(app, deviceId) {
  const data = seedData()
  const changes = await seedChanges(data, async (invoice, original) => {
    const { bytes, ...record } = await buildPdfRecord(invoice, original)
    void bytes
    return record
  }, deviceId)
  for (const quote of seedQuotes(data)) {
    if (quote.status === 'draft') { changes.push({ store: 'quotes', op: 'put', record: quote }); continue }
    const { bytes, ...pdf } = await buildQuotePdf(quote)
    void bytes
    changes.push({ store: 'quotes', op: 'put', record: { ...quote, pdfId: pdf.id } }, { store: 'pdfs', op: 'put', record: pdf })
  }
  await app.repo.apply(changes)
  await app.reload()
}

/**
 * Löscht alles in der Test-Datenbank und legt die Testdaten neu an.
 * @param {AppState} app
 * @param {string} deviceId
 */
export async function resetTestData(app, deviceId) {
  await app.repo.replaceAll({})
  await seedTestData(app, deviceId)
  await app.refresh()
  app.notify('Testdaten sind wieder wie am Anfang.')
}

/** Adresse der App ohne Testmodus. */
export function leaveTestModeHref() {
  return withTestMode(location.href, false)
}

/** Adresse der App im Testmodus (Büro → Rechnungen, dort ist die überfällige Rechnung). */
export function enterTestModeHref() {
  const url = new URL(withTestMode(location.href, true))
  url.hash = '#/buero/rechnungen'
  return url.toString()
}

/**
 * Fragt nach und setzt dann zurück.
 * @param {AppState} app
 * @param {string} deviceId
 */
export function confirmReset(app, deviceId) {
  const close = openSheet(el('div', { class: 'stack' },
    el('h2', {}, 'Testdaten zurücksetzen?'),
    el('p', {}, 'Alles, was du im Testmodus angelegt hast, wird gelöscht; die Testdaten kommen frisch wieder. Deine echten Daten bleiben unberührt.'),
    el('button', { class: 'b-btn primary', type: 'button', onclick: async () => { close(); await resetTestData(app, deviceId) } }, 'Zurücksetzen'),
    el('button', { class: 'b-btn', type: 'button', onclick: () => close() }, 'Abbrechen')))
}

/**
 * Streifen ganz oben, auf jeder Seite des Testmodus.
 * @param {AppState} app
 * @param {string} deviceId
 */
export function showTestBand(app, deviceId) {
  document.documentElement.dataset['test'] = 'true'
  document.title = `TEST · ${document.title}`
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', '#B45309')
  const band = el('div', { class: 'test-band', role: 'status' },
    el('span', {}, el('b', {}, 'TESTMODUS'), ' · Testdaten, nichts davon ist echt'),
    el('span', { class: 'test-band-actions' },
      el('button', { type: 'button', onclick: () => confirmReset(app, deviceId) }, 'Zurücksetzen'),
      el('a', { href: leaveTestModeHref(), onclick: (/** @type {MouseEvent} */ e) => { /** @type {HTMLAnchorElement} */ (e.currentTarget).href = leaveTestModeHref() } }, 'Beenden')))
  document.body.prepend(band)
}
