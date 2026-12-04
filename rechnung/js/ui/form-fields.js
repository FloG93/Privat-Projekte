/**
 * Formularfelder, die beim Tippen speichern (kurz verzögert) und spätestens
 * beim Verlassen des Feldes – ohne Neuzeichnen, damit der Cursor bleibt.
 * Genutzt von Stammdaten und Einstellungen.
 */

import { el } from './dom.js'

/**
 * Speichert verzögert; `flush` sofort (beim Verlassen des Feldes).
 * @param {() => Promise<void>} run
 * @param {number} [ms]
 */
export function debounce(run, ms = 400) {
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timer
  return {
    schedule() {
      clearTimeout(timer)
      timer = setTimeout(() => void run(), ms)
    },
    flush() {
      clearTimeout(timer)
      void run()
    },
  }
}

/**
 * Textfeld, das in ein Objekt schreibt und verzögert speichert.
 * @param {string} label
 * @param {string} value
 * @param {(text: string) => void} write
 * @param {{ schedule: () => void, flush: () => void }} saver
 * @param {{ mode?: string, hint?: string, multiline?: boolean, describedBy?: string, rows?: number }} [opts]
 */
export function textField(label, value, write, saver, opts = {}) {
  const input = opts.multiline ? el('textarea', { rows: opts.rows ?? 2 }) : el('input', { type: 'text', inputmode: opts.mode ?? false, autocomplete: 'off' })
  input.value = value
  input.addEventListener('input', () => {
    write(input.value)
    saver.schedule()
  })
  input.addEventListener('blur', () => saver.flush())
  return el('label', { class: 'field' }, el('span', { class: 'field-label' }, label), input, opts.hint ? el('small', {}, opts.hint) : null)
}

