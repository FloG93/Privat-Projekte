/**
 * Start der App: Datenablage öffnen (IndexedDB, sonst Arbeitsspeicher mit
 * Warnung), beim ersten Start die Daten der ersten Fassung übernehmen,
 * dauerhaften Speicher anfordern, einmal nach der Besteuerung fragen, dann den
 * Router starten. Zwei Bereiche: Baustelle (Führungsmodus) und Büro.
 */

import { filingOverdue } from './filing.js'
import { currentTheme, wireThemeToggle } from '../../shared/js/theme.js'
import { reminderState, shouldSnapshot, takeSnapshot } from './backup.js'
import { localDate, todayISO } from './format.js'
import { newId } from './model.js'
import { ImmutableError, NumberTakenError, createMemoryRepo, openIndexedDbRepo } from './repo.js'
import { createNasSync, NAS_KEY } from './nas.js'
import { createAppState } from './ui/app-state.js'
import { el, haptic, once, openSheet, toast } from './ui/dom.js'
import { importLegacy } from './ui/import-legacy.js'
import { showInstallHint, updateOfflineStatus } from './ui/install-hint.js'
import { bottomNav } from './ui/bottom-nav.js'
import { parseRoute, routeHash } from './ui/router.js'
import { hideSplash, skippableSplash } from './ui/splash.js'
import { viewFor } from './ui/views.js'
import { TEST_CHANNEL, TEST_DB, isTestMode } from './test-mode.js'
import { seedTestData, showTestBand } from './ui/test-mode-ui.js'

/** @typedef {import('./ui/app-state.js').AppState} AppState */

const main = /** @type {HTMLElement} */ (document.querySelector('#app'))
const nav = /** @type {HTMLElement} */ (document.querySelector('#nav'))
const bannerBox = /** @type {HTMLElement} */ (document.querySelector('#banner'))
const bottom = /** @type {HTMLElement} */ (document.querySelector('#bottomnav'))

/**
 * Hinweisband oben: Fehler bleiben stehen, Hinweise lassen sich wegklicken.
 * @param {string} text
 * @param {'error' | 'info' | 'warn'} [kind]
 * @returns {HTMLElement}
 */
function addBanner(text, kind = 'error') {
  // Der Startbildschirm darf keinen Hinweis verdecken.
  hideSplash({ now: true })
  const box = el(
    'div',
    { class: `card banner ${kind}`, role: kind === 'error' ? 'alert' : 'status' },
    el('span', {}, text),
    kind === 'info' ? el('button', { class: 'btn small', type: 'button', onclick: () => box.remove() }, 'Verstanden') : null,
  )
  bannerBox.append(box)
  return box
}

let saveErrorShown = false
/**
 * Ein Schreibfehler bleibt als rotes Band stehen (einmal je Sitzung): Die
 * letzte Eingabe fehlt vermutlich, Neuladen stellt die Verbindung wieder her.
 * @param {unknown} error
 */
function reportSaveError(error) {
  toast(`Nicht gespeichert: ${error instanceof Error ? error.message : String(error)}`)
  if (saveErrorShown) return
  saveErrorShown = true
  addBanner('Etwas konnte nicht gespeichert werden – die letzte Eingabe fehlt vermutlich. Bitte die App neu laden und die Eingabe prüfen. Bleibt der Fehler, ist eventuell der Speicher voll: dann eine Sicherung erstellen.')
}

/** @returns {string} Kennung dieses Geräts, einmal erzeugt */
function deviceId() {
  try {
    const stored = localStorage.getItem('rechnung.device-id')
    if (stored) return stored
    const id = newId()
    localStorage.setItem('rechnung.device-id', id)
    return id
  } catch {
    return newId()
  }
}

/**
 * @param {string} key
 * @returns {unknown}
 */
function readLegacy(key) {
  try {
    const text = localStorage.getItem(key)
    return text === null ? null : JSON.parse(text)
  } catch {
    return null
  }
}

/**
 * Wählt die Design-Tokens: Baustelle oder Büro × hell oder dunkel (`css/tokens.css`).
 * Auf <body>, nicht auf <html>: So überschreiben sie die Vorgaben aus
 * `shared/css/ui.css` ohne Streit um die Spezifität.
 * @param {string} area
 */
function applyTokens(area) {
  document.body.dataset['rt'] = `${area === 'baustelle' ? 'bs' : 'bu'}-${currentTheme() === 'dark' ? 'dunkel' : 'hell'}`
}

