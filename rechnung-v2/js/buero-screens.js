/**
 * Büro-Bildschirme 13–18 als reine Funktionen (Zustand rein, HTML raus).
 * Handy und Desktop teilen dieselbe Struktur, das Layout steuert buero.css.
 * Anzeigewerte kommen aus der Fachlogik der App (Statistik, Datenschutz …).
 */
import { icon } from './icons.js'
import { esc } from './screens.js'
import { formatDate, formatIban, formatMoney, isValidIban, moneyInput } from '../../rechnung/js/format.js'
import { invoiceState, dueDate } from '../../rechnung/js/model.js'
import { reminderState } from '../../rechnung/js/backup.js'
import { yearStats } from '../../rechnung/js/stats.js'
import { retentionEnds, customerExtract } from '../../rechnung/js/privacy.js'
import { listRows, yearsOf, customerDeletable, hasIssued } from './buero-logic.js'

/** @typedef {import('../../rechnung/js/ui/app-state.js').Data} Data */

const KIND_LABEL = { work: 'Arbeit', material: 'Material', travel: 'Anfahrt', disposal: 'Entsorgung' }
const MONTHS = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez']

/** @param {string} act @param {string} text @param {'primary'|'ghost'|'danger'} [v] @param {string} [extra] */
const btn = (act, text, v = 'ghost', extra = '') => `<button type="button" class="rz-btn bu-btn rz-btn--${v === 'danger' ? 'ghost' : v}${v === 'danger' ? ' bu-danger' : ''}" data-act="${act}" ${extra}>${text}</button>`
/** @param {string} act @param {string} text @param {boolean} on @param {string} [v] */
const chip = (act, text, on, v = '') => `<button type="button" class="rz-chip" data-act="${act}" data-v="${esc(v)}" aria-pressed="${on}">${text}</button>`
/** @param {string} t */
const eyebrow = (t) => `<h2 class="rz-eyebrow">${t}</h2>`
const msg = (/** @type {string} */ text, /** @type {'ok'|'warn'|'error'} */ kind = 'ok') => text ? `<div class="rz-msg rz-msg--${kind}" role="${kind === 'error' ? 'alert' : 'status'}">${icon(kind === 'ok' ? 'checkCircle' : kind === 'warn' ? 'warn' : 'alert', 20)}<span>${esc(text)}</span></div>` : ''

/**
 * @param {string} key @param {string} label @param {string} val
 * @param {{ type?: string, mode?: string, hint?: string, error?: string, wide?: boolean, ac?: string }} [o]
 */
export function field(key, label, val, o = {}) {
  return `<label class="rz-field${o.wide ? ' bu-wide' : ''}">${label}<input class="rz-input" data-bind="${key}" value="${esc(val)}" type="${o.type ?? 'text'}"${o.mode ? ` inputmode="${o.mode}"` : ''}${o.error ? ' aria-invalid="true"' : ''}${o.ac ? ` autocomplete="${o.ac}"` : ''} style="width:100%">${o.hint ? `<small class="rz-muted">${o.hint}</small>` : ''}${o.error ? `<span class="rz-msg rz-msg--inline">${icon('alert', 20)}${esc(o.error)}</span>` : ''}</label>`
}
const toggle = (/** @type {string} */ act, /** @type {string} */ label, /** @type {boolean} */ on, /** @type {string} */ id = '') => `<button type="button" class="bu-switch" role="switch" aria-checked="${on}" data-act="${act}" data-id="${id}"><span>${label}</span><i aria-hidden="true"></i><b>${on ? 'an' : 'aus'}</b></button>`

/** Status-Marke. @param {ReturnType<typeof invoiceState>} s @param {{ paidOn: string | null, stornoOf: string | null }} x */
export function tag(s, x) {
  switch (s) {
    case 'open': return '<span class="rz-tag rz-tag--open">offen</span>'
    case 'issued': return '<span class="rz-tag">erstellt</span>'
    case 'paid': return `<span class="rz-tag rz-tag--paid">${icon('check', 14)}bezahlt${x.paidOn ? ' ' + formatDate(x.paidOn).slice(0, 6) : ''}</span>`
    case 'overdue': return '<span class="rz-tag rz-tag--late">! überfällig</span>'
    case 'cancelled': return '<span class="rz-tag rz-tag--void">storniert</span>'
    default: return `<span class="rz-tag" style="border-color:var(--line)">Storno zu ${esc(x.stornoOf ?? '')}</span>`
  }
}

