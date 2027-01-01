import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { todayISO } from '../../rechnung/js/format.js'
import { invoiceState, paidCents } from '../../rechnung/js/model.js'
import { ImmutableError } from '../../rechnung/js/repo.js'
import { yearStats } from '../../rechnung/js/stats.js'
import { backupFileName, exportAll, readBackupFile, restoreAll, verifyPayload, takeSnapshot, restoreSnapshot } from '../../rechnung/js/backup.js'
import { encryptJson } from '../../rechnung/js/crypto.js'
import { cancelAndArchive, issueAndArchive, archivedPdf } from '../js/issue-v2.js'
import { customerDeleteChanges, deleteOpenChanges, hasIssued, listRows, paymentChanges, recreateChanges, undoPaymentChanges, yearsOf } from '../js/buero-logic.js'
import { deps, freshApp } from './helpers.mjs'

const today = todayISO()
/** @param {Awaited<ReturnType<typeof freshApp>>} app @param {string} s */
const find = (app, s) => app.data.invoices.find((i) => invoiceState(i, app.data.invoices, app.data.payments, today) === s)

describe('Gemeinsame Ablage: Demodaten', () => {
  it('enthalten alle Zustände aus dem Briefing, jede erstellte Rechnung hat ihr PDF', async () => {
    const app = await freshApp()
    const states = new Set(app.data.invoices.map((i) => invoiceState(i, app.data.invoices, app.data.payments, today)))
    for (const s of ['open', 'issued', 'paid', 'overdue', 'cancelled', 'cancellation']) assert.ok(states.has(/** @type {any} */ (s)), s)
    const pdfs = await app.repo.all('pdfs')
    for (const i of app.data.invoices.filter((x) => x.status === 'issued')) assert.ok(pdfs.some((p) => p.invoiceId === i.id), i.number ?? '')
  })
  it('Filter und Jahr', async () => {
    const { data } = await freshApp()
    // Die Demodaten reichen 300 Tage zurück: Im Januar liegen die meisten im Vorjahr.
    const years = yearsOf(data, today)
    assert.equal(years[0], Number(today.slice(0, 4)))
    const rows = (/** @type {'all' | 'open' | 'unpaid' | 'paid'} */ filter) => years.flatMap((year) => listRows(data, { filter, year }, today))
    assert.equal(rows('all').length, data.invoices.length)
    assert.ok(rows('open').length > 0 && rows('open').every((r) => r.state === 'open'))
    assert.ok(rows('unpaid').length > 0 && rows('unpaid').every((r) => r.state === 'issued' || r.state === 'overdue'))
    assert.ok(rows('paid').length > 0 && rows('paid').every((r) => r.state === 'paid'))
  })
})

describe('Zahlung', () => {
  it('erfassen, Überzahlung abweisen, zurücknehmen', async () => {
    const app = await freshApp()
    const inv = find(app, 'overdue')
    assert.ok(inv?.totals)
    const gross = inv.totals.gross
    assert.match(paymentChanges(app.data, inv.id, today, gross + 1).error ?? '', /höher/)
    assert.match(paymentChanges(app.data, inv.id, 'morgen', 100).error ?? '', /Datum/)
    await app.save(paymentChanges(app.data, inv.id, today, gross).changes)
    assert.equal(invoiceState(inv, app.data.invoices, app.data.payments, today), 'paid')
    await app.save(undoPaymentChanges(app.data, inv.id))
    assert.equal(paidCents(inv.id, app.data.payments), 0)
  })
  it('Teilzahlung lässt die Rechnung unbezahlt', async () => {
    const app = await freshApp()
    const inv = find(app, 'issued')
    assert.ok(inv)
    await app.save(paymentChanges(app.data, inv.id, today, 1000).changes)
    assert.notEqual(invoiceState(inv, app.data.invoices, app.data.payments, today), 'paid')
  })
})

describe('Erstellte Rechnungen sind unveränderbar (Ablage)', () => {
  it('Ändern und Löschen wird abgewiesen', async () => {
    const app = await freshApp()
    const inv = find(app, 'issued')
    assert.ok(inv)
    await assert.rejects(app.save([{ store: 'invoices', op: 'put', record: { ...inv, title: 'x' } }]), ImmutableError)
    await assert.rejects(app.save([{ store: 'invoices', op: 'delete', id: inv.id }]), ImmutableError)
  })
  it('Änderungsprotokoll: lückenlos und enthält die Demodaten', async () => {
    const app = await freshApp()
    const log = await app.repo.logSince(0)
    assert.ok(log.length > 30)
    assert.deepEqual(log.map((e) => e.seq), log.map((_, n) => n + 1))
  })
})

