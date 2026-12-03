/**
 * Showcase: Designsystem (4 Themen) und die Bildschirme 1a–1h, jeweils
 * Baustelle hell + dunkel. 06 (1d/1e) ist klickbar: − / +, Schnellwahl, Tag,
 * „Nein, speichern“ zeigt den Rückgängig-Hinweis für 8 Sekunden.
 */
import { icon } from './icons.js'
import { stepQty } from './qty.js'
import { CHECK_INVOICES } from './data.js'
import { screen01a, screen01b, screen01c, screen06d, screen06e, screen11f, screen11g, undoBand } from './screens.js'

const THEMES = [
  { rt: 'bs-hell', title: 'Baustelle', mode: 'Hell', bu: false },
  { rt: 'bs-dunkel', title: 'Baustelle', mode: 'Dunkel', bu: false },
  { rt: 'bu-hell', title: 'Büro', mode: 'Hell', bu: true },
  { rt: 'bu-dunkel', title: 'Büro', mode: 'Dunkel', bu: true },
]
const SWATCHES = ['bg', 'surface', 'tile', 'line', 'line-strong', 'text', 'text-3', 'accent', 'accent-soft', 'warn-soft', 'danger', 'danger-soft']

/** @param {string} sel @returns {HTMLElement} */
function must(sel, root = document) {
  const el = root.querySelector(sel)
  if (!(el instanceof HTMLElement)) throw new Error(`Element fehlt: ${sel}`)
  return el
}

function specimen(/** @type {typeof THEMES[number]} */ t) {
  return `<div data-rt="${t.rt}" class="rz-spec">
    <div class="rz-row"><b class="rz-num" style="font-size:calc(var(--fs) + 3px)">${t.title}</b><span class="rz-eyebrow">${t.mode}</span></div>
    <div class="rz-sw">${SWATCHES.map((n) => `<div><i style="background:var(--${n})"></i><code>--${n}</code></div>`).join('')}</div>
    <div style="display:flex;flex-direction:column;gap:8px"><span class="rz-eyebrow">Arbeit · Heckenschnitt</span>
      <span class="rz-q">Wie lange?</span><span class="rz-num" style="font:600 var(--fs-num)/1 var(--font-num)">4 <small style="font-size:.4em">Std.</small></span>
      <span class="rz-muted" style="font-size:var(--fs-sm)">Netto · zzgl. 19 % USt</span></div>
    <div style="display:flex;flex-direction:column;gap:var(--gap)">
      <button class="rz-btn rz-btn--primary" type="button">Rechnung erstellen</button>
      <button class="rz-btn rz-btn--ghost" type="button">Vorschau ansehen</button>
      <button class="rz-btn" type="button" disabled>Erst Anschrift ergänzen</button></div>
    <div class="rz-chips"><button class="rz-chip" aria-pressed="true" type="button">Heute</button><button class="rz-chip" aria-pressed="false" type="button">Gestern</button><button class="rz-chip" aria-pressed="false" type="button">Anderes …</button></div>
    <div class="rz-grid">
      <button class="rz-tile" type="button"><strong>Material</strong><small>Normal</small></button>
      <button class="rz-tile" type="button" style="background:var(--tile-pressed);border-color:var(--line-strong)"><strong>Material</strong><small>Gedrückt</small></button>
      <button class="rz-tile" type="button" aria-pressed="true"><strong>Material</strong><small>Gewählt</small></button>
      <button class="rz-tile" type="button" disabled><strong>Material</strong><small>Gesperrt</small></button></div>
    <label class="rz-field">Nettopreis je Std.<span class="rz-input">45,00<span class="rz-muted" style="font-family:var(--font-ui)">€</span></span></label>
    <label class="rz-field">IBAN<span class="rz-input" aria-invalid="true">DE12 3705 0198 0012 34</span><span class="rz-msg rz-msg--inline">${icon('alert', 20)}Fehler: Es fehlen 2 Ziffern.</span></label>
    <div class="rz-chips">
      <span class="rz-tag rz-tag--open">offen</span><span class="rz-tag">erstellt</span><span class="rz-tag rz-tag--paid">${icon('check', 14)}bezahlt 28.11.</span>
      <span class="rz-tag rz-tag--late">! überfällig</span><span class="rz-tag rz-tag--void">storniert</span><span class="rz-tag" style="border-color:var(--line)">Storno zu 2026-031</span></div>
    <div style="display:flex;flex-direction:column;gap:8px">
      <div class="rz-msg rz-msg--warn">${icon('warn', 20)}Warnung: Sicherung fällig, zuletzt vor 9 Tagen.</div>
      <div class="rz-msg rz-msg--error">${icon('alert', 20)}Fehler: Konnte nicht speichern. Bitte noch einmal tippen.</div>
      <div class="rz-msg rz-msg--ok">${icon('checkCircle', 20)}Erfolg: Daten übernommen, 34 Rechnungen, 12 Kunden.</div></div>
    <div style="display:flex;flex-direction:column;gap:6px"><span class="rz-eyebrow">Hinweis nach dem Speichern</span>${undoBand('Gespeichert: Heckenschnitt, 4 Std.')}</div>
    ${t.bu ? `<div style="display:flex;flex-direction:column;gap:6px"><span class="rz-eyebrow">Büro · Rechnungszeile</span>
      <div class="rz-card" style="gap:4px 12px;padding:12px 14px;display:grid;grid-template-columns:minmax(0,1fr) auto"><b>Familie Weber</b><b class="rz-num" style="text-align:right">412,30 €</b><span class="rz-muted" style="font-size:var(--fs-sm)">2026-045 · 28.11.2026</span><span class="rz-tag rz-tag--paid" style="justify-self:end;min-height:0;padding:2px 9px;font-size:12px">✓ bezahlt 01.12.</span></div></div>` : ''}
  </div>`
}

