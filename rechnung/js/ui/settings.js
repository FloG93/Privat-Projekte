/**
 * Einstellungen: alles, was es nur einmal gibt – eigene Firma, Rechnung,
 * Texte, Darstellung, Daten und Sicherung, Über die App. Oben eine Ampel, was
 * für gültige Rechnungen noch fehlt; ein Tipp springt zum Feld.
 *
 * Im Büro eine eigene Seite (`#/einstellungen`), auf der Baustelle ein Blatt
 * über dem aktuellen Schritt – so geht eine angefangene Position nicht
 * verloren. Gespeichert wird beim Tippen wie in den Stammdaten.
 */

import { BACKUP_INTERVALS, reminderState } from '../backup.js'
import { formatDate, formatIban, isValidIban, localDate, moneyInput, parseMoney, parseNum, todayISO } from '../format.js'
import { settingsIssues } from '../settings-check.js'
import { setTheme, themeChoice } from '../../../shared/js/theme.js'
import { chips } from './baustelle/master-sheet.js'
import { compact, el, haptic, openSheet } from './dom.js'
import { debounce, textField } from './form-fields.js'
import { icon } from './icons.js'
import { nasBox } from './nas-ui.js'
import { isInstalled, isIos } from './install-hint.js'
import { routeHash } from './router.js'
import { isTestMode } from '../test-mode.js'
import { confirmReset, enterTestModeHref, leaveTestModeHref } from './test-mode-ui.js'

/** @typedef {import('./app-state.js').AppState} AppState */
/** @typedef {import('./router.js').Route} Route */
/** @typedef {import('../model.js').Company} Company */
/** @typedef {'firma' | 'rechnung' | 'texte' | 'darstellung' | 'daten' | 'nas' | 'info'} Section */

/** @type {readonly [Section, string, string][]} Kennung, Titel, Kurzbeschreibung */
export const SECTIONS = [
  ['firma', 'Meine Firma', 'Name, Adresse, Steuernummer, Bank'],
  ['rechnung', 'Rechnung', 'Besteuerung, Zahlungsziel, Nummern, Hinweise'],
  ['texte', 'Texte', 'auf der Rechnung, beim Teilen, Erinnerung'],
  ['darstellung', 'Darstellung', 'Begrüßung, Hell, Dunkel, Vibrieren'],
  ['daten', 'Daten und Sicherung', 'Sicherung, Speicher, Installation'],
  ['nas', 'NAS-Ablage', 'sichert von selbst auf dein eigenes NAS'],
  ['info', 'Über die App', 'Version, Updates, Testmodus, Lizenzen'],
]

/**
 * @typedef {object} Greeting Begrüßung auf dem Startbildschirm (js/greeting.js, klassisches Skript)
 * @property {(date: Date, name: string) => { title: string, line: string }} greet
 * @property {() => string} readName
 * @property {(name: string) => void} saveName
 */

/**
 * Name für die Begrüßung beim Start, mit Vorschau. Er gilt nur auf diesem
 * Gerät (localStorage) – der Startbildschirm braucht ihn, bevor die Datenbank
 * offen ist.
 * @returns {HTMLElement | null}
 */
function greetingField() {
  const greeting = /** @type {Greeting | undefined} */ (/** @type {any} */ (window).rechnungGreeting)
  if (!greeting) return null
  const input = el('input', { type: 'text', autocomplete: 'given-name', autocapitalize: 'words', maxlength: '40', placeholder: 'z. B. Max' })
  input.value = greeting.readName()
  const preview = el('small', {})
  const showPreview = () => {
    const text = greeting.greet(new Date(), input.value)
    preview.textContent = `Beim Öffnen steht jetzt: „${text.title}“ ${text.line}`
  }
  input.addEventListener('input', () => {
    greeting.saveName(input.value)
    showPreview()
  })
  showPreview()
  return el('label', { class: 'field' }, el('span', { class: 'field-label' }, 'Dein Name für die Begrüßung'), input, preview, el('small', { class: 'muted' }, 'Leer lassen = ohne Namen. Gilt nur auf diesem Gerät.'))
}

