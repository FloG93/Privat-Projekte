/**
 * NAS-Ablage: sichert von selbst auf einen eigenen Server (Container
 * `rechnung-ablage/`). Kein DOM – die Oberfläche steht in `ui/nas-ui.js`.
 *
 * - Alles wird hier verschlüsselt (AES-256-GCM). Der Schlüssel entsteht aus dem
 *   Wiederherstellungscode; der Server bekommt ihn nie und kann nichts lesen.
 * - PDFs sind unveränderlich und gehen einzeln und nur einmal über die Leitung.
 *   Alles andere („Stand“) ist klein und geht nach jeder Änderung ganz mit.
 * - Der Server nimmt einen Stand nur an, wenn er auf dem letzten aufbaut. So
 *   überholen sich zwei Geräte mit demselben Code nicht unbemerkt.
 *
 * Adresse, Zugangsschlüssel und Code liegen in `localStorage`, nicht in der
 * Datenbank: Sie dürfen nie in einer Sicherung oder im Protokoll landen.
 */

import { SNAPSHOT_STORES } from './backup.js'
import { sha256Hex } from './crypto.js'

/** @typedef {import('./repo.js').Repo} Repo */
/** @typedef {import('./backup.js').Payload} Payload */
/** @typedef {'offline' | 'auth' | 'wrong-server' | 'conflict' | 'shrunk' | 'full' | 'code' | 'other'} NasErrorKind */
/** @typedef {{ id: string, at: string, size?: number }} StateInfo */
/**
 * @typedef {object} NasConfig
 * @property {string} url
 * @property {string} key Zugangsschlüssel des Servers
 * @property {string} code Wiederherstellungscode (normalisiert)
 * @property {string} [basis] letzter Stand auf dem Server, den dieses Gerät kennt
 * @property {string} [pending] gerade gesendeter Stand, falls die Antwort verloren geht
 * @property {string} [hash] Prüfwert des zuletzt gesicherten Inhalts
 * @property {number} [issued] so viele erstellte Rechnungen waren darin
 * @property {string} [lastAt] zuletzt erfolgreich gesichert oder geprüft
 * @property {{ kind: NasErrorKind, text: string, at: string } | null} [error]
 */
/** @typedef {{ format: 'rechnung-stand', version: 1, exportedAt: string, stores: Payload['stores'], pdfIds: string[] }} NasState */
/** @typedef {{ aes: CryptoKey, vault: string }} NasKeys */

export const NAS_KEY = 'rechnung.nas'
const MAGIC = [0x52, 0x53, 0x41, 0x31] // „RSA1“
/** Ohne I, O, 0 und 1 – die verwechselt man beim Abschreiben. */
const CODE_CHARS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'
const CODE_LENGTH = 32
/** Ohne Änderung reicht eine Prüfung am Tag. */
const RECHECK_MS = 20 * 60 * 60 * 1000

export class NasError extends Error {
  /** @param {NasErrorKind} kind @param {string} text */
  constructor(kind, text) {
    super(text)
    this.name = 'NasError'
    this.kind = kind
  }
}

// --- Wiederherstellungscode -------------------------------------------------

/** @param {string} body erste 30 Zeichen @returns {Promise<string>} zwei Prüfzeichen gegen Tippfehler */
async function checkChars(body) {
  const hex = await sha256Hex(new TextEncoder().encode(`rechnung-code:${body}`))
  return (CODE_CHARS[parseInt(hex.slice(0, 2), 16) % 32] ?? '') + (CODE_CHARS[parseInt(hex.slice(2, 4), 16) % 32] ?? '')
}

/** Neuer Code: 150 Bit Zufall und zwei Prüfzeichen. @returns {Promise<string>} */
export async function newCode() {
  const body = [...crypto.getRandomValues(new Uint8Array(CODE_LENGTH - 2))].map((b) => CODE_CHARS[b % 32]).join('')
  return body + (await checkChars(body))
}

