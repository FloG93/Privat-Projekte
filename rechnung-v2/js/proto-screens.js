/**
 * Prototyp-Bildschirme 01–12 (Baustelle). Reine Funktionen: Zustand rein,
 * HTML-Text raus; Ereignisse laufen über data-act (siehe proto.js).
 * Gewählt: 01 = 1b, 06 = 1d, 11 = 1g. 07 ist in 06 aufgegangen („Hat jemand
 * geholfen?“ steht unten auf 06), 08 öffnet bei „Ja“.
 */
import { icon } from './icons.js'
import { esc } from './screens.js'
import { fmtEur, fmtQty, amountCents, QUICK } from './qty.js'
import { lineCents } from '../../rechnung/js/calc.js'
import { KINDS, groupByDay, quantityCell, fmtDay, fmtLongDay, shiftDay } from './flow.js'

/** @typedef {import('../../rechnung/js/model.js').Position} Position */
/** @typedef {import('../../rechnung/js/model.js').CatalogEntry} CatalogEntry */
/** @typedef {import('../../rechnung/js/model.js').Customer} Customer */
/** @typedef {import('../../rechnung/js/model.js').Invoice} Invoice */
/** @typedef {{ net: number, tax: number, gross: number, labour35a: number }} Sums */

/** @param {string} act @param {string} text @param {'primary'|'ghost'} [v] @param {string} [extra] */
export const btn = (act, text, v = 'primary', extra = '') => `<button type="button" class="rz-btn rz-btn--${v}" data-act="${act}" ${extra}>${text}</button>`

/** @param {string} act */
const nav = (act = '') => `
  <nav class="rz-nav" aria-label="Bereiche">
    <button type="button" data-act="goStart" aria-current="${act === 'bs' ? 'page' : 'false'}">${icon('hammer')}Baustelle</button>
    <button type="button" data-act="goOffice" aria-current="${act === 'bu' ? 'page' : 'false'}">${icon('briefcase')}Büro</button>
    <button type="button" data-act="sheet">${icon('database')}Stammdaten</button>
  </nav>`

/** @param {string} title @param {string} [mid] */
const head = (title, mid = '') => `
  <header class="rz-head" style="padding-top:4px">
    <div class="rz-row"><button type="button" class="rz-back" data-act="back">${icon('back')}Zurück</button><span style="font-weight:600;color:var(--text-2);text-align:right;min-width:0;overflow-wrap:anywhere">${esc(title)}</span></div>
    ${mid}
  </header>`

/** @param {string} t */
const q = (t) => `<h1 class="rz-q">${esc(t)}</h1>`

/**
 * Rückgängig-Hinweis unter der Frage. `elapsed` hält den Balken beim
 * Neuzeichnen an der richtigen Stelle.
 * @param {string} text @param {number} elapsedMs
 */
export const undoBand = (text, elapsedMs) => `<div class="rz-undo" role="status">${icon('checkCircle')}<span>${esc(text)}</span>${btn('undo', `${icon('undo', 20)}Rückgängig`, 'primary')}<i style="animation-delay:-${(elapsedMs / 1000).toFixed(2)}s"></i></div>`

const status = `<span class="rz-tag" style="border-color:var(--line);color:var(--text-2);font-weight:600"><span style="width:10px;height:10px;border-radius:50%;background:var(--accent)"></span>offline bereit</span>`

/**
 * 01 (1b) bzw. 1c bei leerer Liste.
 * @param {{ customers: Customer[], invoices: Invoice[], last: Record<string, string> }} s `last`: zuletzt genutzt je Kunde (JJJJ-MM-TT)
 */
