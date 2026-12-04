/**
 * Installationshinweis fürs iPhone und Offline-Status in der Kopfzeile.
 *
 * Safari löscht Daten von Webseiten nach 7 Tagen ohne Nutzung – außer die
 * App ist auf dem Home-Bildschirm installiert. Deshalb ein deutlicher,
 * wegklickbarer Hinweis, der nach 30 Tagen wiederkommt.
 */

import { el } from './dom.js'

/** @typedef {import('./app-state.js').AppState} AppState */

const REMIND_AFTER_DAYS = 30

/** @returns {boolean} */
export function isInstalled() {
  return matchMedia('(display-mode: standalone)').matches || /** @type {any} */ (navigator).standalone === true
}

/** @returns {boolean} */
export function isIos() {
  return /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
}

/**
 * Zeigt den Hinweis im Hinweisband, wenn nötig.
 * @param {AppState} app
 * @param {HTMLElement} banner
 */
export function showInstallHint(app, banner) {
  if (!isIos() || isInstalled()) return
  const dismissed = app.data.app?.installHintDismissedAt
  if (dismissed && Date.now() - Date.parse(dismissed) < REMIND_AFTER_DAYS * 86_400_000) return
  const box = el(
    'div',
    { class: 'card banner warn', role: 'status' },
    el('span', {}, 'Auf dem iPhone bitte zum Home-Bildschirm hinzufügen (Teilen → Zum Home-Bildschirm). Sonst löscht Safari deine Daten nach 7 Tagen ohne Nutzung.'),
    el('button', {
      class: 'btn small',
      type: 'button',
      onclick: async () => {
        box.remove()
        await app.save([{ store: 'settings', op: 'put', record: { ...app.data.app, id: 'app', installHintDismissedAt: new Date().toISOString() } }], { redraw: false })
      },
    }, 'Später'),
  )
  banner.append(box)
}

/**
 * „offline bereit“, sobald der Service Worker die Seite steuert und der
 * Browser den Speicher dauerhaft zugesagt hat; sonst grau „nicht offline“.
 * @param {HTMLElement} pill
 */
export async function updateOfflineStatus(pill) {
  const controlled = Boolean(navigator.serviceWorker?.controller)
  const persisted = (await navigator.storage?.persisted?.().catch(() => false)) ?? false
  pill.hidden = false
  pill.textContent = controlled ? (persisted ? '● offline bereit' : '● offline') : '○ nicht offline'
  pill.className = `pill${controlled ? ' ok' : ''}`
  pill.title = controlled
    ? persisted ? 'Die App läuft ohne Netz; der Browser löscht die Daten nicht von selbst.' : 'Die App läuft ohne Netz; dauerhafter Speicher ist nicht zugesagt.'
    : 'Die App ist noch nicht für den Betrieb ohne Netz bereit.'
}
