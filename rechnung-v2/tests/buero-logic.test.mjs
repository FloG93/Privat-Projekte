import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { addDays, todayISO } from '../../rechnung/js/format.js'
import { invoiceState, paidCents } from '../../rechnung/js/model.js'
import { yearStats } from '../../rechnung/js/stats.js'
import { cancelInvoice, customerDeletable, deleteOpen, hasIssued, listRows, recordPayment, undoPayments, yearsOf } from '../js/buero-logic.js'
import { seed } from '../js/buero-store.js'

const today = todayISO()
const state = (/** @type {ReturnType<typeof seed>} */ d, /** @type {import('../js/buero-store.js').Invoice} */ i) => invoiceState(i, d.invoices, d.payments, today)

describe('Büro-Demodaten', () => {
  it('enthalten alle Zustände aus dem Briefing', () => {
    const d = seed()
    const states = new Set(d.invoices.map((i) => state(d, i)))
    for (const s of ['open', 'issued', 'paid', 'overdue', 'cancelled', 'cancellation']) assert.ok(states.has(/** @type {any} */ (s)), s)
  })
  it('Filter und Jahr', () => {
    const d = seed()
    const y = yearsOf(d, today)[0] ?? 0
    const all = listRows(d, { filter: 'all', year: y }, today)
    assert.ok(all.length >= 5)
    assert.ok(listRows(d, { filter: 'open', year: y }, today).every((r) => r.state === 'open'))
    assert.ok(listRows(d, { filter: 'unpaid', year: y }, today).every((r) => r.state === 'issued' || r.state === 'overdue'))
    assert.ok(listRows(d, { filter: 'paid', year: y }, today).every((r) => r.state === 'paid'))
  })
})

describe('Zahlung', () => {
  it('erfassen, Überzahlung abweisen, zurücknehmen', () => {
    const d = seed()
    const inv = d.invoices.find((i) => state(d, i) === 'overdue')
    assert.ok(inv?.totals)
    const gross = inv.totals.gross
    assert.match(recordPayment(d, inv.id, today, gross + 1) ?? '', /höher/)
    assert.match(recordPayment(d, inv.id, 'morgen', 100) ?? '', /Datum/)
    assert.equal(recordPayment(d, inv.id, today, gross), null)
    assert.equal(state(d, inv), 'paid')
    undoPayments(d, inv.id)
    assert.equal(paidCents(inv.id, d.payments), 0)
    assert.equal(state(d, inv), 'overdue')
  })
  it('Teilzahlung lässt die Rechnung unbezahlt', () => {
    const d = seed()
    const inv = d.invoices.find((i) => state(d, i) === 'issued')
    assert.ok(inv?.totals)
    assert.equal(recordPayment(d, inv.id, today, 1000), null)
    assert.notEqual(state(d, inv), 'paid')
  })
})

describe('Storno', () => {
  it('Storno erzeugt Stornorechnung mit negativen Mengen, Original wird „storniert“', () => {
    const d = seed()
    const inv = d.invoices.find((i) => state(d, i) === 'issued')
    assert.ok(inv)
    const before = d.invoices.length
    assert.equal(cancelInvoice(d, inv.id, today, false), null)
    assert.equal(d.invoices.length, before + 1)
    assert.equal(state(d, inv), 'cancelled')
    assert.ok(d.invoices.at(-1)?.positions.every((p) => p.quantity < 0))
    assert.match(cancelInvoice(d, inv.id, today, false) ?? '', /schon storniert/)
  })
  it('Stornieren und neu erstellen legt eine offene Kopie an', () => {
    const d = seed()
    const inv = d.invoices.find((i) => state(d, i) === 'overdue')
    assert.ok(inv)
    const opens = d.invoices.filter((i) => i.status === 'open').length
    cancelInvoice(d, inv.id, today, true)
    assert.equal(d.invoices.filter((i) => i.status === 'open').length, opens + 1)
  })
  it('Statistik zählt Original und Storno nicht', () => {
    const d = seed()
    const y = Number(today.slice(0, 4))
    const before = yearStats(d.invoices, d.payments, y, today).revenueNet
    const inv = d.invoices.find((i) => state(d, i) === 'issued' && i.totals && i.date?.startsWith(String(y)))
    if (!inv?.totals) return
    cancelInvoice(d, inv.id, today, false)
    assert.equal(yearStats(d.invoices, d.payments, y, today).revenueNet, before - inv.totals.net)
  })
  it('offene löschen ja, erstellte nie', () => {
    const d = seed()
    const open = d.invoices.find((i) => i.status === 'open')
    const issued = d.invoices.find((i) => i.status === 'issued')
    assert.ok(open && issued)
    assert.equal(deleteOpen(d, issued.id), false)
    assert.equal(deleteOpen(d, open.id), true)
  })
})

describe('Kunden', () => {
  it('mit erstellter Rechnung nicht löschbar (8 Jahre), ohne schon', () => {
    const d = seed()
    const withInv = d.customers.find((c) => hasIssued(d, c.id))
    const without = d.customers.find((c) => !hasIssued(d, c.id))
    assert.ok(withInv && without)
    assert.equal(customerDeletable(d, withInv.id, today), false)
    assert.equal(customerDeletable(d, without.id, addDays(today, 0)), true)
  })
})
