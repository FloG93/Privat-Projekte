/**
 * Bildschirme 01 (Kunde), 06 (Menge + Tag) und 11 (Prüfen) als reine
 * Funktionen: Zustand rein, HTML-Text raus. Dieselbe Aufteilung lässt sich
 * später 1:1 in React-Komponenten oder Android-Composables übernehmen
 * (Zustand = Parameter, Ereignisse = data-act). Nutzerdaten werden escaped.
 */
import { icon } from './icons.js'
import { fmtEur, fmtQty, amountCents, QUICK } from './qty.js'
import { CHECK_INVOICES, DAYS, OPEN_CUSTOMERS, OTHER_CUSTOMERS, SEARCH_FROM, UNIT_CENTS } from './data.js'

/** @param {string} s */
export const esc = (s) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c)

/** Zähler für eindeutige Radio-/Chip-Gruppen je Bildschirm. */
const nav = (/** @type {'bs'|'bu'|'db'} */ active = 'bs') => `
  <nav class="rz-nav" aria-label="Bereiche">
    <button type="button"${active === 'bs' ? ' aria-current="page"' : ''}>${icon('hammer')}Baustelle</button>
    <button type="button">${icon('briefcase')}Büro</button>
    <button type="button">${icon('database')}Stammdaten</button>
  </nav>`

/** @param {string} title @param {string} [right] */
const topBack = (title, right = '') => `
  <div class="rz-row"><button type="button" class="rz-back" data-act="back">${icon('back')}Zurück</button><span class="rz-num" style="font-weight:600;color:var(--text-2)">${esc(title)}</span>${right}</div>`

const status = `<span class="rz-tag" style="border-color:var(--line);color:var(--text-2);font-weight:600"><span style="width:10px;height:10px;border-radius:50%;background:var(--accent)"></span>offline bereit</span>`
const startHead = `
  <header class="rz-head">
    <div class="rz-row"><span class="rz-eyebrow" style="letter-spacing:.12em">Felix GmbH</span>${status}</div>
    <h1 class="rz-q">Für wen arbeitest du heute?</h1>
  </header>`

const newTile = `<button type="button" class="rz-tile rz-tile--new rz-tile--open" style="background:transparent;color:var(--text);border-color:var(--line-strong)">${icon('plus', 30)}<strong>Neuer Kunde</strong></button>`

/**
 * 1a: 2er-Raster. Suchfeld ab SEARCH_FROM Kunden.
 * @param {{ open?: typeof OPEN_CUSTOMERS, other?: typeof OTHER_CUSTOMERS }} [o]
 */
export function screen01a({ open = OPEN_CUSTOMERS, other = OTHER_CUSTOMERS } = {}) {
  const total = open.length + other.length
  const search = total >= SEARCH_FROM ? `<button type="button" class="rz-input rz-input--search">${icon('search', 22)}Kunde suchen</button>` : ''
  return `${startHead}
  <div class="rz-body">${search}
    <span class="rz-eyebrow">Offene Rechnungen · ${open.length}</span>
    <div class="rz-grid">
      ${open.map((c) => `<button type="button" class="rz-tile rz-tile--open"><span class="rz-tag rz-tag--solid" style="min-height:0;padding:3px 10px;font-size:15px">Offen</span><strong>${esc(c.name)}</strong><small>seit ${esc(c.since)} · ${c.pos} Pos.</small></button>`).join('')}
      ${newTile}
    </div>
    <span class="rz-eyebrow">Weitere Kunden</span>
    <div class="rz-grid">${other.map((c) => `<button type="button" class="rz-tile"><strong>${esc(c.name)}</strong><small>${esc(c.meta)}</small></button>`).join('')}</div>
  </div>${nav()}`
}

/** 1b: große Kachel je offener Rechnung. */
export function screen01b({ open = OPEN_CUSTOMERS, other = OTHER_CUSTOMERS } = {}) {
  return `${startHead}
  <div class="rz-body">
    ${open.map((c) => `<button type="button" class="rz-tile rz-tile--open rz-tile--wide" style="justify-content:space-between;align-items:center"><span style="display:flex;flex-direction:column;gap:6px;align-items:flex-start"><span class="rz-tag rz-tag--solid" style="min-height:0;padding:3px 10px;font-size:15px">Offene Rechnung</span><strong>${esc(c.name)}</strong><small>seit ${esc(c.since)} · ${c.pos} Positionen</small></span>${icon('chevron', 28)}</button>`).join('')}
    <span class="rz-eyebrow">Andere Kunden</span>
    <div style="display:grid;grid-template-columns:minmax(0,1fr) 68px;gap:var(--gap)">
      <button type="button" class="rz-btn rz-btn--ghost" style="width:100%;border-style:dashed">${icon('plus', 24)}Neuer Kunde</button>
      <button type="button" class="rz-btn rz-btn--ghost" aria-label="Kunde suchen" style="padding:0">${icon('search', 24)}</button>
    </div>
    <div class="rz-grid">${other.map((c) => `<button type="button" class="rz-tile"><strong>${esc(c.name)}</strong><small>${esc(c.meta)}</small></button>`).join('')}</div>
  </div>${nav()}`
}

