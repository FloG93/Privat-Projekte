/**
 * Datenablage mit Änderungsprotokoll.
 *
 * Alle Schreibvorgänge laufen über `apply(changes)`: atomar (alles oder
 * nichts), mit Zeitstempeln, Revisionszähler und Geräte-Kennung je Datensatz
 * und einem Protokolleintrag je Änderung (`log`, nur anhängen, lückenloses
 * `seq`). Das Protokoll ist die Grundlage für den späteren Abgleich mit einem
 * eigenen Server (Raspberry Pi): Er liest „alles ab seq X“.
 *
 * Erstellte Rechnungen (`status: 'issued'`) sind unveränderbar. Nur das
 * Löschen nach Ablauf der Aufbewahrungsfrist (`purge`) darf sie entfernen.
 *
 * Zwei Umsetzungen mit gleichem Verhalten: im Arbeitsspeicher (Tests, und als
 * Notlösung, wenn der Browser keine IndexedDB erlaubt) und in IndexedDB.
 */

export const DB_NAME = 'rechnung'
// 2: Speicher „reminders“ (Zahlungserinnerungen). Fehlende Speicher legt das Upgrade an, Daten bleiben.
export const DB_VERSION = 2
export const STORES = /** @type {const} */ (['settings', 'customers', 'catalog', 'invoices', 'payments', 'reminders', 'pdfs', 'log', 'snapshots'])

/** @typedef {typeof STORES[number]} StoreName */
/** @typedef {{ id: string } & Record<string, any>} StoredRecord */
/** @typedef {{ store: StoreName, op: 'put' | 'delete', record?: Record<string, any>, id?: string }} Change */
/** @typedef {{ seq: number, at: string, deviceId: string, store: string, id: string, op: 'put' | 'delete', rev: number, data: StoredRecord | null }} LogEntry */
/** @typedef {{ log?: boolean, purge?: boolean }} ApplyOptions */

/**
 * @typedef {object} Repo
 * @property {(store: StoreName, id: string) => Promise<any>} get
 * @property {(store: StoreName) => Promise<any[]>} all
 * @property {(changes: Change[], opts?: ApplyOptions) => Promise<void>} apply
 * @property {(seq: number) => Promise<LogEntry[]>} logSince
 * @property {(stores: Partial<Record<StoreName, any[]>>) => Promise<void>} replaceAll
 * @property {() => void} close
 */

/** Versuch, eine erstellte Rechnung zu ändern oder zu löschen. */
export class ImmutableError extends Error {
  /** @param {string} id */
  constructor(id) {
    super(`Die Rechnung ${id} ist erstellt und kann nicht mehr geändert werden.`)
    this.name = 'ImmutableError'
  }
}

/** Versuch, eine Rechnungsnummer ein zweites Mal zu vergeben (z. B. zwei Tabs gleichzeitig). */
export class NumberTakenError extends Error {
  /** @param {string} number */
  constructor(number) {
    super(`Die Rechnungsnummer ${number} ist schon vergeben – inzwischen wurde woanders eine Rechnung erstellt. Bitte noch einmal erstellen.`)
    this.name = 'NumberTakenError'
  }
}

/**
 * Schreibt die Änderung eine erstellte Rechnung mit Nummer?
 * @param {Change} change
 */
const createsInvoice = (change) =>
  change.store === 'invoices' && change.op === 'put' && change.record?.['status'] === 'issued' && typeof change.record?.['number'] === 'string' && change.record['number'] !== ''

/**
 * Vergebene Rechnungsnummern → id.
 * @param {Iterable<any>} invoices
 * @returns {Map<string, string>}
 */
function issuedNumbers(invoices) {
  const numbers = new Map()
  for (const invoice of invoices) {
    if (invoice?.status === 'issued' && typeof invoice.number === 'string' && invoice.number !== '') numbers.set(invoice.number, invoice.id)
  }
  return numbers
}

/**
 * Prüft die Änderungen und bereitet Schreibvorgänge und Protokoll vor. Wirft,
 * bevor irgendetwas geschrieben ist – so bleibt `apply` atomar.
 * @param {Change[]} changes
 * @param {(store: StoreName, id: string) => StoredRecord | undefined} existing
 * @param {{ seq: number, deviceId: string, at: string, opts: ApplyOptions, numbers?: Map<string, string> }} ctx
 *   `numbers`: vergebene Rechnungsnummern → id; nötig, sobald eine Änderung eine Rechnung erstellt
 * @returns {{ writes: { store: StoreName, op: 'put' | 'delete', id: string, record: StoredRecord | null }[], log: LogEntry[], seq: number }}
 */
