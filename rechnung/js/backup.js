/**
 * Sicherung nach dem Prinzip Gürtel und Hosenträger:
 * - Export aller Daten samt PDF-Archiv (verschlüsselt über `crypto.js`),
 * - Prüfen einer Sicherung, ohne etwas zu verändern,
 * - Einspielen (vorher automatisch ein Zwischenstand),
 * - automatische Zwischenstände im Gerät (die letzten 30, ohne PDFs),
 * - Erinnerung, wenn die letzte Sicherung zu lange her ist.
 */

import { base64ToBytes, decryptJson, sha256Hex } from './crypto.js'
import { FILING_ID, mergeFiling } from './filing.js'
import { localDate } from './format.js'
import { slimLogEntry } from './repo.js'

/** @typedef {import('./repo.js').Repo} Repo */
/** @typedef {import('./repo.js').StoreName} StoreName */
/** @typedef {import('./repo.js').Change} Change */
/** @typedef {'settings' | 'customers' | 'catalog' | 'invoices' | 'quotes' | 'payments' | 'reminders' | 'pdfs' | 'log'} ExportStore */
/** @typedef {{ format: 'rechnung-daten', version: 1, exportedAt: string, stores: Partial<Record<ExportStore, any[]>> }} Payload */
/** @typedef {{ id: string, invoiceId: string, sha256: string, data: string }} PdfRecord PDF als Base64 mit SHA-256 */

/** @type {ExportStore[]} */
const EXPORT_STORES = ['settings', 'customers', 'catalog', 'invoices', 'quotes', 'payments', 'reminders', 'pdfs', 'log']
/** Was ein Zwischenstand enthält: alles, was man versehentlich ändern kann. */
export const SNAPSHOT_STORES = /** @type {const} */ (['settings', 'customers', 'catalog', 'invoices', 'quotes', 'payments', 'reminders'])
const KEEP_SNAPSHOTS = 30
const NOT_A_BACKUP = 'Das ist keine Sicherung dieser App.'

/**
 * @param {unknown} value
 * @returns {value is Record<string, any>}
 */
function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Alle Daten außer den Zwischenständen.
 * @param {Repo} repo
 * @param {Date} [now]
 * @returns {Promise<Payload>}
 */
export async function exportAll(repo, now = new Date()) {
  /** @type {Payload['stores']} */
  const stores = {}
  for (const name of EXPORT_STORES) stores[name] = await repo.all(name)
  // PDFs stehen schon im Bereich „pdfs“; ältere Protokolleinträge enthalten sie noch einmal.
  stores.log = stores.log?.map(slimLogEntry) ?? []
  return { format: 'rechnung-daten', version: 1, exportedAt: now.toISOString(), stores }
}

/**
 * Prüft eine Sicherung: Aufbau, jede erstellte Rechnung hat ihr PDF, und jedes
 * PDF hat noch seinen Prüfwert. Verändert nichts.
 * @param {unknown} payload
 * @returns {Promise<{ ok: boolean, counts: { invoices: number, customers: number, pdfs: number }, problems: string[] }>}
 */
