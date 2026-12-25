/**
 * Kleine DOM-Helfer. Kein DOM-Zugriff auf Modulebene – die Datei lässt sich
 * in Node importieren.
 */

/**
 * Baut ein Element. `class` setzt die Klasse, `on…` hängt Ereignisse an,
 * `true` setzt ein Attribut ohne Wert, `false`/`null` lässt es weg.
 * @template {keyof HTMLElementTagNameMap} K
 * @param {K} tag
 * @param {Record<string, any>} [attrs]
 * @param {...(Node | string | null | false | undefined)} children
 * @returns {HTMLElementTagNameMap[K]}
 */
export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag)
  for (const [key, value] of Object.entries(attrs)) {
    if (value === false || value === null || value === undefined) continue
    if (key === 'class') node.className = value
    else if (key.startsWith('on') && typeof value === 'function') node.addEventListener(key.slice(2), value)
    else if (key === 'value' && 'value' in node) /** @type {HTMLInputElement} */ (node).value = value
    else node.setAttribute(key, value === true ? '' : String(value))
  }
  for (const child of children) {
    if (child === null || child === false || child === undefined) continue
    node.append(child)
  }
  return node
}

/**
 * Beschriftetes Feld: Label oben, Eingabe darunter, optional ein Hinweis.
 * @param {string} label
 * @param {HTMLElement} input
 * @param {string} [hint]
 * @returns {HTMLLabelElement}
 */
export function field(label, input, hint) {
  return el(
    'label',
    { class: 'field' },
    el('span', { class: 'field-label' }, label),
    input,
    hint ? el('small', {}, hint) : null,
  )
}

/**
 * Textfeld, das bei jeder Eingabe `onInput` mit dem Text aufruft.
 * Zahlenfelder immer als Text mit `inputmode="decimal"` (deutsches Komma).
 * @param {object} options
 * @param {string} options.value
 * @param {(text: string) => void} options.onInput
 * @param {string} [options.placeholder]
 * @param {'text' | 'decimal' | 'email' | 'tel' | 'numeric'} [options.mode]
 * @param {string} [options.autocomplete]
 * @returns {HTMLInputElement}
 */
export function textInput({ value, onInput, placeholder, mode = 'text', autocomplete = 'off' }) {
  const input = el('input', {
    type: 'text',
    value,
    placeholder,
    inputmode: mode === 'text' ? false : mode,
    autocomplete,
    spellcheck: false,
  })
  input.addEventListener('input', () => onInput(input.value))
  return input
}

/**
 * Mehrzeiliges Textfeld.
 * @param {object} options
 * @param {string} options.value
 * @param {(text: string) => void} options.onInput
 * @param {number} [options.rows]
 * @param {string} [options.placeholder]
 * @returns {HTMLTextAreaElement}
 */
export function textArea({ value, onInput, rows = 3, placeholder }) {
  const area = el('textarea', { rows, placeholder })
  area.value = value
  area.addEventListener('input', () => onInput(area.value))
  return area
}

/**
 * Bietet einen Text als Datei zum Speichern an.
 * @param {Blob} blob
 * @param {string} fileName
 */
export function downloadBlob(blob, fileName) {
  const url = URL.createObjectURL(blob)
  const link = el('a', { href: url, download: fileName })
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

/**
 * Liest `window.jspdf.jsPDF`, die per <script> geladene PDF-Bibliothek.
 * @returns {JsPdfConstructor}
 */
export function jsPdf() {
  const lib = window.jspdf
  if (!lib) throw new Error('Die PDF-Bibliothek wurde nicht geladen. Bitte die Seite neu laden.')
  return lib.jsPDF
}

/**
 * Öffnet ein Blatt von unten (Stammdaten, Position ändern, Rückfragen).
 * Schließt über den Hintergrund, Escape, die Zurück-Taste des Handys oder die
 * zurückgegebene Funktion. Für die Zurück-Taste legt jedes Blatt einen
 * Verlaufseintrag mit eigener Kennung an.
 * @param {Node} content
 * @param {() => void} [onClose]
 * @returns {() => void} schließt das Blatt
 */
export function openSheet(content, onClose) {
  // Doppeltipp: kein zweites Blatt direkt über dem ersten.
  if (lastSheet && performance.now() - lastSheet.at < 400 && lastSheet.isOpen()) return lastSheet.close
  const root = document.querySelector('#sheet-root') ?? document.body
  const panel = el('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true' }, el('div', { class: 'sheet-inner' }, content))
  const scrim = el('div', { class: 'scrim' })
  const id = `${Date.now()}-${++sheetCount}`
  let open = true
  /** @param {boolean} [viaBack] die Zurück-Taste hat den Verlaufseintrag schon entfernt */
  const shut = (viaBack = false) => {
    if (!open) return
    open = false
    sheets.splice(sheets.findIndex((s) => s.id === id), 1)
    scrim.remove()
    panel.remove()
    document.removeEventListener('keydown', onKey)
    onClose?.()
    // Eintrag wieder entfernen – erst danach, falls derselbe Tipp noch auf eine
    // andere Seite führt (dann liegt er schon darunter und bleibt).
    if (!viaBack) setTimeout(() => { if (history.state?.sheet === id) history.back() })
  }
  const close = () => shut()
  /** @param {KeyboardEvent} event */
  const onKey = (event) => {
    if (event.key === 'Escape' && sheets.at(-1)?.id === id) close()
  }
  scrim.addEventListener('click', close)
  document.addEventListener('keydown', onKey)
  root.append(scrim, panel)
  if (sheetCount === 1) window.addEventListener('popstate', onSheetBack)
  history.pushState({ sheet: id }, '')
  sheets.push({ id, shut })
  const first = panel.querySelector('input, select, textarea, button')
  if (first instanceof HTMLElement) first.focus()
  lastSheet = { at: performance.now(), close, isOpen: () => open }
  return close
}