function prepare(changes, existing, ctx) {
  let seq = ctx.seq
  /** @type {Map<string, StoredRecord | null>} Stand innerhalb dieses Aufrufs */
  const staged = new Map()
  const writes = []
  /** @type {LogEntry[]} */
  const log = []
  for (const change of changes) {
    if (!STORES.includes(change.store) || change.store === 'log') throw new Error(`Unbekannter Speicher: ${change.store}`)
    const id = change.op === 'put' ? change.record?.['id'] : change.id
    if (typeof id !== 'string' || id === '') throw new Error(`Datensatz ohne id in ${change.store}`)
    const key = `${change.store}\u0000${id}`
    const before = staged.has(key) ? staged.get(key) ?? undefined : existing(change.store, id)
    if (change.store === 'invoices' && before?.['status'] === 'issued' && !ctx.opts.purge) throw new ImmutableError(id)
    if (createsInvoice(change)) {
      const number = String(change.record?.['number'])
      const owner = ctx.numbers?.get(number)
      if (owner !== undefined && owner !== id) throw new NumberTakenError(number)
      ctx.numbers?.set(number, id)
    }
    const rev = (typeof before?.['rev'] === 'number' ? before['rev'] : 0) + 1
    /** @type {StoredRecord | null} */
    let record = null
    if (change.op === 'put') {
      record = {
        ...change.record,
        id,
        createdAt: before?.['createdAt'] ?? change.record?.['createdAt'] ?? ctx.at,
        updatedAt: ctx.at,
        rev,
        deviceId: ctx.deviceId,
      }
    }
    staged.set(key, record)
    writes.push({ store: change.store, op: change.op, id, record })
    if (ctx.opts.log !== false) {
      seq += 1
      log.push({ seq, at: ctx.at, deviceId: ctx.deviceId, store: change.store, id, op: change.op, rev, data: record })
    }
  }
  return { writes, log, seq }
}

/**
 * Ablage im Arbeitsspeicher.
 * @param {{ deviceId: string, now?: () => Date }} opts
 * @returns {Repo}
 */
export function createMemoryRepo({ deviceId, now = () => new Date() }) {
  /** @type {Map<StoreName, Map<string, any>>} */
  const data = new Map(STORES.map((name) => [name, new Map()]))
  let seq = 0
  /** @param {StoreName} name */
  const store = (name) => {
    const map = data.get(name)
    if (!map) throw new Error(`Unbekannter Speicher: ${name}`)
    return map
  }
  return {
    async get(name, id) {
      return structuredClone(store(name).get(id))
    },
    async all(name) {
      return [...store(name).values()].map((r) => structuredClone(r))
    },
    async apply(changes, opts = {}) {
      const numbers = changes.some(createsInvoice) ? issuedNumbers(store('invoices').values()) : undefined
      const prepared = prepare(changes, (name, id) => store(name).get(id), { seq, deviceId, at: now().toISOString(), opts, ...(numbers ? { numbers } : {}) })
      for (const write of prepared.writes) {
        if (write.op === 'put') store(write.store).set(write.id, structuredClone(write.record))
        else store(write.store).delete(write.id)
      }
      for (const entry of prepared.log) store('log').set(String(entry.seq), structuredClone(entry))
      seq = prepared.seq
    },
    async logSince(since) {
      return [...store('log').values()].filter((e) => e.seq > since).sort((a, b) => a.seq - b.seq).map((e) => structuredClone(e))
    },
    async replaceAll(stores) {
      for (const name of STORES) store(name).clear()
      seq = 0
      for (const [name, records] of Object.entries(stores)) {
        for (const record of records ?? []) {
          const key = name === 'log' ? String(record.seq) : record.id
          store(/** @type {StoreName} */ (name)).set(key, structuredClone(record))
          if (name === 'log') seq = Math.max(seq, record.seq)
        }
      }
    },
    close() {},
  }
}

/**
 * @template T
 * @param {IDBRequest<T>} request
 * @returns {Promise<T>}
 */
function done(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

/**
 * @param {IDBTransaction} tx
 * @returns {Promise<void>}
 */
function finished(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error ?? new Error('Transaktion abgebrochen'))
  })
}

/**
 * Ablage in IndexedDB. Wirft, wenn der Browser keine IndexedDB erlaubt
 * (privates Fenster, gesperrte Website-Daten) – der Aufrufer weicht dann auf
 * `createMemoryRepo` aus und warnt.
 *
 * Neue Version der Datenbank (anderer Tab mit neuerer App): Dieser Tab gibt die
 * Datenbank frei und meldet `onOutdated` – sonst hinge das Update im anderen
 * Tab. Hält umgekehrt ein alter Tab das Update auf, meldet `onBlocked`; das
 * Öffnen geht weiter, sobald der alte Tab zu ist.
 * @param {{ deviceId: string, now?: () => Date, dbName?: string, onOutdated?: () => void, onBlocked?: () => void }} opts `dbName`: eigene Datenbank, z. B. für Vorschauen neben der echten App
 * @returns {Promise<Repo>}
 */