/**
 * Schutz vor dem „Geistertipp“: Ein Doppeltipp auf „Speichern“ wechselt die
 * Seite, und der zweite Tipp träfe sonst, was auf der neuen Seite an derselben
 * Stelle steht (z. B. eine Position, die sich dann zum Ändern öffnet). Kurz
 * nach einem Seitenwechsel zählen Tipps in der Seite deshalb nicht.
 */
const GHOST_MS = 600
let pageShownAt = 0
let shownRoute = ''
main.addEventListener('click', (event) => {
  if (event.isTrusted && performance.now() - pageShownAt < GHOST_MS) {
    event.preventDefault()
    event.stopPropagation()
  }
}, true)

let renderToken = 0
/** @param {AppState} app */
async function render(app) {
  const token = ++renderToken
  const route = parseRoute(location.hash)
  document.documentElement.dataset['area'] = route.area
  applyTokens(route.area)
  // Punkt im Menü: Sicherung fällig oder Rechnungen länger nicht abgelegt.
  document.documentElement.dataset['backupDue'] = String(reminderState(app.data.app?.lastBackupAt ?? null, todayISO(), app.data.app?.backupEveryDays) !== 'ok' || filingOverdue(app.data.invoices, app.data.filing, todayISO()))
  nav.replaceChildren(
    el('a', { href: '#/baustelle', ...(route.area === 'baustelle' ? { 'aria-current': 'page' } : {}) }, 'Baustelle'),
    el('a', { href: '#/buero', ...(route.area === 'buero' ? { 'aria-current': 'page' } : {}) }, 'Büro'),
    el('a', { href: '#/einstellungen', ...(route.area === 'einstellungen' ? { 'aria-current': 'page' } : {}) }, 'Einstellungen'),
  )
  bottom.replaceChildren(bottomNav(app, route))
  try {
    const node = await viewFor(route)(app, route)
    if (token === renderToken) {
      main.replaceChildren(node)
      // Nur ein echter Seitenwechsel zählt, nicht das Neuzeichnen derselben Seite.
      const key = `${route.area}/${route.screen}/${JSON.stringify(route.params)}`
      if (key !== shownRoute) pageShownAt = performance.now()
      shownRoute = key
    }
  } catch (error) {
    if (token === renderToken) {
      main.replaceChildren(el('section', { class: 'view' }, el('p', { class: 'card error', role: 'alert' }, `Fehler: ${error instanceof Error ? error.message : String(error)}`)))
    }
  }
}

/**
 * Einmalige Frage nach der Besteuerung, solange nur Kleinunternehmer
 * eingetragen ist.
 * @param {AppState} app
 */
function askTaxMode(app) {
  const date = el('input', { type: 'date', value: todayISO() })
  const finish = once(async (/** @type {boolean} */ regular) => {
    const company = app.data.company
    const taxPeriods = regular ? [...company.taxPeriods, { from: date.value || todayISO(), mode: /** @type {const} */ ('regular') }] : company.taxPeriods
    await app.save([
      { store: 'settings', op: 'put', record: { ...company, id: 'company', taxPeriods } },
      { store: 'settings', op: 'put', record: { ...app.data.app, id: 'app', askedTaxMode: true } },
    ])
    close()
  }, { keep: true })
  const close = openSheet(
    el(
      'div',
      { class: 'stack' },
      el('h2', {}, 'Weist du ab jetzt Umsatzsteuer aus?'),
      el('p', {}, 'Bis jetzt schreibt die App Rechnungen als Kleinunternehmer ohne Umsatzsteuer. Ab welchem Leistungsdatum gilt die Regelbesteuerung mit 19 %?'),
      el('label', { class: 'field' }, el('span', { class: 'field-label' }, 'Ab Leistungsdatum'), date),
      el('button', { class: 'btn primary big', type: 'button', onclick: () => finish(true) }, 'Ja, ab diesem Datum'),
      el('button', { class: 'btn big', type: 'button', onclick: () => finish(false) }, 'Nein, weiter als Kleinunternehmer'),
      el('p', { class: 'muted' }, 'Lässt sich jederzeit unter Einstellungen → Rechnung ändern.'),
    ),
  )
}

