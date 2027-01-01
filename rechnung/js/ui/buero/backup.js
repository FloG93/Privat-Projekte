/**
 * Büro – Sicherung: verschlüsselte Sicherung erstellen und teilen, prüfen,
 * einspielen (auch alte Sicherungen der ersten Fassung), automatische
 * Zwischenstände zurückholen, Gerätestatus.
 */

import { backupFileName, exportAll, readBackupFile, reminderState, restoreAll, restoreSnapshot, verifyPayload } from '../../backup.js'
import { WrongPasswordError, encryptJson } from '../../crypto.js'
import { formatDate, localDate, todayISO } from '../../format.js'
import { compact, el, once, openSheet } from '../dom.js'
import { restoreLegacy } from '../import-legacy.js'
import { saveFile, shareFile } from '../share.js'
import { officeTabs } from './common.js'
import { archiveInvoices, archiveYears, buildArchive } from '../../archive.js'
import { fileChange, unfiledInvoices } from '../../filing.js'
import { unfiledBanner } from '../filing-ui.js'
import { nasStatus } from '../nas-ui.js'
import { routeHash } from '../router.js'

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
  const day = localDate(last)
  const days = Math.round((Date.parse(todayISO()) - Date.parse(day)) / 86_400_000)
  const when = days <= 0 ? 'heute' : days === 1 ? 'gestern' : `vor ${days} Tagen (${formatDate(day)})`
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
    const input = el('input', { type: 'file', accept: '.rsich,.txt,.json,text/plain,application/json,application/octet-stream', hidden: true })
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

  /** @param {'share' | 'save'} how */
  const create = async (how) => {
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
      // Als Text: nur so bietet Android das Teilen-Menü (Drive) an.
      const blob = new Blob([JSON.stringify(envelope)], { type: 'text/plain' })
      const name = backupFileName(todayISO())
      const result = how === 'share' ? await shareFile(blob, name) : await saveFile(blob, name)
      if (result === 'cancelled') {
        createStatus.textContent = 'Abgebrochen – es wurde nichts gesichert.'
        return
      }
      const { savedBackup: _old, ...device } = app.data.app ?? {}
      void _old
      const at = new Date().toISOString()
      // Nur geteilt heißt: verlässt das Gerät. Gespeichert zählt erst nach der Rückfrage (savedBackupBox).
      await app.save([{ store: 'settings', op: 'put', record: { ...device, id: 'app', ...(result === 'shared' ? { lastBackupAt: at } : { savedBackup: { at, name } }) } }])
      if (result !== 'shared') app.notify(result === 'downloaded' ? `Gespeichert im Download-Ordner: ${name}` : 'Sicherung gespeichert.')
    } catch (error) {
      createStatus.textContent = `Sicherung fehlgeschlagen: ${message(error)}`
    }
  }
  const createShared = once(() => create('share'))
  const createSaved = once(() => create('save'))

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
          await app.refresh()
          app.notify(`Sicherung eingespielt. Der vorherige Stand liegt als Zwischenstand bereit.${keptIssued.length > 0 ? ` Neuere Rechnungen bleiben: ${keptIssued.join(', ')}.` : ''}`)
        })
      } else {
        if (!apply) {
          checkStatus.replaceChildren(el('p', { class: 'ok-line' }, '✓ Alte Sicherung der ersten Fassung, lesbar. Beim Einspielen wird sie übernommen.'))
          return
        }
        confirmRestore('alte Sicherung der ersten Fassung', async () => {
          const { warnings, keptIssued } = await restoreLegacy(app, result.raw, app.data.app?.deviceId ?? 'gerät')
          await app.refresh()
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
          await app.refresh()
          app.notify(`Zwischenstand zurückgeholt.${keptIssued.length > 0 ? ` Erstellte Rechnungen bleiben: ${keptIssued.join(', ')}.` : ''}`)
        },
      }, 'Zurückholen'),
      el('button', { class: 'btn', type: 'button', onclick: () => close() }, 'Abbrechen')))
  }

  root.append(...compact(
    officeTabs('sicherung'),
    el('h1', {}, 'Sicherung'),
    levelsOverview(app, reminder, persisted),
    archiveCard(app),
    nasCard(app),
    el('div', { class: 'card stack' },
      el('h2', {}, '2 · Verschlüsselte Komplettsicherung'),
      el('div', { class: `banner-line ${reminder.state}` }, reminder.text),
      el('p', { class: 'muted' }, 'Enthält alles: Stammdaten, Rechnungen, Zahlungen und alle PDFs. Ohne Passwort lässt sie sich nicht öffnen – auch nicht von dir. Passwort sicher aufbewahren.'),
      el('div', { class: 'fields' }, el('label', { class: 'field' }, el('span', { class: 'field-label' }, 'Passwort'), pw1), el('label', { class: 'field' }, el('span', { class: 'field-label' }, 'Passwort wiederholen'), pw2)),
      el('button', { class: 'btn primary', type: 'button', onclick: createShared }, 'Sicherung erstellen und teilen'),
      el('button', { class: 'btn', type: 'button', onclick: createSaved }, 'Sicherung auf dem Handy speichern'),
      createStatus,
      savedBackupBox(app),
      el('small', {}, '„Teilen“: im Menü Google Drive, Synology Drive o. Ä. wählen. „Auf dem Handy speichern“: die Datei landet im Download-Ordner – von dort mit dem Dateimanager aufs NAS oder einen USB-Stick kopieren, sonst ist sie mit dem Handy weg; erst dann zählt sie als Sicherung. Die Datei endet auf .rsich.txt, ist aber verschlüsselt.')),
    el('div', { class: 'card stack' },
      el('h2', {}, 'Sicherung prüfen oder einspielen'),
      el('label', { class: 'field' }, el('span', { class: 'field-label' }, 'Passwort der Sicherung'), checkPw),
      el('div', { class: 'row' },
        el('button', { class: 'btn', type: 'button', onclick: () => readAndMaybeApply(false) }, 'Sicherung prüfen …'),
        el('button', { class: 'btn', type: 'button', onclick: () => readAndMaybeApply(true) }, 'Sicherung einspielen …')),
      checkStatus,
      el('small', {}, 'Prüfen verändert nichts. Ein Backup, das nie zurückgespielt wurde, ist nur eine Hoffnung – prüf ab und zu eine Datei.')),
    el('div', { class: 'card stack' },
      el('h2', {}, '3 · Automatische Zwischenstände'),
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

/**
 * Kurzer Stand der NAS-Ablage; eingerichtet wird sie in den Einstellungen.
 * @param {AppState} app
 * @returns {HTMLElement | null}
 */
function nasCard(app) {
  if (!app.nas) return null
  const status = nasStatus(app.nas)
  return el('div', { class: 'card stack' },
    el('h2', {}, 'Automatisch aufs eigene NAS'),
    el('p', { class: status ? (status.ok ? 'ok-line' : 'card error') : 'muted' }, status?.text ?? 'Sichert ohne Zutun auf dein NAS oder einen eigenen Server, verschlüsselt. Ersetzt Punkt 2, sobald es läuft.'),
    el('a', { class: 'btn', href: routeHash({ area: 'einstellungen', screen: 'gruppe', params: { section: 'nas' } }) }, status ? 'NAS-Ablage öffnen' : 'Einrichten'))
}

/**
 * Rückfrage nach „Auf dem Handy speichern“: Erst wenn die Datei auch woanders
 * liegt, zählt sie als Sicherung und die Erinnerung verstummt. Bleibt stehen
 * (auch nach einem Neustart), bis sie beantwortet oder neu gesichert ist.
 * @param {AppState} app
 * @returns {HTMLElement | null}
 */
function savedBackupBox(app) {
  const saved = app.data.app?.savedBackup
  if (!saved) return null
  return el('div', { class: 'card banner warn', role: 'status', style: 'flex-direction:column;align-items:stretch' },
    el('span', {}, el('b', {}, 'Liegt die Datei schon außerhalb des Handys?'), ` ${saved.name} vom ${new Date(saved.at).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })}. Kopiere sie aufs NAS, in Drive oder auf einen USB-Stick – sonst ist sie mit dem Handy weg.`),
    el('button', {
      class: 'btn small primary',
      type: 'button',
      onclick: once(async () => {
        const { savedBackup: _done, ...device } = app.data.app ?? {}
        void _done
        // Es zählt der Zeitpunkt der Datei, nicht der des Bestätigens – und nie ein älterer als der bekannte.
        const last = app.data.app?.lastBackupAt
        await app.save([{ store: 'settings', op: 'put', record: { ...device, id: 'app', lastBackupAt: last && last > saved.at ? last : saved.at } }])
        app.notify('Sicherung vermerkt.')
      }, { keep: true }),
    }, 'Ja, liegt woanders'))
}

/**
 * Drei Ebenen auf einen Blick, je mit Ampel.
 * @param {AppState} app
 * @param {{ state: 'ok' | 'due' | 'overdue', text: string }} reminder
 * @param {boolean} persisted
 */
function levelsOverview(app, reminder, persisted) {
  const issued = app.data.invoices.filter((i) => i.status === 'issued' && i.pdfId)
  const unfiled = unfiledInvoices(app.data.invoices, app.data.filing).length
  /** @param {'ok' | 'due' | 'overdue'} state @param {string} title @param {string} text */
  const row = (state, title, text) => el('li', { class: `level ${state}` }, el('span', { class: 'level-dot', 'aria-hidden': 'true' }), el('span', {}, el('b', {}, title), el('span', { class: 'muted' }, text)))
  return el('ul', { class: 'card levels', 'aria-label': 'Sicherungsebenen' },
    row(unfiled === 0 ? 'ok' : 'due', '1 · Rechnungen abgelegt', issued.length === 0 ? 'Noch keine erstellten Rechnungen.' : unfiled === 0 ? `Alle ${issued.length} liegen außerhalb des Handys.` : `${issued.length - unfiled} von ${issued.length} – ${unfiled} fehlen noch.`),
    row(reminder.state, '2 · Komplettsicherung', reminder.text),
    row(persisted ? 'ok' : 'due', '3 · Dieses Gerät', persisted ? 'Dauerhafter Speicher zugesagt, Zwischenstände laufen.' : 'Dauerhafter Speicher nicht zugesagt – Ebene 1 und 2 sind umso wichtiger.'))
}

/** Gewähltes Jahr fürs Archiv (`null`: alle), bleibt beim Neuzeichnen. */
/** @type {{ year: string | null | undefined }} */
const archiveView = { year: undefined }

/**
 * Ebene 1: einzelne PDFs ablegen und das Archiv als ZIP.
 * @param {AppState} app
 */
function archiveCard(app) {
  const years = archiveYears(app.data.invoices)
  if (archiveView.year === undefined || (archiveView.year !== null && !years.includes(archiveView.year))) archiveView.year = years[0] ?? null
  const status = el('div', { class: 'stack', 'aria-live': 'polite' })
  const choose = el('div', { class: 'chips', role: 'group', 'aria-label': 'Jahr' })
  const build = el('button', { class: 'btn', type: 'button' }, 'ZIP erstellen')
  const drawChips = () => {
    choose.replaceChildren(...[...years, null].map((y) => el('button', {
      class: 'chip',
      type: 'button',
      'aria-pressed': String(archiveView.year === y),
      onclick: () => { archiveView.year = y; status.replaceChildren(); drawChips() },
    }, y ?? 'Alle Jahre')))
    const n = archiveInvoices(app.data.invoices, archiveView.year ?? null).length
    build.textContent = `ZIP erstellen (${n} ${n === 1 ? 'Rechnung' : 'Rechnungen'})`
    build.disabled = n === 0
  }
  build.addEventListener('click', async () => {
    build.disabled = true
    status.replaceChildren(el('p', { class: 'muted' }, 'Wird gepackt und geprüft …'))
    try {
      const archive = await buildArchive({
        invoices: app.data.invoices,
        payments: app.data.payments,
        year: archiveView.year ?? null,
        today: todayISO(),
        getPdf: (id) => app.repo.get('pdfs', id),
      })
      const blob = new Blob([archive.bytes], { type: 'application/zip' })
      const mb = (archive.bytes.length / 1_048_576).toFixed(1).replace('.', ',')
      const toMark = archive.included.filter((id) => !app.data.filing.filed[id])
      const mark = el('button', {
        class: 'btn small',
        type: 'button',
        onclick: once(async () => {
          await app.save([fileChange(app.data.filing, toMark, 'zip')])
          app.notify(`${toMark.length} ${toMark.length === 1 ? 'Rechnung' : 'Rechnungen'} als abgelegt vermerkt.`)
        }, { keep: true }),
      }, `ZIP liegt sicher – ${toMark.length} als abgelegt vermerken`)
      const markNote = el('p', { class: 'muted' })
      const save = el('button', {
        class: 'btn primary',
        type: 'button',
        onclick: once(async () => {
          const result = await shareFile(blob, archive.fileName)
          if (result === 'cancelled') return
          save.textContent = result === 'shared' ? '✓ Geteilt' : '✓ Heruntergeladen'
          if (toMark.length === 0) return
          markNote.textContent = result === 'downloaded' ? 'Die ZIP liegt jetzt im Download-Ordner. Erst wenn sie in Drive, auf einem USB-Stick o. Ä. liegt, gilt sie als abgelegt:' : 'Wenn die ZIP angekommen ist:'
          if (!mark.isConnected) status.append(markNote, mark)
        }),
      }, `ZIP speichern (${mb} MB)`)
      status.replaceChildren(...compact(
        el('p', { class: archive.problems.length > 0 ? 'muted' : 'ok-line' }, `${archive.problems.length > 0 ? '' : '✓ '}${archive.included.length} PDFs geprüft und gepackt, dazu Rechnungsliste (Excel) und Prüfsummen.`),
        archive.problems.length > 0 ? el('div', { class: 'card error stack' }, el('b', {}, 'Auffälligkeiten (stehen auch in PROBLEME.txt):'), el('ul', {}, ...archive.problems.map((p) => el('li', {}, p)))) : null,
        save,
      ))
    } catch (error) {
      status.replaceChildren(el('p', { class: 'card error' }, `ZIP nicht erstellt: ${message(error)}`))
    } finally {
      build.disabled = false
    }
  })
  drawChips()
  return el('div', { class: 'card stack' },
    el('h2', {}, '1 · Rechnungen ablegen'),
    el('p', { class: 'muted' }, 'Jede erstellte Rechnung einmal außerhalb des Handys speichern (Google Drive, Dropbox, Mail an dich selbst). Die PDFs sind dort ohne App und ohne Passwort lesbar.'),
    unfiledBanner(app) ?? el('p', { class: 'ok-line' }, '✓ Alle erstellten Rechnungen sind abgelegt.'),
    el('h3', {}, 'Archiv als ZIP'),
    el('p', { class: 'muted' }, 'Alle PDFs eines Jahres in einer Datei, mit Rechnungsliste für Excel und Prüfsummen – für Jahresabschluss, Steuerberatung oder USB-Stick. Nicht verschlüsselt.'),
    choose,
    build,
    status)
}
