/**
 * Vorschau im Vollbild: zeigt die PDF-Datei selbst an (nicht eine Nachbildung),
 * also genau das, was später verschickt oder gedruckt wird. Seiten stehen
 * untereinander wie in einer Druckansicht, mit Zoom, Drucken und Teilen.
 *
 * Gerendert wird mit pdf.js (vendor/pdfjs), das erst beim Öffnen geladen wird.
 * Geht das nicht (z. B. alter Browser), fällt es auf das normale Öffnen des
 * PDFs zurück. Kein DOM-Zugriff auf Modulebene.
 */

import { el } from './dom.js'
import { icon } from './icons.js'
import { openPdf, shareFile } from './share.js'

/**
 * @typedef {object} PreviewOptions
 * @property {Uint8Array} bytes die PDF-Datei
 * @property {string} fileName Dateiname beim Teilen/Speichern
 * @property {string} [title] Titel oben, Standard Vorschau
 * @property {string} [hint] Hinweis unter der Leiste (z. B. noch nicht erstellt)
 * @property {boolean} [actions] Drucken und Teilen anbieten (erst für fertige Rechnungen)
 */

/** Breite, in der die Seiten gerendert werden (Pixel): scharf beim Zoomen und Drucken. */
export const RENDER_WIDTH = 2000
/** Zoomstufen als Vielfache der Bildschirmbreite. */
export const ZOOMS = [1, 1.5, 2, 3]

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

/** @type {(() => void) | undefined} */
let closeCurrent

/**
 * Öffnet die Vorschau.
 * @param {PreviewOptions} options
 * @returns {Promise<void>} fertig, sobald die Vorschau steht (nicht erst beim Schließen)
 */
export async function openPdfPreview(options) {
  closeCurrent?.()
  const { bytes, fileName } = options
  const fallback = () => openPdf(new Blob([bytes.slice()], { type: 'application/pdf' }))

  let doc
  try {
    const lib = await loadPdfjs()
    doc = await lib.getDocument({ data: bytes.slice(), isEvalSupported: false }).promise
  } catch {
    fallback()
    return
  }

  let zoom = 1
  const pages = el('div', { class: 'pv-pages' })
  const counter = el('span', { class: 'pv-count', 'aria-live': 'polite' }, `Seite 1 von ${doc.numPages}`)
  const body = el('div', { class: 'pv-body', tabindex: '0' }, pages)
  const zoomOut = el('button', { class: 'pv-icon', type: 'button', 'aria-label': 'Verkleinern', onclick: () => setZoom(-1) }, '−')
  const zoomIn = el('button', { class: 'pv-icon', type: 'button', 'aria-label': 'Vergrößern', onclick: () => setZoom(1) }, '+')
  const close = () => {
    root.remove()
    document.body.classList.remove('pv-open')
    document.removeEventListener('keydown', onKey)
    window.removeEventListener('popstate', onPop)
    observer.disconnect()
    doc.destroy()
    if (closeCurrent === close) closeCurrent = undefined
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
  }

  /** @param {1 | -1} step */
  function setZoom(step) {
    zoom = nextZoom(zoom, step)
    applyZoom()
  }

  function applyZoom() {
    pages.style.setProperty('--pv-zoom', String(zoom))
    zoomOut.disabled = zoom === ZOOMS[0]
    zoomIn.disabled = zoom === ZOOMS[ZOOMS.length - 1]
  }

  const bar = el('header', { class: 'pv-bar' },
    el('button', { class: 'pv-close', type: 'button', onclick: requestClose }, icon('back', 20), 'Schließen'),
    el('div', { class: 'pv-title' }, el('b', {}, options.title ?? 'Vorschau'), counter),
    el('div', { class: 'pv-tools' },
      zoomOut,
      zoomIn,
      ...(options.actions
        ? [
            el('button', { class: 'pv-text', type: 'button', onclick: () => window.print() }, 'Drucken'),
            el('button', { class: 'pv-text primary', type: 'button', onclick: async () => { await shareFile(new Blob([bytes.slice()], { type: 'application/pdf' }), fileName) } }, 'Teilen'),
          ]
        : [])))
  const root = el('div', { class: 'pv', role: 'dialog', 'aria-modal': 'true', 'aria-label': options.title ?? 'Vorschau' },
    bar,
    options.hint ? el('p', { class: 'pv-hint' }, options.hint) : null,
    body)

  // Aktuelle Seite in der Kopfzeile: die Seite, die in der Mitte des Bildschirms steht.
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) counter.textContent = `Seite ${entry.target.getAttribute('data-page')} von ${doc.numPages}`
      }
    },
    { root: body, rootMargin: '-50% 0px -50% 0px' },
  )

  // Farben und Größen kommen aus den Design-Tokens; die Vorschau übernimmt das aktuelle Thema.
  const themed = document.querySelector('[data-rt]')
  if (themed instanceof HTMLElement && themed.dataset['rt']) root.dataset['rt'] = themed.dataset['rt']

  closeCurrent = close
  document.body.classList.add('pv-open')
  document.body.append(root)
  history.pushState({ pdfPreview: true }, '')
  window.addEventListener('popstate', onPop)
  document.addEventListener('keydown', onKey)
  applyZoom()
  body.focus()

  for (let number = 1; number <= doc.numPages; number++) {
    const page = await doc.getPage(number)
    const base = page.getViewport({ scale: 1 })
    const viewport = page.getViewport({ scale: RENDER_WIDTH / base.width })
    const canvas = el('canvas', { class: 'pv-canvas', width: Math.round(viewport.width), height: Math.round(viewport.height), role: 'img', 'aria-label': `Seite ${number}` })
    const sheet = el('div', { class: 'pv-page', 'data-page': String(number), style: `aspect-ratio:${base.width} / ${base.height}` }, canvas)
    pages.append(sheet)
    observer.observe(sheet)
    const context = canvas.getContext('2d')
    if (context) await page.render({ canvasContext: context, viewport }).promise
    page.cleanup()
    if (!root.isConnected) return
  }
}