describe('Rechnung erstellen und stornieren (mit PDF-Archiv)', () => {
  it('Erstellen vergibt die nächste Nummer und archiviert das PDF mit Prüfwert', async () => {
    const app = await freshApp()
    const open = app.data.invoices.find((i) => i.status === 'open')
    assert.ok(open)
    const issued = await issueAndArchive(app, open.id, today, deps)
    assert.match(issued.number ?? '', /^\d{4}-\d{3}$/)
    await app.reload()
    const { blob } = await archivedPdf(app, issued)
    assert.ok(blob.size > 5000)
    assert.equal(app.data.invoices.find((i) => i.id === open.id)?.status, 'issued')
    assert.ok((await app.repo.all('snapshots')).some((s) => String(s.reason).includes(issued.number ?? '?')))
  })
  it('Storno erzeugt Stornorechnung mit negativen Mengen, Original wird „storniert“', async () => {
    const app = await freshApp()
    const inv = find(app, 'issued')
    assert.ok(inv)
    const storno = await cancelAndArchive(app, inv, today, deps)
    await app.reload()
    assert.equal(invoiceState(inv, app.data.invoices, app.data.payments, today), 'cancelled')
    assert.ok(storno.positions.every((p) => p.quantity < 0))
    await assert.rejects(cancelAndArchive(app, inv, today, deps), /schon storniert/)
  })
  it('Stornieren und neu erstellen legt eine offene Kopie an', async () => {
    const app = await freshApp()
    const inv = find(app, 'overdue')
    assert.ok(inv)
    const opens = app.data.invoices.filter((i) => i.status === 'open').length
    await app.save(recreateChanges(app.data, inv.id, today))
    assert.equal(app.data.invoices.filter((i) => i.status === 'open').length, opens + 1)
  })
  it('Statistik zählt Original und Storno nicht', async () => {
    const app = await freshApp()
    const y = Number(today.slice(0, 4))
    const before = yearStats(app.data.invoices, app.data.payments, y, today).revenueNet
    const inv = app.data.invoices.find((i) => invoiceState(i, app.data.invoices, app.data.payments, today) === 'issued' && i.totals && i.date?.startsWith(String(y)))
    if (!inv?.totals) return
    await cancelAndArchive(app, inv, today, deps)
    await app.reload()
    assert.equal(yearStats(app.data.invoices, app.data.payments, y, today).revenueNet, before - inv.totals.net)
  })
  it('offene löschen ja, erstellte nie', async () => {
    const app = await freshApp()
    const open = app.data.invoices.find((i) => i.status === 'open')
    const issued = find(app, 'issued')
    assert.ok(open && issued)
    assert.deepEqual(deleteOpenChanges(app.data, issued.id), [])
    await app.save(deleteOpenChanges(app.data, open.id))
    assert.ok(!app.data.invoices.some((i) => i.id === open.id))
  })
})

describe('Kunden', () => {
  it('mit erstellter Rechnung nicht löschbar (8 Jahre), ohne schon', async () => {
    const app = await freshApp()
    const withInv = app.data.customers.find((c) => hasIssued(app.data, c.id))
    const without = app.data.customers.find((c) => !hasIssued(app.data, c.id))
    assert.ok(withInv && without)
    assert.equal(customerDeleteChanges(app.data, [], withInv.id, today).changes.length, 0)
    const del = customerDeleteChanges(app.data, [], without.id, today)
    await app.save(del.changes, { purge: del.purge })
    assert.ok(!app.data.customers.some((c) => c.id === without.id))
  })
})

describe('Sicherung und Zwischenstände (Fachlogik der App)', () => {
  it('Sicherung erstellen, prüfen, mit falschem Passwort abweisen, einspielen', async () => {
    const app = await freshApp()
    const payload = await exportAll(app.repo)
    const v = await verifyPayload(payload)
    assert.ok(v.ok, v.problems.join(' '))
    const env = await encryptJson(payload, 'geheim1234', 1000)
    assert.match(backupFileName(today), /\.rsich(\.txt)?$/)
    await assert.rejects(readBackupFile(JSON.stringify(env), 'falsch'))
    const read = await readBackupFile(JSON.stringify(env), 'geheim1234')
    assert.equal(read.kind, 'payload')
    if (read.kind === 'payload') await restoreAll(app.repo, read.payload)
    await app.reload()
    assert.ok(app.data.invoices.length >= 8)
  })
  it('Zwischenstand zurückholen', async () => {
    const app = await freshApp()
    const inv = find(app, 'overdue')
    assert.ok(inv?.totals)
    await takeSnapshot(app.repo, 'Test')
    await app.save(paymentChanges(app.data, inv.id, today, inv.totals.gross).changes)
    const snap = (await app.repo.all('snapshots'))[0]
    await restoreSnapshot(app.repo, snap.id)
    await app.reload()
    assert.equal(paidCents(inv.id, app.data.payments), 0)
  })
})
