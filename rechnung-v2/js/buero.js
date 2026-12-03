/**
 * Büro-Prototyp 13–18: Rechnungen, Statistik, Stammdaten (Firma, Tätigkeiten,
 * Kunden), Sicherung. Handy (Leiste unten) und Desktop (Seitenleiste).
 * Zustand → Ansicht (buero-screens.js); Ereignisse über data-act / data-bind.
 */
import { icon } from './icons.js'
import { isValidIban, formatIban, parseMoney, todayISO } from '../../rechnung/js/format.js'
import { newId } from '../../rechnung/js/model.js'
import { reminderState, readBackupFile, backupFileName } from '../../rechnung/js/backup.js'
import { encryptJson } from '../../rechnung/js/crypto.js'
import { load, save, seed, snapshot, core, applyCore } from './buero-store.js'
import { recordPayment, undoPayments, cancelInvoice, deleteOpen, customerDeletable } from './buero-logic.js'
import { buildPdfModel } from '../../rechnung/js/pdf-model.js'
import { loadPdfFonts } from '../../rechnung/js/pdf-fonts.js'
import { renderInvoicePdfV2 } from './pdf-v2.js'
import { s13, s14, s15, s16, s17, s18, extractText } from './buero-screens.js'

/** @typedef {'rechnungen'|'statistik'|'firma'|'taetigkeiten'|'kunden'|'sicherung'} Section */
/** @type {Record<Section, { title: string, nr: string, icon: string, group: 'main'|'stamm' }>} */
const SECTIONS = {
  rechnungen: { title: 'Rechnungen', nr: '13', icon: 'receipt', group: 'main' },
  statistik: { title: 'Statistik', nr: '14', icon: 'chart', group: 'main' },
  firma: { title: 'Firma', nr: '15', icon: 'building', group: 'stamm' },
  taetigkeiten: { title: 'Tätigkeiten', nr: '16', icon: 'list', group: 'stamm' },
  kunden: { title: 'Kunden', nr: '17', icon: 'users', group: 'stamm' },
  sicherung: { title: 'Sicherung', nr: '18', icon: 'shield', group: 'main' },
}

let d = load()
const today = () => todayISO()
const ui = {
  filter: /** @type {import('./buero-logic.js').Filter} */ ('all'),
  year: Number(today().slice(0, 4)),
  expanded: '', confirm: /** @type {{ id: string, mode: string } | null} */ (null),
  payForm: /** @type {{ id: string, date: string, amount: string } | null} */ (null),
  message: '', error: '', basis: /** @type {'invoice'|'payment'} */ ('invoice'),
  saved: false, period: { from: '', mode: 'regular' },
  selected: '', query: '', custMessage: '',
  bk: { pw: '', pw2: '' }, rs: { pw: '', file: /** @type {File | null} */ (null) },
  busy: false, restore: /** @type {{ name: string, counts: string, stores: any } | null} */ (null),
  persisted: /** @type {boolean | null} */ (null),
}
const installed = () => window.matchMedia('(display-mode: standalone)').matches || /** @type {any} */ (navigator).standalone === true

const root = /** @type {HTMLElement} */ (document.querySelector('#app'))

/** @returns {Section} */
function section() {
  const h = location.hash.slice(1)
  return h in SECTIONS ? /** @type {Section} */ (h) : 'rechnungen'
}

function flash(/** @type {string} */ m, /** @type {string} */ e = '') { ui.message = m; ui.error = e }

function body(/** @type {Section} */ sec) {
  const now = new Date().toISOString()
  switch (sec) {
    case 'rechnungen': return s13({ d, today: today(), filter: ui.filter, year: ui.year, expanded: ui.expanded, confirm: ui.confirm, payForm: ui.payForm, message: ui.message, error: ui.error })
    case 'statistik': return s14({ d, today: today(), year: ui.year, basis: ui.basis })
    case 'firma': return s15({ d, saved: ui.saved })
    case 'taetigkeiten': return s16({ d })
    case 'kunden': return s17({ d, today: today(), selected: ui.selected, query: ui.query, message: ui.custMessage })
    case 'sicherung': return s18({ d, now, message: ui.message, error: ui.error, backupBusy: ui.busy, restore: ui.restore, persisted: ui.persisted, installed: installed() })
  }
}