export function s01(s) {
  const open = s.invoices.filter((i) => i.status === 'open')
  const openIds = new Set(open.map((i) => i.customerId))
  const others = s.customers.filter((c) => !openIds.has(c.id)).sort((a, b) => (s.last[b.id] ?? '').localeCompare(s.last[a.id] ?? ''))
  const header = `<header class="rz-head"><div class="rz-row"><span class="rz-eyebrow" style="letter-spacing:.12em">Felix GmbH</span>${status}</div>${q('Für wen arbeitest du heute?')}</header>`
  if (s.customers.length === 0) {
    return `${header}<div class="rz-body">
      <div class="rz-empty"><strong>Noch keine Kunden</strong><span>Leg deinen ersten Kunden an. Danach geht es direkt mit der Rechnung los.</span><span class="rz-muted" style="font-size:var(--fs-sm)">Name und Anschrift reichen. Alles andere kannst du später im Büro ergänzen.</span></div>
      <div style="flex:1"></div>${btn('newCustomer', '+ Neuer Kunde')}</div>${nav('bs')}`
  }
  const search = s.customers.length >= 8 ? `<div class="rz-input rz-input--search" style="min-height:60px;gap:12px;justify-content:flex-start">${icon('search', 22)}<input data-bind="search" type="search" placeholder="Kunde suchen" aria-label="Kunde suchen" style="flex:1;min-width:0;border:0;background:transparent;color:inherit;font:inherit;outline:none"></div>` : ''
  return `${header}<div class="rz-body">
    ${search}
    ${open.map((i) => {
      const c = s.customers.find((x) => x.id === i.customerId)
      const first = [...i.positions].map((p) => p.date).sort()[0]
      return `<button type="button" class="rz-tile rz-tile--open rz-tile--wide" data-act="openInvoice" data-id="${i.id}" style="justify-content:space-between;align-items:center"><span style="display:flex;flex-direction:column;gap:6px;align-items:flex-start"><span class="rz-tag rz-tag--solid" style="min-height:0;padding:3px 10px;font-size:15px">Offene Rechnung</span><strong>${esc(c?.name ?? '')}</strong><small>${first ? `seit ${fmtDay(first)} · ` : 'neu · '}${i.positions.length} Positionen</small></span>${icon('chevron', 28)}</button>`
    }).join('')}
    <span class="rz-eyebrow">${open.length ? 'Andere Kunden' : 'Kunden'}</span>
    ${btn('newCustomer', `${icon('plus', 24)}Neuer Kunde`, 'ghost', 'style="border-style:dashed"')}
    <div class="rz-grid" data-list="customers">${others.map((c) => `<button type="button" class="rz-tile" data-act="pickCustomer" data-id="${c.id}" data-name="${esc(c.name.toLowerCase())}"><strong>${esc(c.name)}</strong><small>${c.kind === 'business' ? 'Firma · ' : ''}${s.last[c.id] ? `zuletzt ${fmtDay(s.last[c.id] ?? '')}` : 'neu'}</small></button>`).join('')}</div>
  </div>${nav('bs')}`
}

/** 02 Neuer Kunde. @param {{ draftCustomer: { type: string, name: string, street: string, zip: string, city: string }, error?: string }} s */
export function s02(s) {
  const d = s.draftCustomer
  /** @param {string} key @param {string} label @param {string} val @param {string} [auto] */
  const field = (key, label, val, auto = '') => `<label class="rz-field">${label}<input class="rz-input" data-bind="cust.${key}" value="${esc(val)}" autocomplete="${auto}" style="width:100%"></label>`
  return `${head('Neuer Kunde', q('Für wen?'))}
  <div class="rz-body">
    <div class="rz-grid">${['privat', 'firma'].map((t) => `<button type="button" class="rz-tile" data-act="custType" data-v="${t}" aria-pressed="${d.type === t}"><strong>${t === 'privat' ? 'Privat' : 'Firma'}</strong></button>`).join('')}</div>
    ${field('name', d.type === 'firma' ? 'Firmenname' : 'Name', d.name, 'name')}
    ${field('street', 'Straße und Nr.', d.street, 'street-address')}
    <div style="display:grid;grid-template-columns:120px minmax(0,1fr);gap:var(--gap)">${field('zip', 'PLZ', d.zip, 'postal-code')}${field('city', 'Ort', d.city, 'address-level2')}</div>
    ${s.error ? `<div class="rz-msg rz-msg--error" role="alert">${icon('alert', 20)}${esc(s.error)}</div>` : ''}
  </div>
  <div class="rz-foot">${btn('saveCustomer', 'Speichern und los')}</div>${nav('bs')}`
}

