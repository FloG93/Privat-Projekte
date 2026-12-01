/**
 * App-Zustand: hält die geladenen Daten, schreibt über die Ablage und
 * gleicht offene Tabs ab. Jede Änderung geht über `save(changes)`: Ablage
 * schreiben, neu laden, andere Tabs benachrichtigen, neu zeichnen.
 *
 * Mehrere Tabs: IndexedDB kennt kein `storage`-Ereignis. Deshalb meldet jeder
 * Tab über `BroadcastChannel('rechnung')`, dass sich etwas geändert hat, und
 * die anderen laden neu.
 */

import { DEFAULT_COMPANY } from '../model.js'

/** @typedef {import('../repo.js').Repo} Repo */
/** @typedef {import('../repo.js').Change} Change */
/** @typedef {import('../model.js').Company} Company */
/** @typedef {import('../model.js').Customer} Customer */
/** @typedef {import('../model.js').CatalogEntry} CatalogEntry */
/** @typedef {import('../model.js').Invoice} Invoice */
/** @typedef {import('../model.js').Payment} Payment */
/**
 * @typedef {object} AppSettings
 * @property {'app'} id
 * @property {string} deviceId
 * @property {string} [migratedFrom]
 * @property {string} [migratedAt]
 * @property {string} [migrationError]
 * @property {boolean} [askedTaxMode]
 * @property {string} [lastBackupAt]
 * @property {string} [lastSnapshotAt]
 * @property {string} [installHintDismissedAt]
 */
/**
 * @typedef {object} Data
 * @property {Company} company
 * @property {AppSettings | null} app
 * @property {Customer[]} customers
 * @property {CatalogEntry[]} catalog
 * @property {Invoice[]} invoices
 * @property {Payment[]} payments
 */
/**
 * @typedef {object} AppState
 * @property {Repo} repo
 * @property {boolean} persistent false, wenn nur im Arbeitsspeicher gespeichert wird
 * @property {Data} data
 * @property {() => Promise<void>} reload
 * @property {(changes: Change[], opts?: { redraw?: boolean, purge?: boolean }) => Promise<void>} save Schreiben; `redraw: false` beim Tippen in Formularfeldern (Fokus bleibt), `purge` nur fürs Löschen nach Fristablauf
 * @property {(text: string, undo?: () => Promise<void>) => void} notify
 * @property {() => void} redraw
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
    payments: await repo.all('payments'),
  }
}

/**
 * @param {{ repo: Repo, persistent: boolean, redraw: () => void, notify: AppState['notify'], afterSave?: () => Promise<void> }} opts
 * @returns {Promise<AppState>}
 */
export async function createAppState({ repo, persistent, redraw, notify, afterSave }) {
  const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('rechnung')
  /** @type {AppState} */
  const app = {
    repo,
    persistent,
    data: await loadData(repo),
    async reload() {
      app.data = await loadData(repo)
    },
    async save(changes, opts = {}) {
      if (changes.length === 0) return
      await repo.apply(changes, opts.purge ? { purge: true } : {})
      await app.reload()
      channel?.postMessage('changed')
      if (opts.redraw !== false) redraw()
      await afterSave?.()
    },
    notify,
    redraw,
  }
  if (channel) {
    channel.onmessage = async () => {
      await app.reload()
      redraw()
    }
  }
  return app
}