/**
 * Ein Bildschirm in Baustelle hell + dunkel.
 * @param {string} id @param {string} label @param {(s: any) => string} render @param {any} [state]
 */
function variant(id, label, render, state) {
  const wrap = document.createElement('section')
  wrap.className = 'rz-opt'
  wrap.id = id
  wrap.innerHTML = `<p class="rz-olabel"><a href="#${id}">${id}</a>${label}</p><div class="rz-pair">${['bs-hell', 'bs-dunkel']
    .map((rt) => `<div><span class="rz-cap">Baustelle · ${rt.endsWith('hell') ? 'Hell' : 'Dunkel'}</span><div class="rz-phone" data-rt="${rt}"><div class="rz-sbar"><span>9:41</span><span class="rz-batt"></span></div><div class="rz-screen rz-live" style="flex:1"></div></div></div>`)
    .join('')}</div>`
  for (const live of wrap.querySelectorAll('.rz-live')) {
    if (!(live instanceof HTMLElement)) continue
    const st = state ? { ...state } : undefined
    /** @type {number | undefined} */
    let timer
    const paint = () => { live.innerHTML = render(st ?? CHECK_INVOICES[0]) }
    paint()
    if (!st) continue
    live.addEventListener('click', (e) => {
      const btn = e.target instanceof Element ? e.target.closest('[data-act]') : null
      if (!(btn instanceof HTMLElement)) return
      const act = btn.dataset['act']
      const v = Number(btn.dataset['v'])
      if (act === 'dec') st.qty = stepQty(st.qty, -0.5)
      else if (act === 'inc') st.qty = stepQty(st.qty, 0.5)
      else if (act === 'quick') st.qty = v
      else if (act === 'day') st.day = v
      else if (act === 'save') {
        st.undo = true
        clearTimeout(timer)
        timer = window.setTimeout(() => { st.undo = false; paint() }, 8000)
      } else if (act === 'undo') { st.undo = false; clearTimeout(timer) }
      else return
      paint()
    })
  }
  return wrap
}

function turn(/** @type {string} */ sel, /** @type {HTMLElement[]} */ items) {
  must(sel).replaceChildren(...items)
}

must('#specimens').innerHTML = THEMES.map(specimen).join('')
turn('#s01', [
  variant('1a', '2er-Raster: offene Rechnungen oben, 9 Kunden, also mit Suchfeld', screen01a),
  variant('1b', 'Große Kachel je offener Rechnung, weitere Kunden klein darunter', screen01b),
  variant('1c', 'Leerer Zustand: noch keine Kunden', screen01c),
])
turn('#s06', [
  variant('1d', 'Gestapelt: − Zahl + · Schnellwahl · Tag als Chips · Helfer-Frage ersetzt Speichern', screen06d, { qty: 4, day: 0, undo: false }),
  variant('1e', 'Große Zahl in einer Karte · Tage mit Datum · „Nein“ doppelt so breit', screen06e, { qty: 4, day: 0, undo: false }),
])
turn('#s11', [
  variant('1f', 'Beleg-Karte · Privatkunde mit § 35a', screen11f),
  ...CHECK_INVOICES.map((o) => variant(o.id, o.label, () => screen11g(o))),
])