/**
 * 03 Rechnungsansicht.
 * @param {{ customer: Customer, invoice: Invoice, hasPrevious: boolean, sums: Sums, undo: { text: string, elapsed: number } | null }} s
 */
export function s03(s) {
  const { invoice: inv, customer: c } = s
  const t = s.sums
  const groups = groupByDay(inv.positions)
  return `${head(c.name, `${s.undo ? undoBand(s.undo.text, s.undo.elapsed) : ''}${q('Rechnung')}`)}
  <div class="rz-body">
    ${btn('addPosition', `${icon('plus', 26)}Position erfassen`, 'primary', 'style="min-height:84px;font-size:22px"')}
    ${inv.positions.length === 0 && s.hasPrevious ? btn('repeatLast', '↻ Wie beim letzten Mal', 'ghost') : ''}
    <label class="rz-field">Kurzname, nur für dich<input class="rz-input" data-bind="inv.title" value="${esc(inv.title)}" placeholder="z. B. Hecke November" style="width:100%;font-family:var(--font-ui)"></label>
    ${groups.length === 0 ? `<div class="rz-empty"><strong>Noch keine Positionen</strong><span>Tippe oben auf „Position erfassen“.</span></div>` : ''}
    ${groups.map((g) => `<div style="display:flex;flex-direction:column;gap:8px"><span class="rz-eyebrow">${esc(fmtLongDay(g.day))}</span>
      ${g.items.map((p) => `<button type="button" class="rz-tile" data-act="editPosition" data-id="${p.id}" style="flex-direction:row;align-items:center;justify-content:space-between;min-height:72px;width:100%"><span style="display:flex;flex-direction:column;min-width:0"><strong>${esc(p.text)}</strong><small>${esc(quantityCell(p))} × ${fmtEur(p.unitCents)}</small></span><b class="rz-num">${fmtEur(lineCents(p.quantity, p.unitCents))}</b></button>`).join('')}</div>`).join('')}
    ${inv.positions.length ? `<div class="rz-card"><div class="rz-sum"><span>Netto</span><b>${fmtEur(t.net)}</b></div><div class="rz-sum"><span>USt 19&nbsp;%</span><b>${fmtEur(t.tax)}</b></div><hr class="rz-hr rz-hr--strong"><div class="rz-sum rz-sum--total"><span>Kunde zahlt</span><b>${fmtEur(t.gross)}</b></div></div>` : ''}
  </div>
  <div class="rz-foot">${btn('dayDone', 'Für heute fertig', 'primary', inv.positions.length ? '' : 'disabled')}</div>${nav('bs')}`
}

/** 04 Art. */
export function s04() {
  return `${head('Position', q('Was möchtest du erfassen?'))}
  <div class="rz-body"><div class="rz-grid" style="grid-auto-rows:1fr">${Object.entries(KINDS).map(([k, v]) => `<button type="button" class="rz-tile" data-act="pickKind" data-v="${k}" style="min-height:132px"><strong style="font-size:24px">${v.label}</strong><small>${v.hint}</small></button>`).join('')}</div></div>${nav('bs')}`
}

/** 05 Eintrag. @param {{ kind: keyof typeof KINDS, entries: CatalogEntry[], newEntry: { text: string, price: string, unit: string } | null }} s */
export function s05(s) {
  const k = KINDS[s.kind]
  const n = s.newEntry
  return `${head(k.label, q('Eintrag wählen'))}
  <div class="rz-body">
    ${s.entries.map((e) => `<button type="button" class="rz-tile" data-act="pickEntry" data-id="${e.id}" style="flex-direction:row;align-items:center;justify-content:space-between;min-height:84px;width:100%"><strong>${esc(e.text)}</strong><small>${fmtEur(e.unitCents)} je ${esc(e.unit)}</small></button>`).join('')}
    ${n ? `<div class="rz-card"><label class="rz-field">Bezeichnung<input class="rz-input" data-bind="new.text" value="${esc(n.text)}" style="width:100%;font-family:var(--font-ui)"></label>
      <div style="display:grid;grid-template-columns:minmax(0,1fr) 110px;gap:var(--gap)"><label class="rz-field">Nettopreis (€)<input class="rz-input" data-bind="new.price" inputmode="decimal" value="${esc(n.price)}" style="width:100%"></label><label class="rz-field">Einheit<input class="rz-input" data-bind="new.unit" value="${esc(n.unit)}" style="width:100%;font-family:var(--font-ui)"></label></div>
      ${btn('saveEntry', 'Speichern und weiter')}</div>`
      : `<button type="button" class="rz-tile rz-tile--new" data-act="newEntry" style="min-height:84px;width:100%;flex-direction:row;gap:8px">${icon('plus', 26)}<strong>Neu</strong></button>`}
  </div>${nav('bs')}`
}

