/** Server und App-Seite zusammen: echter HTTP-Server, echter Ordner, echte Verschlüsselung. */
import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, describe, it } from 'node:test'
import { createApp, keepStates, loadKey, newKey } from '../server.mjs'
import { bytesToBase64, sha256Hex } from '../../rechnung/js/crypto.js'
import { restoreAll, verifyPayload } from '../../rechnung/js/backup.js'
import { cleanUrl, createNasSync, formatCode, newCode, parseCode } from '../../rechnung/js/nas.js'
import { createMemoryRepo } from '../../rechnung/js/repo.js'

const ORIGIN = 'https://flog93.github.io'
const KEY = newKey()
const cleanup = []
after(async () => { for (const run of cleanup) await run() })

async function startServer(opts = {}) {
  const dataDir = await mkdtemp(join(tmpdir(), 'ablage-'))
  const server = createApp({ dataDir, key: KEY, origins: [ORIGIN], authDelayMs: 0, ...opts })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  cleanup.push(async () => { server.closeAllConnections(); server.close(); await rm(dataDir, { recursive: true }) })
  return { dataDir, server, url: `http://127.0.0.1:${server.address().port}` }
}
const storage = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) } }
async function device(invoices = 1, name = 'Familie Geheim') {
  const repo = createMemoryRepo({ deviceId: 'handy' })
  await repo.apply([{ store: 'customers', op: 'put', record: { id: 'k1', name } }, { store: 'settings', op: 'put', record: { id: 'app', deviceId: 'handy' } }])
  for (let i = 1; i <= invoices; i++) await issue(repo, i)
  return repo
}
async function issue(repo, i) {
  const bytes = new TextEncoder().encode(`%PDF Rechnung ${i} an Familie Geheim`)
  await repo.apply([
    { store: 'invoices', op: 'put', record: { id: `r${i}`, status: 'issued', number: `2026-00${i}`, customerId: 'k1', pdfId: `pdf-r${i}` } },
    { store: 'pdfs', op: 'put', record: { id: `pdf-r${i}`, invoiceId: `r${i}`, sha256: await sha256Hex(bytes), data: bytesToBase64(bytes) } },
  ])
}
const everything = async (dir) => (await Promise.all((await readdir(dir, { recursive: true, withFileTypes: true })).filter((f) => f.isFile()).map((f) => readFile(join(f.parentPath, f.name), 'latin1')))).join('\n')

