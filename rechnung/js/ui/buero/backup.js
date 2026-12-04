/**
 * Büro – Sicherung: verschlüsselte Sicherung erstellen und teilen, prüfen,
 * einspielen (auch alte Sicherungen der ersten Fassung), automatische
 * Zwischenstände zurückholen, Gerätestatus.
 */

import { backupFileName, exportAll, readBackupFile, reminderState, restoreAll, restoreSnapshot, verifyPayload } from '../../backup.js'
import { WrongPasswordError, encryptJson } from '../../crypto.js'
import { formatDate, todayISO } from '../../format.js'
import { compact, el, openSheet } from '../dom.js'
import { restoreLegacy } from '../import-legacy.js'
import { shareFile } from '../share.js'
import { officeTabs } from './common.js'

/** @typedef {import('../app-state.js').AppState} AppState */

/**
 * Text und Dringlichkeit der Sicherungs-Erinnerung.
 * @param {AppState} app
 * @returns {{ state: 'ok' | 'due' | 'overdue', text: string }}
 */
export function backupReminder(app) {
  const last = app.data.app?.lastBackupAt ?? null
  const state = reminderState(last, todayISO(), app.data.app?.backupEveryDays)
  if (!last) return { state, text: 'Es gibt noch keine Sicherung. Alles liegt nur in diesem Browser.' }
  const days = Math.round((Date.parse(todayISO()) - Date.parse(last.slice(0, 10))) / 86_400_000)
  const when = days <= 0 ? 'heute' : days === 1 ? 'gestern' : `vor ${days} Tagen (${formatDate(last.slice(0, 10))})`
  return { state, text: `Letzte Sicherung ${when}.${state === 'overdue' ? ' Bitte jetzt sichern.' : ''}` }
}

/** @param {unknown} error */
const message = (error) => (error instanceof WrongPasswordError ? error.message : error instanceof Error ? error.message : String(error))

/**
 * Datei auswählen und als Text lesen.
 * @returns {Promise<string | null>}
 */
function pickFile() {
  return new Promise((resolve) => {
    const input = el('input', { type: 'file', accept: '.rsich,.json,application/json,application/octet-stream', hidden: true })
    input.addEventListener('change', async () => {
      const file = input.files?.[0]
      input.remove()
      resolve(file ? await file.text() : null)
    })
    document.body.append(input)
    input.click()
  })
}

/**
 * @param {AppState} app
 * @returns {Promise<HTMLElement>}
 */