/** Offene Blätter, das oberste zuletzt. @type {{ id: string, shut: (viaBack?: boolean) => void }[]} */
const sheets = []
let sheetCount = 0

/** Zurück-Taste oder Seitenwechsel: schließt alle Blätter über dem jetzigen Eintrag. */
function onSheetBack() {
  const current = history.state?.sheet
  const index = sheets.findIndex((s) => s.id === current)
  if (current && index < 0) {
    // Eintrag eines längst geschlossenen Blatts: überspringen, sonst täte die Taste scheinbar nichts.
    history.back()
    return
  }
  for (const sheet of sheets.slice(index + 1).reverse()) sheet.shut(true)
}

/** Zuletzt geöffnetes Blatt (für den Doppeltipp-Schutz in `openSheet`). */
/** @type {{ at: number, close: () => void, isOpen: () => boolean } | null} */
let lastSheet = null

/**
 * Knopf-Aktion mit Doppeltipp-Schutz: Solange sie läuft, sind weitere Tipps
 * wirkungslos und der Knopf ist gesperrt (Handschuh, ruckelndes Handy). Mit
 * `keep` bleibt er nach Erfolg gesperrt – für Aktionen, nach denen die Seite
 * wechselt (sonst träfe ein später Tipp den noch stehenden Knopf).
 * Gibt `run` `false` zurück (z. B. Eingabe fehlt), ist der Knopf sofort wieder frei.
 * @template {any[]} A
 * @param {(...args: A) => unknown} run
 * @param {{ keep?: boolean }} [opts]
 * @returns {(...args: A) => Promise<void>}
 */
export function once(run, opts = {}) {
  let busy = false
  return async (...args) => {
    if (busy) return
    busy = true
    const event = args[0]
    const button = event instanceof Event && event.currentTarget instanceof HTMLButtonElement ? event.currentTarget : null
    if (button) button.disabled = true
    let ok = false
    try {
      ok = (await run(...args)) !== false
    } finally {
      if (!ok || !opts.keep) {
        busy = false
        if (button) button.disabled = false
      }
    }
  }
}

/** @type {ReturnType<typeof setTimeout> | undefined} */
let toastTimer

/**
 * Kurze Meldung unten, optional mit großem „Rückgängig“.
 * @param {string} text
 * @param {{ label: string, run: () => void } | undefined} [undo]
 * @param {number} [ms]
 */
export function toast(text, undo, ms = 8000) {
  const box = document.querySelector('#toast')
  if (!(box instanceof HTMLElement)) return
  clearTimeout(toastTimer)
  box.replaceChildren(
    el('span', {}, text),
    ...(undo
      ? [
          el('button', {
            type: 'button',
            class: 'toast-undo',
            onclick: () => {
              box.hidden = true
              clearTimeout(toastTimer)
              undo.run()
            },
          }, undo.label),
        ]
      : []),
  )
  box.hidden = false
  toastTimer = setTimeout(() => {
    box.hidden = true
  }, ms)
}

/**
 * Lässt leere Einträge weg – für `append` und `replaceChildren`, die kein
 * `null` annehmen.
 * @param {...(Node | string | null | false | undefined)} items
 * @returns {(Node | string)[]}
 */
export function compact(...items) {
  return /** @type {(Node | string)[]} */ (items.filter((item) => item !== null && item !== false && item !== undefined))
}

/**
 * Kurzes Vibrieren als Bestätigung (nur Android; iPhones können das im Browser
 * nicht). Nur bei wichtigen Schritten aufrufen, nicht bei jedem Tipp.
 * @param {{ data: { app: { haptics?: boolean } | null } }} app
 */
export function haptic(app) {
  if (app.data.app?.haptics === false) return
  try {
    navigator.vibrate?.(18)
  } catch {
    // Kein Vibrieren möglich – kein Grund für einen Fehler.
  }
}
