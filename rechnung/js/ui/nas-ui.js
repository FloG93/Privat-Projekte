/**
 * NAS-Ablage in der Oberfläche: einrichten, Stand anzeigen, zurückholen.
 * Der Ablauf selbst steht in `js/nas.js`.
 */

import { restoreAll, verifyPayload } from '../backup.js'
import { NasError, formatCode, newCode, parseCode } from '../nas.js'
import { compact, el, once, openSheet } from './dom.js'
import { copyText } from './share.js'

/** @typedef {import('./app-state.js').AppState} AppState */
/** @typedef {import('../nas.js').NasSync} NasSync */

const GUIDE = 'https://github.com/FloG93/Privat-Projekte/blob/main/rechnung-ablage/README.md'

/** @param {unknown} error */
const message = (error) => (error instanceof Error ? error.message : String(error))

/** „heute, 12:30“ oder „24.12.26, 12:30“. @param {string} iso */
function when(iso) {
  const date = new Date(iso)
  const time = date.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })
  return date.toDateString() === new Date().toDateString() ? `heute, ${time}` : `${date.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: '2-digit' })}, ${time}`
}

/**
 * Stand der NAS-Ablage in einem Satz; `null`, wenn keine eingerichtet ist.
 * @param {NasSync} nas
 * @returns {{ ok: boolean, text: string } | null}
 */
export function nasStatus(nas) {
  const cfg = nas.config()
  if (!cfg) return null
  const { running, progress } = nas.activity()
  if (running) return { ok: true, text: `Sichert gerade … ${progress}` }
  const last = cfg.lastAt ? `Zuletzt gesichert: ${when(cfg.lastAt)}.` : 'Noch nichts gesichert.'
  return cfg.error ? { ok: false, text: `${cfg.error.text} ${last}` } : { ok: true, text: cfg.lastAt ? `✓ ${last}` : last }
}

/**
 * Zeigt den Code groß zum Abschreiben.
 * @param {string} code
 * @param {(() => void) | null} onDone Einrichtung abschließen; `null`: nur ansehen
 */
function codeSheet(code, onDone) {
  const start = el('button', { class: 'btn primary', type: 'button', disabled: true, onclick: () => { close(); onDone?.() } }, 'Sicherung starten')
  const noted = el('input', { type: 'checkbox', onchange: () => { start.disabled = !noted.checked } })
  const copy = el('button', { class: 'btn', type: 'button', onclick: async () => { copy.textContent = (await copyText(formatCode(code))) ? '✓ Kopiert' : 'Kopieren geht hier nicht' } }, 'Code kopieren')
  const close = openSheet(el('div', { class: 'stack' }, ...compact(
    el('h2', {}, 'Dein Wiederherstellungscode'),
    el('p', {}, 'Mit diesem Code holst du deine Daten auf ein neues Handy. Ohne ihn kommt niemand an die Daten auf dem NAS – auch du nicht.'),
    el('div', { class: 'nas-code', 'aria-label': `Code: ${formatCode(code)}` }, ...formatCode(code).split('-').map((g) => el('span', {}, g))),
    el('p', {}, el('b', {}, 'Bitte aufschreiben oder ausdrucken'), ' und nicht nur auf diesem Handy aufheben: Ist das Handy weg, ist sonst auch der Code weg.'),
    copy,
    onDone ? el('label', { class: 'field check' }, noted, 'Ich habe den Code außerhalb dieses Handys notiert') : null,
    onDone ? start : null,
    el('button', { class: 'btn', type: 'button', onclick: () => close() }, onDone ? 'Abbrechen' : 'Schließen'),
  )))
}

/**
 * Stand auswählen, holen, prüfen, einspielen.
 * @param {AppState} app
 * @param {NasSync} nas
 */
