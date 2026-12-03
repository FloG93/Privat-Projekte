/**
 * Büro-Prototyp 13–18: Rechnungen, Statistik, Stammdaten (Firma, Tätigkeiten,
 * Kunden), Sicherung. Handy (Leiste unten) und Desktop (Seitenleiste).
 * Daten kommen aus der gemeinsamen Ablage (db.js), dieselbe wie auf der
 * Baustelle. Zustand → Ansicht (buero-screens.js); Ereignisse über
 * data-act / data-bind.
 */
import { icon } from './icons.js'
import { isValidIban, formatIban, parseMoney, todayISO } from '../../rechnung/js/format.js'
import { emptyCustomer, newId } from '../../rechnung/js/model.js'
import { reminderState, readBackupFile, backupFileName, exportAll, verifyPayload, restoreAll, takeSnapshot, restoreSnapshot } from '../../rechnung/js/backup.js'
import { encryptJson } from '../../rechnung/js/crypto.js'
import { openApp, resetDemo } from './db.js'
import { getTheme, setTheme } from './theme.js'
import { cancelAndArchive, archivedPdf } from './issue-v2.js'
import { openPdfPreview } from '../../rechnung/js/ui/pdf-preview.js'
import { paymentChanges, undoPaymentChanges, recreateChanges, deleteOpenChanges, customerDeleteChanges } from './buero-logic.js'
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

const today = () => todayISO()
const ui = {
  filter: /** @type {import('./buero-logic.js').Filter} */ ('all'),
  year: Number(today().slice(0, 4)),
  expanded: '', confirm: /** @type {{ id: string, mode: string } | null} */ (null),
  payForm: /** @type {{ id: string, date: string, amount: string } | null} */ (null),
  message: '', error: '', basis: /** @type {'invoice'|'payment'} */ ('invoice'),
  period: { from: '', mode: 'regular' },
  selected: '', query: '', custMessage: '',
  bk: { pw: '', pw2: '' }, rs: { pw: '', file: /** @type {File | null} */ (null) },
  busy: false, restore: /** @type {{ name: string, counts: string, payload: any } | null} */ (null),
  persisted: /** @type {boolean | null} */ (null),
  snapshots: /** @type {{ id: string, at: string, reason: string }[]} */ ([]),
}
const installed = () => window.matchMedia('(display-mode: standalone)').matches || /** @type {any} */ (navigator).standalone === true

const root = /** @type {HTMLElement} */ (document.querySelector('#app'))

/** @type {import('../../rechnung/js/ui/app-state.js').AppState} */
let app
const d = () => app.data

/** @returns {Section} */
function section() {
  const h = location.hash.slice(1)
  return h in SECTIONS ? /** @type {Section} */ (h) : 'rechnungen'
}

function flash(/** @type {string} */ m, /** @type {string} */ e = '') { ui.message = m; ui.error = e }

async function loadSnaps() {
  ui.snapshots = (await app.repo.all('snapshots')).sort((a, b) => String(b.takenAt).localeCompare(String(a.takenAt))).slice(0, 8).map((s) => ({ id: s.id, at: s.takenAt, reason: s.reason }))
}

function body(/** @type {Section} */ sec) {
  const now = new Date().toISOString()
  switch (sec) {
    case 'rechnungen': return s13({ d: d(), today: today(), filter: ui.filter, year: ui.year, expanded: ui.expanded, confirm: ui.confirm, payForm: ui.payForm, message: ui.message, error: ui.error })
    case 'statistik': return s14({ d: d(), today: today(), year: ui.year, basis: ui.basis })
    case 'firma': return s15({ d: d() })
    case 'taetigkeiten': return s16({ d: d() })
    case 'kunden': return s17({ d: d(), today: today(), selected: ui.selected, query: ui.query, message: ui.custMessage })
    case 'sicherung': return s18({ lastBackup: d().app?.lastBackupAt ?? null, snapshots: ui.snapshots, now, message: ui.message, error: ui.error, backupBusy: ui.busy, restore: ui.restore, persisted: ui.persisted, installed: installed() })
  }
}