/** Lizenzen der eingebundenen Bausteine (Dateien liegen neben der App). */
const LICENSES = /** @type {const} */ ([
  ['jsPDF (PDF erzeugen)', 'MIT', 'vendor/jspdf/LICENSE'],
  ['pdf.js (PDF-Vorschau)', 'Apache-2.0', 'vendor/pdfjs/LICENSE'],
  ['qrcode-generator (GiroCode)', 'MIT', 'vendor/qrcode/LICENSE'],
  ['Noto Sans (Schrift im PDF)', 'OFL-1.1', 'vendor/fonts/LICENSE'],
  ['Hanken Grotesk (Schrift)', 'OFL-1.1', 'vendor/fonts/LICENSE-HankenGrotesk'],
  ['Space Grotesk (Ziffern)', 'OFL-1.1', 'vendor/fonts/LICENSE-SpaceGrotesk'],
])

/** Schlüssel, unter dem js/boot-guard.js Fehlstarts notiert (dort gleich benannt). */
const START_PROBLEMS_KEY = 'rechnung.start-problems'

/**
 * Notierte Fehlstarts, die neuesten zuerst.
 * @returns {{ at: string, text: string, repaired: boolean }[]}
 */
function startProblems() {
  try {
    const list = JSON.parse(localStorage.getItem(START_PROBLEMS_KEY) ?? '[]')
    if (!Array.isArray(list)) return []
    return list.filter((p) => p && typeof p.at === 'string' && typeof p.text === 'string').reverse()
  } catch {
    return []
  }
}

/** @param {string} iso */
function when(iso) {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })
}

/**
 * Fehlstarts für die Fehlersuche – ein Bildschirmfoto davon reicht.
 * @returns {HTMLElement | null}
 */
function startProblemsBox() {
  const problems = startProblems()
  const latest = problems[0]
  if (!latest) return null
  const box = el('details', { class: 'set-problems' },
    el('summary', {}, `Startprobleme: ${problems.length} – zuletzt ${when(latest.at)}`),
    el('ul', {}, ...problems.map((p) => el('li', {}, `${when(p.at)}: ${p.repaired ? 'selbst repariert' : 'Meldung angezeigt'} – ${p.text}`))),
    el('button', {
      class: 'btn small',
      type: 'button',
      onclick: () => {
        try { localStorage.removeItem(START_PROBLEMS_KEY) } catch { /* nur eine Hilfe */ }
        box.remove()
      },
    }, 'Liste leeren'))
  return box
}

/** Aufgeklappte Gruppen bleiben beim Neuzeichnen offen (nur für diese Sitzung). */
const openGroups = /** @type {Set<string>} */ (new Set())

/**
 * Inhalt der Einstellungen (Seite und Blatt).
 * @param {AppState} app
 * @param {{ open?: string, leave?: () => void }} [opts] `open`: diese Gruppe aufklappen; `leave`: vor dem Wechsel auf eine andere Seite (schließt das Blatt)
 * @returns {HTMLElement}
 */