/**
 * 06 (1d) Menge und Tag. Arbeit: „Hat jemand geholfen?“ statt Speichern.
 * @param {{ customer: Customer, kind: keyof typeof KINDS, entry: CatalogEntry, qty: number, day: string, today: string, editing: boolean }} s
 */
export function s06(s) {
  const k = KINDS[s.kind]
  const days = [
    { label: 'Heute', iso: s.today },
    { label: 'Gestern', iso: shiftDay(s.today, -1) },
    { label: 'Anderes …', iso: '' },
  ]
  const custom = !days.slice(0, 2).some((d) => d.iso === s.day)
  const foot = s.kind === 'work' && !s.editing
    ? `<div class="rz-foot"><span style="font:700 var(--fs) var(--font-ui)">Hat jemand geholfen?</span><div style="display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:var(--gap)">${btn('save', 'Nein, speichern')}${btn('helpers', 'Ja', 'ghost')}</div></div>`
    : `<div class="rz-foot">${btn('save', s.editing ? 'Änderung speichern' : 'Speichern')}</div>`
  return `${head(s.customer.name, `<span class="rz-eyebrow">${k.label} · ${esc(s.entry.text)} · ${fmtEur(s.entry.unitCents)} je ${esc(s.entry.unit)}</span>${q(k.ask)}`)}
  <div class="rz-body">
    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
      <button type="button" class="rz-step" data-act="dec" aria-label="Weniger">${icon('minus', 32)}</button>
      <div class="rz-bignum" aria-live="polite"><b>${fmtQty(s.qty)}</b><small>${esc(s.entry.unit)}</small></div>
      <button type="button" class="rz-step" data-act="inc" aria-label="Mehr">${icon('plus', 32)}</button>
    </div>
    <div class="rz-chips rz-chips--fill">${QUICK.map((v) => `<button type="button" class="rz-chip" data-act="quick" data-v="${v}" aria-pressed="${s.qty === v}">${fmtQty(v)}</button>`).join('')}</div>
    <h2 class="rz-eyebrow" style="font-size:var(--fs)">Wann?</h2>
    <div class="rz-chips rz-chips--fill">${days.map((d, i) => `<button type="button" class="rz-chip" data-act="day" data-v="${d.iso}" data-i="${i}" aria-pressed="${i === 2 ? custom : s.day === d.iso}">${d.label}</button>`).join('')}</div>
    ${custom ? `<label class="rz-field">Tag wählen<input type="date" class="rz-input" data-bind="day" value="${esc(s.day)}" max="${s.today}" style="width:100%"></label>` : ''}
    <div class="rz-amount"><span style="display:flex;flex-direction:column"><b>${esc(fmtLongDay(s.day))}</b><small class="rz-muted">${fmtQty(s.qty)} ${esc(s.entry.unit)} × ${fmtEur(s.entry.unitCents)}, netto</small></span><b class="rz-num">${fmtEur(amountCents(s.qty, s.entry.unitCents))}</b></div>
  </div>${foot}${nav('bs')}`
}