export async function openIndexedDbRepo({ deviceId, now = () => new Date(), dbName = DB_NAME, onOutdated, onBlocked }) {
  if (typeof indexedDB === 'undefined') throw new Error('IndexedDB ist nicht verfügbar.')
  const request = indexedDB.open(dbName, DB_VERSION)
  request.onblocked = () => onBlocked?.()
  request.onupgradeneeded = () => {
    const db = request.result
    for (const name of STORES) {
      if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: name === 'log' ? 'seq' : 'id' })
    }
  }
  /** @type {IDBDatabase} */
  const db = await done(request)
  db.onversionchange = () => {
    db.close()
    onOutdated?.()
  }

  return {
    async get(name, id) {
      return done(db.transaction(name).objectStore(name).get(id))
    },
    async all(name) {
      return done(db.transaction(name).objectStore(name).getAll())
    },
    apply(changes, opts = {}) {
      return new Promise((resolve, reject) => {
        const names = [...new Set(changes.map((c) => c.store).filter((n) => STORES.includes(n) && n !== 'log')), 'log']
        let tx
        try {
          tx = db.transaction(names, 'readwrite')
        } catch (error) {
          // Unbekannter Speicher: dieselbe Meldung wie die Speicher-Variante.
          try {
            prepare(changes, () => undefined, { seq: 0, deviceId, at: '', opts })
          } catch (validation) {
            reject(validation)
            return
          }
          reject(error)
          return
        }
        /** @type {Map<string, any>} */
        const existing = new Map()
        let lastSeq = 0
        // Nummern in derselben Transaktion lesen: Ein zweiter Tab wartet, bis
        // diese fertig ist, und sieht dann die schon vergebene Nummer.
        const checkNumbers = changes.some(createsInvoice) && names.includes('invoices')
        /** @type {Map<string, string> | undefined} */
        let numbers
        let pending = changes.length + 1 + (checkNumbers ? 1 : 0)
        let failed = false
        const fail = (/** @type {unknown} */ error) => {
          if (failed) return
          failed = true
          try {
            tx.abort()
          } catch {
            // schon beendet
          }
          reject(error)
        }
        const proceed = () => {
          if (failed || --pending > 0) return
          try {
            const prepared = prepare(changes, (name, id) => existing.get(`${name}\u0000${id}`), { seq: lastSeq, deviceId, at: now().toISOString(), opts, ...(numbers ? { numbers } : {}) })
            for (const write of prepared.writes) {
              const target = tx.objectStore(write.store)
              if (write.op === 'put') target.put(write.record)
              else target.delete(write.id)
            }
            for (const entry of prepared.log) tx.objectStore('log').put(entry)
          } catch (error) {
            fail(error)
          }
        }
        tx.oncomplete = () => {
          if (!failed) resolve()
        }
        tx.onerror = () => fail(tx.error)
        tx.onabort = () => fail(tx.error ?? new Error('Transaktion abgebrochen'))
        if (checkNumbers) {
          const all = tx.objectStore('invoices').getAll()
          all.onsuccess = () => {
            numbers = issuedNumbers(all.result)
            proceed()
          }
        }
        const cursor = tx.objectStore('log').openCursor(null, 'prev')
        cursor.onsuccess = () => {
          lastSeq = cursor.result ? Number(cursor.result.key) : 0
          proceed()
        }
        for (const change of changes) {
          const id = change.op === 'put' ? change.record?.['id'] : change.id
          if (!names.includes(change.store) || typeof id !== 'string' || id === '') {
            proceed()
            continue
          }
          const get = tx.objectStore(change.store).get(id)
          get.onsuccess = () => {
            existing.set(`${change.store}\u0000${id}`, get.result)
            proceed()
          }
        }
      })
    },
    async logSince(since) {
      const entries = await done(db.transaction('log').objectStore('log').getAll(IDBKeyRange.lowerBound(since, true)))
      return entries.sort((a, b) => a.seq - b.seq)
    },
    async replaceAll(stores) {
      const tx = db.transaction([...STORES], 'readwrite')
      for (const name of STORES) {
        const target = tx.objectStore(name)
        target.clear()
        for (const record of stores[name] ?? []) target.put(record)
      }
      await finished(tx)
    },
    close() {
      db.close()
    },
  }
}