/**
 * 13 Rechnungen.
 * @param {{ d: Data, today: string, filter: import('./buero-logic.js').Filter, year: number, expanded: string, confirm: { id: string, mode: string } | null, payForm: { id: string, date: string, amount: string } | null, message: string, error: string }} s
 */
export function s13(s) {
  const rows = listRows(s.d, { filter: s.filter, year: s.year }, s.today)
  const filters = /** @type {[string, string][]} */ ([['all', 'Alle'], ['open', 'Offen'], ['unpaid', 'Unbezahlt'], ['paid', 'Bezahlt']])
  const sum = rows.filter((r) => r.state === 'issued' || r.state === 'overdue').reduce((a, r) => a + r.rest, 0)
  return `
  <div class="bu-bar">
    <div class="rz-chips" role="group" aria-label="Filter">${filters.map(([k, l]) => chip('filter', l, s.filter === k, k)).join('')}</div>
    <div class="rz-chips" role="group" aria-label="Jahr">${yearsOf(s.d, s.today).map((y) => chip('year', String(y), s.year === y, String(y))).join('')}</div>
  </div>
  ${msg(s.message)}${msg(s.error, 'error')}
  ${rows.length === 0 ? `<div class="rz-empty"><strong>Keine Rechnungen</strong><span>Für diesen Filter gibt es im Jahr ${s.year} nichts. Neue Rechnungen entstehen auf der Baustelle.</span></div>` : ''}
  <div class="bu-list">${rows.map((r) => {
    const i = r.invoice
    const open = s.expanded === i.id
    return `<article class="bu-item${open ? ' is-open' : ''}">
      <button type="button" class="bu-row" data-act="expand" data-id="${i.id}" aria-expanded="${open}">
        <span class="bu-c-name"><b>${esc(r.name)}</b><small class="rz-muted">${i.number ? esc(i.number) + ' · ' + formatDate(i.date ?? '') : i.title ? esc(i.title) : 'noch nicht erstellt'}</small></span>
        <span class="bu-c-sum rz-num">${formatMoney(r.gross)}</span>
        <span class="bu-c-tag">${tag(r.state, r)}</span>
        <span class="bu-c-chev" aria-hidden="true">${icon('down', 20)}</span>
      </button>
      ${open ? detail13(s, r) : ''}</article>`
  }).join('')}</div>
  ${rows.some((r) => r.state === 'issued' || r.state === 'overdue') ? `<p class="rz-muted bu-foot">Noch offen in dieser Ansicht: <b class="rz-num">${formatMoney(sum)}</b></p>` : ''}`
}

