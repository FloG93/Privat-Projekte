/**
 * Startbildschirm (`#splash` in index.html): grün mit dem Logo der App. Er
 * steht samt Stil im HTML selbst, ist also schon beim ersten Bild da und
 * schließt nahtlos an den Startbildschirm des Handys an (Manifest:
 * `background_color` in derselben Farbe). Er verschwindet:
 *
 * - wenn die App bereit ist (`main.js`), aber frühestens nach SPLASH_MIN_MS –
 *   sonst blitzt er nur kurz auf;
 * - sofort, sobald ein Hinweis erscheint (`addBanner` in `main.js`) oder der
 *   Startschutz eine Meldung zeigt (`boot-guard.js` entfernt ihn selbst);
 * - auf einen Tipp hin, sobald die App bereit ist (`skippableSplash`);
 * - spätestens nach 8 Sekunden per CSS, falls gar kein Skript läuft.
 */

/**
 * So lange bleibt er mindestens stehen, gerechnet ab dem Öffnen der Seite –
 * lang genug, um die Begrüßung (`js/greeting.js`) zu lesen.
 */
export const SPLASH_MIN_MS = 2400

/** Dauer des Ausblendens (muss zur Übergangszeit in index.html passen). */
const FADE_MS = 300

/**
 * Wie lange noch warten, bis er ausgeblendet wird.
 * @param {number} sinceStart Millisekunden seit dem Öffnen der Seite
 * @param {boolean} now sofort (es gibt etwas zu lesen)
 * @returns {number}
 */
export function splashDelay(sinceStart, now) {
  return now ? 0 : Math.max(0, Math.round(SPLASH_MIN_MS - sinceStart))
}

let tapped = false

/**
 * Ein Tipp überspringt die Mindestzeit. Ist die App noch nicht so weit, merkt
 * er sich nur – sonst käme eine leere Seite zum Vorschein.
 */
export function skippableSplash() {
  document.querySelector('#splash')?.addEventListener('click', () => {
    tapped = true
    if (/** @type {any} */ (window).__rechnungReady) hideSplash({ now: true })
  })
}

/**
 * Blendet den Startbildschirm aus und entfernt ihn danach. Mehrfach aufrufen
 * schadet nicht; `now` überholt ein noch wartendes Ausblenden.
 * @param {{ now?: boolean }} [options]
 */
export function hideSplash({ now = false } = {}) {
  const box = document.querySelector('#splash')
  if (!box) return
  setTimeout(() => {
    box.classList.add('out')
    setTimeout(() => box.remove(), FADE_MS + 100)
  }, splashDelay(performance.now(), now || tapped))
}