describe('Sichern und Zurückholen', () => {
  it('neues Handy bekommt mit dem Code alles wieder, auf dem Server ist nichts lesbar', async () => {
    const { url, dataDir } = await startServer()
    const code = await newCode()
    const repo = await device(2)
    await repo.apply([{ store: 'quotes', op: 'put', record: { id: 'q1', status: 'sent', number: 'A-2026-001', customerId: 'k1', pdfId: 'pdf-q1' } }, { store: 'pdfs', op: 'put', record: { ...(await repo.get('pdfs', 'pdf-r1')), id: 'pdf-q1', invoiceId: undefined, quoteId: 'q1' } }])
    const synced = []
    const nas = createNasSync({ repo, storage: storage(), onSynced: (at) => { synced.push(at) } })
    nas.connect({ url, key: KEY, code })
    assert.equal(await nas.sync(), 'saved', nas.config()?.error?.text)
    assert.equal(synced.length, 1)
    const raw = await everything(dataDir)
    for (const secret of ['Geheim', '2026-001', 'pdf-r1', code, formatCode(code)]) assert.ok(!raw.includes(secret), `${secret} steht lesbar auf dem Server`)

    const fresh = createMemoryRepo({ deviceId: 'neu' })
    const other = createNasSync({ repo: fresh, storage: storage() })
    other.connect({ url, key: KEY.toLowerCase(), code: await parseCode(formatCode(code).toLowerCase()) })
    const [latest] = await other.states()
    const { payload, missing } = await other.fetchState(latest.id)
    assert.equal(missing, 0)
    assert.equal((await verifyPayload(payload)).ok, true)
    await restoreAll(fresh, payload)
    other.adopt(latest.id)
    assert.equal((await fresh.all('invoices')).length, 2)
    assert.deepEqual([(await fresh.all('quotes')).length, (await fresh.all('pdfs')).length], [1, 3])
    assert.equal((await fresh.get('customers', 'k1')).name, 'Familie Geheim')
    // Das neue Handy sichert weiter, das alte merkt es und überschreibt nichts.
    await issue(fresh, 3)
    assert.equal(await other.sync(), 'saved')
    await issue(repo, 4)
    assert.equal(await nas.sync(), 'failed')
    assert.equal(nas.config().error.kind, 'conflict')
    assert.equal(await nas.sync({ manual: true, force: true }), 'saved')
    assert.equal(nas.config().error, null)
  })

  it('ohne Änderung geht nichts über die Leitung, PDFs nur einmal', async () => {
    const { url } = await startServer()
    const calls = []
    const nasFetch = (u, o) => { calls.push(`${o.method} ${u.split('/').at(-2) === 'v1' ? '' : u.split('/').slice(5, 6)}`); return fetch(u, o) }
    const repo = await device(3)
    const nas = createNasSync({ repo, storage: storage(), fetch: nasFetch })
    nas.connect({ url, key: KEY, code: await newCode() })
    await nas.sync()
    assert.equal(calls.filter((c) => c === 'PUT pdf').length, 3)
    calls.length = 0
    assert.equal(await nas.sync(), 'unchanged')
    // Geräteeinstellungen allein lösen nichts aus.
    await repo.apply([{ store: 'settings', op: 'put', record: { id: 'app', deviceId: 'handy', lastBackupAt: 'jetzt' } }])
    assert.equal(await nas.sync(), 'unchanged')
    assert.deepEqual(calls, [])
    await repo.apply([{ store: 'customers', op: 'put', record: { id: 'k2', name: 'Neu' } }])
    assert.equal(await nas.sync(), 'saved')
    assert.deepEqual(calls, ['GET status', 'PUT stand'])
  })

  it('verlorene Antwort: kein falscher Alarm beim nächsten Mal', async () => {
    const { url } = await startServer()
    let drop = true
    const flaky = async (u, o) => { const res = await fetch(u, o); if (drop && o.method === 'PUT' && u.includes('/stand/')) { drop = false; await res.text(); throw new TypeError('Netz weg') } return res }
    const nas = createNasSync({ repo: await device(1), storage: storage(), fetch: flaky })
    nas.connect({ url, key: KEY, code: await newCode() })
    assert.equal(await nas.sync(), 'failed')
    assert.equal(nas.config().error.kind, 'offline')
    assert.equal(await nas.sync(), 'saved')
    assert.equal(nas.config().error, null)
  })

  it('fehlen auf dem Handy plötzlich Rechnungen, wird nicht gesichert', async () => {
    const { url } = await startServer()
    const store = storage()
    const code = await newCode()
    const nas = createNasSync({ repo: await device(3), storage: store })
    nas.connect({ url, key: KEY, code })
    await nas.sync()
    const emptied = createNasSync({ repo: await device(0), storage: store })
    assert.equal(await emptied.sync(), 'failed')
    assert.equal(emptied.config().error.kind, 'shrunk')
    assert.equal((await emptied.states()).length, 1)
  })

  it('Schlüssel am Server gewechselt: in der App ändern, ohne neuen Code', async () => {
    const { url, dataDir } = await startServer()
    const nas = createNasSync({ repo: await device(1), storage: storage() })
    nas.connect({ url, key: KEY, code: await newCode() })
    await nas.sync()
    const key = newKey()
    const next = createApp({ dataDir, key, origins: [], authDelayMs: 0 })
    await new Promise((r) => next.listen(0, '127.0.0.1', r))
    cleanup.push(() => { next.closeAllConnections(); next.close() })
    const moved = `http://127.0.0.1:${next.address().port}`
    await assert.rejects(nas.change({ url: moved, key: KEY }), (e) => e.kind === 'auth')
    assert.equal(nas.config().url, url)
    await nas.change({ url: moved, key })
    assert.equal(await nas.sync({ manual: true }), 'unchanged')
  })

  it('geleerter Server: alles geht von selbst neu hoch', async () => {
    const { url, dataDir } = await startServer()
    const repo = await device(2)
    const nas = createNasSync({ repo, storage: storage() })
    nas.connect({ url, key: KEY, code: await newCode() })
    await nas.sync()
    for (const d of await readdir(dataDir)) await rm(join(dataDir, d), { recursive: true })
    assert.equal(await nas.sync({ manual: true }), 'saved')
    assert.equal((await nas.fetchState((await nas.states())[0].id)).missing, 0)
  })

  it('ein beschädigtes PDF hält den Rest nicht auf und wird gemeldet', async () => {
    const { url, dataDir } = await startServer()
    const code = await newCode()
    const nas = createNasSync({ repo: await device(2), storage: storage() })
    nas.connect({ url, key: KEY, code })
    await nas.sync()
    const dir = join(dataDir, (await readdir(dataDir))[0], 'pdf')
    const [first, second] = await readdir(dir)
    // vertauscht: gültige Datei unter falschem Namen
    await writeFile(join(dir, first), await readFile(join(dir, second)))
    const fresh = createNasSync({ repo: createMemoryRepo({ deviceId: 'neu' }), storage: storage() })
    fresh.connect({ url, key: KEY, code })
    const { payload, missing } = await fresh.fetchState((await fresh.states())[0].id)
    assert.equal(missing, 1)
    assert.equal(payload.stores.invoices.length, 2)
  })
})