/** @param {Parameters<typeof s13>[0]} s @param {ReturnType<typeof listRows>[number]} r */
function detail13(s, r) {
  const i = r.invoice
  const st = r.state
  const c = s.confirm?.id === i.id ? s.confirm : null
  const pay = s.payForm?.id === i.id ? s.payForm : null
  const info = i.status === 'issued' ? `<p class="rz-muted">Fällig am ${formatDate(dueDate(i))}${r.rest > 0 && r.rest !== r.gross ? ` · Rest ${formatMoney(r.rest)}` : ''}</p>` : `<p class="rz-muted">${i.positions.length} Positionen · noch nicht erstellt</p>`
  /** @type {string[]} */
  const a = []
  if (st === 'open') a.push(`<a class="rz-btn bu-btn rz-btn--primary" href="prototype.html">Fortsetzen</a>`, btn('deleteOpen', `${icon('trash', 18)}Löschen`, 'danger', `data-id="${i.id}"`))
  else {
    a.push(btn('pdf', `${icon('eye', 18)}Vorschau`, 'ghost', `data-id="${i.id}"`), btn('share', `${icon('share', 18)}Teilen`, 'ghost', `data-id="${i.id}"`))
    if (st === 'issued' || st === 'overdue') a.push(btn('payOpen', 'Zahlung erfassen', 'primary', `data-id="${i.id}"`))
    if (st === 'paid') a.push(btn('payUndo', `${icon('rotate', 18)}Zahlung zurücknehmen`, 'ghost', `data-id="${i.id}"`))
    if (st !== 'cancelled' && st !== 'cancellation') a.push(btn('cancelAsk', `${icon('ban', 18)}Stornieren`, 'danger', `data-id="${i.id}" data-v="plain"`), btn('cancelAsk', 'Stornieren und neu erstellen', 'danger', `data-id="${i.id}" data-v="recreate"`))
  }
  const positions = `<ul class="bu-pos">${i.positions.map((p) => `<li><span>${esc(p.text)}<small class="rz-muted"> ${p.quantity.toLocaleString('de-DE')} ${esc(p.unit)} × ${formatMoney(p.unitCents)}</small></span></li>`).join('')}</ul>`
  return `<div class="bu-detail">${info}${positions}
    ${pay ? `<div class="rz-card bu-form">${eyebrow('Zahlung erfassen')}<div class="bu-grid2">${field('pay.date', 'Datum', pay.date, { type: 'date' })}${field('pay.amount', 'Betrag (€)', pay.amount, { mode: 'decimal' })}</div><div class="bu-actions">${btn('paySave', 'Zahlung speichern', 'primary')}${btn('payCancel', 'Abbrechen')}</div></div>` : ''}
    ${c ? `<div class="rz-msg rz-msg--warn" role="alert">${icon('warn', 20)}<span>${c.mode === 'recreate' ? 'Stornorechnung erstellen und eine Kopie zum Neu-Erstellen öffnen?' : 'Stornorechnung erstellen? Das lässt sich nicht zurücknehmen.'}</span></div><div class="bu-actions">${btn('cancelDo', 'Ja, stornieren', 'primary', `data-id="${i.id}" data-v="${c.mode}"`)}${btn('cancelNo', 'Abbrechen')}</div>` : `<div class="bu-actions">${a.join('')}</div>`}
  </div>`
}

/**
 * 14 Statistik.
 * @param {{ d: Data, today: string, year: number, basis: 'invoice'|'payment' }} s
 */