export async function verifyPayload(payload) {
  const counts = { invoices: 0, customers: 0, pdfs: 0 }
  if (!isRecord(payload) || payload['format'] !== 'rechnung-daten' || payload['version'] !== 1 || !isRecord(payload['stores'])) {
    return { ok: false, counts, problems: [NOT_A_BACKUP] }
  }
  const stores = payload['stores']
  /** @type {string[]} */
  const problems = []
  for (const name of EXPORT_STORES) {
    if (stores[name] !== undefined && !Array.isArray(stores[name])) problems.push(`Bereich „${name}“ ist beschädigt.`)
  }
  /** @type {any[]} */
  const invoices = Array.isArray(stores['invoices']) ? stores['invoices'] : []
  /** @type {PdfRecord[]} */
  const pdfs = Array.isArray(stores['pdfs']) ? stores['pdfs'] : []
  counts.invoices = invoices.length
  counts.customers = Array.isArray(stores['customers']) ? stores['customers'].length : 0
  counts.pdfs = pdfs.length
  const byId = new Map(pdfs.map((p) => [p.id, p]))
  /** @type {any[]} */
  const quotes = Array.isArray(stores['quotes']) ? stores['quotes'] : []
  const documents = [
    ...invoices.filter((i) => i?.status === 'issued').map((i) => ({ label: `Rechnung ${i.number}`, pdfId: i.pdfId })),
    ...quotes.filter((q) => q && q.status !== 'draft').map((q) => ({ label: `Angebot ${q.number}`, pdfId: q.pdfId })),
  ]
  for (const { label, pdfId } of documents) {
    const pdf = byId.get(pdfId)
    if (!pdf) {
      problems.push(`${label}: Das PDF fehlt.`)
      continue
    }
    let hash = ''
    try {
      hash = await sha256Hex(base64ToBytes(pdf.data))
    } catch {
      hash = ''
    }
    if (hash !== pdf.sha256) problems.push(`${label}: Das PDF ist verändert.`)
  }
  return { ok: problems.length === 0, counts, problems }
}

/**
 * Spielt eine Sicherung ein. Vorher entsteht ein Zwischenstand; die
 * Zwischenstände selbst bleiben erhalten.
 *
 * Erstellte Rechnungen bleiben immer erhalten – auch die, die nach der
 * Sicherung entstanden sind und in ihr fehlen (mit PDF und Zahlungen). Sonst
 * ginge beim Einspielen einer älteren Sicherung das Archiv verloren und eine
 * schon verschickte Nummer würde neu vergeben. Gehört eine Nummer hier zu
 * einer anderen Rechnung als in der Sicherung (fremde Sicherung), wird nichts
 * eingespielt. Verschickte Angebote, die in der Sicherung fehlen, bleiben auch.
 * @param {Repo} repo
 * @param {Payload} payload
 * @returns {Promise<{ keptIssued: string[] }>} Nummern der behaltenen Rechnungen
 */
export async function restoreAll(repo, payload) {
  /** @type {any[]} */
  const incoming = payload.stores.invoices ?? []
  const incomingIds = new Set(incoming.map((i) => i.id))
  const kept = (await repo.all('invoices')).filter((i) => i.status === 'issued' && !incomingIds.has(i.id))
  const incomingNumbers = new Set(incoming.filter((i) => i.status === 'issued').map((i) => i.number))
  const clashes = kept.map((i) => i.number).filter((n) => incomingNumbers.has(n)).sort()
  if (clashes.length > 0) {
    throw new Error(`Die Sicherung passt nicht zu diesem Gerät: Die Nummern ${clashes.join(', ')} gehören hier zu anderen erstellten Rechnungen. Es wurde nichts verändert.`)
  }
  await takeSnapshot(repo, 'vor dem Einspielen')
  const snapshots = await repo.all('snapshots')
  const keptIds = new Set(kept.map((i) => i.id))
  const incomingQuotes = payload.stores.quotes ?? []
  const quoteIds = new Set(incomingQuotes.map((q) => q.id))
  // Sicherungen vor Version 29 kennen keine Angebote: dann bleiben alle.
  const keptQuotes = (await repo.all('quotes')).filter((q) => !quoteIds.has(q.id) && (payload.stores.quotes === undefined || q.status !== 'draft'))
  const keptQuotePdfs = new Set(keptQuotes.map((q) => q.pdfId).filter(Boolean))
  /** @param {'pdfs' | 'payments' | 'reminders'} name @param {(record: any) => boolean} belongs */
  const keep = async (name, belongs) => {
    /** @type {any[]} */
    const restored = payload.stores[name] ?? []
    const ids = new Set(restored.map((r) => r.id))
    return [...restored, ...(await repo.all(name)).filter((r) => belongs(r) && !ids.has(r.id))]
  }
  // Ablage-Vermerke sind Tatsachen („liegt schon in Drive“): zusammenführen,
  // sonst böte die App nach dem Einspielen längst Abgelegtes erneut an.
  /** @type {any[]} */
  const incomingSettings = payload.stores.settings ?? []
  const filing = mergeFiling(await repo.get('settings', FILING_ID), incomingSettings.find((r) => r?.id === FILING_ID))
  await repo.replaceAll({
    ...payload.stores,
    ...(payload.stores.settings ? { settings: [...incomingSettings.filter((r) => r?.id !== FILING_ID), filing] } : {}),
    invoices: [...incoming, ...kept],
    quotes: [...incomingQuotes, ...keptQuotes],
    pdfs: await keep('pdfs', (p) => keptIds.has(p.invoiceId) || keptQuotePdfs.has(p.id)),
    payments: await keep('payments', (p) => keptIds.has(p.invoiceId)),
    // Ältere Sicherungen kennen keine Erinnerungen: dann die vorhandenen behalten.
    reminders: payload.stores.reminders === undefined ? await repo.all('reminders') : await keep('reminders', (r) => keptIds.has(r.invoiceId)),
    snapshots,
  })
  return { keptIssued: kept.map((i) => String(i.number)) }
}