/** Vierergruppen zum Abschreiben. @param {string} code */
export const formatCode = (code) => code.replace(/(.{4})(?=.)/g, '$1-')

/**
 * Liest einen abgetippten Code.
 * @param {string} text
 * @returns {Promise<string>} normalisiert; wirft mit verständlicher Meldung
 */
export async function parseCode(text) {
  const code = text.toUpperCase().replace(/[^0-9A-Z]/g, '')
  const odd = [...code].find((c) => !CODE_CHARS.includes(c))
  if (odd) throw new NasError('code', `Das Zeichen „${odd}“ kommt im Code nicht vor. (I, O, 0 und 1 gibt es dort nicht.)`)
  if (code.length !== CODE_LENGTH) throw new NasError('code', `Der Code hat ${CODE_LENGTH} Zeichen, eingegeben sind ${code.length}.`)
  if (code.slice(-2) !== (await checkChars(code.slice(0, -2)))) throw new NasError('code', 'Der Code stimmt nicht – bitte auf Tippfehler prüfen.')
  return code
}

/**
 * Schlüssel und Tresor-Kennung aus dem Code. Der Code ist reiner Zufall,
 * deshalb genügt HKDF – ein Passwort bräuchte viele Runden (siehe crypto.js).
 * @param {string} code
 * @returns {Promise<NasKeys>}
 */
export async function deriveNasKeys(code) {
  const enc = new TextEncoder()
  const material = await crypto.subtle.importKey('raw', enc.encode(code), 'HKDF', false, ['deriveKey', 'deriveBits'])
  /** @param {string} info */
  const params = (info) => ({ name: 'HKDF', hash: 'SHA-256', salt: enc.encode('rechnung-ablage-v1'), info: enc.encode(info) })
  const aes = await crypto.subtle.deriveKey(params('inhalt'), material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
  const bits = new Uint8Array(await crypto.subtle.deriveBits(params('tresor'), material, 128))
  return { aes, vault: [...bits].map((b) => b.toString(16).padStart(2, '0')).join('') }
}

// --- Verpacken --------------------------------------------------------------

/** @param {Uint8Array} bytes @param {CompressionStream | DecompressionStream} through @returns {Promise<Uint8Array<ArrayBuffer>>} */
async function pipe(bytes, through) {
  const stream = new Blob([/** @type {Uint8Array<ArrayBuffer>} */ (bytes)]).stream().pipeThrough(/** @type {any} */ (through))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

/**
 * Kennung, Kompression (0/1), IV, verschlüsselter Inhalt. `label` geht in die
 * Prüfung ein: Der Server kann keine Datei als eine andere ausgeben.
 * @param {CryptoKey} aes @param {string} label @param {unknown} value
 * @returns {Promise<Uint8Array<ArrayBuffer>>}
 */
export async function seal(aes, label, value) {
  let plain = new TextEncoder().encode(JSON.stringify(value))
  const zip = typeof CompressionStream === 'function'
  if (zip) plain = await pipe(plain, new CompressionStream('gzip'))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(label) }, aes, plain))
  const out = new Uint8Array(MAGIC.length + 1 + iv.length + cipher.length)
  out.set([...MAGIC, zip ? 1 : 0])
  out.set(iv, 5)
  out.set(cipher, 17)
  return out
}

/** @param {CryptoKey} aes @param {string} label @param {Uint8Array<ArrayBuffer>} bytes @returns {Promise<any>} */
export async function unseal(aes, label, bytes) {
  if (bytes.length < 34 || MAGIC.some((b, i) => bytes[i] !== b)) throw new NasError('other', 'Auf dem Server liegt eine unbekannte Datei.')
  let plain
  try {
    plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(5, 17), additionalData: new TextEncoder().encode(label) }, aes, bytes.slice(17)))
  } catch {
    throw new NasError('other', 'Eine Datei auf dem Server ist beschädigt oder gehört zu einem anderen Code.')
  }
  if (bytes[4] === 1) plain = await pipe(plain, new DecompressionStream('gzip'))
  return JSON.parse(new TextDecoder().decode(plain))
}