/** 08 Helfer. @param {{ entry: CatalogEntry, qty: number, helpers: number, hours: number, rateCents: number }} s */
export function s08(s) {
  return `${head('Position', q('Helfer'))}
  <div class="rz-body">
    <h2 class="rz-eyebrow" style="font-size:var(--fs)">Wie viele Helfer?</h2>
    <div class="rz-grid" style="grid-template-columns:repeat(3,minmax(0,1fr))">${[1, 2, 3].map((n) => `<button type="button" class="rz-tile" data-act="helperCount" data-v="${n}" aria-pressed="${s.helpers === n}" style="align-items:center;justify-content:center"><strong style="font-size:28px">${n}</strong></button>`).join('')}</div>
    <h2 class="rz-eyebrow" style="font-size:var(--fs)">Wie lange je Helfer?</h2>
    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
      <button type="button" class="rz-step" data-act="hdec" aria-label="Weniger">${icon('minus', 32)}</button>
      <div class="rz-bignum" aria-live="polite"><b>${fmtQty(s.hours)}</b><small>Std. je Helfer</small></div>
      <button type="button" class="rz-step" data-act="hinc" aria-label="Mehr">${icon('plus', 32)}</button>
    </div>
    <div class="rz-card"><span class="rz-eyebrow">Vorschau Helferzeile</span><b>${esc(s.entry.text)} – Helfer, ${s.helpers} × ${fmtQty(s.hours)} = ${fmtQty(s.helpers * s.hours)} Std. × ${fmtEur(s.rateCents)}</b><div class="rz-sum rz-sum--total"><span></span><b>${fmtEur(amountCents(s.helpers * s.hours, s.rateCents))}</b></div></div>
  </div>
  <div class="rz-foot">${btn('saveWithHelpers', 'Speichern')}</div>${nav('bs')}`
}

/** 10 Tagesabschluss. */
export function s10() {
  return `${head('Für heute fertig', q('Rechnung abgeschlossen?'))}
  <div class="rz-body"><p style="margin:0;color:var(--text-2)">Wenn der Auftrag fertig ist, erstellst du jetzt die Rechnung. Sonst bleibt sie offen und es geht morgen weiter.</p></div>
  <div class="rz-foot">${btn('closeYes', 'Ja, Rechnung erstellen')}${btn('closeNo', 'Nein, es geht weiter', 'ghost')}</div>${nav('bs')}`
}

/** „Bis morgen!“ nach Nein. */
export function s10b() {
  return `<div class="rz-body" style="justify-content:center;align-items:center;text-align:center;gap:12px"><span class="rz-check" style="width:72px;height:72px">${icon('check', 40)}</span><h1 class="rz-q">Bleibt offen.<br>Bis morgen!</h1></div>
  <div class="rz-foot">${btn('goStart', 'Zum Start')}</div>${nav('bs')}`
}

/**
 * 11 (1g) Prüfen. Fehlt etwas, wird aus dem Haken ein Warnpunkt; die Meldungen
 * kommen aus `validateIssue` der App.
 * @param {{ customer: Customer, invoice: Invoice, number: string, today: string, sums: Sums, problems: string[], paymentDays: number }} s
 */