async function start() {
  skippableSplash()
  const id = deviceId()
  const test = isTestMode()
  let persistent = true
  /** @type {import('./repo.js').Repo} */
  let repo
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let waitTimer
  try {
    // Hängt das Öffnen (ältere Version hält die Datenbank fest, das Ereignis
    // „blocked“ kommt nicht immer), nach kurzer Zeit erklären, was zu tun ist.
    /** @type {{ banner: HTMLElement | null }} */
    const wait = { banner: null }
    const showWait = () => {
      wait.banner ??= addBanner('Die App wartet auf ihre Datenbank. Läuft sie noch woanders – als installierte App oder in einem anderen Tab? Bitte dort schließen (in der Übersicht der offenen Apps wegwischen), dann geht es hier von selbst weiter.', 'info')
    }
    waitTimer = setTimeout(showWait, 2500)
    repo = await openIndexedDbRepo({
      deviceId: id,
      // Testmodus: eigene Datenbank, die echte bleibt unberührt.
      ...(test ? { dbName: TEST_DB } : {}),
      // Ein neuerer Tab will die Datenbank aktualisieren: hier freigeben und neu laden lassen.
      onOutdated: () => {
        addBanner('Die App wurde in einem anderen Tab aktualisiert. Bitte diese Seite neu laden, sonst werden Eingaben hier nicht gespeichert.')
        toast('Neue Version der App ist da.', { label: 'Neu laden', run: () => location.reload() }, 600_000)
      },
      onBlocked: showWait,
    })
    clearTimeout(waitTimer)
    wait.banner?.remove()
  } catch {
    clearTimeout(waitTimer)
    persistent = false
    repo = createMemoryRepo({ deviceId: id })
    addBanner('Achtung: In diesem Browser können keine Daten gespeichert werden (privates Fenster oder gesperrte Website-Daten). Alles, was du jetzt eingibst, ist beim Schließen weg.')
  }
  let snapshotting = false
  /**
   * Nach jeder Änderung: höchstens stündlich ein Zwischenstand.
   * @param {AppState} state
   */
  const afterSave = async (state) => {
    if (snapshotting) return
    const now = new Date()
    if (!shouldSnapshot(state.data.app?.lastSnapshotAt ?? null, now.toISOString(), now)) return
    snapshotting = true
    try {
      await takeSnapshot(state.repo, 'stündlich', now)
      await state.save([{ store: 'settings', op: 'put', record: { ...state.data.app, id: 'app', lastSnapshotAt: now.toISOString() } }], { redraw: false })
    } finally {
      snapshotting = false
    }
  }
  // NAS-Ablage: kurz nach der letzten Änderung sichern, nicht bei jedem Tastendruck.
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let nasTimer
  const nasNow = () => {
    clearTimeout(nasTimer)
    nasTimer = undefined
    if (app.nas?.config()) void app.nas.sync()
  }
  const nasLater = (ms = 15_000) => {
    clearTimeout(nasTimer)
    nasTimer = setTimeout(nasNow, ms)
  }
  /** @type {AppState} */
  const app = await createAppState({
    afterSave: () => { nasLater(); return afterSave(app) },
    repo,
    persistent,
    redraw: () => void render(app),
    notify: (text, undo) => toast(text, undo ? { label: 'Rückgängig', run: () => { haptic(app); void undo() } } : undefined),
    onError: (error) => {
      // Fachliche Abweisungen zeigen die Aufrufer selbst.
      if (error instanceof ImmutableError || error instanceof NumberTakenError) return
      reportSaveError(error)
    },
    ...(test ? { channelName: TEST_CHANNEL } : {}),
  })
  if (persistent) {
    app.nas = createNasSync({
      repo,
      storage: localStorage,
      storageKey: test ? `${NAS_KEY}.test` : NAS_KEY,
      lock: async (run) => (navigator.locks ? await navigator.locks.request('rechnung-nas', run) : run()),
      onSynced: async (at) => {
        // Zählt als Sicherung, sonst erinnerte die App trotzdem. Einmal am Tag genügt.
        if (localDate(at) === localDate(app.data.app?.lastBackupAt ?? '')) return
        await app.save([{ store: 'settings', op: 'put', record: { ...app.data.app, id: 'app', lastBackupAt: at } }], { redraw: false })
      },
    })
  }
  if (test) showTestBand(app, id)
  // Alles, was sonst unbemerkt scheitern würde, wenigstens melden.
  addEventListener('unhandledrejection', (event) => {
    const reason = event.reason
    // Abgebrochenes Zeichnen der PDF-Vorschau (beim Schließen) ist gewollt.
    if (reason instanceof Error && /Cancel|Abort|destroyed/i.test(`${reason.name} ${reason.message}`)) return
    if (event.reason instanceof ImmutableError || event.reason instanceof NumberTakenError) {
      toast(event.reason.message)
      return
    }
    reportSaveError(event.reason)
  })

  if (!app.data.app && test) {
    // Erster Start im Testmodus: Testdaten statt Übernahme alter Daten.
    await seedTestData(app, id)
  } else if (!app.data.app) {
    const legacy = readLegacy('rechnung.v1')
    if (legacy !== null) {
      try {
        const { warnings } = await importLegacy(app, legacy, readLegacy('rechnung.draft.v1'), id)
        for (const warning of warnings) addBanner(warning, 'info')
      } catch (error) {
        addBanner(`Die bisherigen Daten konnten nicht übernommen werden: ${error instanceof Error ? error.message : String(error)} Sie bleiben unverändert im Browser gespeichert.`)
        await app.save([{ store: 'settings', op: 'put', record: { id: 'app', deviceId: id, migrationError: String(error) } }])
      }
    } else {
      await app.save([{ store: 'settings', op: 'put', record: { id: 'app', deviceId: id } }])
    }
  }

  try {
    await navigator.storage?.persist?.()
  } catch {
    // Kein Grund zu scheitern – der Status steht unter Büro → Sicherung.
  }
  const pill = /** @type {HTMLElement} */ (document.querySelector('#status'))
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register(new URL('../sw.js', import.meta.url), { scope: './' }).catch(() => {
      // Ohne Service Worker läuft die App trotzdem – nur nicht ohne Netz.
    })
    // Lief schon ein Service Worker, ist ein Wechsel ein Update: Bescheid geben,
    // statt dass man die App zweimal öffnen muss. Neu geladen wird nur auf Tipp,
    // damit nichts Halbfertiges verloren geht.
    const hadController = Boolean(navigator.serviceWorker.controller)
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      void updateOfflineStatus(pill)
      if (hadController) toast('Neue Version der App ist da.', { label: 'Neu laden', run: () => location.reload() }, 60_000)
    })
    void navigator.serviceWorker.ready.then(() => updateOfflineStatus(pill))
  }
  void updateOfflineStatus(pill)
  if (!test) showInstallHint(app, bannerBox)

  if (!location.hash) history.replaceState(null, '', routeHash({ area: 'baustelle', screen: 'start', params: {} }))
  window.addEventListener('hashchange', () => {
    void render(app)
    window.scrollTo(0, 0)
  })
  wireThemeToggle(document.querySelector('#theme'))
  // Hell/Dunkel kann per Knopf oder per Systemeinstellung wechseln.
  const retheme = () => applyTokens(document.documentElement.dataset['area'] ?? 'baustelle')
  new MutationObserver(retheme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', retheme)
  await render(app)
  // Startschutz (js/boot-guard.js) Bescheid geben: läuft.
  ;/** @type {any} */ (window).__rechnungReady = true
  document.querySelector('.boot-guard')?.remove()
  hideSplash()
  nasLater(3000)
  addEventListener('online', () => nasLater(2000))
  document.addEventListener('visibilitychange', () => {
    // Beim Weglegen des Handys sofort, was noch wartet; beim Wiederkommen nachsehen.
    if (document.visibilityState === 'hidden') { if (nasTimer !== undefined) nasNow() } else nasLater(3000)
  })
  // Kein Netz oder NAS aus: ab und zu von selbst wieder versuchen, solange die App offen ist.
  setInterval(() => {
    const kind = app.nas?.config()?.error?.kind
    if (document.visibilityState === 'visible' && kind && ['offline', 'full', 'other'].includes(kind)) nasNow()
  }, 10 * 60_000)
  if (!app.data.app?.logCompacted) {
    // Einmalig: PDFs aus alten Protokolleinträgen nehmen (lagen doppelt).
    // Scheitert es, bleibt alles, wie es ist, und der nächste Start versucht es wieder.
    void repo.compactLog()
      .then(() => app.save([{ store: 'settings', op: 'put', record: { ...app.data.app, id: 'app', logCompacted: true } }], { redraw: false }))
      .catch(() => {})
  }
  if (!app.data.app?.askedTaxMode && app.data.company.taxPeriods.every((p) => p.mode === 'small')) askTaxMode(app)
}

start().catch((error) => {
  addBanner(`Die App konnte nicht starten: ${error instanceof Error ? error.message : String(error)}`)
})
