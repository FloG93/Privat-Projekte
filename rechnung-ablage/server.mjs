/**
 * Rechnung-Ablage: nimmt die verschlüsselten Sicherungen der App „Rechnung“
 * entgegen und legt sie in einem Ordner ab. Läuft beim Nutzer selbst (NAS,
 * eigener Server). Keine Abhängigkeiten außer Node.
 *
 * Der Server kann nichts lesen: Die App verschlüsselt alles mit einem
 * Schlüssel, der das Handy nie verlässt. Hier kommen nur Bytes an.
 *
 * Aufbau des Ordners (`DATEN`, im Container /data):
 *   zugang.txt                      Zugangsschlüssel (falls nicht vorgegeben)
 *   <tresor>/pdf/<name>.bin         je Rechnung ein PDF, wird nur einmal geschrieben
 *   <tresor>/stand/<zeit>_<id>.bin  Stände (alles außer PDFs), ältere werden ausgedünnt
 * Ein „Tresor“ gehört zu einem Wiederherstellungscode; mehrere Betriebe können
 * sich so einen Server teilen, ohne die Daten der anderen lesen zu können.
 *
 * Löschen gibt es über das Netz absichtlich nicht: Wer ein Handy findet, soll
 * die Sicherungen nicht vernichten können.
 */

import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { chmod, mkdir, open, readFile, readdir, rename, stat, unlink, writeFile } from 'node:fs/promises'
import { createReadStream } from 'node:fs'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

export const VERSION = 1
/** Jede Datei der App beginnt damit – so landet hier nichts anderes. */
const MAGIC = Buffer.from('RSA1')
const ROUTE = /\/v1\/([0-9a-f]{32})\/(status|pdf|stand)(?:\/([0-9a-z-]{8,64}))?$/
const CODE_CHARS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'

/** Fehler mit HTTP-Status und kurzer Kennung für die App. */
class HttpError extends Error {
  constructor(status, code, extra = {}) {
    super(code)
    this.status = status
    this.code = code
    this.extra = extra
  }
}

const normalizeKey = (key) => String(key).replace(/[\s-]/g, '').toUpperCase()
/** Die App schickt den Schlüssel URL-kodiert (Umlaute sind im Kopf nicht erlaubt). */
const decode = (text) => { try { return decodeURIComponent(text) } catch { return '' } }
const sha256 = (data) => createHash('sha256').update(data).digest()

/** Neuer Zugangsschlüssel, 24 Zeichen (120 Bit) in Vierergruppen. */
export function newKey() {
  const chars = [...randomBytes(24)].map((b) => CODE_CHARS[b % 32]).join('')
  return chars.replace(/(.{4})(?=.)/g, '$1-')
}

/**
 * Welche Stände bleiben? Die neuesten 20, dazu der letzte jedes Tages (30 Tage)
 * und der letzte jedes Monats (12 Monate). Auch viele Sicherungen an einem Tag
 * verdrängen deshalb die der Vortage nicht.
 * @param {string[]} names `<zeit>_<id>.bin`, Zeit als JJJJMMTTHHMMSSmmm
 * @param {Date} now
 * @returns {Set<string>}
 */
export function keepStates(names, now) {
  const sorted = [...names].sort().reverse()
  const keep = new Set(sorted.slice(0, 20))
  const day = (offset) => new Date(now.getTime() - offset * 86_400_000).toISOString().slice(0, 10).replace(/-/g, '')
  const oldestDay = day(30)
  const oldestMonth = day(366).slice(0, 6)
  const seen = new Set()
  for (const name of sorted) {
    const d = name.slice(0, 8)
    const m = name.slice(0, 6)
    if (d >= oldestDay && !seen.has(d)) { seen.add(d); keep.add(name) }
    if (m >= oldestMonth && !seen.has(m)) { seen.add(m); keep.add(name) }
  }
  return keep
}

const stamp = (date) => date.toISOString().replace(/\D/g, '')
const stampToIso = (s) => `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}T${s.slice(8, 10)}:${s.slice(10, 12)}:${s.slice(12, 14)}.${s.slice(14, 17)}Z`
const describe = (name, size) => ({ id: name.slice(18, -4), at: stampToIso(name), ...(size === undefined ? {} : { size }) })

async function list(dir) {
  try {
    return (await readdir(dir)).filter((n) => n.endsWith('.bin'))
  } catch (error) {
    if (error.code === 'ENOENT') return []
    throw error
  }
}