function render() {
  const sec = section()
  const meta = SECTIONS[sec]
  const keep = root.querySelector('.bu-main')
  const top = keep instanceof HTMLElement ? keep.scrollTop : 0
  const due = reminderState(d.lastBackup, new Date().toISOString()) !== 'ok'
  const link = (/** @type {Section} */ s) => `<a href="#${s}" class="bu-nav-i" ${s === sec ? 'aria-current="page"' : ''}>${icon(SECTIONS[s].icon, 22)}<span>${SECTIONS[s].title}</span>${s === 'sicherung' && due ? '<em class="bu-badge">fällig</em>' : ''}</a>`
  const mainTabs = /** @type {Section[]} */ (['rechnungen', 'statistik', 'sicherung'])
  const stammTabs = /** @type {Section[]} */ (['firma', 'taetigkeiten', 'kunden'])
  const inStamm = meta.group === 'stamm'
  document.documentElement.dataset['rt'] = `bu-${d.theme}`
  root.dataset['rt'] = `bu-${d.theme}`
  root.innerHTML = `
  <aside class="bu-side"><div class="bu-brand"><span class="rz-eyebrow">Felix GmbH</span><b class="rz-num">Rechnung</b></div>
    <a href="prototype.html" class="bu-nav-i">${icon('hammer', 22)}<span>Baustelle</span></a>
    <span class="rz-eyebrow bu-sep">Büro</span>${link('rechnungen')}${link('statistik')}
    <span class="rz-eyebrow bu-sep">Stammdaten</span>${stammTabs.map(link).join('')}
    <span class="rz-eyebrow bu-sep">Daten</span>${link('sicherung')}
    <div class="bu-side-foot">${themeChips()}</div></aside>
  <div class="bu-col">
    <header class="bu-top"><div class="bu-top-row"><span class="rz-eyebrow">Felix GmbH · ${meta.nr}</span><span class="bu-theme-m">${themeChips()}</span></div><h1 class="rz-q">${inStamm ? 'Stammdaten' : meta.title}</h1>
      <nav class="bu-tabs" aria-label="Büro">${(inStamm ? stammTabs : mainTabs).map((s) => `<a href="#${s}" ${s === sec ? 'aria-current="page"' : ''}>${SECTIONS[s].title}${s === 'sicherung' && due ? ' <em class="bu-badge">fällig</em>' : ''}</a>`).join('')}</nav></header>
    <main class="bu-main" id="main">${body(sec)}</main>
    <nav class="rz-nav bu-bottom" aria-label="Bereiche"><a href="prototype.html">${icon('hammer')}Baustelle</a><a href="#rechnungen" ${inStamm ? '' : 'aria-current="page"'}>${icon('briefcase')}Büro${due ? '<em class="bu-badge">!</em>' : ''}</a><a href="#firma" ${inStamm ? 'aria-current="page"' : ''}>${icon('database')}Stammdaten</a></nav>
  </div>`
  const m = root.querySelector('.bu-main')
  if (m instanceof HTMLElement) m.scrollTop = top
  save(d)
}

function themeChips() {
  return `<span class="rz-chips">${['hell', 'dunkel'].map((t) => `<button type="button" class="rz-chip" data-act="theme" data-v="${t}" aria-pressed="${d.theme === t}">${t === 'hell' ? 'Hell' : 'Dunkel'}</button>`).join('')}</span>`
}