/** 1c: leerer Zustand, keine Kunden. */
export function screen01c() {
  return `${startHead}
  <div class="rz-body">
    <div class="rz-empty"><strong>Noch keine Kunden</strong><span>Leg deinen ersten Kunden an. Danach geht es direkt mit der Rechnung los.</span><span class="rz-muted" style="font-size:var(--fs-sm)">Name und Anschrift reichen. Alles andere kannst du später im Büro ergänzen.</span></div>
    <div style="flex:1"></div>
    <button type="button" class="rz-btn rz-btn--primary">+ Neuer Kunde</button>
    <button type="button" class="rz-btn rz-btn--ghost">Sicherung einspielen</button>
  </div>${nav()}`
}

/** @typedef {{ qty: number, day: number, undo?: boolean }} QtyState */

/** Rückgängig-Hinweis (Position: unter der Frage, im Fluss). @param {string} text */
export const undoBand = (text) => `<div class="rz-undo" role="status">${icon('checkCircle')}<span>${esc(text)}</span><button type="button" class="rz-btn rz-btn--primary" data-act="undo">${icon('undo', 20)}Rückgängig</button><i></i></div>`

const quickChips = (/** @type {number} */ qty) => `<div class="rz-chips rz-chips--fill">${QUICK.map((v) => `<button type="button" class="rz-chip" data-act="quick" data-v="${v}" aria-pressed="${qty === v}">${fmtQty(v)}</button>`).join('')}</div>`
const stepper = (/** @type {number} */ qty, /** @type {string} */ unit) => `
  <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
    <button type="button" class="rz-step" data-act="dec" aria-label="Weniger">${icon('minus', 32)}</button>
    <div class="rz-bignum" aria-live="polite"><b>${fmtQty(qty)}</b><small>${unit}</small></div>
    <button type="button" class="rz-step" data-act="inc" aria-label="Mehr">${icon('plus', 32)}</button>
  </div>`
const helperAsk = `
  <div class="rz-foot">
    <span style="font:700 var(--fs) var(--font-ui)">Hat jemand geholfen?</span>
    <div style="display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:var(--gap)">
      <button type="button" class="rz-btn rz-btn--primary" data-act="save">Nein, speichern</button>
      <button type="button" class="rz-btn rz-btn--ghost" data-act="helpers">Ja</button>
    </div>
  </div>`
const helperAskWide = helperAsk.replace('minmax(0,1fr) minmax(0,1fr)', 'minmax(0,2fr) minmax(0,1fr)')

/** 1d: gestapelt. @param {QtyState} s */
export function screen06d(s) {
  const day = DAYS[s.day] ?? DAYS[0]
  return `
  <header class="rz-head" style="padding-top:4px">
    ${topBack('Familie Yılmaz')}
    ${s.undo ? undoBand('Gespeichert: Heckenschnitt, 4 Std.') : ''}
    <span class="rz-eyebrow">Arbeit · Heckenschnitt · 45,00 € je Std.</span>
    <h1 class="rz-q">Wie lange?</h1>
  </header>
  <div class="rz-body">
    ${stepper(s.qty, 'Std.')}
    ${quickChips(s.qty)}
    <h2 class="rz-eyebrow" style="font-size:var(--fs)">Wann?</h2>
    <div class="rz-chips rz-chips--fill">${DAYS.map((d, i) => `<button type="button" class="rz-chip" data-act="day" data-v="${i}" aria-pressed="${s.day === i}">${esc(d.label)}</button>`).join('')}</div>
    <div class="rz-amount"><span style="display:flex;flex-direction:column"><b>${esc(day?.full ?? '')}</b><small class="rz-muted">${fmtQty(s.qty)} Std. × ${fmtEur(UNIT_CENTS)}, netto</small></span><b class="rz-num" data-amount>${fmtEur(amountCents(s.qty, UNIT_CENTS))}</b></div>
  </div>${helperAsk}${nav()}`
}