/**
 * Liest eine Sicherungsdatei. Verschlüsselte Sicherungen brauchen das
 * Passwort; Sicherungen der ersten Fassung (`rechnung.v1`) werden erkannt und
 * über die Übernahme eingespielt (`kind: 'legacy'`).
 * @param {string} text
 * @param {string | null} password
 * @returns {Promise<{ kind: 'payload', payload: Payload } | { kind: 'legacy', raw: unknown }>}
 */
export async function readBackupFile(text, password) {
  let raw
  try {
    raw = JSON.parse(text)
  } catch {
    throw new Error(NOT_A_BACKUP)
  }
  if (!isRecord(raw)) throw new Error(NOT_A_BACKUP)
  if (raw['format'] === 'rechnung-sicherung') {
    if (password === null || password === '') throw new Error('Für diese Sicherung wird das Passwort gebraucht.')
    const payload = await decryptJson(/** @type {import('./crypto.js').Envelope} */ (raw), password)
    if (!isRecord(payload) || payload['format'] !== 'rechnung-daten') throw new Error(NOT_A_BACKUP)
    return { kind: 'payload', payload: /** @type {Payload} */ (payload) }
  }
  if (raw['format'] === 'rechnung-daten') {
    throw new Error('Unverschlüsselte Sicherungen werden aus Datenschutzgründen nicht eingespielt.')
  }
  if (raw['version'] === 1 && isRecord(raw['sender'])) return { kind: 'legacy', raw }
  throw new Error(NOT_A_BACKUP)
}

/**
 * Endung `.rsich.txt`: Chrome unter Android teilt nur bekannte Dateitypen
 * (Text ja, `.rsich` nein) – sonst landete die Sicherung im Download-Ordner
 * statt direkt in Drive. Der Inhalt bleibt verschlüsselt.
 * @param {string} todayISO
 * @returns {string}
 */
export function backupFileName(todayISO) {
  return `rechnung-sicherung-${todayISO}.rsich.txt`
}

/** Wählbare Abstände der Sicherungs-Erinnerung (Tage); Vorgabe 7. */
export const BACKUP_INTERVALS = /** @type {const} */ ([7, 14, 30])

/**
 * Wie dringend ist eine neue Sicherung? Fällig nach `everyDays`, überfällig
 * nach dem Doppelten.
 * @param {string | null} lastBackupISO Zeitpunkt oder Datum der letzten Sicherung
 * @param {string} todayISO
 * @param {number} [everyDays] Abstand aus den Einstellungen
 * @returns {'ok' | 'due' | 'overdue'}
 */
export function reminderState(lastBackupISO, todayISO, everyDays = 7) {
  if (!lastBackupISO) return 'overdue'
  const every = BACKUP_INTERVALS.includes(/** @type {any} */ (everyDays)) ? everyDays : 7
  const days = Math.round((Date.parse(todayISO.slice(0, 10)) - Date.parse(localDate(lastBackupISO))) / 86_400_000)
  if (days >= every * 2) return 'overdue'
  if (days >= every) return 'due'
  return 'ok'
}

