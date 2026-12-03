/**
 * Gemeinsame Datenablage für Baustelle (prototype.html) und Büro (buero.html):
 * dieselbe Ablage wie die laufende App (`rechnung/js/repo.js` mit
 * Änderungsprotokoll, unveränderbaren Rechnungen, PDF-Archiv, Zwischenständen),
 * aber in einer eigenen IndexedDB `rechnung-v2` – die echte Datenbank
 * `rechnung` bleibt unberührt. Beide Seiten melden Änderungen über
 * BroadcastChannel und laden dann neu.
 */
import { createMemoryRepo, openIndexedDbRepo } from '../../rechnung/js/repo.js'
import { createAppState } from '../../rechnung/js/ui/app-state.js'
import { loadPdfFonts } from '../../rechnung/js/pdf-fonts.js'
import { buildPdfRecordV2, browserJsPdf } from './issue-v2.js'
import { seedChanges, seedData } from './seed.js'

export const DB_NAME_V2 = 'rechnung-v2'
const DEVICE_KEY = 'rechnung-v2.device'

/** @returns {string} */
function deviceId() {
  try {
    let id = localStorage.getItem(DEVICE_KEY)
    if (!id) { id = crypto.randomUUID(); localStorage.setItem(DEVICE_KEY, id) }
    return id
  } catch { return 'v2-ohne-speicher' }
}

/**
 * Füllt eine leere Ablage mit den Demodaten.
 * @param {import('../../rechnung/js/ui/app-state.js').AppState} app
 */
export async function seedIfEmpty(app) {
  if (app.data.app) return
  const fonts = await loadPdfFonts()
  const JsPdf = browserJsPdf()
  const changes = await seedChanges(seedData(), (inv, orig) => buildPdfRecordV2(inv, orig, JsPdf, fonts), deviceId())
  await app.repo.apply(changes)
  await app.reload()
}

/**
 * Alles löschen und neu mit Demodaten füllen („Beispieldaten zurücksetzen“).
 * @param {import('../../rechnung/js/ui/app-state.js').AppState} app
 */
export async function resetDemo(app) {
  await app.repo.replaceAll({})
  await app.reload()
  await seedIfEmpty(app)
}

/**
 * Öffnet die Ablage und den App-Zustand.
 * @param {{ redraw: () => void, notify?: (text: string) => void }} opts
 * @returns {Promise<{ app: import('../../rechnung/js/ui/app-state.js').AppState, persistent: boolean }>}
 */
export async function openApp({ redraw, notify = () => {} }) {
  const id = deviceId()
  let persistent = true
  /** @type {import('../../rechnung/js/repo.js').Repo} */
  let repo
  try {
    repo = await openIndexedDbRepo({ deviceId: id, dbName: DB_NAME_V2 })
  } catch {
    persistent = false
    repo = createMemoryRepo({ deviceId: id })
  }
  const app = await createAppState({ repo, persistent, redraw, notify })
  await seedIfEmpty(app)
  return { app, persistent }
}