// --- Stand ------------------------------------------------------------------

/** @param {Repo} repo @param {Date} now @returns {Promise<NasState>} */
export async function buildState(repo, now) {
  /** @type {Payload['stores']} */
  const stores = {}
  for (const name of SNAPSHOT_STORES) stores[name] = await repo.all(name)
  const issued = [...(stores.invoices ?? []).filter((i) => i.status === 'issued'), ...(stores.quotes ?? []).filter((q) => q.status !== 'draft')]
  const pdfIds = issued.filter((d) => d.pdfId).map((d) => String(d.pdfId)).sort()
  return { format: 'rechnung-stand', version: 1, exportedAt: now.toISOString(), stores, pdfIds }
}

/** Prüfwert ohne Geräteeinstellungen und Zeit – sonst löste jede Sicherung die nächste aus. @param {NasState} state */
export function stateHash(state) {
  const settings = (state.stores.settings ?? []).filter((r) => r.id !== 'app')
  return sha256Hex(new TextEncoder().encode(JSON.stringify([{ ...state.stores, settings }, state.pdfIds])))
}

/** Name eines PDFs auf dem Server: verrät nichts über die Rechnung. @param {string} vault @param {string} pdfId */
const pdfName = async (vault, pdfId) => (await sha256Hex(new TextEncoder().encode(`${vault}:${pdfId}`))).slice(0, 40)

/** @param {NasState} state */
const issuedCount = (state) => (state.stores.invoices ?? []).filter((i) => i.status === 'issued').length

// --- Server -----------------------------------------------------------------

/**
 * Prüft und vereinheitlicht die Adresse.
 * @param {string} text
 * @returns {string} ohne Schrägstrich am Ende; wirft mit verständlicher Meldung
 */