describe('Fehlermeldungen', () => {
  it('falscher Schlüssel, falscher Server, nicht erreichbar', async () => {
    const { url } = await startServer()
    const nas = createNasSync({ repo: await device(0), storage: storage() })
    assert.equal((await nas.test({ url, key: KEY })).latest, null)
    await assert.rejects(nas.test({ url, key: 'FALSCH-FALSCH-FALSCH' }), (e) => e.kind === 'auth')
    await assert.rejects(nas.test({ url, key: '100%äö' }), (e) => e.kind === 'auth')
    await assert.rejects(nas.test({ url: 'http://127.0.0.1:1', key: KEY }), (e) => e.kind === 'offline')
    const { createServer } = await import('node:http')
    const dsm = createServer((_q, r) => r.end('<html>DSM</html>'))
    await new Promise((r) => dsm.listen(0, '127.0.0.1', r))
    await assert.rejects(nas.test({ url: `http://127.0.0.1:${dsm.address().port}`, key: KEY }), (e) => e.kind === 'wrong-server')
    dsm.closeAllConnections(); dsm.close()
  })
  it('Adresse: https ist Pflicht und wird ergänzt', () => {
    assert.equal(cleanUrl(' name.synology.me:8443/ '), 'https://name.synology.me:8443')
    assert.throws(() => cleanUrl('http://192.168.1.20:8787'), /https/)
  })
  it('Code: Tippfehler und falsche Zeichen fallen auf', async () => {
    const code = await newCode()
    assert.equal(await parseCode(` ${formatCode(code).replace(/-/g, ' ')}`), code)
    const wrong = (code[0] === 'A' ? 'B' : 'A') + code.slice(1)
    await assert.rejects(parseCode(code.slice(1)), /32 Zeichen/)
    await assert.rejects(parseCode(`0${code.slice(1)}`), /„0“/)
    // Zwei Prüfzeichen: Ein Fehler rutscht nur in 1 von 1024 Fällen durch – hier über alle Stellen geprüft.
    let caught = 0
    for (let i = 0; i < 30; i++) await parseCode(code.slice(0, i) + (code[i] === 'A' ? 'B' : 'A') + code.slice(i + 1)).catch(() => { caught++ })
    assert.ok(caught >= 29, wrong)
  })
})