function render() {
  const sec = section()
  const meta = SECTIONS[sec]
  const keep = root.querySelector('.bu-main')
  const top = keep instanceof HTMLElement ? keep.scrollTop : 0
  const theme = getTheme()
  const due = reminderState(d().app?.lastBackupAt ?? null, new Date().toISOString()) !== 'ok'
  const link = (/** @type {Section} */ s) => `<a href="#${s}" class="bu-nav-i" ${s === sec ? 'aria-current="page"' : ''}>${icon(SECTIONS[s].icon, 22)}<span>${SECTIONS[s].title}</span>${s === 'sicherung' && due ? '<em class="bu-badge">fällig</em>' : ''}</a>`
  const mainTabs = /** @type {Section[]} */ (['rechnungen', 'statistik', 'sicherung'])
  const stammTabs = /** @type {Section[]} */ (['firma', 'taetigkeiten', 'kunden'])
  const inStamm = meta.group === 'stamm'
  document.documentElement.dataset['rt'] = `bu-${theme}`
  root.dataset['rt'] = `bu-${theme}`
  const themeChips = `<span class="rz-chips">${['hell', 'dunkel'].map((t) => `<button type="button" class="rz-chip" data-act="theme" data-v="${t}" aria-pressed="${theme === t}">${t === 'hell' ? 'Hell' : 'Dunkel'}</button>`).join('')}</span>`
  root.innerHTML = `
  <aside class="bu-side"><div class="bu-brand"><span class="rz-eyebrow">${d().company.name || 'Rechnung'}</span><b class="rz-num">Rechnung</b></div>
    <a href="prototype.html" class="bu-nav-i">${icon('hammer', 22)}<span>Baustelle</span></a>
    <span class="rz-eyebrow bu-sep">Büro</span>${link('rechnungen')}${link('statistik')}
    <span class="rz-eyebrow bu-sep">Stammdaten</span>${stammTabs.map(link).join('')}
    <span class="rz-eyebrow bu-sep">Daten</span>${link('sicherung')}
    <div class="bu-side-foot">${themeChips}</div></aside>
  <div class="bu-col">
    <header class="bu-top"><div class="bu-top-row"><span class="rz-eyebrow">${meta.nr}</span><span class="bu-theme-m">${themeChips}</span></div><h1 class="rz-q">${inStamm ? 'Stammdaten' : meta.title}</h1>
      <nav class="bu-tabs" aria-label="Büro">${(inStamm ? stammTabs : mainTabs).map((s) => `<a href="#${s}" ${s === sec ? 'aria-current="page"' : ''}>${SECTIONS[s].title}${s === 'sicherung' && due ? ' <em class="bu-badge">fällig</em>' : ''}</a>`).join('')}</nav></header>
    <main class="bu-main" id="main">${body(sec)}</main>
    <nav class="rz-nav bu-bottom" aria-label="Bereiche"><a href="prototype.html">${icon('hammer')}Baustelle</a><a href="#rechnungen" ${inStamm ? '' : 'aria-current="page"'}>${icon('briefcase')}Büro${due ? '<em class="bu-badge">!</em>' : ''}</a><a href="#firma" ${inStamm ? 'aria-current="page"' : ''}>${icon('database')}Stammdaten</a></nav>
  </div>`
  const m = root.querySelector('.bu-main')
  if (m instanceof HTMLElement) m.scrollTop = top
}