export function s11(s) {
  const { customer: c, invoice: inv, sums: t } = s
  const days = inv.positions.map((p) => p.date).sort()
  const first = days[0] ?? s.today
  const last = days[days.length - 1] ?? s.today
  const customerBad = s.problems.some((m) => m.startsWith('Beim Kunden') || m.startsWith('Der Kunde'))
  const priv = c.kind === 'private'
  /** @type {{ ok: boolean, na?: boolean, k: string, v: string }[]} */
  const rows = [
    { ok: !customerBad, k: 'Kunde', v: customerBad ? `${c.name} – Anschrift ergänzen` : `${c.name}, ${c.street}, ${c.zip} ${c.city}` },
    { ok: inv.positions.length > 0, k: 'Leistung', v: `${fmtDay(first, true)}–${fmtDay(last, true)} · ${inv.positions.length} Positionen` },
    { ok: !s.problems.some((m) => m.includes('Rechnungsdatum')), k: 'Rechnung', v: `Nr. ${s.number} · Datum heute, ${fmtDay(s.today, true)}` },
    { ok: true, k: 'Zahlungsziel', v: `${s.paymentDays} Tage, bis ${fmtDay(shiftDay(s.today, s.paymentDays), true)}` },
    priv ? { ok: true, k: '§\u00a035a EStG', v: `${fmtEur(t.labour35a)} Arbeits- und Fahrtkosten, steht auf der Rechnung` } : { ok: true, na: true, k: '§\u00a035a EStG', v: 'Entfällt bei Firmenkunden' },
  ]
  return `${head(c.name, q('Rechnung prüfen'))}
  <div class="rz-body" style="gap:14px">
    <div class="rz-hero"><span class="rz-eyebrow">Kunde zahlt</span><b>${fmtEur(t.gross)}</b><span style="font-size:17px;color:var(--text-2)">${t.tax ? `${fmtEur(t.net)} netto + ${fmtEur(t.tax)} USt (19&nbsp;%)` : `${fmtEur(t.net)} · Kleinunternehmer, ohne USt`}</span></div>
    <div class="rz-list">
      ${rows.map((r) => `<div><span class="rz-check${r.na ? ' rz-check--na' : ''}"${r.ok ? '' : ' style="background:var(--warn-soft);color:var(--warn-ink)"'}>${icon(r.na ? 'minus' : r.ok ? 'check' : 'warn', 16)}</span><span style="display:flex;flex-direction:column;gap:2px;min-width:0"><span class="k">${esc(r.k)}</span><span class="v">${esc(r.v)}</span></span></div>`).join('')}
      <button type="button" class="rz-btn" data-act="preview" style="border:0;border-radius:0;background:transparent;min-height:64px">${icon('eye', 22)}Vorschau ansehen</button>
    </div>
    ${s.problems.length ? `<div class="rz-msg rz-msg--warn" role="alert">${icon('warn', 20)}<span>${s.problems.map(esc).join('<br>')}</span></div>` : ''}
  </div>
  <div class="rz-foot">${btn('create', 'Rechnung erstellen', 'primary', s.problems.length ? 'disabled' : '')}<span style="display:flex;align-items:center;justify-content:center;gap:6px;font:600 16px var(--font-ui);color:var(--text-2)">${icon('lock', 18)}Danach nicht mehr änderbar, nur Storno.</span></div>${nav('bs')}`
}

/** Vorschau (Blatt). @param {{ customer: Customer, invoice: Invoice, number: string, sums: Sums }} s */
export function sPreview(s) {
  const t = s.sums
  return `${head('Vorschau', q(`Rechnung ${s.number}`))}
  <div class="rz-body"><div class="rz-card"><b>${esc(s.customer.name)}</b><span class="rz-muted">${esc(s.customer.street)}, ${esc(s.customer.zip)} ${esc(s.customer.city)}</span><hr class="rz-hr">
    ${s.invoice.positions.map((p) => `<div class="rz-sum"><span>${esc(p.text)}<br><small class="rz-muted">${esc(quantityCell(p))} × ${fmtEur(p.unitCents)}</small></span><b>${fmtEur(lineCents(p.quantity, p.unitCents))}</b></div>`).join('')}
    <hr class="rz-hr rz-hr--strong"><div class="rz-sum"><span>Netto</span><b>${fmtEur(t.net)}</b></div>${t.tax ? `<div class="rz-sum"><span>USt 19&nbsp;%</span><b>${fmtEur(t.tax)}</b></div>` : ''}<div class="rz-sum rz-sum--total"><span>Gesamt</span><b>${fmtEur(t.gross)}</b></div></div></div>${nav('bs')}`
}

/** 12 Fertig. @param {{ customer: Customer, invoice: Invoice, sums: Sums, message: string }} s */
export function s12(s) {
  const t = s.sums
  return `<div class="rz-body" style="justify-content:center;align-items:center;text-align:center;gap:12px">
    <span class="rz-check" style="width:84px;height:84px">${icon('check', 48)}</span>
    <h1 class="rz-q">Fertig!</h1><p style="margin:0;color:var(--text-2)">Rechnung ${esc(s.invoice.number ?? '')} an ${esc(s.customer.name)} über <b>${fmtEur(t.gross)}</b> ist erstellt.</p>
    ${s.message ? `<div class="rz-msg rz-msg--ok" role="status">${icon('checkCircle', 20)}<span>${esc(s.message)}</span></div>` : ''}
  </div>
  <div class="rz-foot">${btn('share', 'PDF teilen')}
    <div class="rz-note"><b>Jetzt sichern?</b><span style="font-size:var(--fs-sm);color:var(--text-2)">Eine verschlüsselte Sicherung schützt vor Datenverlust.</span><a class="rz-btn rz-btn--ghost" href="buero.html#sicherung">Zur Sicherung im Büro</a></div>
    ${btn('goStart', 'Zurück zum Start', 'ghost')}</div>${nav('bs')}`
}