export function s14(s) {
  const st = yearStats(s.d.invoices, s.d.payments, s.year, s.today)
  const net = s.basis === 'invoice' ? st.netByMonth.byInvoice : st.netByMonth.byPayment
  const vat = s.basis === 'invoice' ? st.vatByQuarter.byInvoice : st.vatByQuarter.byPayment
  const q = Math.floor((Number(s.today.slice(5, 7)) - 1) / 3)
  const max = Math.max(1, ...net)
  const kinds = /** @type {const} */ (['work', 'travel', 'material', 'disposal'])
  const kindSum = kinds.reduce((a, k) => a + Math.max(0, st.shareByKind[k]), 0) || 1
  const bars = net.map((v, m) => {
    const h = Math.round((v / max) * 160)
    return `<g><rect x="${m * 44 + 8}" y="${180 - h}" width="30" height="${h}" rx="6" fill="var(--accent)"><title>${MONTHS[m]}: ${formatMoney(v)}</title></rect><text x="${m * 44 + 23}" y="198" text-anchor="middle" font-size="12" fill="var(--text-3)">${MONTHS[m]}</text>${v > 0 ? `<text x="${m * 44 + 23}" y="${174 - h}" text-anchor="middle" font-size="11" font-weight="700" fill="var(--text-2)">${Math.round(v / 100000) / 10 >= 1 ? (Math.round(v / 10000) / 10).toLocaleString('de-DE') + ' T' : Math.round(v / 100)}</text>` : ''}</g>`
  }).join('')
  return `
  <div class="bu-bar"><div class="rz-chips" role="group" aria-label="Jahr">${yearsOf(s.d, s.today).map((y) => chip('year', String(y), s.year === y, String(y))).join('')}</div>
    <div class="rz-chips" role="group" aria-label="Zählweise">${chip('basis', 'nach Rechnungsdatum', s.basis === 'invoice', 'invoice')}${chip('basis', 'nach Zahlungseingang', s.basis === 'payment', 'payment')}</div></div>
  <div class="bu-kpis">
    <div class="rz-card bu-kpi"><span class="rz-eyebrow">Umsatz netto</span><b class="rz-num">${formatMoney(st.revenueNet)}</b></div>
    <div class="rz-card bu-kpi"><span class="rz-eyebrow">Offen${st.open.overdueCount ? ' / überfällig' : ''}</span><b class="rz-num">${formatMoney(st.open.cents)}</b><small class="rz-muted">${st.open.count} Rechnungen${st.open.overdueCount ? ` · davon ${st.open.overdueCount} überfällig (${formatMoney(st.open.overdueCents)})` : ''}</small></div>
    <div class="rz-card bu-kpi"><span class="rz-eyebrow">Stunden</span><b class="rz-num">${(st.hours.own + st.hours.helper).toLocaleString('de-DE')}</b><small class="rz-muted">eigene ${st.hours.own.toLocaleString('de-DE')} · Helfer ${st.hours.helper.toLocaleString('de-DE')}</small></div>
    <div class="rz-card bu-kpi"><span class="rz-eyebrow">USt im ${q + 1}. Quartal</span><b class="rz-num">${formatMoney(vat[q] ?? 0)}</b><small class="rz-muted">${s.basis === 'invoice' ? 'Soll-Versteuerung' : 'Ist-Versteuerung'}</small></div>
  </div>
  <section class="rz-card"><div class="rz-row">${eyebrow('Umsatz netto je Monat')}<span class="rz-muted">${s.year} · Werte in €</span></div>
    <svg viewBox="0 0 528 206" role="img" aria-label="Umsatz netto je Monat ${s.year}" class="bu-chart">${[0, 1, 2, 3].map((n) => `<line x1="0" x2="528" y1="${180 - n * 53}" y2="${180 - n * 53}" stroke="var(--line)" stroke-width="1"/>`).join('')}${bars}</svg>
    <details class="bu-table"><summary>Als Tabelle</summary><table><tbody>${net.map((v, m) => `<tr><th scope="row">${MONTHS[m]}</th><td class="rz-num">${formatMoney(v)}</td></tr>`).join('')}</tbody></table></details></section>
  <div class="bu-cols">
    <section class="rz-card">${eyebrow('Umsatzsteuer je Quartal (Voranmeldung)')}<table class="bu-tbl"><tbody>${[0, 1, 2, 3].map((n) => `<tr><th scope="row">${n + 1}. Quartal</th><td class="rz-num">${formatMoney(vat[n] ?? 0)}</td></tr>`).join('')}<tr class="is-sum"><th scope="row">Summe</th><td class="rz-num">${formatMoney(vat.reduce((a, b) => a + b, 0))}</td></tr></tbody></table></section>
    <section class="rz-card">${eyebrow('Anteile nach Art')}${kinds.map((k) => { const v = Math.max(0, st.shareByKind[k]); const p = Math.round((v / kindSum) * 100); return `<div class="bu-share"><span>${KIND_LABEL[k]}</span><span class="bu-meter" aria-hidden="true"><i style="width:${p}%"></i></span><b class="rz-num">${p} %</b></div>` }).join('')}</section>
  </div>
  <div class="bu-cols">
    <section class="rz-card">${eyebrow('Top-Kunden')}${st.topCustomers.length ? `<ol class="bu-rank">${st.topCustomers.slice(0, 5).map((c) => `<li><span>${esc(c.name)}<small class="rz-muted"> ${c.hours.toLocaleString('de-DE')} Std.</small></span><b class="rz-num">${formatMoney(c.net)}</b></li>`).join('')}</ol>` : '<p class="rz-muted">Noch keine Rechnungen in diesem Jahr.</p>'}</section>
    <section class="rz-card">${eyebrow('Tätigkeiten')}${st.byActivity.length ? `<ol class="bu-rank">${st.byActivity.slice(0, 6).map((a) => `<li><span>${esc(a.text)}</span><b class="rz-num">${formatMoney(a.net)}</b></li>`).join('')}</ol>` : '<p class="rz-muted">Noch nichts erfasst.</p>'}</section>
  </div>`
}