export function settingsBody(app, opts = {}) {
  /** @type {Company & { id: string }} */
  const company = { ...structuredClone(app.data.company), id: 'company' }
  const saver = debounce(async () => {
    await app.save([{ store: 'settings', op: 'put', record: company }], { redraw: false })
    drawAmpel()
  })
  /** @param {Record<string, unknown>} patch */
  const saveDevice = (patch) => app.save([{ store: 'settings', op: 'put', record: { ...app.data.app, id: 'app', ...patch } }], { redraw: false })

  /** Markiert ein Feld, damit die Ampel es anspringen kann. @param {string} key @param {HTMLElement} node */
  const mark = (key, node) => { node.dataset['field'] = key; return node }
  /** @param {keyof Company} key @param {string} label @param {{ mode?: string, hint?: string, multiline?: boolean, rows?: number }} [o] */
  const text = (key, label, o) => mark(key, textField(label, String(company[key] ?? ''), (v) => { /** @type {any} */ (company)[key] = v }, saver, o))
  /** @param {keyof Company} key @param {string} label @param {(t: string) => number | null} parse @param {string} [hint] */
  const number = (key, label, parse, hint) =>
    mark(key, textField(label, key === 'helperRateCents' ? (company.helperRateCents > 0 ? moneyInput(company.helperRateCents) : '') : String(company[key]), (v) => {
      const n = parse(v)
      if (n !== null) /** @type {any} */ (company)[key] = n
    }, saver, { mode: 'decimal', ...(hint ? { hint } : {}) }))
  /** @param {'retentionNotice' | 'show35a' | 'giroCode'} key @param {string} label */
  const check = (key, label) => {
    const box = el('input', { type: 'checkbox', checked: company[key] })
    box.addEventListener('change', () => { company[key] = box.checked; saver.flush() })
    return mark(key, el('label', { class: 'field check' }, box, label))
  }

  // IBAN mit Prüfsumme ---------------------------------------------------------
  const ibanHint = el('small', { id: 'set-iban-hint', 'aria-live': 'polite' })
  const iban = el('input', { type: 'text', autocomplete: 'off', 'aria-describedby': 'set-iban-hint' })
  iban.value = company.iban
  const ibanState = () => {
    const bad = company.iban.trim() !== '' && !isValidIban(company.iban)
    iban.setAttribute('aria-invalid', String(bad))
    ibanHint.textContent = bad ? 'Die Prüfsumme stimmt nicht – bitte auf Tippfehler prüfen.' : ''
  }
  iban.addEventListener('input', () => { company.iban = iban.value; ibanState(); saver.schedule() })
  iban.addEventListener('blur', () => {
    if (isValidIban(company.iban)) iban.value = company.iban = formatIban(company.iban)
    saver.flush()
  })
  ibanState()

  // Besteuerung mit Stichtagen ------------------------------------------------
  const periodsBox = mark('taxPeriods', el('div', { class: 'stack' }))
  const drawPeriods = () => {
    const sorted = [...company.taxPeriods].sort((a, b) => a.from.localeCompare(b.from))
    const from = el('input', { type: 'date', value: todayISO(), 'aria-label': 'Ab Leistungsdatum' })
    const mode = el('select', { 'aria-label': 'Besteuerung' }, el('option', { value: 'regular' }, 'Regelbesteuerung (19 % / 7 %)'), el('option', { value: 'small' }, 'Kleinunternehmer (§ 19 UStG)'))
    periodsBox.replaceChildren(
      el('span', { class: 'field-label' }, 'Besteuerung'),
      ...(sorted.length === 0 ? [el('p', { class: 'muted' }, 'Kein Zeitraum eingetragen – es gilt Kleinunternehmer.')] : []),
      ...sorted.map((p) =>
        el('div', { class: 'row' },
          el('span', { style: 'flex:1' }, `ab ${p.from === '2000-01-01' ? 'Beginn' : formatDate(p.from)}: `, el('b', {}, p.mode === 'regular' ? 'Regelbesteuerung' : 'Kleinunternehmer')),
          el('button', { class: 'btn small', type: 'button', 'aria-label': `Zeitraum ab ${formatDate(p.from)} entfernen`, onclick: () => { company.taxPeriods = company.taxPeriods.filter((q) => q !== p); drawPeriods(); saver.flush() } }, 'Entfernen'))),
      el('div', { class: 'fields' }, el('label', { class: 'field' }, el('span', { class: 'field-label' }, 'Ab Leistungsdatum'), from), el('label', { class: 'field' }, el('span', { class: 'field-label' }, 'Besteuerung'), mode)),
      el('button', {
        class: 'btn small',
        type: 'button',
        onclick: () => {
          if (!from.value) return
          company.taxPeriods = [...company.taxPeriods.filter((q) => q.from !== from.value), { from: from.value, mode: /** @type {'small' | 'regular'} */ (mode.value) }]
          drawPeriods()
          saver.flush()
          void saveDevice({ askedTaxMode: true })
        },
      }, '+ Zeitraum hinzufügen'),
      el('small', {}, 'Maßgeblich ist das Leistungsdatum. Erstellte Rechnungen bleiben unverändert.'),
    )
  }
  drawPeriods()

  // Gruppen --------------------------------------------------------------------
  /** @type {Map<Section, HTMLDetailsElement>} */
  const groups = new Map()
  /** @param {Section} id @param {...(Node | string | null | false | undefined)} children */
  const group = (id, ...children) => {
    const [, title, sub] = SECTIONS.find(([s]) => s === id) ?? [id, id, '']
    if (opts.open === id) openGroups.add(id)
    const details = el('details', { class: 'set-group', id: `set-${id}`, ...(openGroups.has(id) ? { open: true } : {}) },
      el('summary', {}, el('span', {}, el('b', {}, title), el('small', {}, sub)), icon('chevron', 20)),
      el('div', { class: 'set-body stack' }, ...children))
    details.addEventListener('toggle', () => { if (details.open) openGroups.add(id); else openGroups.delete(id) })
    groups.set(id, details)
    return details
  }

  /** Klappt die Gruppe auf, scrollt hin und setzt den Fokus ins Feld. @param {Section} section @param {string} field */
  const jump = (section, field) => {
    const details = groups.get(section)
    if (!details) return
    details.open = true
    const target = details.querySelector(`[data-field="${field}"]`) ?? details
    target.scrollIntoView({ block: 'center', behavior: 'smooth' })
    const input = target.matches('input, textarea, select') ? target : target.querySelector('input, textarea, select')
    if (input instanceof HTMLElement) setTimeout(() => input.focus({ preventScroll: true }), 300)
  }

  const ampel = el('div', { class: 'set-ampel', 'aria-live': 'polite' })
  function drawAmpel() {
    const issues = settingsIssues(company, app.data.app)
    if (issues.length === 0) {
      ampel.className = 'set-ampel ok'
      ampel.replaceChildren(el('span', { class: 'set-light' }, icon('check', 18)), el('b', {}, 'Alles bereit für gültige Rechnungen.'))
      return
    }
    const errors = issues.filter((i) => i.level === 'error').length
    ampel.className = `set-ampel ${errors > 0 ? 'bad' : 'warn'}`
    ampel.replaceChildren(
      el('b', {}, errors > 0 ? 'Für gültige Rechnungen fehlt noch:' : 'Empfohlen:'),
      el('ul', {}, ...issues.map((issue) =>
        el('li', {}, el('button', { type: 'button', class: `set-issue ${issue.level}`, onclick: () => jump(issue.section, issue.field) },
          el('span', { class: 'set-light' }, icon(issue.level === 'error' ? 'warn' : 'minus', 16)), issue.text, icon('chevron', 16))))),
    )
  }

  // Darstellung ---------------------------------------------------------------
  const greetingBox = greetingField()
  const themeChips = chips('Hell oder Dunkel', [['light', 'Hell'], ['dark', 'Dunkel'], ['system', 'Wie das Handy']], themeChoice(), (value) => {
    setTheme(/** @type {'light' | 'dark' | 'system'} */ (value))
  })

  // Daten und Sicherung -------------------------------------------------------
  const every = app.data.app?.backupEveryDays ?? 7
  const last = app.data.app?.lastBackupAt ?? null
  const state = reminderState(last, todayISO(), every)
  const storage = el('p', { class: 'muted' }, 'Speicher wird geprüft …')
  void (async () => {
    const persisted = (await navigator.storage?.persisted?.().catch(() => false)) ?? false
    storage.replaceChildren(
      persisted ? 'Der Browser hat dauerhaften Speicher zugesagt – er löscht die Daten nicht von selbst.' : 'Dauerhafter Speicher ist nicht zugesagt. Bei knappem Speicher könnte der Browser Daten löschen – regelmäßig sichern.',
      persisted || !navigator.storage?.persist
        ? ''
        : el('button', {
            class: 'btn small',
            type: 'button',
            onclick: async () => {
              const ok = await navigator.storage.persist().catch(() => false)
              app.notify(ok ? 'Dauerhafter Speicher ist jetzt zugesagt.' : 'Der Browser hat abgelehnt. Installieren hilft meist (siehe unten).')
            },
          }, 'Dauerhaft speichern anfragen'),
    )
  })()

  // Über die App --------------------------------------------------------------
  const version = el('span', {}, '…')
  void caches?.keys?.().then((keys) => {
    const own = keys.filter((k) => k.startsWith('pp-rechnung-v')).map((k) => Number(k.slice('pp-rechnung-v'.length))).filter((n) => n > 0)
    version.textContent = own.length > 0 ? String(Math.max(...own)) : 'ohne Offline-Speicher'
  }, () => { version.textContent = 'unbekannt' })
  const updateNote = el('small', { 'aria-live': 'polite' })
  const checkUpdate = async () => {
    updateNote.textContent = 'Suche …'
    try {
      const registration = await navigator.serviceWorker?.getRegistration()
      if (!registration) { updateNote.textContent = 'Ohne Offline-Betrieb lädt die App immer den neuesten Stand.'; return }
      await registration.update()
      updateNote.textContent = registration.installing || registration.waiting
        ? 'Neue Version wird geladen – gleich erscheint „Neu laden“.'
        : 'Du hast die neueste Version.'
    } catch {
      updateNote.textContent = 'Keine Verbindung – später noch einmal versuchen.'
    }
  }

  /** Link auf eine andere Seite der App; im Blatt schließt er das Blatt vorher. @param {string} href @param {string} label */
  const go = (href, label) => el('a', { class: 'btn small', href, onclick: () => opts.leave?.() }, label)

  const root = el('div', { class: 'settings stack' },
    ampel,
    group('firma',
      text('name', 'Name / Firmierung'),
      el('div', { class: 'fields' }, text('street', 'Straße und Hausnummer'), text('zip', 'PLZ', { mode: 'numeric' }), text('city', 'Ort')),
      el('div', { class: 'fields' }, text('email', 'E-Mail', { mode: 'email' }), text('phone', 'Telefon', { mode: 'tel' }), text('taxNumber', 'Steuernummer (oder USt-IdNr.)')),
      el('div', { class: 'fields' }, mark('iban', el('label', { class: 'field' }, el('span', { class: 'field-label' }, 'IBAN'), iban, ibanHint)), text('bic', 'BIC'), text('bank', 'Bank'))),
    group('rechnung',
      periodsBox,
      el('div', { class: 'fields' },
        number('paymentDays', 'Zahlungsziel in Tagen', (t) => { const n = parseNum(t); return n !== null && n >= 0 && Number.isInteger(n) ? n : null }, '0 = sofort fällig'),
        number('startNumber', 'Erste Rechnungsnummer im Jahr', (t) => { const n = parseNum(t); return n !== null && n >= 1 && Number.isInteger(n) ? n : null }),
        number('helperRateCents', 'Stundensatz Helfer, netto (€)', (t) => parseMoney(t), 'Gilt, solange eine Tätigkeit keinen eigenen Helfer-Satz hat.')),
      check('giroCode', 'GiroCode (QR-Code zum Bezahlen per Banking-App) neben der Bankverbindung'),
      check('show35a', 'Arbeitskosten nach § 35a EStG ausweisen (Privatkunden)'),
      check('retentionNotice', 'Aufbewahrungshinweis bei Privatkunden (§ 14 Abs. 4 Nr. 9 UStG)')),
    group('texte',
      el('h3', {}, 'Auf der Rechnung'),
      text('intro', 'Satz über der Tabelle', { multiline: true }),
      text('closing', 'Schlusssatz', { multiline: true }),
      text('quoteIntro', 'Satz über der Tabelle im Angebot', { multiline: true }),
      text('smallBusinessNote', 'Hinweis bei Kleinunternehmer-Rechnungen', { multiline: true }),
      el('h3', {}, 'Beim Teilen'),
      el('p', { class: 'muted' }, 'Geht mit dem PDF mit und liegt zusätzlich in der Zwischenablage. Platzhalter: {kunde} {nummer} {datum} {betrag} {offen} {faellig} {tage} {firma}'),
      text('shareText', 'Begleittext zur Rechnung', { multiline: true, rows: 6 }),
      text('quoteShareText', 'Begleittext zum Angebot (dazu: {art} {gueltig})', { multiline: true, rows: 6 }),
      text('reminderText', 'Text der Zahlungserinnerung (bei überfälligen Rechnungen)', { multiline: true, rows: 9 })),
    group('darstellung',
      greetingBox,
      themeChips.node,
      el('small', { class: 'muted' }, 'Gilt auf diesem Gerät für alle Apps dieser Seite. „Wie das Handy“ wechselt abends von selbst.'),
      // Vibrieren können nur Android-Handys; sonst gar nicht anbieten.
      'vibrate' in navigator
        ? chips('Vibrieren beim Speichern', [['an', 'An'], ['aus', 'Aus']], app.data.app?.haptics === false ? 'aus' : 'an', (value) => {
            void saveDevice({ haptics: value === 'an' })
            if (value === 'an') haptic({ data: { app: { haptics: true } } })
          }).node
        : el('small', { class: 'muted' }, 'Vibrieren beim Speichern gibt es nur auf Android-Handys.')),
    group('daten',
      el('p', {}, last ? `Letzte Sicherung: ${formatDate(localDate(last))}` : 'Es gibt noch keine Sicherung.', state === 'ok' ? '' : el('b', { class: 'set-due' }, state === 'due' ? ' · fällig' : ' · überfällig')),
      go(routeHash({ area: 'buero', screen: 'sicherung', params: {} }), 'Zur Sicherung'),
      chips('An Sicherung erinnern', BACKUP_INTERVALS.map((d) => /** @type {[string, string]} */ ([String(d), d === 7 ? 'wöchentlich' : d === 14 ? 'alle 2 Wochen' : 'monatlich'])), String(BACKUP_INTERVALS.includes(/** @type {any} */ (every)) ? every : 7), (value) => {
        void saveDevice({ backupEveryDays: Number(value) }).then(() => app.redraw())
      }).node,
      storage,
      el('p', { class: 'muted' }, isInstalled()
        ? 'Die App ist auf diesem Gerät installiert.'
        : isIos()
          ? 'Tipp: Über Teilen → „Zum Home-Bildschirm“ installieren. Sonst löscht Safari die Daten nach 7 Tagen ohne Nutzung.'
          : 'Tipp: Im Browser-Menü „App installieren“ bzw. „Zum Startbildschirm hinzufügen“ – dann startet sie wie eine App und läuft ohne Netz.')),
    group('nas', nasBox(app)),
    group('info',
      el('p', {}, 'Version ', version),
      startProblemsBox(),
      isTestMode()
        ? el('div', { class: 'set-test stack' },
            el('b', {}, 'Du bist im Testmodus.'),
            el('span', { class: 'muted' }, 'Eigene Testdaten, deine echten Daten bleiben unberührt.'),
            el('div', { class: 'row' },
              el('button', { class: 'btn small', type: 'button', onclick: () => confirmReset(app, app.data.app?.deviceId ?? 'test') }, 'Testdaten zurücksetzen'),
              el('a', { class: 'btn small', href: leaveTestModeHref() }, 'Testmodus beenden')))
        : el('div', { class: 'set-test stack' },
            el('b', {}, 'Testmodus'),
            el('span', { class: 'muted' }, 'Die App mit Testdaten zum gefahrlosen Ausprobieren – Rechnungen erstellen, stornieren, Zahlungserinnerung, Sicherung. Eigene Datenbank: echte Daten und Rechnungsnummern bleiben unberührt. Test-PDFs tragen ein Wasserzeichen.'),
            el('a', { class: 'btn small', href: enterTestModeHref() }, 'Testmodus öffnen')),
      el('div', { class: 'row' }, el('button', { class: 'btn small', type: 'button', onclick: checkUpdate }, 'Nach Update suchen'), updateNote),
      el('p', { class: 'muted' }, 'Alle Daten bleiben auf diesem Gerät. Es gibt kein Konto und keinen Server; Sicherungen sind verschlüsselt und liegen dort, wo du sie ablegst.'),
      el('h3', {}, 'Lizenzen'),
      el('ul', { class: 'set-licenses' },
        ...LICENSES.map(([name, license, file]) => el('li', {}, `${name} – `, el('a', { href: file, target: '_blank', rel: 'noopener' }, license))),
        el('li', {}, 'Lucide (Symbole) – ISC'))),
  )
  drawAmpel()
  return root
}