/** 1e: große Zahl in Karte, Tage mit Datum, „Nein“ doppelt so breit. @param {QtyState} s */
export function screen06e(s) {
  return `
  <header class="rz-head" style="padding-top:4px">
    ${topBack('Familie Yılmaz')}
    ${s.undo ? undoBand('Gespeichert: Heckenschnitt, 4 Std.') : ''}
    <span class="rz-eyebrow">Arbeit · Heckenschnitt</span>
    <h1 class="rz-q">Wie lange?</h1>
  </header>
  <div class="rz-body">
    <div class="rz-card" style="gap:16px">
      ${stepper(s.qty, 'Stunden')}
      ${quickChips(s.qty)}
      <div class="rz-sum"><span class="rz-muted">× ${fmtEur(UNIT_CENTS)} je Std., netto</span><b data-amount style="font-size:26px">${fmtEur(amountCents(s.qty, UNIT_CENTS))}</b></div>
    </div>
    <h2 class="rz-eyebrow" style="font-size:var(--fs)">Wann?</h2>
    <div class="rz-chips rz-chips--fill">${DAYS.map((d, i) => `<button type="button" class="rz-chip rz-chip--day" data-act="day" data-v="${i}" aria-pressed="${s.day === i}"><span>${esc(d.label)}</span><small>${esc(d.short)}</small></button>`).join('')}</div>
  </div>${helperAskWide}${nav()}`
}

const createFoot = `
  <div class="rz-foot">
    <button type="button" class="rz-btn rz-btn--primary">Rechnung erstellen</button>
    <span style="display:flex;align-items:center;justify-content:center;gap:6px;font:600 16px var(--font-ui);color:var(--text-2)">${icon('lock', 18)}Danach nicht mehr änderbar, nur Storno.</span>
  </div>`

/** 1f: Beleg-Karte, Privatkunde mit § 35a. */
export function screen11f() {
  return `
  <header class="rz-head" style="padding-top:4px">${topBack('Nr. 2026-047')}<h1 class="rz-q">Rechnung prüfen</h1></header>
  <div class="rz-body" style="gap:14px">
    <div class="rz-card">
      <div class="rz-row" style="align-items:flex-start"><span style="display:flex;flex-direction:column;gap:2px"><b style="font-size:21px;line-height:1.2">Familie Yılmaz</b><span style="font-size:17px;color:var(--text-2)">Lindenweg 4, 53115 Bonn</span></span><span class="rz-tag" style="flex:none">Privat</span></div>
      <span class="rz-muted" style="font-size:16px">Leistung 01.12.–03.12.2026 · 4 Positionen</span>
      <hr class="rz-hr">
      <div class="rz-sum"><span>Netto</span><b>670,00&nbsp;€</b></div>
      <div class="rz-sum"><span>USt 19&nbsp;%</span><b>127,30&nbsp;€</b></div>
      <hr class="rz-hr rz-hr--strong">
      <div class="rz-sum rz-sum--total"><span>Kunde zahlt</span><b>797,30&nbsp;€</b></div>
    </div>
    <div class="rz-note"><span class="rz-sum" style="align-items:baseline"><b style="font:700 17px/1.3 var(--font-ui)">Davon Arbeits- und Fahrtkosten nach §&nbsp;35a&nbsp;EStG</b><b style="font-size:21px;white-space:nowrap">714,00&nbsp;€</b></span><span style="font-size:16px;color:var(--text-2)">Steht so auf der Rechnung. Der Kunde kann den Betrag absetzen.</span></div>
    <div style="display:flex;flex-direction:column;gap:8px"><b>Rechnungsdatum</b>
      <div class="rz-chips"><button type="button" class="rz-chip" aria-pressed="true">Heute, 03.12.</button><button type="button" class="rz-chip" aria-pressed="false">Anderes …</button></div></div>
    <button type="button" class="rz-btn rz-btn--ghost">Vorschau ansehen</button>
  </div>${createFoot}${nav()}`
}

/** 1g/1h: Betrag zuerst, dann Abhakliste. @param {typeof CHECK_INVOICES[number]} o */
export function screen11g(o) {
  return `
  <header class="rz-head" style="padding-top:4px">${topBack(o.short)}<h1 class="rz-q">Rechnung prüfen</h1></header>
  <div class="rz-body" style="gap:14px">
    <div class="rz-hero"><span class="rz-eyebrow">Kunde zahlt</span><b>${esc(o.total.replace(' €', ' €'))}</b><span style="font-size:17px;color:var(--text-2)">${esc(o.net)} netto + ${esc(o.tax)} USt (19&nbsp;%)</span></div>
    <div class="rz-list">
      ${o.rows.map((r) => `<div><span class="rz-check${r.na ? ' rz-check--na' : ''}">${icon(r.na ? 'minus' : 'check', 16)}</span><span style="display:flex;flex-direction:column;gap:2px;min-width:0"><span class="k">${esc(r.k)}</span><span class="v">${esc(r.v)}</span></span></div>`).join('')}
      <button type="button" class="rz-btn" style="border:0;border-radius:0;background:transparent;min-height:64px">${icon('eye', 22)}Vorschau ansehen</button>
    </div>
  </div>${createFoot}${nav()}`
}
