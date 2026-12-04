/**
 * Vorschau im Vollbild: zeigt die PDF-Datei selbst an (nicht eine Nachbildung),
 * also genau das, was später verschickt oder gedruckt wird. Seiten stehen
 * untereinander wie in einer Druckansicht, mit Zoom, Drucken und Teilen.
 *
 * Gerendert wird mit pdf.js (vendor/pdfjs), das erst beim Öffnen geladen wird.
 * Die Vorschau erscheint sofort (mit „wird geladen“), das PDF wird erst darin
 * erzeugt – so gibt es auch auf langsamen Handys gleich eine Rückmeldung, und
 * ein zweiter Tipp öffnet nichts doppelt. Geht pdf.js nicht (alter Browser),
 * bietet sie das PDF zum Öffnen in der PDF-Ansicht des Geräts an.
 * Kein DOM-Zugriff auf Modulebene.
 */

import { compact, el } from './dom.js'
import { icon } from './icons.js'
import { openPdf, shareFile } from './share.js'

/**
 * @typedef {object} PreviewOptions
 * @property {Uint8Array | (() => Promise<Uint8Array>)} bytes die PDF-Datei oder eine Funktion, die sie erzeugt
 * @property {string} fileName Dateiname beim Teilen/Speichern
 * @property {string} [title] Titel oben, Standard Vorschau
 * @property {string} [hint] Hinweis unter der Leiste (z. B. noch nicht erstellt)
 * @property {boolean} [actions] Drucken und Teilen anbieten (erst für fertige Rechnungen)
 * @property {string} [shareText] Begleittext beim Teilen
 * @property {{ label: string, run: () => void | Promise<void> }} [confirm] großer Knopf unten, schließt die Vorschau und führt `run` aus
 */

/** Breite, in der die Seiten gerendert werden (Pixel): scharf beim Zoomen und Drucken. */
export const RENDER_WIDTH = 2000
/** Untergrenze bei vielen Seiten: noch gut lesbar, braucht aber weniger Speicher. */
export const RENDER_WIDTH_MIN = 1100
/** Gesamtbudget an Bildpunkten für alle Seiten (Handys, vor allem iPhones, begrenzen Canvas-Speicher). */
export const PIXEL_BUDGET = 40_000_000
/** Zoomstufen als Vielfache der Bildschirmbreite. */
export const ZOOMS = [1, 1.5, 2, 3]

/**
 * Render-Breite je Seite: so scharf wie möglich, aber alle Seiten zusammen
 * innerhalb des Speicherbudgets.
 * @param {number} pages Anzahl Seiten
 * @param {number} ratio Höhe / Breite einer Seite (A4: 1,414)
 * @returns {number}
 */
export function renderWidth(pages, ratio = Math.SQRT2) {
  const fit = Math.floor(Math.sqrt(PIXEL_BUDGET / (Math.max(1, pages) * ratio)))
  return Math.max(RENDER_WIDTH_MIN, Math.min(RENDER_WIDTH, fit))
}

/** @type {Promise<any> | undefined} */
let pdfjsPromise