/** 15 Firma. @param {{ d: Data }} s */
export function s15(s) {
  const c = s.d.company
  const ibanBad = c.iban.trim() !== '' && !isValidIban(c.iban)
  return `<p class="rz-muted" style="margin:0">Änderungen werden automatisch gespeichert.</p>
  <section class="rz-card bu-form">${eyebrow('Name und Anschrift')}<div class="bu-grid2">${field('co.name', 'Name', c.name, { ac: 'organization' })}${field('co.street', 'Straße und Nr.', c.street, { ac: 'street-address' })}${field('co.zip', 'PLZ', c.zip)}${field('co.city', 'Ort', c.city)}</div></section>
  <section class="rz-card bu-form">${eyebrow('Kontakt und Steuer')}<div class="bu-grid2">${field('co.email', 'E-Mail', c.email, { type: 'email' })}${field('co.phone', 'Telefon', c.phone, { type: 'tel' })}${field('co.taxNumber', 'Steuernummer oder USt-IdNr.', c.taxNumber, { wide: true })}</div></section>
  <section class="rz-card bu-form">${eyebrow('Bank')}<div class="bu-grid2">${field('co.iban', 'IBAN', formatIban(c.iban), { wide: true, ...(ibanBad ? { error: 'Die IBAN ist ungültig (Tippfehler?).' } : {}) })}${field('co.bic', 'BIC', c.bic)}${field('co.bank', 'Bank', c.bank)}${field('co.paymentDays', 'Zahlungsziel (Tage)', String(c.paymentDays), { mode: 'numeric' })}</div></section>
  <section class="rz-card bu-form">${eyebrow('Besteuerung ab Datum')}
    ${[...c.taxPeriods].sort((a, b) => a.from.localeCompare(b.from)).map((p, i) => `<div class="bu-period"><b>ab ${formatDate(p.from)}</b><span>${p.mode === 'regular' ? 'Regelbesteuerung (19 %)' : 'Kleinunternehmer, ohne USt'}</span>${btn('periodDel', icon('x', 18), 'ghost', `data-v="${i}" aria-label="Zeitraum entfernen"`)}</div>`).join('') || '<p class="rz-muted">Ohne Eintrag gilt Kleinunternehmer.</p>'}
    <div class="bu-grid2 bu-add">${field('period.start', 'Neu ab', s.d.company.taxPeriods.length ? '' : '', { type: 'date' })}<div class="rz-chips" role="group" aria-label="Art">${chip('periodMode', 'Regel', true, 'regular')}${chip('periodMode', 'Klein', false, 'small')}</div></div>${btn('periodAdd', `${icon('plus', 18)}Zeitraum hinzufügen`)}</section>
  <section class="rz-card bu-form">${eyebrow('Helfer und Texte')}<div class="bu-grid2">${field('co.helperRate', 'Helfer-Stundensatz netto (€)', moneyInput(c.helperRateCents), { mode: 'decimal' })}</div>
    ${field('co.intro', 'Satz über der Tabelle', c.intro, { wide: true })}${field('co.closing', 'Schlusssatz', c.closing, { wide: true })}${field('co.smallBusinessNote', 'Hinweis Kleinunternehmer', c.smallBusinessNote, { wide: true })}</section>
  <section class="rz-card bu-form">${eyebrow('Auf der Rechnung')}${toggle('tog', 'Arbeitskosten nach § 35a ausweisen', c.show35a, 'show35a')}${toggle('tog', 'Aufbewahrungshinweis bei Privatkunden', c.retentionNotice, 'retentionNotice')}</section>`
}

/** 16 Tätigkeiten. @param {{ d: Data }} s */
export function s16(s) {
  return `<div class="rz-row bu-bar"><p class="rz-muted" style="margin:0">Preise sind netto. Änderungen gelten für neue Positionen, erstellte Rechnungen bleiben unverändert.</p>${btn('catAdd', `${icon('plus', 18)}Neu`, 'primary')}</div>
  <div class="bu-cards">${s.d.catalog.map((e) => `<section class="rz-card bu-form" data-id="${e.id}">
    <div class="rz-row"><b>${esc(e.text) || 'Neue Tätigkeit'}</b>${btn('catDel', icon('trash', 18), 'ghost', `data-id="${e.id}" aria-label="${esc(e.text)} löschen"`)}</div>
    <div class="rz-chips" role="group" aria-label="Art">${/** @type {const} */ (['work', 'material', 'travel', 'disposal']).map((k) => chip('catKind', KIND_LABEL[k], e.kind === k, `${e.id}|${k}`)).join('')}</div>
    <div class="bu-grid2">${field(`cat.${e.id}.text`, 'Bezeichnung', e.text, { wide: true })}${field(`cat.${e.id}.unit`, 'Einheit', e.unit)}${field(`cat.${e.id}.price`, 'Nettopreis (€)', moneyInput(e.unitCents), { mode: 'decimal' })}</div>
    <div class="rz-chips" role="group" aria-label="Steuersatz">${[19, 7, 0].map((r) => chip('catVat', `${r} %`, e.vatRate === r, `${e.id}|${r}`)).join('')}</div>
    ${toggle('catLabor', 'zählt als Arbeitskosten (§ 35a)', e.labor, e.id)}
    ${e.kind === 'work' ? field(`cat.${e.id}.helper`, 'Eigener Helfer-Satz (€, leer = Firmenvorgabe)', e.helperRateCents === null ? '' : moneyInput(e.helperRateCents), { mode: 'decimal' }) : ''}
  </section>`).join('')}</div>`
}