/**
 * Legt einen Zwischenstand an (ohne PDFs, ohne Protokolleintrag) und behält
 * die neuesten 30.
 * @param {Repo} repo
 * @param {string} reason
 * @param {Date} [now]
 */
export async function takeSnapshot(repo, reason, now = new Date()) {
  /** @type {Record<string, any[]>} */
  const stores = {}
  for (const name of SNAPSHOT_STORES) stores[name] = await repo.all(name)
  const takenAt = now.toISOString()
  await repo.apply([{ store: 'snapshots', op: 'put', record: { id: `snap-${takenAt}-${Math.random().toString(36).slice(2, 6)}`, takenAt, reason, stores } }], { log: false })
  const all = (await repo.all('snapshots')).sort((a, b) => String(b.takenAt).localeCompare(String(a.takenAt)))
  const surplus = all.slice(KEEP_SNAPSHOTS)
  if (surplus.length > 0) await repo.apply(surplus.map((s) => /** @type {Change} */ ({ store: 'snapshots', op: 'delete', id: s.id })), { log: false })
}

/**
 * Holt einen Zwischenstand zurück. Erstellte Rechnungen sind unveränderbar und
 * bleiben deshalb erhalten, auch wenn sie nach dem Zwischenstand entstanden
 * sind; alles andere wird auf den Stand von damals gesetzt (protokolliert).
 * @param {Repo} repo
 * @param {string} snapshotId
 * @returns {Promise<{ keptIssued: string[] }>}
 */
export async function restoreSnapshot(repo, snapshotId) {
  const snapshot = await repo.get('snapshots', snapshotId)
  if (!snapshot) throw new Error('Diesen Zwischenstand gibt es nicht mehr.')
  await takeSnapshot(repo, 'vor dem Zurückholen')
  /** @type {Change[]} */
  const changes = []
  /** @type {string[]} */
  const keptIssued = []
  for (const name of SNAPSHOT_STORES) {
    // Bereiche, die es beim Zwischenstand noch nicht gab, bleiben, wie sie sind.
    if (snapshot.stores[name] === undefined) continue
    /** @type {any[]} */
    const before = snapshot.stores[name]
    const current = await repo.all(name)
    const currentById = new Map(current.map((r) => [r.id, r]))
    const beforeIds = new Set(before.map((r) => r.id))
    for (const record of current) {
      // Ablage-Vermerke nie zurückdrehen (siehe filing.js).
      if (name === 'settings' && record.id === FILING_ID) continue
      if (beforeIds.has(record.id)) continue
      if (name === 'invoices' && record.status === 'issued') keptIssued.push(record.number)
      // Verschickte Angebote hat der Kunde: nie löschen oder zurückdrehen.
      else if (name === 'quotes' && record.status !== 'draft') continue
      else changes.push({ store: name, op: 'delete', id: record.id })
    }
    for (const record of before) {
      if (name === 'settings' && record.id === FILING_ID) continue
      const now = currentById.get(record.id)
      if (name === 'invoices' && now?.status === 'issued') continue
      if (name === 'quotes' && now && now.status !== 'draft') continue
      if (now && JSON.stringify(now) === JSON.stringify(record)) continue
      changes.push({ store: name, op: 'put', record })
    }
  }
  if (changes.length > 0) await repo.apply(changes)
  return { keptIssued }
}

/**
 * Ist ein neuer stündlicher Zwischenstand fällig? Nur wenn sich seit dem
 * letzten etwas geändert hat und mindestens 60 Minuten vergangen sind.
 * @param {string | null} lastSnapshotAt
 * @param {string | null} lastChangeAt
 * @param {Date} now
 */
export function shouldSnapshot(lastSnapshotAt, lastChangeAt, now) {
  if (!lastChangeAt) return false
  if (!lastSnapshotAt) return true
  if (lastChangeAt <= lastSnapshotAt) return false
  return now.getTime() - Date.parse(lastSnapshotAt) >= 60 * 60 * 1000
}