/** @param {string} name @param {string | Blob} text @param {string} [type] */
function download(name, text, type = 'text/plain') {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const a = Object.assign(document.createElement('a'), { href: url, download: name })
  document.body.append(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

// Eingaben in Formularen: sofort im Zustand, gespeichert kurz danach (ohne Neuzeichnen).
/** @type {Map<string, number>} */
const timers = new Map()
/** @type {Map<string, () => Promise<void>>} */
const pending = new Map()
/** @param {string} key @param {() => Promise<void>} run */
function later(key, run) {
  pending.set(key, run)
  clearTimeout(timers.get(key))
  timers.set(key, window.setTimeout(() => void flushOne(key), 500))
}
/** @param {string} key */
async function flushOne(key) {
  clearTimeout(timers.get(key)); timers.delete(key)
  const run = pending.get(key); pending.delete(key)
  if (run) await run().catch((e) => { flash('', e instanceof Error ? e.message : 'Speichern ging nicht.'); render() })
}
async function flushAll() { await Promise.all([...pending.keys()].map(flushOne)) }
const saveCompany = () => later('company', () => app.save([{ store: 'settings', op: 'put', record: { ...d().company, id: 'company' } }], { redraw: false }))
/** @param {string} id */
const saveCatalog = (id) => later(`cat:${id}`, async () => { const e = d().catalog.find((x) => x.id === id); if (e) await app.save([{ store: 'catalog', op: 'put', record: e }], { redraw: false }) })
/** @param {string} id */
const saveCustomer = (id) => later(`cu:${id}`, async () => { const c = d().customers.find((x) => x.id === id); if (c) await app.save([{ store: 'customers', op: 'put', record: c }], { redraw: false }) })

const NO_PDF = 'Für diese Rechnung gibt es kein PDF.'

/** @type {Record<string, (el: HTMLElement) => void | Promise<void>>} */
const actions = {
  theme(el) { setTheme(el.dataset['v'] === 'dunkel' ? 'dunkel' : 'hell') },
  filter(el) { ui.filter = /** @type {any} */ (el.dataset['v'] ?? 'all'); ui.expanded = ''; ui.confirm = null },
  year(el) { ui.year = Number(el.dataset['v']); ui.expanded = '' },
  basis(el) { ui.basis = el.dataset['v'] === 'payment' ? 'payment' : 'invoice' },
  expand(el) { const id = el.dataset['id'] ?? ''; ui.expanded = ui.expanded === id ? '' : id; ui.confirm = null; ui.payForm = null; flash('') },
  async pdf(el) {
    const inv = d().invoices.find((i) => i.id === el.dataset['id'])
    if (!inv) { flash('', NO_PDF); return }
    try {
      await openPdfPreview({ bytes: async () => new Uint8Array(await (await archivedPdf(app, inv)).blob.arrayBuffer()), fileName: `Rechnung-${inv.number ?? 'entwurf'}.pdf`, title: `Rechnung ${inv.number ?? ''}`, actions: true })
    } catch (e) { flash('', e instanceof Error ? e.message : NO_PDF) }
  },
  async share(el) {
    const inv = d().invoices.find((i) => i.id === el.dataset['id'])
    if (!inv) { flash('', NO_PDF); return }
    try {
      const { blob, name } = await archivedPdf(app, inv)
      const file = new File([blob], name, { type: 'application/pdf' })
      if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) await navigator.share({ files: [file], title: name }).catch(() => {})
      else download(name, blob, 'application/pdf')
      flash('PDF bereit zum Teilen.')
    } catch (e) { flash('', e instanceof Error ? e.message : NO_PDF) }
  },
  payOpen(el) {
    const i = d().invoices.find((x) => x.id === el.dataset['id']); if (!i?.totals) return
    const paid = d().payments.filter((p) => p.invoiceId === i.id).reduce((a, p) => a + p.cents, 0)
    ui.payForm = { id: i.id, date: today(), amount: ((i.totals.gross - paid) / 100).toFixed(2).replace('.', ',') }
  },
  payCancel() { ui.payForm = null },
  async paySave() {
    const f = ui.payForm; if (!f) return
    const r = paymentChanges(d(), f.id, f.date, parseMoney(f.amount) ?? 0)
    if (r.error) { flash('', r.error); return }
    await takeSnapshot(app.repo, 'vor Zahlung')
    await app.save(r.changes, { redraw: false })
    ui.payForm = null; flash('Zahlung gespeichert.')
  },
  async payUndo(el) { await takeSnapshot(app.repo, 'vor Zahlung zurücknehmen'); await app.save(undoPaymentChanges(d(), el.dataset['id'] ?? ''), { redraw: false }); flash('Zahlung zurückgenommen.') },
  cancelAsk(el) { ui.confirm = { id: el.dataset['id'] ?? '', mode: el.dataset['v'] ?? 'plain' }; ui.payForm = null },
  cancelNo() { ui.confirm = null },
  async cancelDo(el) {
    const inv = d().invoices.find((i) => i.id === el.dataset['id']); ui.confirm = null
    if (!inv) return
    try {
      await takeSnapshot(app.repo, 'vor Storno')
      await cancelAndArchive(app, inv, today())
      if (el.dataset['v'] === 'recreate') await app.save(recreateChanges(d(), inv.id, today()), { redraw: false })
      flash(el.dataset['v'] === 'recreate' ? 'Storniert. Die Kopie wartet unter „Offen“, Fortsetzen auf der Baustelle.' : 'Storniert. Die Stornorechnung steht in der Liste.')
    } catch (e) { flash('', e instanceof Error ? e.message : 'Stornieren ging nicht.') }
  },
  async deleteOpen(el) { await app.save(deleteOpenChanges(d(), el.dataset['id'] ?? ''), { redraw: false }); ui.expanded = ''; flash('Offene Rechnung gelöscht.') },
  periodMode(el) { ui.period.mode = el.dataset['v'] ?? 'regular' },
  async periodAdd() {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(ui.period.from)) { flash('', 'Bitte ein Datum für den Zeitraum wählen.'); return }
    const periods = [...d().company.taxPeriods.filter((p) => p.from !== ui.period.from), { from: ui.period.from, mode: /** @type {'small'|'regular'} */ (ui.period.mode === 'small' ? 'small' : 'regular') }]
    await app.save([{ store: 'settings', op: 'put', record: { ...d().company, id: 'company', taxPeriods: periods } }], { redraw: false })
    ui.period.from = ''; flash('')
  },
  async periodDel(el) {
    const sorted = [...d().company.taxPeriods].sort((a, b) => a.from.localeCompare(b.from)); sorted.splice(Number(el.dataset['v']), 1)
    await app.save([{ store: 'settings', op: 'put', record: { ...d().company, id: 'company', taxPeriods: sorted } }], { redraw: false })
  },
  async tog(el) { const k = /** @type {'show35a'|'retentionNotice'} */ (el.dataset['id']); await app.save([{ store: 'settings', op: 'put', record: { ...d().company, id: 'company', [k]: !d().company[k] } }], { redraw: false }) },
  async catAdd() { await app.save([{ store: 'catalog', op: 'put', record: { id: newId(), kind: 'work', text: '', unit: 'Std.', unitCents: 0, vatRate: 19, labor: true, helperRateCents: null } }], { redraw: false }) },
  async catDel(el) { await app.save([{ store: 'catalog', op: 'delete', id: el.dataset['id'] ?? '' }], { redraw: false }) },
  async catKind(el) {
    const [id, kind] = (el.dataset['v'] ?? '').split('|'); const e = d().catalog.find((x) => x.id === id); if (!e) return
    await app.save([{ store: 'catalog', op: 'put', record: { ...e, kind, labor: kind === 'work' || kind === 'travel', helperRateCents: kind === 'work' ? e.helperRateCents : null } }], { redraw: false })
  },
  async catVat(el) { const [id, r] = (el.dataset['v'] ?? '').split('|'); const e = d().catalog.find((x) => x.id === id); if (e) await app.save([{ store: 'catalog', op: 'put', record: { ...e, vatRate: Number(r) } }], { redraw: false }) },
  async catLabor(el) { const e = d().catalog.find((x) => x.id === el.dataset['id']); if (e) await app.save([{ store: 'catalog', op: 'put', record: { ...e, labor: !e.labor } }], { redraw: false }) },
  custSel(el) { ui.selected = el.dataset['id'] ?? ''; ui.custMessage = '' },
  async custAdd() { const c = emptyCustomer(); await app.save([{ store: 'customers', op: 'put', record: c }], { redraw: false }); ui.selected = c.id; ui.query = '' },
  async custKind(el) { const c = d().customers.find((x) => x.id === ui.selected); if (c) await app.save([{ store: 'customers', op: 'put', record: { ...c, kind: el.dataset['v'] === 'business' ? 'business' : 'private' } }], { redraw: false }) },
  async custBlock(el) { const c = d().customers.find((x) => x.id === el.dataset['id']); if (c) await app.save([{ store: 'customers', op: 'put', record: { ...c, blocked: !c.blocked } }], { redraw: false }) },
  async custDel(el) {
    const r = customerDeleteChanges(d(), await app.repo.all('pdfs'), el.dataset['id'] ?? '', today())
    if (r.changes.length === 0) return
    await app.save(r.changes, { redraw: false, purge: r.purge }); ui.selected = ''
  },
  extract(el) {
    const c = d().customers.find((x) => x.id === el.dataset['id']); if (!c) return
    download(`datenauszug-${c.name.replace(/\W+/g, '-').toLowerCase()}.txt`, extractText(d(), c.id))
    ui.custMessage = 'Datenauszug wurde heruntergeladen.'
  },
  async backupMake() {
    ui.message = ''; ui.error = ''
    if (ui.bk.pw.length < 8) { ui.error = 'Das Passwort braucht mindestens 8 Zeichen.'; return }
    if (ui.bk.pw !== ui.bk.pw2) { ui.error = 'Die Passwörter stimmen nicht überein.'; return }
    ui.busy = true; render()
    try {
      const env = await encryptJson(await exportAll(app.repo), ui.bk.pw)
      const name = backupFileName(today())
      const file = new File([JSON.stringify(env)], name, { type: 'application/json' })
      if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) await navigator.share({ files: [file], title: name }).catch(() => {})
      else download(name, JSON.stringify(env), 'application/json')
      await app.save([{ store: 'settings', op: 'put', record: { ...d().app, id: 'app', lastBackupAt: new Date().toISOString() } }], { redraw: false })
      ui.bk = { pw: '', pw2: '' }
      ui.message = `Sicherung ${name} erstellt.`
    } finally { ui.busy = false }
  },
  async restoreCheck() {
    ui.message = ''; ui.error = ''; ui.restore = null
    if (!ui.rs.file) { ui.error = 'Bitte zuerst eine Datei wählen.'; return }
    try {
      const r = await readBackupFile(await ui.rs.file.text(), ui.rs.pw)
      if (r.kind !== 'payload') throw new Error('Das ist keine Sicherung dieser App.')
      const v = await verifyPayload(r.payload)
      if (!v.ok) throw new Error(v.problems.join(' '))
      ui.restore = { name: ui.rs.file.name, counts: `${v.counts.invoices} Rechnungen, ${v.counts.customers} Kunden, ${v.counts.pdfs} PDFs`, payload: r.payload }
    } catch (e) { ui.error = e instanceof Error ? e.message : 'Die Sicherung ließ sich nicht öffnen.' }
  },
  async restoreDo() {
    if (!ui.restore) return
    try {
      const { keptIssued } = await restoreAll(app.repo, ui.restore.payload)
      await app.reload(); ui.restore = null
      ui.message = `Sicherung eingespielt.${keptIssued.length ? ` Neuere Rechnungen blieben erhalten: ${keptIssued.join(', ')}.` : ''} Der alte Stand liegt unter „Zwischenstände“.`
    } catch (e) { ui.error = e instanceof Error ? e.message : 'Einspielen ging nicht.' }
  },
  async snapRestore(el) {
    try {
      const { keptIssued } = await restoreSnapshot(app.repo, el.dataset['id'] ?? '')
      await app.reload()
      ui.message = `Zwischenstand zurückgeholt.${keptIssued.length ? ` Erstellte Rechnungen bleiben unveränderbar erhalten: ${keptIssued.join(', ')}.` : ''}`
    } catch (e) { ui.error = e instanceof Error ? e.message : 'Zurückholen ging nicht.' }
  },
  async resetDemo() { await resetDemo(app); ui.expanded = ''; ui.selected = ''; flash('Beispieldaten zurückgesetzt.') },
}