/** Büro-Platzhalter (13–18 folgen). */
export function sOffice() {
  return `<header class="rz-head">${q('Büro')}</header><div class="rz-body"><div class="rz-empty"><strong>Kommt als Nächstes</strong><span>Rechnungen, Statistik, Stammdaten und Sicherung (Bildschirme 13–18).</span></div></div>${nav('bu')}`
}

/**
 * 09 Stammdaten-Blatt über dem aktuellen Bildschirm.
 * @param {{ tab: 'kunden'|'taetigkeiten', customers: Customer[], catalog: CatalogEntry[], theme: 'hell'|'dunkel' }} s
 */
export function s09(s) {
  return `<div class="rz-sheet" role="dialog" aria-label="Stammdaten">
    <div class="rz-head" style="padding-top:18px"><div class="rz-row"><span class="rz-eyebrow">Stammdaten</span><button type="button" class="rz-back" data-act="sheetClose" style="min-height:52px">Schließen</button></div>${q('Stammdaten')}</div>
    <div class="rz-body">
      <div class="rz-chips rz-chips--fill">${[['kunden', 'Kunden'], ['taetigkeiten', 'Tätigkeiten']].map(([k, l]) => `<button type="button" class="rz-chip" data-act="tab" data-v="${k}" aria-pressed="${s.tab === k}">${l}</button>`).join('')}</div>
      ${s.tab === 'kunden'
        ? `${btn('sheetNewCustomer', `${icon('plus', 24)}Neuer Kunde`, 'ghost', 'style="border-style:dashed"')}${s.customers.map((c) => `<div class="rz-amount"><span style="display:flex;flex-direction:column;min-width:0"><b>${esc(c.name)}</b><small class="rz-muted">${c.kind === 'business' ? 'Firma' : 'Privat'} · ${esc(c.zip)} ${esc(c.city)}</small></span></div>`).join('')}`
        : s.catalog.map((e) => `<label class="rz-amount"><span style="display:flex;flex-direction:column;min-width:0"><b>${esc(e.text)}</b><small class="rz-muted">${KINDS[e.kind].label} · je ${esc(e.unit)}</small></span><input class="rz-input" data-bind="cat.${e.id}" inputmode="decimal" value="${(e.unitCents / 100).toFixed(2).replace('.', ',')}" aria-label="Nettopreis ${esc(e.text)}" style="width:110px;min-height:56px"></label>`).join('')}
      <h2 class="rz-eyebrow" style="font-size:var(--fs)">Darstellung</h2>
      <div class="rz-chips rz-chips--fill">${['hell', 'dunkel'].map((t) => `<button type="button" class="rz-chip" data-act="theme" data-v="${t}" aria-pressed="${s.theme === t}">${t === 'hell' ? 'Hell' : 'Dunkel'}</button>`).join('')}</div>
      <hr class="rz-hr"><button type="button" class="rz-btn rz-btn--ghost" data-act="resetDemo">Beispieldaten zurücksetzen</button>
    </div></div>`
}

/** Bestätigung für Position antippen. @param {{ position: Position }} s */
export function sEditSheet(s) {
  return `<div class="rz-sheet rz-sheet--low" role="dialog" aria-label="Position"><div class="rz-body" style="padding-top:20px"><b style="font-size:21px">${esc(s.position.text)}</b><span class="rz-muted">${esc(quantityCell(s.position))} · ${fmtEur(lineCents(s.position.quantity, s.position.unitCents))}</span>
    ${s.position.helper ? '' : btn('changePosition', 'Ändern')}${btn('deletePosition', 'Löschen', 'ghost', 'style="border-color:var(--danger);color:var(--danger)"')}${btn('sheetClose', 'Abbrechen', 'ghost')}</div></div>`
}
