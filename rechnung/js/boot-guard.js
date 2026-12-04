/**
 * Startschutz: ein klassisches Skript (kein Modul), damit es auch dann läuft,
 * wenn die App selbst nicht startet – etwa weil der Offline-Speicher alte und
 * neue Dateien mischt oder die Datenbank von einer älteren, noch offenen
 * Version festgehalten wird. Meldet sich `main.js` nicht rechtzeitig mit
 * `window.__rechnungReady`, erscheint eine Erklärung mit zwei Auswegen.
 * Die Daten (IndexedDB) werden dabei nie angefasst.
 */
;(function () {
  var shown = false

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
  function repair() {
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

  function reload() {
    location.reload()
  }

  /**
   * Hat während des misslungenen Starts ein neuer Service Worker übernommen,
   * lag es vermutlich an den alten Dateien: dann gleich neu laden, statt die
   * Meldung stehen zu lassen. Kein Kreislauf: Der Wechsel kommt nur einmal je
   * neuer Version, und ohne Wechsel bleibt die Meldung stehen.
   */
  var updated = false
  /** Die Meldung „startet gerade nicht“ steht (nicht die für zu alte Browser). */
  var failed = false

  function show() {
    if (shown || /** @type {any} */ (window).__rechnungReady) return
    var main = document.getElementById('app')
    if (!main) return
    shown = true
    if (updated) {
      reload()
      return
    }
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
    fix.onclick = repair
    var row = document.createElement('div')
    row.className = 'row'
    row.append(again, fix)
    box.append(row)
    main.prepend(box)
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
      if (failed && !(/** @type {any} */ (window).__rechnungReady)) reload()
    })
  }

  setTimeout(show, 6000)
  // Lädt ein Skript nicht (z. B. fehlende Datei), nicht erst warten.
  window.addEventListener('error', function (event) {
    if (event.target instanceof HTMLScriptElement || event.error instanceof SyntaxError) setTimeout(show, 1500)
  }, true)
})()