/** 17 Kunden. @param {{ d: Data, today: string, selected: string, query: string, message: string }} s */
export function s17(s) {
  const q = s.query.trim().toLowerCase()
  const list = s.d.customers.filter((c) => !q || c.name.toLowerCase().includes(q)).sort((a, b) => a.name.localeCompare(b.name, 'de'))
  const c = s.d.customers.find((x) => x.id === s.selected)
  const issued = c ? hasIssued(s.d, c.id) : false
  const last = c ? s.d.invoices.filter((i) => i.customerId === c.id && i.status === 'issued').map((i) => i.date ?? '').sort().pop() : undefined
  return `<div class="bu-split">
  <div class="bu-master"><div class="rz-row bu-bar"><label class="rz-input rz-input--search" style="min-height:var(--tap)">${icon('search', 20)}<input data-bind="cq" type="search" value="${esc(s.query)}" placeholder="Kunde suchen" aria-label="Kunde suchen" style="flex:1;min-width:0;border:0;background:transparent;color:inherit;font:inherit;outline:none"></label>${btn('custAdd', `${icon('plus', 18)}Neu`, 'primary')}</div>
    <div class="bu-cards">${list.map((x) => `<button type="button" class="rz-tile bu-cust" data-act="custSel" data-id="${x.id}" aria-pressed="${x.id === s.selected}"><strong>${esc(x.name) || 'Neuer Kunde'}</strong><small>${x.kind === 'business' ? 'Firma' : 'Privat'} · ${esc(x.zip)} ${esc(x.city)}${x.blocked ? ' · gesperrt' : ''}</small></button>`).join('')}</div></div>
  <div class="bu-detail-pane">${c ? `${msg(s.message)}<section class="rz-card bu-form">${eyebrow('Kunde')}
    <div class="rz-chips" role="group" aria-label="Art">${chip('custKind', 'Privat', c.kind === 'private', 'private')}${chip('custKind', 'Firma', c.kind === 'business', 'business')}</div>
    <div class="bu-grid2">${field('cu.name', c.kind === 'business' ? 'Firmenname' : 'Name', c.name, { wide: true })}${field('cu.street', 'Straße und Nr.', c.street, { wide: true })}${field('cu.zip', 'PLZ', c.zip)}${field('cu.city', 'Ort', c.city)}${field('cu.phone', 'Telefon (freiwillig)', c.phone, { type: 'tel' })}${field('cu.email', 'E-Mail (freiwillig)', c.email, { type: 'email' })}</div></section>
    <section class="rz-card bu-form">${eyebrow('Datenschutz')}<p class="rz-muted" style="margin:0">${issued ? `Mit erstellten Rechnungen: nur sperren. Löschen frühestens ab ${formatDate(retentionEnds(last ?? s.today))} (8 Jahre Aufbewahrung).` : 'Keine erstellten Rechnungen, löschen ist möglich.'}</p>
    <div class="bu-actions">${toggle('custBlock', 'Kunde sperren', c.blocked, c.id)}${btn('extract', `${icon('download', 18)}Datenauszug`, 'ghost', `data-id="${c.id}"`)}${btn('custDel', `${icon('trash', 18)}Löschen`, 'danger', `data-id="${c.id}" ${customerDeletable(s.d, c.id, s.today) ? '' : 'disabled'}`)}</div></section>` : '<div class="rz-empty"><strong>Kunde wählen</strong><span>Wähle links einen Kunden, um Anschrift und Kontakt zu ändern.</span></div>'}</div></div>`
}

