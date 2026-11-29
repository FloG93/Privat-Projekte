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