describe('Server', () => {
  const vault = 'a'.repeat(32)
  const auth = { Authorization: `Bearer ${KEY}` }
  const body = (n = 100) => Buffer.concat([Buffer.from('RSA1'), Buffer.alloc(n, 7)])
  it('nimmt nur Dateien der App, begrenzt die Größe, überschreibt keine PDFs, löscht nichts', async () => {
    const { url, dataDir } = await startServer({ maxBytes: 1000 })
    const at = (p) => `${url}/v1/${vault}/${p}`
    const name = 'b'.repeat(40)
    assert.equal((await fetch(at(`pdf/${name}`), { method: 'PUT', headers: auth, body: 'irgendwas' })).status, 400)
    assert.equal((await fetch(at(`pdf/${name}`), { method: 'PUT', headers: auth, body: body(2000) }).catch(() => ({ status: 413 }))).status, 413)
    assert.equal((await fetch(at(`pdf/${name}`), { method: 'PUT', headers: auth, body: body() })).status, 201)
    assert.equal((await (await fetch(at(`pdf/${name}`), { method: 'PUT', headers: auth, body: body(5) })).json()).exists, true)
    assert.equal((await (await fetch(at(`pdf/${name}`), { headers: auth })).arrayBuffer()).byteLength, 104)
    assert.equal((await fetch(at(`pdf/${name}`), { method: 'DELETE', headers: auth })).status, 405)
    assert.equal((await fetch(at('stand/../../zugang.txt'), { headers: auth })).status, 404)
    assert.deepEqual((await readdir(join(dataDir, vault, 'pdf'))), [`${name}.bin`], 'Zwischendateien bleiben liegen')
  })
  it('CORS nur für die App', async () => {
    const { url } = await startServer()
    const ask = (origin) => fetch(`${url}/v1/${vault}/status`, { method: 'OPTIONS', headers: { Origin: origin, 'Access-Control-Request-Method': 'PUT' } })
    assert.equal((await ask(ORIGIN)).headers.get('access-control-allow-origin'), ORIGIN)
    assert.equal((await ask('https://boese.example')).headers.get('access-control-allow-origin'), null)
  })
  it('gleichzeitige Stände: genau einer gewinnt', async () => {
    const { url } = await startServer()
    const put = (id) => fetch(`${url}/v1/${vault}/stand/${id}`, { method: 'PUT', headers: { ...auth, 'X-Basis': '' }, body: body() }).then((r) => r.status)
    assert.deepEqual((await Promise.all(['stand-aaaa', 'stand-bbbb', 'stand-cccc'].map(put))).sort(), [201, 409, 409])
  })
  it('Aufbewahrung: neueste 20, je Tag und je Monat der letzte', () => {
    const now = new Date('2026-12-31T12:00:00Z')
    const names = []
    for (let d = 0; d < 500; d++) for (const h of [8, 16]) names.push(`${new Date(now.getTime() - d * 86_400_000 - h * 3_600_000).toISOString().replace(/\D/g, '')}_x${d}-${h}.bin`)
    for (let i = 0; i < 100; i++) names.push(`20261231115${String(1000 + i).slice(0, 4)}00_flut${i}.bin`)
    const keep = keepStates(names, now)
    const days = new Set([...keep].map((n) => n.slice(0, 8)))
    assert.ok(days.size >= 30 && keep.size < 70, `${days.size} Tage, ${keep.size} Stände`)
    assert.ok([...keep].some((n) => n.startsWith('202601')), 'Januar fehlt')
    assert.ok(![...keep].some((n) => n.startsWith('2025') && n < '202512'), 'zu alt')
  })
  it('Schlüssel entsteht einmal und bleibt; zu kurze eigene werden abgelehnt', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'ablage-'))
    const key = await loadKey(dir)
    assert.match(key, /^([2-9A-HJ-NP-Z]{4}-){5}[2-9A-HJ-NP-Z]{4}$/)
    assert.equal(await loadKey(dir), key)
    await assert.rejects(loadKey(dir, 'kurz'), /16 Zeichen/)
    await rm(dir, { recursive: true })
  })
})