/**
 * 18 Sicherung.
 * @param {{ lastBackup: string | null, snapshots: { id: string, at: string, reason: string }[], now: string, message: string, error: string, backupBusy: boolean, restore: { name: string, counts: string } | null, persisted: boolean | null, installed: boolean }} s
 */
export function s18(s) {
  const r = reminderState(s.lastBackup, s.now)
  const days = s.lastBackup ? Math.round((Date.parse(s.now.slice(0, 10)) - Date.parse(s.lastBackup.slice(0, 10))) / 86_400_000) : null
  const txt = { ok: `Alles in Ordnung, zuletzt vor ${days} Tagen gesichert.`, due: `Sicherung fällig, zuletzt vor ${days} Tagen.`, overdue: days === null ? 'Noch nie gesichert.' : `Sicherung überfällig, zuletzt vor ${days} Tagen.` }[r]
  return `${msg(txt, r === 'ok' ? 'ok' : r === 'due' ? 'warn' : 'error')}${msg(s.message)}${msg(s.error, 'error')}
  <div class="bu-cols">
  <section class="rz-card bu-form">${eyebrow('Sicherung erstellen')}<p class="rz-muted" style="margin:0">Verschlüsselt mit deinem Passwort (PBKDF2 + AES-256). Ohne Passwort lässt sie sich nicht öffnen, es gibt keine Wiederherstellung.</p>
    ${field('bk.pw', 'Passwort', '', { type: 'password', ac: 'new-password' })}${field('bk.pw2', 'Passwort wiederholen', '', { type: 'password', ac: 'new-password' })}
    ${btn('backupMake', `${icon('download', 18)}${s.backupBusy ? 'Verschlüssele …' : 'Sicherung erstellen und teilen'}`, 'primary', s.backupBusy ? 'disabled' : '')}</section>
  <section class="rz-card bu-form">${eyebrow('Sicherung prüfen oder einspielen')}
    <label class="rz-field">Datei (.rsich)<input class="rz-input" type="file" accept=".rsich,application/json" data-bind="rs.file" style="width:100%;padding-top:12px"></label>${field('rs.pw', 'Passwort', '', { type: 'password', ac: 'current-password' })}
    ${btn('restoreCheck', 'Prüfen', 'ghost')}
    ${s.restore ? `<div class="rz-msg rz-msg--ok" role="status">${icon('checkCircle', 20)}<span>${esc(s.restore.name)}: ${esc(s.restore.counts)}</span></div>${btn('restoreDo', 'Einspielen (ersetzt die jetzigen Daten)', 'danger')}` : ''}</section></div>
  <div class="bu-cols">
  <section class="rz-card bu-form">${eyebrow('Zwischenstände')}<p class="rz-muted" style="margin:0">Entstehen automatisch nach jeder Rechnung und vor Zahlung, Storno, Einspielen und Zurückholen. Gezeigt werden die letzten 8.</p>
    ${s.snapshots.length ? s.snapshots.map((x) => `<div class="bu-period"><span><b>${esc(x.reason)}</b><small class="rz-muted"> ${new Date(x.at).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })}</small></span>${btn('snapRestore', `${icon('rotate', 18)}Zurückholen`, 'ghost', `data-id="${x.id}"`)}</div>`).join('') : '<p class="rz-muted" style="margin:0">Noch keine.</p>'}</section>
  <section class="rz-card bu-form">${eyebrow('Gerät')}
    <div class="bu-period"><span>Dauerhafter Speicher</span><b>${s.persisted === null ? 'unbekannt' : s.persisted ? '✓ ja' : '! nein'}</b></div>
    <div class="bu-period"><span>Als App installiert</span><b>${s.installed ? '✓ ja' : '! nein'}</b></div>
    ${s.installed ? '' : '<p class="rz-muted" style="margin:0">Zum Home-Bildschirm hinzufügen, sonst löscht Safari die Daten nach 7 Tagen.</p>'}
    ${btn('resetDemo', 'Beispieldaten zurücksetzen', 'danger')}</section></div>`
}

/** Datenauszug für Kunden als Text. @param {Data} d @param {string} id */
export function extractText(d, id) {
  const c = d.customers.find((x) => x.id === id)
  return c ? customerExtract(c, d.invoices) : ''
}
export { invoiceState }
