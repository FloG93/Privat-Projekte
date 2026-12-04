/**
 * Startschutz: ein klassisches Skript (kein Modul), damit es auch dann läuft,
 * wenn die App selbst nicht startet – etwa weil der Offline-Speicher alte und
 * neue Dateien mischt oder die Datenbank von einer älteren, noch offenen
 * Version festgehalten wird. Meldet sich `main.js` nicht rechtzeitig mit
 * `window.__rechnungReady`, hilft er so:
 *
 * 1. Scheitert ein Skript eindeutig (Datei fehlt, Import passt nicht) und kommt
 *    die App aus dem Offline-Speicher, repariert er ihn einmal selbst – aber
 *    nur mit Netz, sonst stünde man auf der Baustelle ganz ohne App da.
 * 2. Sonst erscheint eine Erklärung mit zwei Auswegen und den technischen
 *    Angaben (Ursache, Offline-Stand), damit ein Bildschirmfoto reicht.
 *
 * Jeder Fehlstart wird in `localStorage` notiert (die letzten fünf) und steht
 * unter Einstellungen → Über die App. Die Daten (IndexedDB) werden nie angefasst.
 */
;(function () {
  var PROBLEMS_KEY = 'rechnung.start-problems'
  var REPAIRED_KEY = 'rechnung.auto-repair-at'
  /** Nach einer Selbstreparatur so lange keine zweite – kein Kreislauf. */
  var REPAIR_PAUSE_MS = 120000

  var shown = false
  /** Erste eindeutige Ursache (Skript- oder Importfehler); leer = nur zu langsam. */
  var reason = ''
  /**
   * Hat während des misslungenen Starts ein neuer Service Worker übernommen,
   * lag es vermutlich an den alten Dateien: dann gleich neu laden, statt die
   * Meldung stehen zu lassen. Kein Kreislauf: Der Wechsel kommt nur einmal je
   * neuer Version, und ohne Wechsel bleibt die Meldung stehen.
   */
  var updated = false
  /** Die Meldung „startet gerade nicht“ steht (nicht die für zu alte Browser). */
  var failed = false

  function ready() {
    return Boolean(/** @type {any} */ (window).__rechnungReady)
  }

  function controlled() {
    return Boolean(navigator.serviceWorker && navigator.serviceWorker.controller)
  }

  function reload() {
    location.reload()
  }

  /** Startbildschirm (index.html) sofort weg – er darf keine Meldung verdecken. */
  function dropSplash() {
    var splash = document.getElementById('splash')
    if (splash && splash.parentNode) splash.parentNode.removeChild(splash)
  }

  /** Ist der Server erreichbar? (sw.js geht nie über den Offline-Speicher.) @returns {Promise<boolean>} */
  function reachable() {
    return fetch('sw.js', { cache: 'no-store' }).then(function (res) { return res.ok }, function () { return false })
  }

  /**
   * Alle Programmdateien am Browser-Zwischenspeicher vorbei neu holen; die
   * Liste steht in sw.js (ASSETS). Sonst lädt der Browser nach dem Erneuern
   * womöglich wieder dieselbe alte Datei.
   */
  function refetchAll() {
    return fetch('sw.js', { cache: 'reload' })
      .then(function (res) { return res.text() })
      .then(function (text) {
        var block = /const ASSETS = \[([\s\S]*?)\]/.exec(text)
        var paths = block ? (block[1] || '').match(/'[^']+'/g) || [] : []
        return Promise.all(paths.map(function (quoted) {
          return fetch(quoted.slice(1, -1), { cache: 'reload' }).catch(function () {})
        }))
      })
      .catch(function () {})
  }

  /** Offline-Dateien der App verwerfen (nicht die Daten!) und neu laden. */
  function dropOfflineFiles() {
    /** @type {Promise<unknown>[]} */
    var jobs = [refetchAll()]
    if (window.caches) {
      jobs.push(caches.keys().then(function (keys) {
        return Promise.all(keys.filter(function (k) { return k.indexOf('pp-rechnung-') === 0 }).map(function (k) { return caches.delete(k) }))
      }))
    }
    if (navigator.serviceWorker) {
      jobs.push(navigator.serviceWorker.getRegistrations().then(function (list) {
        return Promise.all(list.filter(function (r) { return /\/rechnung\/$/.test(r.scope) }).map(function (r) { return r.unregister() }))
      }))
    }
    Promise.all(jobs).then(reload, reload)
  }

  /** @param {string} key @returns {string | null} */
  function readStore(key) {
    try { return localStorage.getItem(key) } catch (e) { return null }
  }

  /** @param {string} key @param {string} value */
  function writeStore(key, value) {
    try { localStorage.setItem(key, value) } catch (e) { /* Notizen sind nur eine Hilfe */ }
  }

  function recentlyRepaired() {
    var at = Number(readStore(REPAIRED_KEY))
    return at > 0 && Date.now() - at < REPAIR_PAUSE_MS
  }

  /** @param {string} text @param {boolean} repaired */
  function remember(text, repaired) {
    /** @type {{ at: string, text: string, repaired: boolean }[]} */
    var list = []
    try { list = JSON.parse(readStore(PROBLEMS_KEY) || '[]') } catch (e) { list = [] }
    if (!Array.isArray(list)) list = []
    list.push({ at: new Date().toISOString(), text: text, repaired: repaired })
    writeStore(PROBLEMS_KEY, JSON.stringify(list.slice(-5)))
  }

  /** Technische Angaben in einer Zeile, für ein Bildschirmfoto. @returns {Promise<string>} */
  function details() {
    var ua = navigator.userAgent
    var browser = /SamsungBrowser\/(\d+)/.exec(ua) ? 'Samsung Internet ' + (/SamsungBrowser\/(\d+)/.exec(ua) || [])[1]
      : /(?:Chrome|CriOS)\/(\d+)/.exec(ua) ? 'Chrome ' + (/(?:Chrome|CriOS)\/(\d+)/.exec(ua) || [])[1]
        : /Version\/(\d+[.\d]*).*Safari/.exec(ua) ? 'Safari ' + (/Version\/(\d+[.\d]*)/.exec(ua) || [])[1]
          : ua.slice(0, 40)
    var standalone = typeof window.matchMedia === 'function' && matchMedia('(display-mode: standalone)').matches
    var parts = [
      'Ursache: ' + (reason || 'Start dauert über 6 Sekunden'),
      'Offline-Betrieb: ' + (controlled() ? 'an' : 'aus'),
      browser + (standalone ? ', installiert' : ', im Browser'),
      location.pathname,
    ]
    var keys = window.caches ? caches.keys() : Promise.resolve(/** @type {string[]} */ ([]))
    return keys.then(function (list) {
      return parts.concat('Speicher: ' + (list.join(', ') || 'leer')).join(' · ')
    }, function () { return parts.join(' · ') })
  }

  /** @param {HTMLElement} main @param {string} text */
  function showMessage(main, text) {
    failed = true
    var box = document.createElement('div')
    box.className = 'boot-guard card'
    box.setAttribute('role', 'alert')
    box.innerHTML =
      '<h2>Die App startet gerade nicht</h2>' +
      '<p>Deine Rechnungen und Kunden sind davon nicht betroffen – sie liegen getrennt gespeichert.</p>' +
      '<p><b>Meistens hilft:</b> alle Fenster der App schließen – die installierte App <b>und</b> Browser-Tabs mit der App (in der Übersicht der offenen Apps wegwischen) – und sie dann einmal neu öffnen. Eine ältere, noch offene Version hält sonst die Datenbank fest.</p>' +
      '<p>Wenn das nicht reicht: „Offline-Dateien erneuern“ lädt die Programmdateien frisch aus dem Netz.</p>'
    var again = document.createElement('button')
    again.type = 'button'
    again.className = 'btn primary'
    again.textContent = 'Neu laden'
    again.onclick = reload
    var fix = document.createElement('button')
    fix.type = 'button'
    fix.className = 'btn'
    fix.textContent = 'Offline-Dateien erneuern'
    var note = document.createElement('p')
    note.setAttribute('aria-live', 'polite')
    fix.onclick = function () {
      fix.disabled = true
      note.textContent = 'Lädt …'
      reachable().then(function (ok) {
        if (ok) { dropOfflineFiles(); return }
        fix.disabled = false
        note.textContent = 'Keine Verbindung: Die Offline-Dateien lassen sich nur mit Netz erneuern. Bis dahin bleibt alles, wie es ist.'
      })
    }
    var row = document.createElement('div')
    row.className = 'row'
    row.append(again, fix)
    var tech = document.createElement('p')
    tech.className = 'muted boot-guard-details'
    tech.textContent = 'Technische Angaben: ' + text
    box.append(row, note, tech)
    main.prepend(box)
  }

  function show() {
    if (shown || ready()) return
    var main = document.getElementById('app')
    if (!main) return
    shown = true
    if (updated) {
      reload()
      return
    }
    dropSplash()
    var target = main
    details().then(function (text) {
      if (ready()) return
      // Eindeutiger Fehler aus dem Offline-Speicher: einmal selbst reparieren.
      if (reason && controlled() && !recentlyRepaired()) {
        return reachable().then(function (ok) {
          if (ready()) return
          if (!ok) {
            remember(text + ' · ohne Netz, nicht repariert', false)
            showMessage(target, text)
            return
          }
          remember(text, true)
          writeStore(REPAIRED_KEY, String(Date.now()))
          var busy = document.createElement('p')
          busy.className = 'boot-guard card'
          busy.textContent = 'Die App wird repariert …'
          target.prepend(busy)
          dropOfflineFiles()
        })
      }
      remember(text, false)
      showMessage(target, text)
    })
  }

  /**
   * Zu alter Browser (vor Chrome 98 / iOS 15.4): Die App nutzt Funktionen, die
   * es dort nicht gibt, und bliebe leer. Gleich sagen, was hilft.
   */
  function tooOld() {
    return typeof window.structuredClone !== 'function' || typeof Object.hasOwn !== 'function' || !('indexedDB' in window) || !('noModule' in HTMLScriptElement.prototype)
  }
  if (tooOld()) {
    var main = document.getElementById('app')
    if (main) {
      shown = true
      dropSplash()
      var old = document.createElement('div')
      old.className = 'boot-guard card'
      old.setAttribute('role', 'alert')
      old.innerHTML =
        '<h2>Dieser Browser ist zu alt für die App</h2>' +
        '<p>Bitte den Browser bzw. das Handy aktualisieren: Android – Chrome im Play Store aktualisieren; iPhone – iOS 15.4 oder neuer (Einstellungen → Allgemein → Softwareupdate).</p>' +
        '<p>Danach die App einfach wieder öffnen.</p>'
      main.prepend(old)
    }
  }

  if (navigator.serviceWorker) {
    navigator.serviceWorker.addEventListener('controllerchange', function () {
      updated = true
      if (failed && !ready()) reload()
    })
  }

  setTimeout(show, 6000)
  // Lädt ein Skript nicht (z. B. fehlende Datei) oder passt ein Import nicht,
  // nicht erst warten.
  window.addEventListener('error', function (event) {
    var target = event.target
    var script = target instanceof HTMLScriptElement
    if (!script && !(event.error instanceof SyntaxError)) return
    if (!reason) {
      reason = script
        ? 'Datei lädt nicht: ' + ((/** @type {HTMLScriptElement} */ (target)).src || 'Skript').split('/').slice(-2).join('/')
        : String((event.error && event.error.message) || event.message)
    }
    setTimeout(show, 1500)
  }, true)
})()
