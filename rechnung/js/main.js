/**
 * Einstieg: lädt die Daten, zeichnet die Kopfleiste und wechselt zwischen den
 * drei Ansichten (Hash-Routen, damit der Zurück-Knopf des Browsers funktioniert).
 */

import { wireThemeToggle } from '../../shared/js/theme.js'
import { senderMissing } from './model.js'
import { loadState, saveState } from './store.js'
import { el } from './ui/dom.js'
import { renderInvoices } from './ui/invoices.js'
import { renderMasterData } from './ui/master-data.js'
import { renderNewInvoice } from './ui/new-invoice.js'

/** @typedef {import('./ui/types.js').Ctx} Ctx */

const ROUTES = /** @type {const} */ ({
  neu: { label: 'Neue Rechnung', render: renderNewInvoice },
  rechnungen: { label: 'Rechnungen', render: renderInvoices },
  stammdaten: { label: 'Stammdaten', render: renderMasterData },
})

const loaded = loadState()
let persistent = loaded.persistent
let saveFailed = false

/** @type {HTMLElement} */
const app = /** @type {HTMLElement} */ (document.querySelector('#app'))
/** @type {HTMLElement} */
const nav = /** @type {HTMLElement} */ (document.querySelector('#nav'))
/** @type {HTMLElement} */
const banner = /** @type {HTMLElement} */ (document.querySelector('#banner'))
/** @type {HTMLElement} */
const toast = /** @type {HTMLElement} */ (document.querySelector('#toast'))

/** @type {ReturnType<typeof setTimeout> | undefined} */
let toastTimer

/** @type {Ctx} */
const ctx = {
  state: loaded.state,
  save() {
    const ok = saveState(ctx.state)
    if (ok !== !saveFailed) {
      saveFailed = !ok
      drawBanner()
    }
  },
  go(route) {
    location.hash = `#/${route}`
  },
  refresh() {
    draw()
  },
  notify(text) {
    toast.textContent = text
    toast.hidden = false
    clearTimeout(toastTimer)
    toastTimer = setTimeout(() => {
      toast.hidden = true
    }, 6000)
  },
}

/**
 * @param {string} name
 * @returns {name is keyof typeof ROUTES}
 */
function isRoute(name) {
  return name === 'neu' || name === 'rechnungen' || name === 'stammdaten'
}

/** @returns {keyof typeof ROUTES} */
function currentRoute() {
  const name = location.hash.replace(/^#\/?/, '')
  return isRoute(name) ? name : 'neu'
}

/**
 * Legt beim Start die Ansicht fest, wenn die Adresse keine nennt. Ohne
 * Stammdaten ist „Neue Rechnung“ eine Sackgasse – dann gleich dorthin. Das
 * passiert nur einmal: Danach bestimmt allein die Adresse die Ansicht, sonst
 * würde die Seite wegspringen, sobald die Stammdaten vollständig sind.
 */
function chooseStartRoute() {
  if (isRoute(location.hash.replace(/^#\/?/, ''))) return
  const needsSetup = senderMissing(ctx.state.sender).length > 0 && ctx.state.invoices.length === 0
  history.replaceState(null, '', `#/${needsSetup ? 'stammdaten' : 'neu'}`)
}

function drawBanner() {
  const messages = []
  if (loaded.recovered) {
    messages.push('Die gespeicherten Daten waren beschädigt. Sie wurden unter „rechnung.v1.broken“ gesichert, die App startet leer.')
  }
  if (!persistent || saveFailed) {
    messages.push('Achtung: Die Daten können in diesem Browser nicht gespeichert werden (privates Fenster oder voller Speicher). Lade eine Sicherung unter „Stammdaten“ herunter.')
  }
  banner.replaceChildren(...messages.map((text) => el('p', { class: 'card error', role: 'alert' }, text)))
}

function draw() {
  const route = currentRoute()
  nav.replaceChildren(
    ...Object.entries(ROUTES).map(([key, { label }]) =>
      el('a', { href: `#/${key}`, ...(key === route ? { 'aria-current': 'page' } : {}) }, label),
    ),
  )
  app.replaceChildren(ROUTES[route].render(ctx))
}

window.addEventListener('hashchange', () => {
  draw()
  window.scrollTo(0, 0)
})
wireThemeToggle(document.querySelector('#theme'))
chooseStartRoute()
drawBanner()
draw()