async function restoreSheet(app, nas) {
  const body = el('div', { class: 'stack' })
  const close = openSheet(body)
  const cancel = () => el('button', { class: 'btn', type: 'button', onclick: () => close() }, 'Abbrechen')
  /** @param {string} text */
  const fail = (text) => body.replaceChildren(el('h2', {}, 'Vom NAS holen'), el('p', { class: 'card error', role: 'alert' }, text), cancel())
  body.replaceChildren(el('h2', {}, 'Vom NAS holen'), el('p', { class: 'muted' }, 'Sieht nach …'))
  try {
    const states = await nas.states()
    const newest = states[0]
    if (!newest) { fail('Zu diesem Code liegt auf dem NAS noch nichts.'); return }
    const select = el('select', { 'aria-label': 'Stand' }, ...states.map((s, i) => el('option', { value: s.id }, `${when(s.at)}${i === 0 ? ' (neuester)' : ''}`)))
    const status = el('p', { class: 'muted', 'aria-live': 'polite' })
    const load = once(async () => {
      const off = nas.subscribe(() => { status.textContent = nas.activity().progress })
      try {
        const { payload, missing } = await nas.fetchState(select.value)
        const check = await verifyPayload(payload)
        body.replaceChildren(...compact(
          el('h2', {}, 'Stand einspielen?'),
          el('p', {}, `Gesichert ${when(payload.exportedAt)} – ${check.counts.invoices} Rechnungen, ${check.counts.customers} Kunden, ${check.counts.pdfs} PDFs.`),
          check.ok ? el('p', { class: 'ok-line' }, '✓ Vollständig, alle Prüfwerte stimmen.')
            : el('div', { class: 'card error stack' }, el('b', {}, missing > 0 ? `${missing} PDFs fehlen oder sind beschädigt:` : 'Auffälligkeiten:'), el('ul', {}, ...check.problems.slice(0, 10).map((p) => el('li', {}, p)))),
          el('p', {}, 'Ersetzt die Daten auf diesem Handy. Erstellte Rechnungen, die nur hier liegen, bleiben erhalten. Vorher entsteht ein Zwischenstand.'),
          el('button', {
            class: 'btn primary',
            type: 'button',
            onclick: once(async () => {
              try {
                const { keptIssued } = await restoreAll(app.repo, payload)
                nas.adopt(newest.id)
                close()
                await app.refresh()
                app.notify(`Daten vom NAS eingespielt.${keptIssued.length > 0 ? ` Zusätzlich behalten: ${keptIssued.join(', ')}.` : ''}`)
                void nas.sync({ manual: true })
              } catch (error) {
                fail(message(error))
              }
            }),
          }, check.ok ? 'Einspielen' : 'Trotzdem einspielen'),
          cancel()))
      } catch (error) {
        fail(message(error))
      } finally {
        off()
      }
    })
    body.replaceChildren(
      el('h2', {}, 'Vom NAS holen'),
      el('label', { class: 'field' }, el('span', { class: 'field-label' }, 'Welcher Stand?'), select),
      el('button', { class: 'btn primary', type: 'button', onclick: load }, 'Holen und prüfen'),
      status,
      cancel(),
      el('small', {}, 'Holen verändert noch nichts. Danach siehst du, was drin ist.'))
  } catch (error) {
    fail(message(error))
  }
}

/**
 * Einrichten: Adresse und Schlüssel, dann neu beginnen oder Code eingeben.
 * @param {AppState} app
 * @param {NasSync} nas
 * @returns {Node[]}
 */
