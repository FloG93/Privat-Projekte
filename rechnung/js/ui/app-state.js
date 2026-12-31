/**
 * App-Zustand: hält die geladenen Daten, schreibt über die Ablage und
 * gleicht offene Tabs ab. Jede Änderung geht über `save(changes)`: Ablage
 * schreiben, neu laden, andere Tabs benachrichtigen, neu zeichnen.
 *
 * Mehrere Tabs: IndexedDB kennt kein `storage`-Ereignis. Deshalb meldet jeder
 * Tab über `BroadcastChannel('rechnung')`, dass sich etwas geändert hat, und
 * die anderen laden neu.
 */

import { FILING_ID, normalizeFiling } from '../filing.js'
import { DEFAULT_COMPANY } from '../model.js'

/** @typedef {import('../repo.js').Repo} Repo */
/** @typedef {import('../repo.js').Change} Change */
/** @typedef {import('../model.js').Company} Company */
/** @typedef {import('../model.js').Customer} Customer */
/** @typedef {import('../model.js').CatalogEntry} CatalogEntry */
/** @typedef {import('../model.js').Invoice} Invoice */
/** @typedef {import('../model.js').Payment} Payment */
/** @typedef {import('../model.js').Reminder} Reminder */
/**
 * @typedef {object} AppSettings
 * @property {'app'} id
 * @property {string} deviceId
 * @property {string} [migratedFrom]
 * @property {string} [migratedAt]
 * @property {string} [migrationError]
 * @property {boolean} [askedTaxMode]
 * @property {string} [lastBackupAt]
 * @property {{ at: string, name: string }} [savedBackup] Sicherung liegt nur auf diesem Gerät; zählt erst, wenn bestätigt ist, dass sie woanders liegt
 * @property {boolean} [logCompacted] PDF-Inhalte sind aus alten Protokolleinträgen entfernt
 * @property {string} [lastSnapshotAt]
 * @property {string} [installHintDismissedAt]
 * @property {boolean} [haptics] kurz vibrieren beim Speichern (Android), Vorgabe an
 * @property {number} [backupEveryDays] Sicherungs-Erinnerung alle 7, 14 oder 30 Tage, Vorgabe 7
 */
/**
 * @typedef {object} Data
 * @property {Company} company
 * @property {AppSettings | null} app
 * @property {Customer[]} customers
 * @property {CatalogEntry[]} catalog
 * @property {Invoice[]} invoices
 * @property {import('../quote.js').Quote[]} quotes Angebote
 * @property {Payment[]} payments
 * @property {Reminder[]} reminders Zahlungserinnerungen
 * @property {import('../filing.js').FilingRecord} filing welche Rechnungen schon abgelegt sind
 */
/**
 * @typedef {object} AppState
 * @property {Repo} repo
 * @property {boolean} persistent false, wenn nur im Arbeitsspeicher gespeichert wird
 * @property {Data} data
 * @property {() => Promise<void>} reload
 * @property {() => Promise<void>} refresh nach Änderungen an der Ablage vorbei (Einspielen, Zwischenstand): neu laden, andere Tabs benachrichtigen, neu zeichnen
 * @property {(changes: Change[], opts?: { redraw?: boolean, purge?: boolean, forget?: boolean }) => Promise<void>} save Schreiben; `redraw: false` beim Tippen in Formularfeldern (Fokus bleibt), `purge` nur fürs Löschen nach Fristablauf, `forget` leert auch die Kopien im Protokoll
 * @property {(text: string, undo?: () => Promise<void>) => void} notify
 * @property {import('../nas.js').NasSync} [nas] automatische Sicherung aufs eigene NAS; fehlt ohne dauerhaften Speicher
 * @property {() => void} redraw
 * @property {() => void} close Tab-Abgleich beenden
 */

/**
 * @param {Repo} repo
 * @returns {Promise<Data>}
 */
export async function loadData(repo) {
  const company = await repo.get('settings', 'company')
  return {
    company: { ...DEFAULT_COMPANY, ...(company ?? {}) },
    app: (await repo.get('settings', 'app')) ?? null,
    customers: await repo.all('customers'),
    catalog: await repo.all('catalog'),
    invoices: await repo.all('invoices'),
    quotes: await repo.all('quotes'),
    payments: await repo.all('payments'),
    reminders: await repo.all('reminders'),
    filing: normalizeFiling(await repo.get('settings', FILING_ID)),
  }
}

/**
 * `onError` erfährt von jedem gescheiterten Schreibvorgang (Speicher voll,
 * Datenbank-Verbindung gekappt), damit die Oberfläche ihn deutlich zeigt –
 * sonst hielte man auf der Baustelle eine Position für gespeichert, die fehlt.
 * @param {{ repo: Repo, persistent: boolean, redraw: () => void, notify: AppState['notify'], afterSave?: () => Promise<void>, onError?: (error: unknown) => void, channelName?: string }} opts `channelName`: eigener Tab-Abgleich (Testmodus)
 * @returns {Promise<AppState>}
 */
export async function createAppState({ repo, persistent, redraw, notify, afterSave, onError, channelName = 'rechnung' }) {
  const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(channelName)
  /** @type {AppState} */
  const app = {
    repo,
    persistent,
    data: await loadData(repo),
    async reload() {
      app.data = await loadData(repo)
    },
    async refresh() {
      await app.reload()
      channel?.postMessage('changed')
      redraw()
    },
    async save(changes, opts = {}) {
      if (changes.length === 0) return
      try {
        await repo.apply(changes, { ...(opts.purge ? { purge: true } : {}), ...(opts.forget ? { forget: true } : {}) })
      } catch (error) {
        onError?.(error)
        throw error
      }
      await app.reload()
      channel?.postMessage('changed')
      if (opts.redraw !== false) redraw()
      // Zwischenstand u. Ä. im Hintergrund: Die Eingabe ist schon gespeichert.
      // Würde hier gewartet und scheiterte es (Speicher knapp), hieße es
      // „nicht gespeichert“ – ein zweiter Tipp legte dann alles doppelt an.
      if (afterSave) void afterSave().catch(() => {})
    },
    notify,
    redraw,
    close() {
      channel?.close()
    },
  }
  if (channel) {
    channel.onmessage = async () => {
      try {
        await app.reload()
      } catch {
        // Datenbank schon freigegeben (anderer Tab hat aktualisiert) – der
        // Hinweis zum Neuladen steht bereits da.
        return
      }
      redraw()
    }
  }
  return app
}