/** Lädt pdf.js einmalig. Der Pfad steht in einer Variable, damit die Typprüfung die Fremddatei nicht durchgeht. */
function loadPdfjs() {
  pdfjsPromise ??= (async () => {
    const url = new URL('../../vendor/pdfjs/pdf.min.mjs', import.meta.url).href
    const lib = await import(/* @vite-ignore */ url)
    lib.GlobalWorkerOptions.workerSrc = new URL('../../vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href
    return lib
  })()
  pdfjsPromise.catch(() => { pdfjsPromise = undefined })
  return pdfjsPromise
}

/**
 * Nächste Zoomstufe.
 * @param {number} zoom aktuelle Stufe
 * @param {1 | -1} step
 * @returns {number}
 */
export function nextZoom(zoom, step) {
  const index = ZOOMS.indexOf(zoom)
  const next = Math.min(ZOOMS.length - 1, Math.max(0, (index < 0 ? 0 : index) + step))
  return ZOOMS[next] ?? 1
}

/** @param {unknown} error */
const message = (error) => (error instanceof Error ? error.message : String(error))

/** @type {(() => void) | undefined} */
let closeCurrent

/**
 * Öffnet die Vorschau. Wirft nie: Fehler stehen in der Vorschau selbst.
 * @param {PreviewOptions} options
 * @returns {Promise<void>} fertig, sobald alle Seiten stehen (oder die Vorschau zu ist)
 */
export async function openPdfPreview(options) {
  closeCurrent?.()
  const { fileName } = options
  /** @type {Uint8Array | undefined} */
  let bytes
  /** @type {any} */
  let doc
  let closed = false
  let zoom = 1
  const returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
  /** @type {HTMLElement[]} */
  const madeInert = []

  const blob = () => new Blob([/** @type {Uint8Array} */ (bytes).slice()], { type: 'application/pdf' })
  const pages = el('div', { class: 'pv-pages' })
  const counter = el('span', { class: 'pv-count', 'aria-live': 'polite' }, 'wird geladen …')
  const status = el('div', { class: 'pv-status', role: 'status' }, el('span', { class: 'pv-spinner', 'aria-hidden': 'true' }), 'Vorschau wird erstellt …')
  const body = el('div', { class: 'pv-body', tabindex: '-1' }, status, pages)
  const zoomOut = el('button', { class: 'pv-icon', type: 'button', 'aria-label': 'Verkleinern', disabled: true, onclick: () => setZoom(-1) }, '−')
  const zoomIn = el('button', { class: 'pv-icon', type: 'button', 'aria-label': 'Vergrößern', disabled: true, onclick: () => setZoom(1) }, '+')
  /** @type {HTMLButtonElement[]} */
  const needsPdf = [zoomOut, zoomIn]

  const close = () => {
    if (closed) return
    closed = true
    // Canvas-Speicher sofort freigeben (iOS hält ihn sonst bis zur nächsten Speicherbereinigung).
    for (const canvas of pages.querySelectorAll('canvas')) { canvas.width = 0; canvas.height = 0 }
    root.remove()
    for (const node of madeInert) node.inert = false
    document.body.classList.remove('pv-open')
    document.removeEventListener('keydown', onKey)
    window.removeEventListener('popstate', onPop)
    observer.disconnect()
    void doc?.destroy()
    if (closeCurrent === close) closeCurrent = undefined
    if (returnFocus?.isConnected) returnFocus.focus()
  }
  const requestClose = () => {
    // Den Verlaufseintrag wieder entfernen, den die Vorschau für die Zurück-Taste angelegt hat.
    if (history.state?.pdfPreview) history.back()
    else close()
  }
  const onPop = () => close()
  /** @param {KeyboardEvent} event */
  const onKey = (event) => {
    if (event.key === 'Escape') requestClose()
    else if ((event.key === '+' || event.key === '=') && !zoomIn.disabled) setZoom(1)
    else if (event.key === '-' && !zoomOut.disabled) setZoom(-1)
  }

  /** @param {1 | -1} step */
  function setZoom(step) {
    zoom = nextZoom(zoom, step)
    pages.style.setProperty('--pv-zoom', String(zoom))
    zoomOut.disabled = zoom === ZOOMS[0]
    zoomIn.disabled = zoom === ZOOMS[ZOOMS.length - 1]
  }

  /** Statt der Seiten eine Meldung, optional mit „In PDF-Ansicht öffnen“. @param {string} text @param {boolean} offerFallback */
  const showProblem = (text, offerFallback) => {
    status.className = 'pv-status problem'
    status.setAttribute('role', 'alert')
    status.replaceChildren(...compact(
      el('span', {}, text),
      offerFallback ? el('button', { class: 'pv-text primary', type: 'button', onclick: () => openPdf(blob()) }, 'In PDF-Ansicht öffnen') : null,
    ))
    counter.textContent = ''
  }

  const actions = options.actions
    ? [
        el('button', { class: 'pv-text', type: 'button', disabled: true, onclick: () => window.print() }, 'Drucken'),
        el('button', { class: 'pv-text primary', type: 'button', disabled: true, onclick: () => { void shareFile(blob(), fileName, options.shareText) } }, 'Teilen'),
      ]
    : []
  needsPdf.push(...actions)
  const confirm = options.confirm
    ? el('button', {
        class: 'pv-confirm',
        type: 'button',
        disabled: true,
        onclick: () => {
          const run = () => void options.confirm?.run()
          // Erst schließen (samt Verlaufseintrag), dann ausführen – sonst käme das
          // Zurückspringen im Verlauf dem nächsten Bildschirm in die Quere.
          if (history.state?.pdfPreview) {
            window.addEventListener('popstate', run, { once: true })
            history.back()
          } else {
            close()
            run()
          }
        },
      }, options.confirm.label)
    : null
  if (confirm) needsPdf.push(confirm)

  const root = el('div', { class: 'pv', role: 'dialog', 'aria-modal': 'true', 'aria-label': options.title ?? 'Vorschau' },
    el('header', { class: 'pv-bar' },
      el('button', { class: 'pv-close', type: 'button', onclick: requestClose }, icon('back', 20), 'Schließen'),
      el('div', { class: 'pv-title' }, el('b', {}, options.title ?? 'Vorschau'), counter),
      el('div', { class: 'pv-tools' }, zoomOut, zoomIn, ...actions)),
    options.hint ? el('p', { class: 'pv-hint' }, options.hint) : null,
    body,
    confirm ? el('footer', { class: 'pv-foot' }, confirm) : null)

  // Aktuelle Seite in der Kopfzeile: die Seite, die in der Mitte des Bildschirms steht.
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting && doc) counter.textContent = `Seite ${entry.target.getAttribute('data-page')} von ${doc.numPages}`
      }
    },
    { root: body, rootMargin: '-50% 0px -50% 0px' },
  )

  // Farben und Größen kommen aus den Design-Tokens; die Vorschau übernimmt das aktuelle Thema.
  const themed = document.querySelector('[data-rt]')
  if (themed instanceof HTMLElement && themed.dataset['rt']) root.dataset['rt'] = themed.dataset['rt']

  // Sofort zeigen. Der Rest der Seite ist solange nicht bedienbar (auch nicht per Tab oder Vorlesefunktion).
  for (const node of document.body.children) {
    if (node instanceof HTMLElement && !node.inert && node.tagName !== 'SCRIPT') { node.inert = true; madeInert.push(node) }
  }
  closeCurrent = close
  document.body.classList.add('pv-open')
  document.body.append(root)
  // Ein Verlaufseintrag, damit die Zurück-Taste die Vorschau schließt – ersetzt eine
  // gerade ersetzte Vorschau ihren Eintrag, kommt kein zweiter dazu.
  if (history.state?.pdfPreview) history.replaceState({ pdfPreview: true }, '')
  else history.pushState({ pdfPreview: true }, '')
  window.addEventListener('popstate', onPop)
  document.addEventListener('keydown', onKey)
  body.focus()

  try {
    bytes = typeof options.bytes === 'function' ? await options.bytes() : options.bytes
  } catch (error) {
    if (!closed) showProblem(`Das PDF konnte nicht erstellt werden: ${message(error)}`, false)
    return
  }
  if (closed) return

  try {
    const lib = await loadPdfjs()
    doc = await lib.getDocument({ data: bytes.slice(), isEvalSupported: false }).promise
  } catch {
    if (!closed) showProblem('Die Vorschau kann auf diesem Gerät nicht angezeigt werden.', true)
    if (confirm) confirm.disabled = false
    return
  }
  if (closed) { void doc.destroy(); return }

  for (const button of needsPdf) button.disabled = false
  setZoom(-1) // setzt die Knöpfe auf Stufe 1
  counter.textContent = `Seite 1 von ${doc.numPages}`

  try {
    const first = await doc.getPage(1)
    const base = first.getViewport({ scale: 1 })
    const width = renderWidth(doc.numPages, base.height / base.width)
    for (let number = 1; number <= doc.numPages; number++) {
      const page = number === 1 ? first : await doc.getPage(number)
      if (closed) return
      const size = page.getViewport({ scale: 1 })
      const viewport = page.getViewport({ scale: width / size.width })
      const canvas = el('canvas', { class: 'pv-canvas', width: Math.round(viewport.width), height: Math.round(viewport.height), role: 'img', 'aria-label': `Seite ${number} von ${doc.numPages}` })
      const sheet = el('div', { class: 'pv-page', 'data-page': String(number), style: `aspect-ratio:${size.width} / ${size.height}` }, canvas)
      pages.append(sheet)
      observer.observe(sheet)
      if (number === 1) status.remove()
      const context = canvas.getContext('2d')
      if (!context) throw new Error('Kein Zeichenbereich verfügbar.')
      await page.render({ canvasContext: context, viewport }).promise
      page.cleanup()
    }
  } catch (error) {
    // Nach dem Schließen bricht pdf.js laufende Seiten ab – das ist kein Fehler.
    if (closed) return
    if (!status.isConnected) body.prepend(status)
    showProblem(`Die Vorschau ist unvollständig: ${message(error)}`, true)
  }
}