root.addEventListener('click', async (ev) => {
  const el = ev.target instanceof Element ? ev.target.closest('[data-act]') : null
  if (!(el instanceof HTMLElement) || el.hasAttribute('disabled')) return
  const fn = actions[el.dataset['act'] ?? '']
  if (!fn) return
  try { await flushAll(); await fn(el) } catch (e) { flash('', e instanceof Error ? e.message : 'Das ging nicht.') }
  await loadSnaps()
  render()
})

/** Eingaben: Zustand ändern, später speichern, nicht neu zeichnen (sonst geht der Fokus verloren). */
root.addEventListener('input', (ev) => {
  const el = ev.target
  if (!(el instanceof HTMLInputElement)) return
  const key = el.dataset['bind'] ?? ''
  const [ns = '', a = '', b = ''] = key.split('.')
  if (ns === 'pay' && ui.payForm) /** @type {Record<string, string>} */ (ui.payForm)[a === 'date' ? 'date' : 'amount'] = el.value
  else if (ns === 'co') {
    const c = /** @type {Record<string, any>} */ (d().company)
    if (a === 'paymentDays') c['paymentDays'] = Math.max(0, parseInt(el.value, 10) || 0)
    else if (a === 'helperRate') c['helperRateCents'] = parseMoney(el.value) ?? 0
    else c[a] = el.value
    saveCompany()
    if (a === 'iban') {
      const bad = el.value.trim() !== '' && !isValidIban(el.value)
      el.toggleAttribute('aria-invalid', bad)
      const label = el.closest('label'); let m = label?.querySelector('.rz-msg--inline')
      if (bad && !m && label) { m = document.createElement('span'); m.className = 'rz-msg rz-msg--inline'; m.textContent = 'Die IBAN ist ungültig (Tippfehler?).'; label.append(m) }
      if (!bad) m?.remove()
    }
  } else if (ns === 'period') ui.period.from = el.value
  else if (ns === 'cat') {
    const e = d().catalog.find((x) => x.id === a); if (!e) return
    if (b === 'text') e.text = el.value
    else if (b === 'unit') e.unit = el.value
    else if (b === 'price') e.unitCents = parseMoney(el.value) ?? e.unitCents
    else if (b === 'helper') e.helperRateCents = el.value.trim() === '' ? null : parseMoney(el.value)
    saveCatalog(a)
  } else if (ns === 'cu') {
    const c = d().customers.find((x) => x.id === ui.selected); if (!c) return
    /** @type {Record<string, any>} */ (c)[a] = el.value
    saveCustomer(c.id)
  } else if (ns === 'cq') { ui.query = el.value; render(); const i = root.querySelector('[data-bind="cq"]'); if (i instanceof HTMLInputElement) { i.focus(); i.setSelectionRange(el.value.length, el.value.length) } }
  else if (ns === 'bk') /** @type {Record<string, string>} */ (ui.bk)[a] = el.value
  else if (ns === 'rs') { if (a === 'file') ui.rs.file = el.files?.[0] ?? null; else ui.rs.pw = el.value }
})

/** IBAN beim Verlassen in Vierergruppen schreiben (ohne neu zu zeichnen). */
root.addEventListener('change', (ev) => {
  const el = ev.target
  if (el instanceof HTMLInputElement && el.dataset['bind'] === 'co.iban') { el.value = formatIban(el.value); d().company.iban = el.value.replace(/\s+/g, ''); saveCompany() }
  if (el instanceof HTMLInputElement && el.dataset['bind'] === 'rs.file') ui.rs.file = el.files?.[0] ?? null
})

window.addEventListener('hashchange', async () => { if (!app) return; await flushAll(); ui.message = ''; ui.error = ''; ui.expanded = ''; render(); root.querySelector('.bu-main')?.scrollTo(0, 0) })
window.addEventListener('pagehide', () => void flushAll())

const opened = await openApp({ redraw: () => { void loadSnaps().then(render) } })
app = opened.app
await loadSnaps()
render()
if (navigator.storage && typeof navigator.storage.persisted === 'function') navigator.storage.persisted().then((p) => { ui.persisted = p; if (section() === 'sicherung') render() }).catch(() => {})