/**
 * Seite im Büro bzw. auf dem großen Bildschirm.
 * @param {AppState} app
 * @param {Route} route
 */
export function renderSettings(app, route) {
  const open = route.params['section']
  const body = settingsBody(app, open ? { open } : {})
  if (open) requestAnimationFrame(() => body.querySelector(`#set-${CSS.escape(open)}`)?.scrollIntoView({ block: 'start' }))
  return el('section', { class: 'view' },
    el('h1', {}, 'Einstellungen'),
    el('p', { class: 'muted save-hint' }, 'Alles wird bei jeder Eingabe gespeichert – einen Speichern-Knopf gibt es nicht.'),
    body)
}

/**
 * Blatt über dem aktuellen Schritt (Baustelle).
 * @param {AppState} app
 * @param {string} [open] Gruppe, die aufgeklappt sein soll
 */
export function openSettingsSheet(app, open) {
  /** @type {() => void} */
  let close = () => {}
  const body = settingsBody(app, { ...(open ? { open } : {}), leave: () => close() })
  close = openSheet(el('div', { class: 'stack' },
    el('div', { class: 'set-sheet-head' }, el('h2', {}, 'Einstellungen'), el('button', { class: 'pv-close', type: 'button', onclick: () => close() }, 'Fertig')),
    ...compact(body)))
}