/** Liest den Zugangsschlüssel oder legt beim ersten Start einen an. */
export async function loadKey(dataDir, given = '') {
  if (given.trim() !== '') {
    if (normalizeKey(given).length < 16) throw new Error('ZUGANGSSCHLUESSEL ist zu kurz: mindestens 16 Zeichen.')
    return given.trim()
  }
  await mkdir(dataDir, { recursive: true })
  const file = join(dataDir, 'zugang.txt')
  try {
    const key = (await readFile(file, 'utf8')).trim()
    if (normalizeKey(key).length >= 16) return key
    throw new Error('In zugang.txt steht kein brauchbarer Schlüssel (mindestens 16 Zeichen). Datei löschen, dann entsteht ein neuer.')
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
  const key = newKey()
  await writeFile(file, `${key}\n`, { mode: 0o600 })
  await chmod(file, 0o600).catch(() => {})
  return key
}

/**
 * @param {{ dataDir: string, key: string, origins: string[], maxBytes?: number, now?: () => Date, authDelayMs?: number }} opts
 */
export function createApp({ dataDir, key, origins, maxBytes = 50 * 1_048_576, now = () => new Date(), authDelayMs = 500 }) {
  const keyHash = sha256(normalizeKey(key))
  /** Schreiben je Tresor nacheinander, damit die Prüfung auf den letzten Stand gilt. @type {Map<string, Promise<unknown>>} */
  const queues = new Map()
  const inOrder = (vault, run) => {
    const next = (queues.get(vault) ?? Promise.resolve()).catch(() => {}).then(run)
    queues.set(vault, next)
    void next.catch(() => {}).finally(() => { if (queues.get(vault) === next) queues.delete(vault) })
    return next
  }

  /** Nimmt den Inhalt entgegen und schreibt ihn in eine Zwischendatei. */
  async function receive(req, dir) {
    if (Number(req.headers['content-length'] ?? 0) > maxBytes) throw new HttpError(413, 'zu-gross')
    await mkdir(dir, { recursive: true })
    const tmp = join(dir, `.${randomBytes(8).toString('hex')}.tmp`)
    const file = await open(tmp, 'wx', 0o600)
    const hash = createHash('sha256')
    let size = 0
    let head = Buffer.alloc(0)
    try {
      for await (const chunk of req) {
        size += chunk.length
        if (size > maxBytes) throw new HttpError(413, 'zu-gross')
        if (head.length < MAGIC.length) head = Buffer.concat([head, chunk]).subarray(0, MAGIC.length)
        hash.update(chunk)
        await file.write(chunk)
      }
      if (!head.equals(MAGIC)) throw new HttpError(400, 'kein-inhalt-der-app')
      await file.sync()
      await file.close()
    } catch (error) {
      await file.close().catch(() => {})
      await unlink(tmp).catch(() => {})
      throw error
    }
    return { tmp, size, sha256: hash.digest('hex') }
  }

  async function send(res, path) {
    let info
    try {
      info = await stat(path)
    } catch {
      throw new HttpError(404, 'gibt-es-nicht')
    }
    res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': info.size })
    await new Promise((resolve, reject) => {
      createReadStream(path).on('error', reject).pipe(res).on('finish', resolve).on('close', resolve)
    })
  }

  async function handle(req, res, url) {
    const match = ROUTE.exec(url.pathname)
    if (!match) throw new HttpError(404, 'gibt-es-nicht')
    const [, vault, kind, name] = match
    const given = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1] ?? ''
    if (!timingSafeEqual(sha256(normalizeKey(decode(given))), keyHash)) {
      await new Promise((r) => setTimeout(r, authDelayMs))
      throw new HttpError(401, 'schluessel-falsch')
    }
    const pdfDir = join(dataDir, vault, 'pdf')
    const stateDir = join(dataDir, vault, 'stand')
    const json = (body, status = 200) => {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
      res.end(JSON.stringify(body))
    }

    if (kind === 'status' && !name && req.method === 'GET') {
      const states = (await list(stateDir)).sort()
      const latest = states.at(-1)
      return json({ app: 'rechnung-ablage', version: VERSION, latest: latest ? describe(latest) : null, states: states.length, pdfs: (await list(pdfDir)).map((n) => n.slice(0, -4)) })
    }
    if (kind === 'stand' && !name && req.method === 'GET') {
      const states = (await list(stateDir)).sort().reverse()
      return json({ states: await Promise.all(states.map(async (n) => describe(n, (await stat(join(stateDir, n))).size))) })
    }
    if (kind === 'stand' && name && req.method === 'GET') {
      const file = (await list(stateDir)).find((n) => n.slice(18, -4) === name)
      if (!file) throw new HttpError(404, 'gibt-es-nicht')
      return send(res, join(stateDir, file))
    }
    if (kind === 'pdf' && name && req.method === 'GET') return send(res, join(pdfDir, `${name}.bin`))
    if (kind === 'pdf' && name && req.method === 'PUT') {
      const got = await receive(req, pdfDir)
      return inOrder(vault, async () => {
        // Ein PDF ist unveränderlich: Das erste bleibt.
        if ((await list(pdfDir)).includes(`${name}.bin`)) {
          await unlink(got.tmp)
          return json({ exists: true })
        }
        await rename(got.tmp, join(pdfDir, `${name}.bin`))
        json({ sha256: got.sha256, size: got.size }, 201)
      })
    }
    if (kind === 'stand' && name && req.method === 'PUT') {
      const got = await receive(req, stateDir)
      return inOrder(vault, async () => {
        const states = (await list(stateDir)).sort()
        const latest = states.at(-1)
        const base = String(req.headers['x-basis'] ?? '')
        const latestId = latest ? describe(latest).id : ''
        // Sichert ein zweites Gerät in denselben Tresor, soll keines das andere still überholen.
        if (base !== latestId) {
          await unlink(got.tmp)
          throw new HttpError(409, 'neuerer-stand', { latest: latest ? describe(latest) : null })
        }
        if (states.some((n) => describe(n).id === name)) {
          await unlink(got.tmp)
          throw new HttpError(409, 'neuerer-stand', { latest: describe(latest) })
        }
        // Nie vor dem letzten Stand einsortieren, auch wenn die Uhr des NAS verstellt wurde.
        let time = stamp(now())
        if (latest && time <= latest.slice(0, 17)) time = stamp(new Date(Date.parse(stampToIso(latest)) + 1))
        const file = `${time}_${name}.bin`
        await rename(got.tmp, join(stateDir, file))
        const all = [...states, file]
        const keep = keepStates(all, new Date(stampToIso(time)))
        for (const old of all) if (!keep.has(old)) await unlink(join(stateDir, old)).catch(() => {})
        json({ ...describe(file, got.size), sha256: got.sha256 }, 201)
      })
    }
    throw new HttpError(405, 'geht-hier-nicht')
  }

  return createServer(async (req, res) => {
    const origin = req.headers.origin
    if (origin && origins.includes(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin)
      res.setHeader('Vary', 'Origin')
    }
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    try {
      const url = new URL(req.url ?? '/', 'http://ablage')
      if (req.method === 'OPTIONS') {
        res.setHeader('Access-Control-Allow-Methods', 'GET, PUT')
        res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, X-Basis')
        res.setHeader('Access-Control-Max-Age', '86400')
        if (req.headers['access-control-request-private-network'] === 'true') res.setHeader('Access-Control-Allow-Private-Network', 'true')
        res.writeHead(204)
        res.end()
        return
      }
      if (req.method === 'GET' && url.pathname === '/') {
        res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' })
        res.end('Rechnung-Ablage läuft. Diese Adresse in der App unter Einstellungen → NAS-Ablage eintragen.\n')
        return
      }
      await handle(req, res, url)
    } catch (error) {
      if (res.headersSent) { res.destroy(); return }
      const full = error?.code === 'ENOSPC' || error?.code === 'EDQUOT'
      const status = error instanceof HttpError ? error.status : full ? 507 : 500
      if (!(error instanceof HttpError)) console.error(new Date().toISOString(), req.method, error)
      // Rest eines abgewiesenen Uploads nicht mehr annehmen.
      if (!req.complete) res.setHeader('Connection', 'close')
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
      res.end(JSON.stringify({ error: error instanceof HttpError ? error.code : full ? 'speicher-voll' : 'interner-fehler', ...(error instanceof HttpError ? error.extra : {}) }))
    }
  })
}