/** @param {string} name @param {string | Blob} text @param {string} [type] */
function download(name, text, type = 'text/plain') {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const a = Object.assign(document.createElement('a'), { href: url, download: name })
  document.body.append(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

/** PDF der erstellten Rechnung im V2-Look (im Prototyp frisch erzeugt, in der App aus dem Archiv). @param {string} id */
async function makePdf(id) {
  const inv = d.invoices.find((i) => i.id === id)
  const jspdf = /** @type {any} */ (window).jspdf
  if (!inv || !inv.company || !inv.customer || !jspdf) throw new Error('Für diese Rechnung gibt es kein PDF.')
  const original = inv.cancels ? d.invoices.find((o) => o.id === inv.cancels) : undefined
  const doc = renderInvoicePdfV2(buildPdfModel(inv, original), inv.company, inv.customer, jspdf.jsPDF, await loadPdfFonts())
  return { blob: doc.output('blob'), name: `Rechnung-${inv.number ?? 'entwurf'}.pdf` }
}

/** @type {Record<string, (el: HTMLElement) => void | Promise<void>>} */
const actions = {
  theme(el) { d.theme = el.dataset['v'] === 'dunkel' ? 'dunkel' : 'hell' },
  filter(el) { ui.filter = /** @type {any} */ (el.dataset['v'] ?? 'all'); ui.expanded = ''; ui.confirm = null },
  year(el) { ui.year = Number(el.dataset['v']); ui.expanded = '' },
  basis(el) { ui.basis = el.dataset['v'] === 'payment' ? 'payment' : 'invoice' },
  expand(el) { const id = el.dataset['id'] ?? ''; ui.expanded = ui.expanded === id ? '' : id; ui.confirm = null; ui.payForm = null; flash('') },
  async pdf(el) {
    try {
      const { blob } = await makePdf(el.dataset['id'] ?? '')
      window.open(URL.createObjectURL(blob), '_blank')
      flash('PDF geöffnet.')
    } catch (e) { flash('', e instanceof Error ? e.message : 'PDF ging nicht.') }
  },
  async share(el) {
    try {
      const { blob, name } = await makePdf(el.dataset['id'] ?? '')
      const file = new File([blob], name, { type: 'application/pdf' })
      if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) await navigator.share({ files: [file], title: name }).catch(() => {})
      else download(name, blob, 'application/pdf')
      flash('PDF bereit zum Teilen.')
    } catch (e) { flash('', e instanceof Error ? e.message : 'Teilen ging nicht.') }
  },
  payOpen(el) {
    const i = d.invoices.find((x) => x.id === el.dataset['id']); if (!i?.totals) return
    const paid = d.payments.filter((p) => p.invoiceId === i.id).reduce((a, p) => a + p.cents, 0)
    ui.payForm = { id: i.id, date: today(), amount: ((i.totals.gross - paid) / 100).toFixed(2).replace('.', ',') }
  },
  payCancel() { ui.payForm = null },
  paySave() {
    const f = ui.payForm; if (!f) return
    const cents = parseMoney(f.amount)
    snapshot(d, 'Vor Zahlung')
    const err = recordPayment(d, f.id, f.date, cents ?? 0)
    if (err) { d.snapshots.shift(); flash('', err); return }
    ui.payForm = null; flash('Zahlung gespeichert.')
  },
  payUndo(el) { snapshot(d, 'Vor Zahlung zurücknehmen'); undoPayments(d, el.dataset['id'] ?? ''); flash('Zahlung zurückgenommen.') },
  cancelAsk(el) { ui.confirm = { id: el.dataset['id'] ?? '', mode: el.dataset['v'] ?? 'plain' }; ui.payForm = null },
  cancelNo() { ui.confirm = null },
  cancelDo(el) {
    snapshot(d, 'Vor Storno')
    const err = cancelInvoice(d, el.dataset['id'] ?? '', today(), el.dataset['v'] === 'recreate')
    ui.confirm = null
    if (err) { d.snapshots.shift(); flash('', err) } else flash(el.dataset['v'] === 'recreate' ? 'Storniert. Die Kopie wartet unter „Offen“, Fortsetzen auf der Baustelle.' : 'Storniert. Die Stornorechnung steht in der Liste.')
  },
  deleteOpen(el) { deleteOpen(d, el.dataset['id'] ?? ''); ui.expanded = ''; flash('Offene Rechnung gelöscht.') },
  periodMode(el) { ui.period.mode = el.dataset['v'] ?? 'regular' },
  periodAdd() {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(ui.period.from)) { flash('', 'Bitte ein Datum für den Zeitraum wählen.'); return }
    d.company.taxPeriods = [...d.company.taxPeriods.filter((p) => p.from !== ui.period.from), { from: ui.period.from, mode: ui.period.mode === 'small' ? 'small' : 'regular' }]
    ui.period.from = ''; flash('')
  },
  periodDel(el) { const sorted = [...d.company.taxPeriods].sort((a, b) => a.from.localeCompare(b.from)); sorted.splice(Number(el.dataset['v']), 1); d.company.taxPeriods = sorted },
  tog(el) { const k = /** @type {'show35a'|'retentionNotice'} */ (el.dataset['id']); d.company[k] = !d.company[k] },
  catAdd() { d.catalog.unshift({ id: newId(), kind: 'work', text: '', unit: 'Std.', unitCents: 0, vatRate: 19, labor: true, helperRateCents: null }) },
  catDel(el) { d.catalog = d.catalog.filter((e) => e.id !== el.dataset['id']) },
  catKind(el) {
    const [id, kind] = (el.dataset['v'] ?? '').split('|'); const e = d.catalog.find((x) => x.id === id); if (!e) return
    e.kind = /** @type {any} */ (kind); e.labor = kind === 'work' || kind === 'travel'
    if (kind !== 'work') e.helperRateCents = null
  },
  catVat(el) { const [id, r] = (el.dataset['v'] ?? '').split('|'); const e = d.catalog.find((x) => x.id === id); if (e) e.vatRate = /** @type {any} */ (Number(r)) },
  catLabor(el) { const e = d.catalog.find((x) => x.id === el.dataset['id']); if (e) e.labor = !e.labor },
  custSel(el) { ui.selected = el.dataset['id'] ?? ''; ui.custMessage = '' },
  custAdd() {
    const c = { id: newId(), name: '', contact: '', street: '', zip: '', city: '', customerNumber: '', email: '', phone: '', kind: /** @type {const} */ ('private'), blocked: false, paymentDays: null }
    d.customers.push(c); ui.selected = c.id; ui.query = ''
  },
  custKind(el) { const c = d.customers.find((x) => x.id === ui.selected); if (c) c.kind = el.dataset['v'] === 'business' ? 'business' : 'private' },
  custBlock(el) { const c = d.customers.find((x) => x.id === el.dataset['id']); if (c) c.blocked = !c.blocked },
  custDel(el) {
    const id = el.dataset['id'] ?? ''
    if (!customerDeletable(d, id, today())) return
    d.customers = d.customers.filter((c) => c.id !== id); d.invoices = d.invoices.filter((i) => i.customerId !== id); ui.selected = ''
  },
  extract(el) {
    const c = d.customers.find((x) => x.id === el.dataset['id']); if (!c) return
    download(`datenauszug-${c.name.replace(/\W+/g, '-').toLowerCase()}.txt`, extractText(d, c.id))
    ui.custMessage = 'Datenauszug wurde heruntergeladen.'
  },
  async backupMake() {
    ui.message = ''; ui.error = ''
    if (ui.bk.pw.length < 8) { ui.error = 'Das Passwort braucht mindestens 8 Zeichen.'; return }
    if (ui.bk.pw !== ui.bk.pw2) { ui.error = 'Die Passwörter stimmen nicht überein.'; return }
    ui.busy = true; render()
    const payload = { format: 'rechnung-daten', version: 1, exportedAt: new Date().toISOString(), stores: core(d) }
    const env = await encryptJson(payload, ui.bk.pw)
    const name = backupFileName(today())
    const file = new File([JSON.stringify(env)], name, { type: 'application/json' })
    if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) await navigator.share({ files: [file], title: name }).catch(() => {})
    else download(name, JSON.stringify(env), 'application/json')
    d.lastBackup = new Date().toISOString(); ui.bk = { pw: '', pw2: '' }; ui.busy = false
    ui.message = `Sicherung ${name} erstellt.`
  },
  async restoreCheck() {
    ui.message = ''; ui.error = ''; ui.restore = null
    if (!ui.rs.file) { ui.error = 'Bitte zuerst eine Datei wählen.'; return }
    try {
      const r = await readBackupFile(await ui.rs.file.text(), ui.rs.pw)
      if (r.kind !== 'payload') throw new Error('Das ist keine Sicherung dieser App.')
      const st = /** @type {any} */ (r.payload.stores)
      if (!st || !Array.isArray(st.invoices) || !Array.isArray(st.customers) || !st.company) throw new Error('Die Sicherung enthält nicht die erwarteten Daten.')
      ui.restore = { name: ui.rs.file.name, counts: `${st.invoices.length} Rechnungen, ${st.customers.length} Kunden`, stores: st }
    } catch (e) { ui.error = e instanceof Error ? e.message : 'Die Sicherung ließ sich nicht öffnen.' }
  },
  restoreDo() {
    if (!ui.restore) return
    snapshot(d, 'Vor Einspielen'); applyCore(d, ui.restore.stores); ui.restore = null; ui.message = 'Sicherung eingespielt. Der alte Stand liegt unter „Zwischenstände“.'
  },
  snapRestore(el) {
    const s = d.snapshots.find((x) => x.id === el.dataset['id']); if (!s) return
    const data = s.data
    snapshot(d, 'Vor Zurückholen')
    applyCore(d, JSON.parse(data)); ui.message = 'Zwischenstand zurückgeholt.'
  },
  resetDemo() { d = seed(); ui.expanded = ''; ui.selected = '' },
}