export function cleanUrl(text) {
  let t = text.trim()
  if (t === '') throw new NasError('other', 'Bitte die Adresse eintragen.')
  if (!/^[a-z]+:\/\//i.test(t)) t = `https://${t}`
  let url
  try {
    url = new URL(t)
  } catch {
    throw new NasError('other', 'Das ist keine gültige Adresse. Beispiel: https://meinname.synology.me:8443')
  }
  const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1'
  if (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) throw new NasError('other', 'Die Adresse muss mit https:// beginnen. Ohne gültiges Zertifikat lässt der Browser die Verbindung nicht zu.')
  return `${url.origin}${url.pathname}`.replace(/\/+$/, '')
}

/**
 * @param {{ url: string, key: string }} server
 * @param {string} vault
 * @param {typeof fetch} fetchImpl
 */
export function nasClient(server, vault, fetchImpl) {
  /** @param {string} path @param {{ method?: string, body?: Uint8Array<ArrayBuffer>, headers?: Record<string, string>, timeout?: number }} [o] */
  const call = async (path, { method = 'GET', body, headers = {}, timeout = 20_000 } = {}) => {
    let res
    try {
      res = await fetchImpl(`${server.url}/v1/${vault}/${path}`, {
        method,
        headers: { Authorization: `Bearer ${encodeURIComponent(server.key.trim())}`, ...headers },
        cache: 'no-store',
        credentials: 'omit',
        redirect: 'error',
        signal: AbortSignal.timeout(timeout),
        ...(body ? { body: new Blob([body]) } : {}),
      })
    } catch {
      throw new NasError('offline', 'Das NAS ist nicht erreichbar.')
    }
    if (res.ok) return res
    const info = await res.json().catch(() => ({}))
    if (res.status === 401 && info.error) throw new NasError('auth', 'Der Zugangsschlüssel stimmt nicht.')
    if (res.status === 409) throw Object.assign(new NasError('conflict', 'Auf dem NAS liegt ein neuerer Stand von einem anderen Gerät.'), { latest: info.latest })
    if (res.status === 507) throw new NasError('full', 'Der Speicher auf dem NAS ist voll.')
    if (res.status === 413) throw new NasError('other', 'Der Server nimmt so große Dateien nicht an (MAX_MB erhöhen, auch im Reverse Proxy prüfen).')
    if (info.error) throw new NasError('other', `Der Server meldet einen Fehler (${info.error}).`)
    if (res.status >= 502 && res.status <= 504) throw new NasError('offline', 'Das NAS antwortet, aber der Container läuft nicht.')
    throw new NasError('wrong-server', 'Unter dieser Adresse antwortet etwas anderes als die Rechnung-Ablage. Stimmt der Port?')
  }
  /** @param {string} path @param {Uint8Array<ArrayBuffer>} body @param {Record<string, string>} [headers] */
  const put = async (path, body, headers = {}) => {
    const info = await (await call(path, { method: 'PUT', body, headers: { 'Content-Type': 'application/octet-stream', ...headers }, timeout: 120_000 })).json()
    if (!info.exists && info.sha256 !== (await sha256Hex(body))) throw new NasError('other', 'Die Datei kam beschädigt an. Der nächste Versuch läuft von selbst.')
  }
  const get = async (/** @type {string} */ path) => new Uint8Array(await (await call(path, { timeout: 120_000 })).arrayBuffer())
  return {
    /** @returns {Promise<{ latest: StateInfo | null, states: number, pdfs: string[] }>} */
    async status() {
      const info = await (await call('status')).json().catch(() => null)
      if (info?.app !== 'rechnung-ablage') throw new NasError('wrong-server', 'Unter dieser Adresse antwortet etwas anderes als die Rechnung-Ablage. Stimmt der Port?')
      return info
    },
    /** @returns {Promise<StateInfo[]>} neueste zuerst */
    async states() { return (await (await call('stand')).json()).states },
    getState: (/** @type {string} */ id) => get(`stand/${id}`),
    putState: (/** @type {string} */ id, /** @type {Uint8Array<ArrayBuffer>} */ body, /** @type {string} */ basis) => put(`stand/${id}`, body, { 'X-Basis': basis }),
    getPdf: (/** @type {string} */ name) => get(`pdf/${name}`),
    putPdf: (/** @type {string} */ name, /** @type {Uint8Array<ArrayBuffer>} */ body) => put(`pdf/${name}`, body),
  }
}

// --- Ablauf -----------------------------------------------------------------

/**
 * @typedef {object} NasOptions
 * @property {Repo} repo
 * @property {Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>} storage
 * @property {string} [storageKey] eigener Eintrag im Testmodus
 * @property {typeof fetch} [fetch]
 * @property {<T>(run: () => Promise<T>) => Promise<T>} [lock] nur ein Tab sichert zur selben Zeit
 * @property {() => Date} [now]
 * @property {(at: string) => void | Promise<void>} [onSynced] ein Stand liegt sicher auf dem NAS
 */
/** @typedef {ReturnType<typeof createNasSync>} NasSync */

/** @param {NasOptions} opts */
export function createNasSync({ repo, storage, storageKey = NAS_KEY, fetch: fetchImpl = (...a) => fetch(...a), lock = (run) => run(), now = () => new Date(), onSynced }) {
  /** @type {Set<() => void>} */
  const listeners = new Set()
  let running = false
  let progress = ''
  const changed = () => { for (const l of listeners) l() }

  /** @returns {NasConfig | null} */
  const config = () => {
    try {
      const c = JSON.parse(storage.getItem(storageKey) ?? 'null')
      return c && typeof c.url === 'string' && typeof c.key === 'string' && typeof c.code === 'string' ? c : null
    } catch {
      return null
    }
  }
  /** @param {NasConfig} c */
  const write = (c) => storage.setItem(storageKey, JSON.stringify(c))
  /** Nur ändern, solange die Verbindung noch dieselbe ist (Trennen während des Sicherns). @param {NasConfig} base @param {Partial<NasConfig>} patch */
  const update = (base, patch) => {
    const current = config()
    if (current && current.url === base.url && current.code === base.code) write({ ...current, ...patch })
    changed()
  }
  /** @param {string} text */
  const step = (text) => { progress = text; changed() }

  /**
   * @param {{ manual?: boolean, force?: boolean }} o `force`: dieses Gerät gilt, auch bei neuerem Stand oder weniger Rechnungen
   * @returns {Promise<'saved' | 'unchanged' | 'off'>}
   */
  const run = async ({ manual = false, force = false }) => {
    const cfg = config()
    if (!cfg) return 'off'
    const state = await buildState(repo, now())
    const hash = await stateHash(state)
    if (!manual && !cfg.error && hash === cfg.hash && cfg.lastAt && now().getTime() - Date.parse(cfg.lastAt) < RECHECK_MS) return 'unchanged'

    const issued = issuedCount(state)
    if (!force && issued < (cfg.issued ?? 0)) {
      throw new NasError('shrunk', `Auf diesem Handy sind weniger Rechnungen (${issued}) als zuletzt gesichert (${cfg.issued}). Damit nichts verloren geht, wurde nicht gesichert.`)
    }
    const keys = await deriveNasKeys(cfg.code)
    const client = nasClient(cfg, keys.vault, fetchImpl)
    const status = await client.status()
    let basis = cfg.basis ?? ''
    const latest = status.latest?.id ?? ''
    // Der letzte Versuch kam an, nur die Antwort ging verloren.
    if (latest !== '' && latest === cfg.pending) basis = latest
    // Leerer Server (Ordner gelöscht, neu aufgesetzt): alles neu hochladen.
    if (latest !== '' && latest !== basis && !force) throw new NasError('conflict', 'Auf dem NAS liegt ein neuerer Stand von einem anderen Gerät.')

    const there = new Set(status.pdfs)
    /** @type {{ id: string, name: string }[]} */
    const missing = []
    for (const id of state.pdfIds) {
      const name = await pdfName(keys.vault, id)
      if (!there.has(name)) missing.push({ id, name })
    }
    for (const [i, { id, name }] of missing.entries()) {
      step(`PDF ${i + 1} von ${missing.length} …`)
      const pdf = await repo.get('pdfs', id)
      if (pdf) await client.putPdf(name, await seal(keys.aes, `pdf:${name}`, pdf))
    }
    const at = now().toISOString()
    const known = { issued, lastAt: at, error: null }
    if (hash === cfg.hash && latest !== '' && latest === basis) {
      update(cfg, { ...known, basis })
      return 'unchanged'
    }
    step('Daten …')
    const id = [...crypto.getRandomValues(new Uint8Array(12))].map((b) => b.toString(16).padStart(2, '0')).join('')
    update(cfg, { pending: id })
    await client.putState(id, await seal(keys.aes, 'stand', state), latest)
    update(cfg, { ...known, basis: id, pending: '', hash })
    return 'saved'
  }

  /** @type {Promise<unknown>} */
  let chain = Promise.resolve()
  const self = {
    config,
    /** @returns {{ running: boolean, progress: string }} */
    activity: () => ({ running, progress }),
    /** @param {() => void} listener @returns {() => void} abmelden */
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    /**
     * Sichert jetzt. Wirft nie; ein Fehler steht danach in `config().error`.
     * @param {{ manual?: boolean, force?: boolean }} [o]
     * @returns {Promise<'saved' | 'unchanged' | 'off' | 'failed'>}
     */
    sync(o = {}) {
      const next = chain.then(async () => {
        const cfg = config()
        if (!cfg) return /** @type {const} */ ('off')
        running = true
        step('')
        try {
          const result = await lock(() => run(o))
          const at = config()?.lastAt
          if (result !== 'off' && at) await onSynced?.(at)
          return result
        } catch (error) {
          const known = error instanceof NasError
          update(cfg, { error: { kind: known ? error.kind : 'other', text: known ? error.message : `Unerwarteter Fehler: ${error instanceof Error ? error.message : String(error)}`, at: now().toISOString() } })
          return /** @type {const} */ ('failed')
        } finally {
          running = false
          step('')
        }
      })
      chain = next.catch(() => {})
      return next
    },
    /**
     * Prüft Adresse und Schlüssel (und mit Code, ob dort schon etwas liegt).
     * @param {{ url: string, key: string, code?: string }} o
     */
    async test({ url, key, code }) {
      if (key.trim() === '') throw new NasError('auth', 'Bitte den Zugangsschlüssel eintragen.')
      const vault = code ? (await deriveNasKeys(code)).vault : '0'.repeat(32)
      return nasClient({ url: cleanUrl(url), key }, vault, fetchImpl).status()
    },
    /** @param {{ url: string, key: string, code: string }} o neue Verbindung, noch ohne Sicherung */
    connect({ url, key, code }) {
      write({ url: cleanUrl(url), key: key.trim(), code })
      changed()
    },
    /**
     * Adresse oder Zugangsschlüssel ändern; Code und Stand bleiben.
     * @param {{ url: string, key: string }} o
     */
    async change({ url, key }) {
      const cfg = config()
      if (!cfg) return
      await self.test({ url, key, code: cfg.code })
      write({ ...(config() ?? cfg), url: cleanUrl(url), key: key.trim(), error: null })
      changed()
    },
    /** Verbindung auf diesem Gerät vergessen. Auf dem Server bleibt alles. */
    disconnect() {
      storage.removeItem(storageKey)
      changed()
    },
    /** @returns {Promise<StateInfo[]>} */
    async states() {
      const cfg = config()
      if (!cfg) return []
      return nasClient(cfg, (await deriveNasKeys(cfg.code)).vault, fetchImpl).states()
    },
    /**
     * Holt einen Stand samt PDFs. Eingespielt wird er erst vom Aufrufer
     * (`restoreAll`); danach `adopt` aufrufen.
     * @param {string} id
     * @returns {Promise<{ payload: Payload, missing: number }>}
     */
    async fetchState(id) {
      const cfg = config()
      if (!cfg) throw new NasError('other', 'Es ist kein NAS verbunden.')
      const keys = await deriveNasKeys(cfg.code)
      const client = nasClient(cfg, keys.vault, fetchImpl)
      running = true
      try {
        step('Daten …')
        /** @type {NasState} */
        const state = await unseal(keys.aes, 'stand', await client.getState(id))
        if (state?.format !== 'rechnung-stand') throw new NasError('other', 'Diesen Stand kennt die App nicht. Bitte die App aktualisieren.')
        /** @type {any[]} */
        const pdfs = []
        let missing = 0
        for (const [i, pdfId] of state.pdfIds.entries()) {
          step(`PDF ${i + 1} von ${state.pdfIds.length} …`)
          // Schon auf dem Gerät: nicht noch einmal laden.
          const own = await repo.get('pdfs', pdfId)
          if (own) { pdfs.push(own); continue }
          const name = await pdfName(keys.vault, pdfId)
          try {
            pdfs.push(await unseal(keys.aes, `pdf:${name}`, await client.getPdf(name)))
          } catch (error) {
            // Ohne Verbindung abbrechen; eine einzelne kaputte Datei soll den Rest nicht aufhalten.
            if (error instanceof NasError && ['offline', 'auth', 'wrong-server'].includes(error.kind)) throw error
            missing += 1
          }
        }
        return { payload: { format: 'rechnung-daten', version: 1, exportedAt: state.exportedAt, stores: { ...state.stores, pdfs } }, missing }
      } finally {
        running = false
        step('')
      }
    },
    /** Nach dem Einspielen: Dieses Gerät baut jetzt auf dem neuesten Stand des Servers auf. @param {string} latestId */
    adopt(latestId) {
      const cfg = config()
      if (cfg) update(cfg, { basis: latestId, pending: '', hash: '', issued: 0, error: null })
    },
  }
  return self
}