async function main() {
  const dataDir = process.env.DATEN ?? '/data'
  const port = Number(process.env.PORT ?? 8787)
  const origins = (process.env.ERLAUBTE_HERKUNFT ?? 'https://flog93.github.io').split(',').map((o) => o.trim().replace(/\/$/, '')).filter(Boolean)
  const given = process.env.ZUGANGSSCHLUESSEL ?? ''
  const key = await loadKey(dataDir, given)
  // Gleich beim Start merken, wenn der Ordner nicht beschreibbar ist – nicht erst bei der ersten Sicherung.
  const probe = join(dataDir, '.schreibtest')
  await writeFile(probe, 'ok')
  await unlink(probe)
  const server = createApp({ dataDir, key, origins, maxBytes: Number(process.env.MAX_MB ?? 50) * 1_048_576 })
  server.listen(port, () => {
    console.log(`Rechnung-Ablage läuft auf Port ${port}.`)
    console.log(given ? 'Zugangsschlüssel: wie in ZUGANGSSCHLUESSEL eingetragen.' : `Zugangsschlüssel für die App: ${key}`)
    console.log(`Erlaubte Herkunft: ${origins.join(', ')}`)
  })
  for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => { server.close(() => process.exit(0)); server.closeIdleConnections() })
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(`Start gescheitert: ${error.message}`)
    if (error.code === 'EACCES' || error.code === 'EROFS' || error.code === 'EPERM') console.error('Der Ordner ist nicht beschreibbar. Bitte in der compose.yaml prüfen, welcher Ordner als /data eingebunden ist.')
    process.exit(1)
  })
}