root.addEventListener('click', async (ev) => {
  const el = ev.target instanceof Element ? ev.target.closest('[data-act]') : null
  if (!(el instanceof HTMLElement) || el.hasAttribute('disabled')) return
  const fn = actions[el.dataset['act'] ?? '']
  if (!fn) return
  await fn(el)
  render()
})

/** Eingaben: Zustand ändern, nicht neu zeichnen (sonst geht der Fokus verloren). */
root.addEventListener('input', (ev) => {
  const el = ev.target
  if (!(el instanceof HTMLInputElement)) return
  const key = el.dataset['bind'] ?? ''
  const [ns = '', a = '', b = ''] = key.split('.')
  if (ns === 'pay' && ui.payForm) /** @type {Record<string, string>} */ (ui.payForm)[a === 'date' ? 'date' : 'amount'] = el.value
  else if (ns === 'co') {
    const c = /** @type {Record<string, any>} */ (d.company)
    if (a === 'paymentDays') c['paymentDays'] = Math.max(0, parseInt(el.value, 10) || 0)
    else if (a === 'helperRate') c['helperRateCents'] = parseMoney(el.value) ?? 0
    else c[a] = el.value
    if (a === 'iban') {
      const bad = el.value.trim() !== '' && !isValidIban(el.value)
      el.toggleAttribute('aria-invalid', bad)
      const label = el.closest('label'); let m = label?.querySelector('.rz-msg--inline')
      if (bad && !m && label) { m = document.createElement('span'); m.className = 'rz-msg rz-msg--inline'; m.textContent = 'Die IBAN ist ungültig (Tippfehler?).'; label.append(m) }
      if (!bad) m?.remove()
    }
  } else if (ns === 'period') ui.period.from = el.value
  else if (ns === 'cat') {
    const e = d.catalog.find((x) => x.id === a); if (!e) return
    if (b === 'text') e.text = el.value
    else if (b === 'unit') e.unit = el.value
    else if (b === 'price') e.unitCents = parseMoney(el.value) ?? e.unitCents
    else if (b === 'helper') e.helperRateCents = el.value.trim() === '' ? null : parseMoney(el.value)
  } else if (ns === 'cu') {
    const c = d.customers.find((x) => x.id === ui.selected); if (c) /** @type {Record<string, any>} */ (c)[a] = el.value
  } else if (ns === 'cq') { ui.query = el.value; render(); const i = root.querySelector('[data-bind="cq"]'); if (i instanceof HTMLInputElement) { i.focus(); i.setSelectionRange(el.value.length, el.value.length) }; return }
  else if (ns === 'bk') /** @type {Record<string, string>} */ (ui.bk)[a] = el.value
  else if (ns === 'rs') { if (a === 'file') ui.rs.file = el.files?.[0] ?? null; else ui.rs.pw = el.value }
  save(d)
})

/** IBAN beim Verlassen in Vierergruppen schreiben (ohne neu zu zeichnen). */
root.addEventListener('change', (ev) => {
  const el = ev.target
  if (el instanceof HTMLInputElement && el.dataset['bind'] === 'co.iban') el.value = formatIban(el.value)
  if (el instanceof HTMLInputElement && el.dataset['bind'] === 'rs.file') ui.rs.file = el.files?.[0] ?? null
})

window.addEventListener('hashchange', () => { ui.message = ''; ui.error = ''; ui.expanded = ''; render(); root.querySelector('.bu-main')?.scrollTo(0, 0) })
render()
if (navigator.storage && typeof navigator.storage.persisted === 'function') navigator.storage.persisted().then((p) => { ui.persisted = p; if (section() === 'sicherung') render() }).catch(() => {})