export async function renderOfficeBackup(app) {
  const root = el('section', { class: 'view' })
  const reminder = backupReminder(app)
  const snapshots = (await app.repo.all('snapshots')).sort((a, b) => String(b.takenAt).localeCompare(String(a.takenAt)))
  const persisted = (await navigator.storage?.persisted?.().catch(() => false)) ?? false
  const installed = matchMedia('(display-mode: standalone)').matches || /** @type {any} */ (navigator).standalone === true

  const pw1 = el('input', { type: 'password', autocomplete: 'new-password', 'aria-label': 'Passwort' })
  const pw2 = el('input', { type: 'password', autocomplete: 'new-password', 'aria-label': 'Passwort wiederholen' })
  const createStatus = el('p', { class: 'muted', 'aria-live': 'polite' })
  const checkPw = el('input', { type: 'password', autocomplete: 'current-password', 'aria-label': 'Passwort der Sicherung' })
  const checkStatus = el('div', { 'aria-live': 'polite' })

  const create = async () => {
    if (pw1.value.length < 8) {
      createStatus.textContent = 'Bitte ein Passwort mit mindestens 8 Zeichen wählen.'
      return
    }
    if (pw1.value !== pw2.value) {
      createStatus.textContent = 'Die beiden Passwörter stimmen nicht überein.'
      return
    }
    createStatus.textContent = 'Wird verschlüsselt …'
    try {
      const envelope = await encryptJson(await exportAll(app.repo), pw1.value)
      const result = await shareFile(new Blob([JSON.stringify(envelope)], { type: 'application/octet-stream' }), backupFileName(todayISO()))
      if (result === 'cancelled') {
        createStatus.textContent = 'Abgebrochen – es wurde nichts gesichert.'
        return
      }
      await app.save([{ store: 'settings', op: 'put', record: { ...app.data.app, id: 'app', lastBackupAt: new Date().toISOString() } }])
    } catch (error) {
      createStatus.textContent = `Sicherung fehlgeschlagen: ${message(error)}`
    }
  }

  /** @param {boolean} apply */
  const readAndMaybeApply = async (apply) => {
    checkStatus.replaceChildren()
    const text = await pickFile()
    if (text === null) return
    try {
      const result = await readBackupFile(text, checkPw.value || null)
      if (result.kind === 'payload') {
        const check = await verifyPayload(result.payload)
        const plural = (/** @type {number} */ n, /** @type {string} */ one, /** @type {string} */ many) => `${n} ${n === 1 ? one : many}`
        const summary = `${plural(check.counts.invoices, 'Rechnung', 'Rechnungen')}, ${plural(check.counts.customers, 'Kunde', 'Kunden')}, ${plural(check.counts.pdfs, 'PDF', 'PDFs')}`
        if (!check.ok) {
          checkStatus.replaceChildren(el('div', { class: 'card error stack' }, el('b', {}, `Die Sicherung hat Probleme (${summary}):`), el('ul', {}, ...check.problems.map((p) => el('li', {}, p)))))
          return
        }
        if (!apply) {
          checkStatus.replaceChildren(el('p', { class: 'ok-line' }, `✓ Die Sicherung ist lesbar: ${summary}, alle Prüfwerte stimmen.`))
          return
        }
        confirmRestore(summary, async () => {
          const { keptIssued } = await restoreAll(app.repo, result.payload)
          await app.reload()
          app.redraw()
          app.notify(`Sicherung eingespielt. Der vorherige Stand liegt als Zwischenstand bereit.${keptIssued.length > 0 ? ` Neuere Rechnungen bleiben: ${keptIssued.join(', ')}.` : ''}`)
        })
      } else {
        if (!apply) {
          checkStatus.replaceChildren(el('p', { class: 'ok-line' }, '✓ Alte Sicherung der ersten Fassung, lesbar. Beim Einspielen wird sie übernommen.'))
          return
        }
        confirmRestore('alte Sicherung der ersten Fassung', async () => {
          const { warnings, keptIssued } = await restoreLegacy(app, result.raw, app.data.app?.deviceId ?? 'gerät')
          app.redraw()
          app.notify(`Alte Sicherung übernommen.${keptIssued.length > 0 ? ` Neuere Rechnungen bleiben: ${keptIssued.join(', ')}.` : ''}${warnings.length > 0 ? ` ${warnings.length} Hinweise.` : ''}`)
        })
      }
    } catch (error) {
      checkStatus.replaceChildren(el('p', { class: 'card error' }, message(error)))
    }
  }

  /** @param {string} what @param {() => Promise<void>} run */
  const confirmRestore = (what, run) => {
    const close = openSheet(el('div', { class: 'stack' },
      el('h2', {}, 'Sicherung einspielen?'),
      el('p', {}, `Ersetzt die Daten in diesem Browser durch: ${what}. Erstellte Rechnungen, die in der Sicherung fehlen, bleiben mit ihrem PDF erhalten. Vorher wird automatisch ein Zwischenstand angelegt.`),
      el('button', {
        class: 'btn primary',
        type: 'button',
        onclick: async () => {
          close()
          try {
            await run()
          } catch (error) {
            checkStatus.replaceChildren(el('p', { class: 'card error' }, `Nicht eingespielt: ${message(error)}`))
          }
        },
      }, 'Einspielen'),
      el('button', { class: 'btn', type: 'button', onclick: () => close() }, 'Abbrechen')))
  }

  /** @param {any} snapshot */
  const confirmSnapshot = (snapshot) => {
    const close = openSheet(el('div', { class: 'stack' },
      el('h2', {}, 'Zwischenstand zurückholen?'),
      el('p', {}, `Stammdaten, offene Rechnungen und Zahlungen werden auf den Stand vom ${new Date(snapshot.takenAt).toLocaleString('de-DE')} gesetzt. Erstellte Rechnungen bleiben immer erhalten. Vorher entsteht ein neuer Zwischenstand.`),
      el('button', {
        class: 'btn primary',
        type: 'button',
        onclick: async () => {
          close()
          const { keptIssued } = await restoreSnapshot(app.repo, snapshot.id)
          await app.reload()
          app.redraw()
          app.notify(`Zwischenstand zurückgeholt.${keptIssued.length > 0 ? ` Erstellte Rechnungen bleiben: ${keptIssued.join(', ')}.` : ''}`)
        },
      }, 'Zurückholen'),
      el('button', { class: 'btn', type: 'button', onclick: () => close() }, 'Abbrechen')))
  }

  root.append(...compact(
    officeTabs('sicherung'),
    el('h1', {}, 'Sicherung'),
    el('div', { class: `card banner ${reminder.state === 'ok' ? 'info' : reminder.state === 'due' ? 'warn' : 'error'}` }, el('span', {}, reminder.text)),
    el('div', { class: 'card stack' },
      el('h2', {}, 'Verschlüsselte Sicherung erstellen'),
      el('p', { class: 'muted' }, 'Enthält alles: Stammdaten, Rechnungen, Zahlungen und alle PDFs. Ohne Passwort lässt sie sich nicht öffnen – auch nicht von dir. Passwort sicher aufbewahren.'),
      el('div', { class: 'fields' }, el('label', { class: 'field' }, el('span', { class: 'field-label' }, 'Passwort'), pw1), el('label', { class: 'field' }, el('span', { class: 'field-label' }, 'Passwort wiederholen'), pw2)),
      el('button', { class: 'btn primary', type: 'button', onclick: create }, 'Sicherung erstellen und teilen'),
      createStatus,
      el('small', {}, 'Leg die Datei an einen zweiten Ort: Cloud, Mail an dich selbst oder USB-Stick.')),
    el('div', { class: 'card stack' },
      el('h2', {}, 'Sicherung prüfen oder einspielen'),
      el('label', { class: 'field' }, el('span', { class: 'field-label' }, 'Passwort der Sicherung'), checkPw),
      el('div', { class: 'row' },
        el('button', { class: 'btn', type: 'button', onclick: () => readAndMaybeApply(false) }, 'Sicherung prüfen …'),
        el('button', { class: 'btn', type: 'button', onclick: () => readAndMaybeApply(true) }, 'Sicherung einspielen …')),
      checkStatus,
      el('small', {}, 'Prüfen verändert nichts. Ein Backup, das nie zurückgespielt wurde, ist nur eine Hoffnung – prüf ab und zu eine Datei.')),
    el('div', { class: 'card stack' },
      el('h2', {}, 'Automatische Zwischenstände'),
      ...(snapshots.length === 0
        ? [el('p', { class: 'muted' }, 'Noch keine.')]
        : snapshots.slice(0, 10).map((s) => el('div', { class: 'row' },
            el('span', { style: 'flex:1' }, `${new Date(s.takenAt).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })} · ${s.reason}`),
            el('button', { class: 'btn small', type: 'button', onclick: () => confirmSnapshot(s) }, 'Zurückholen')))),
      el('small', {}, `Die letzten 30 bleiben im Gerät${snapshots.length > 10 ? ` (angezeigt: 10 von ${snapshots.length})` : ''} – gegen eigene Fehler, nicht gegen Handyverlust.`)),
    el('div', { class: 'card stack' },
      el('h2', {}, 'Gerät'),
      el('p', { class: persisted ? 'ok-line' : 'muted' }, persisted ? '✓ Dauerhafter Speicher erlaubt' : '✗ Dauerhafter Speicher nicht bestätigt – der Browser darf Daten bei Platzmangel löschen.'),
      el('p', { class: installed ? 'ok-line' : 'muted' }, installed ? '✓ Als App installiert' : '✗ Nicht als App installiert'),
      el('small', {}, 'Auf dem iPhone ist die Installation (Teilen → Zum Home-Bildschirm) Pflicht: Sonst löscht Safari die Daten nach 7 Tagen ohne Nutzung.')),
  ))
  return root
}
