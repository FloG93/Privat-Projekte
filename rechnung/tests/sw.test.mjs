import assert from 'node:assert/strict'
import { access, readFile, readdir } from 'node:fs/promises'
import { describe, it } from 'node:test'
import vm from 'node:vm'

const root = new URL('../', import.meta.url)
const swText = await readFile(new URL('sw.js', root), 'utf8')
const ownCache = `pp-rechnung-${/const CACHE = CACHE_PREFIX \+ '(v\d+)'/.exec(swText)?.[1]}`

/** Liest das ASSETS-Array aus sw.js, ohne die Datei auszuführen. */
function readAssets() {
  const block = /const ASSETS = \[([\s\S]*?)\]/.exec(swText)
  assert.ok(block, 'ASSETS in sw.js nicht gefunden')
  return [...(block[1] ?? '').matchAll(/'([^']+)'/g)].map((m) => m[1] ?? '')
}

describe('Service Worker', () => {
  it('verwendet das eigene Cache-Präfix', () => {
    assert.match(swText, /const CACHE_PREFIX = 'pp-rechnung-'/)
  })

  it('jede Datei in ASSETS gibt es', async () => {
    for (const path of readAssets()) {
      if (path === './') continue
      await access(new URL(path, root))
    }
  })

  it('jede Skript-, Stil-, Bild- und Schriftdatei der App steht in ASSETS', async () => {
    const assets = new Set(readAssets())
    const files = await readdir(root, { recursive: true })
    const needed = files.filter((f) => /\.(m?js|css|svg|png|ttf|woff2)$/.test(f) && !f.startsWith('tests') && f !== 'sw.js')
    assert.ok(needed.length > 30, 'zu wenige App-Dateien gefunden')
    for (const file of needed) assert.ok(assets.has(`./${file}`), `${file} fehlt in ASSETS (sw.js)`)
    for (const base of ['./', './index.html', './manifest.webmanifest']) assert.ok(assets.has(base), `${base} fehlt in ASSETS`)
    assert.ok(assets.has('../shared/css/ui.css'))
    assert.ok(assets.has('../shared/js/theme.js'))
  })

  it('die PDF-Schriften, jsPDF und die PDF-Vorschau sind offline verfügbar', () => {
    const assets = new Set(readAssets())
    for (const file of ['./vendor/fonts/NotoSans-Regular.ttf', './vendor/fonts/NotoSans-Bold.ttf', './vendor/jspdf/jspdf.umd.min.js', './vendor/pdfjs/pdf.min.mjs', './vendor/pdfjs/pdf.worker.min.mjs', './vendor/qrcode/qrcode-generator.js']) {
      assert.ok(assets.has(file), `${file} fehlt`)
    }
  })

  it('antwortet nur aus dem eigenen Cache, nie mit Dateien anderer Apps', async () => {
    // BodenNivel (älter angelegt) hat eine alte shared/js/theme.js gespeichert.
    const sw = await runWorker([['pp-bodennivel-v3', { '/Privat-Projekte/shared/js/theme.js': 'alt' }]])
    await sw.install()
    const body = await sw.get('/Privat-Projekte/shared/js/theme.js')
    assert.equal(body, 'neu: /Privat-Projekte/shared/js/theme.js')
  })

  it('ein Treffer im Cache wird nicht im Hintergrund ersetzt (keine gemischten Stände)', async () => {
    const sw = await runWorker([])
    await sw.install()
    sw.network.calls = 0
    assert.equal(await sw.get('/Privat-Projekte/rechnung/js/main.js?test'), 'neu: /Privat-Projekte/rechnung/js/main.js')
    assert.equal(sw.network.calls, 0)
  })

  it('beim Aktivieren bleiben die Caches anderer Apps unangetastet', async () => {
    const sw = await runWorker([['pp-bodennivel-v3', {}], ['pp-rechnung-v1', {}]])
    await sw.install()
    await sw.activate()
    assert.deepEqual(await sw.cacheNames(), ['pp-bodennivel-v3', ownCache])
  })
})

/**
 * Führt sw.js in einer nachgebauten Worker-Umgebung aus (Caches wie im Browser:
 * `caches.match` sucht in allen Caches in der Reihenfolge ihres Anlegens).
 * @param {[string, Record<string, string>][]} existing vorhandene Caches
 */
async function runWorker(existing) {
  const origin = 'https://flog93.github.io'
  const scope = `${origin}/Privat-Projekte/rechnung/`
  /** @type {Map<string, Map<string, string>>} */
  const store = new Map(existing.map(([name, files]) => [name, new Map(Object.entries(files))]))
  const path = (/** @type {any} */ req, ignoreSearch = false) => {
    const url = new URL(typeof req === 'string' ? req : req.url, scope)
    return ignoreSearch ? url.pathname : url.pathname + url.search
  }
  const cacheApi = (/** @type {Map<string, string>} */ files) => ({
    addAll: async (/** @type {any[]} */ reqs) => { for (const r of reqs) files.set(path(r), (await network(r)).body) },
    put: async (/** @type {any} */ req, /** @type {any} */ res) => { files.set(path(req), res.body) },
    match: async (/** @type {any} */ req, /** @type {any} */ opts = {}) => {
      const key = path(req, opts.ignoreSearch)
      for (const [k, v] of files) if ((opts.ignoreSearch ? path(k, true) : k) === key) return { ok: true, body: v }
      return undefined
    },
  })
  const caches = {
    open: async (/** @type {string} */ name) => {
      if (!store.has(name)) store.set(name, new Map())
      return cacheApi(/** @type {Map<string, string>} */ (store.get(name)))
    },
    keys: async () => [...store.keys()],
    delete: async (/** @type {string} */ name) => store.delete(name),
    match: async (/** @type {any} */ req, /** @type {any} */ opts) => {
      for (const files of store.values()) {
        const hit = await cacheApi(files).match(req, opts)
        if (hit) return hit
      }
      return undefined
    },
  }
  const network = Object.assign(async (/** @type {any} */ req) => {
    network.calls++
    return { ok: true, body: `neu: ${path(req, true)}`, clone() { return this } }
  }, { calls: 0 })
  /** @type {Record<string, (event: any) => void>} */
  const handlers = {}
  const self = {
    location: new URL('sw.js', scope),
    addEventListener: (/** @type {string} */ type, /** @type {(event: any) => void} */ fn) => { handlers[type] = fn },
    skipWaiting: async () => {},
    clients: { claim: async () => {} },
  }
  class FakeRequest { constructor(/** @type {string} */ url) { this.url = new URL(url, scope).href } }
  vm.runInNewContext(swText, { self, caches, fetch: network, location: self.location, URL, Set, Promise, Request: FakeRequest })
  const wait = async (/** @type {string} */ type) => {
    /** @type {Promise<unknown>[]} */
    const jobs = []
    handlers[type]?.({ waitUntil: (/** @type {Promise<unknown>} */ p) => jobs.push(p) })
    await Promise.all(jobs)
  }
  return {
    network,
    install: () => wait('install'),
    activate: () => wait('activate'),
    cacheNames: () => caches.keys(),
    get: async (/** @type {string} */ p) => {
      /** @type {Promise<any> | undefined} */
      let answer
      handlers['fetch']?.({ request: { method: 'GET', url: origin + p }, respondWith: (/** @type {Promise<any>} */ r) => { answer = r } })
      assert.ok(answer, `${p} nicht beantwortet`)
      return (await answer).body
    },
  }
}