function setupForm(app, nas) {
  const url = el('input', { type: 'text', inputmode: 'url', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', placeholder: 'https://meinname.synology.me:8443' })
  const key = el('input', { type: 'text', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', placeholder: 'XXXX-XXXX-…' })
  const code = el('input', { type: 'text', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', placeholder: 'XXXX-XXXX-…' })
  const status = el('div', { 'aria-live': 'polite' })
  /** @param {unknown} error */
  const showError = (error) => {
    const offline = error instanceof NasError && error.kind === 'offline'
    status.replaceChildren(el('div', { class: 'card error stack', role: 'alert' }, ...compact(
      el('span', {}, message(error)),
      offline ? offlineHints(url.value) : null)))
  }
  /** Führt aus, was eine Verbindung braucht; Fehler stehen darunter. @param {() => Promise<void>} run */
  const attempt = (run) => once(async () => {
    status.replaceChildren(el('p', { class: 'muted' }, 'Verbindet …'))
    try {
      await run()
    } catch (error) {
      showError(error)
    }
  })
  return [
    el('p', {}, 'Sichert deine Daten von selbst auf dein eigenes NAS oder einen eigenen Server – nach jeder Änderung, sobald Netz da ist. Verschlüsselt wird schon auf dem Handy; das NAS kann nichts lesen.'),
    el('p', {}, el('a', { href: GUIDE, target: '_blank', rel: 'noopener' }, 'Anleitung: Container auf dem NAS einrichten')),
    el('label', { class: 'field' }, el('span', { class: 'field-label' }, 'Adresse'), url),
    el('label', { class: 'field' }, el('span', { class: 'field-label' }, 'Zugangsschlüssel'), key, el('small', {}, 'Steht im Protokoll des Containers und in der Datei zugang.txt.')),
    el('button', { class: 'btn', type: 'button', onclick: attempt(async () => {
      await nas.test({ url: url.value, key: key.value })
      status.replaceChildren(el('p', { class: 'ok-line' }, '✓ Die Verbindung steht.'))
    }) }, 'Verbindung testen'),
    status,
    el('button', { class: 'btn primary', type: 'button', onclick: attempt(async () => {
      await nas.test({ url: url.value, key: key.value })
      const fresh = await newCode()
      status.replaceChildren()
      codeSheet(fresh, () => {
        nas.connect({ url: url.value, key: key.value, code: fresh })
        void nas.sync({ manual: true })
      })
    }) }, 'Neu einrichten'),
    el('details', {},
      el('summary', {}, 'Neues Handy? Daten mit dem Code holen'),
      el('div', { class: 'stack' },
        el('label', { class: 'field' }, el('span', { class: 'field-label' }, 'Wiederherstellungscode'), code),
        el('button', { class: 'btn', type: 'button', onclick: attempt(async () => {
          const parsed = await parseCode(code.value)
          const found = await nas.test({ url: url.value, key: key.value, code: parsed })
          if (!found.latest) throw new NasError('code', 'Zu diesem Code liegt auf dem NAS nichts. Ist es der richtige Code und das richtige NAS?')
          nas.connect({ url: url.value, key: key.value, code: parsed })
          void restoreSheet(app, nas)
        }) }, 'Daten holen'))),
  ]
}

/**
 * Neue Adresse oder neuer Zugangsschlüssel, ohne den Code noch einmal einzugeben.
 * @param {NasSync} nas
 */
function changeSheet(nas) {
  const cfg = nas.config()
  if (!cfg) return
  const url = el('input', { type: 'text', inputmode: 'url', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', value: cfg.url })
  const key = el('input', { type: 'text', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', value: cfg.key })
  const status = el('div', { 'aria-live': 'polite' })
  const close = openSheet(el('div', { class: 'stack' },
    el('h2', {}, 'Verbindung ändern'),
    el('label', { class: 'field' }, el('span', { class: 'field-label' }, 'Adresse'), url),
    el('label', { class: 'field' }, el('span', { class: 'field-label' }, 'Zugangsschlüssel'), key),
    status,
    el('button', { class: 'btn primary', type: 'button', onclick: once(async () => {
      status.replaceChildren(el('p', { class: 'muted' }, 'Prüft …'))
      try {
        await nas.change({ url: url.value, key: key.value })
        close()
        void nas.sync({ manual: true })
      } catch (error) {
        status.replaceChildren(el('p', { class: 'card error', role: 'alert' }, message(error)))
      }
    }) }, 'Prüfen und speichern'),
    el('button', { class: 'btn', type: 'button', onclick: () => close() }, 'Abbrechen')))
}

/** @param {string} address */
function offlineHints(address) {
  const link = /^https:\/\//.test(address.trim()) ? address.trim() : address.trim() === '' ? '' : `https://${address.trim()}`
  return el('div', { class: 'stack' },
    el('ul', {},
      el('li', {}, 'Hat das Handy Netz, und ist bei Bedarf das VPN an?'),
      el('li', {}, 'Stimmt die Adresse mit Port, und läuft der Container?'),
      el('li', {}, 'Ist das Zertifikat gültig?'),
      el('li', {}, 'Fragt der Browser nach Zugriff auf das lokale Netzwerk: zulassen.')),
    link ? el('a', { href: link, target: '_blank', rel: 'noopener' }, 'Adresse im Browser öffnen (dort muss „Rechnung-Ablage läuft“ stehen)') : null)
}

/**
 * Verbunden: Stand und Knöpfe.
 * @param {AppState} app
 * @param {NasSync} nas
 * @returns {(Node | string)[]}
 */
function connectedView(app, nas) {
  const cfg = nas.config()
  const status = nasStatus(nas)
  if (!cfg || !status) return []
  const { running } = nas.activity()
  const kind = cfg.error?.kind
  const mustDecide = !running && (kind === 'conflict' || kind === 'shrunk')
  const confirmLeave = el('div')
  return compact(
    status.ok ? el('p', { class: cfg.lastAt && !running ? 'ok-line' : 'muted', role: 'status' }, status.text) : el('div', { class: 'card error stack', role: 'alert' }, ...compact(
      el('span', {}, status.text),
      kind === 'offline' ? el('details', {}, el('summary', {}, 'Woran kann es liegen?'), offlineHints(cfg.url)) : null,
      kind === 'offline' ? el('small', {}, 'Die App versucht es von selbst wieder.') : null)),
    mustDecide ? el('button', { class: 'btn primary', type: 'button', onclick: () => void restoreSheet(app, nas) }, 'Stand vom NAS ansehen und holen') : null,
    mustDecide ? el('button', { class: 'btn', type: 'button', onclick: () => void nas.sync({ manual: true, force: true }) }, 'Dieses Handy gilt – trotzdem sichern') : null,
    mustDecide ? el('small', {}, 'Ältere Stände bleiben auf dem NAS in beiden Fällen erhalten.') : null,
    mustDecide ? null : el('button', { class: 'btn', type: 'button', disabled: running, onclick: () => void nas.sync({ manual: true }) }, 'Jetzt sichern'),
    mustDecide ? null : el('button', { class: 'btn', type: 'button', disabled: running, onclick: () => void restoreSheet(app, nas) }, 'Vom NAS holen …'),
    el('p', { class: 'muted nas-url' }, `Verbunden mit ${cfg.url}`),
    el('div', { class: 'row' },
      el('button', { class: 'btn small', type: 'button', onclick: () => codeSheet(cfg.code, null) }, 'Code anzeigen'),
      el('button', { class: 'btn small', type: 'button', onclick: () => changeSheet(nas) }, 'Verbindung ändern'),
      el('button', { class: 'btn small danger', type: 'button', onclick: () => confirmLeave.replaceChildren(el('div', { class: 'card error stack' },
        el('span', {}, 'Verbindung trennen? Auf dem NAS bleibt alles liegen. Hast du den Wiederherstellungscode notiert? Ohne ihn sind die Daten dort nicht mehr lesbar.'),
        el('div', { class: 'row' },
          el('button', { class: 'btn small danger', type: 'button', onclick: () => nas.disconnect() }, 'Trennen'),
          el('button', { class: 'btn small', type: 'button', onclick: () => confirmLeave.replaceChildren() }, 'Abbrechen')))) }, 'Verbindung trennen')),
    confirmLeave)
}

/**
 * Inhalt der Gruppe „NAS-Ablage“; hält sich selbst aktuell.
 * @param {AppState} app
 * @returns {HTMLElement}
 */
export function nasBox(app) {
  const nas = app.nas
  const box = el('div', { class: 'stack' })
  if (!nas) { box.append(el('p', { class: 'muted' }, 'In diesem Fenster lassen sich keine Daten speichern – die NAS-Ablage ist deshalb aus.')); return box }
  let connected = nas.config() !== null
  let shown = false
  const draw = () => box.replaceChildren(...(connected ? connectedView(app, nas) : setupForm(app, nas)))
  const off = nas.subscribe(() => {
    if (box.isConnected) shown = true
    else if (shown) { off(); return }
    const is = nas.config() !== null
    // Das Formular nicht neu zeichnen, während jemand darin tippt.
    if (!is && !connected) return
    connected = is
    draw()
  })
  draw()
  return box
}
