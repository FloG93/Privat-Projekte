import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { describe, it } from 'node:test'
import { invoiceTotals } from '../js/calc.js'
import { MIGRATION_MARK, guessCustomerKind, migrateLegacy } from '../js/migrate.js'

const raw = JSON.parse(await readFile(new URL('./fixtures/rechnung-v1.json', import.meta.url), 'utf8'))
const now = new Date('2026-12-01T08:00:00Z')
const opts = { deviceId: 'handy', now }
const draft = {
  customerId: 'k1', number: '', numberTouched: false, date: '2026-11-30', dateTouched: false, serviceFrom: '2026-11-30', serviceTo: '',
  items: [{ text: 'Beet umgraben', hours: '2', rate: '45,00', rateTouched: true }],
}

/**
 * @param {import('../js/repo.js').Change[]} changes
 * @param {string} store
 * @returns {any[]}
 */
const records = (changes, store) => changes.filter((c) => c.store === store).map((c) => c.record)

describe('guessCustomerKind', () => {
  it('erkennt Firmen an der Rechtsform', () => {
    assert.equal(guessCustomerKind('Schmidt Immobilien GmbH'), 'business')
    assert.equal(guessCustomerKind('Gartenbau Huber e. K.'), 'business')
    assert.equal(guessCustomerKind('Müller & Söhne KG'), 'business')
    assert.equal(guessCustomerKind('Familie Berger'), 'private')
    assert.equal(guessCustomerKind('Agnes Kugler'), 'private') // „AG“ nur als eigenes Wort
  })
})

describe('migrateLegacy', () => {
  const result = migrateLegacy(raw, null, opts)
  it('übernimmt Firma, Kunden, Katalog, Rechnungen und Zahlungen', () => {
    const company = records(result.changes, 'settings').find((r) => r.id === 'company')
    assert.equal(company.name, 'Max Muster')
    assert.deepEqual(company.taxPeriods, [{ from: '2000-01-01', mode: 'small' }])
    assert.equal(company.smallBusinessNote, 'Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.')
    assert.deepEqual(records(result.changes, 'customers').map((c) => [c.id, c.kind, c.blocked]), [['k1', 'private', false], ['k2', 'business', false]])
    assert.deepEqual(records(result.changes, 'catalog').map((c) => [c.text, c.unit, c.unitCents, c.kind, c.labor]), [['Heckenschnitt', 'Std.', 4500, 'work', true]])
    assert.equal(records(result.changes, 'invoices').length, 3)
    assert.deepEqual(records(result.changes, 'payments').map((p) => [p.invoiceId, p.date, p.cents]), [['r1', '2026-10-20', 27000]])
  })
  it('Rechnungen bleiben Kleinunternehmer-Rechnungen mit gleicher Summe', () => {
    for (const invoice of records(result.changes, 'invoices')) {
      const legacy = raw.invoices.find((/** @type {any} */ i) => i.id === invoice.id)
      assert.equal(invoice.status, 'issued')
      assert.equal(invoice.legacy, true)
      assert.equal(invoice.taxMode, 'small')
      assert.equal(invoiceTotals(invoice.positions, 'small').gross, legacy.totalCents)
      assert.equal(invoice.totals.gross, legacy.totalCents)
    }
  })
  it('Leistungsdatum: serviceTo, sonst serviceFrom', () => {
    const [r1, r2] = records(result.changes, 'invoices')
    assert.equal(r1.positions[0].date, '2026-10-12')
    assert.equal(r2.positions[0].date, '2026-10-19')
  })
  it('Rechnung an einen gelöschten Kunden behält ihre Kopie', () => {
    const r3 = records(result.changes, 'invoices').find((i) => i.id === 'r3')
    assert.deepEqual([r3.customerId, r3.customer.name], ['k9', 'Herr Alt'])
  })
  it('Stunden mit drei Nachkommastellen bleiben, werden aber gemeldet', () => {
    const r3 = records(result.changes, 'invoices').find((i) => i.id === 'r3')
    assert.equal(r3.positions[0].quantity, 1.333)
    assert.ok(result.warnings.some((w) => w.includes('2026-003')))
  })
  it('meldet Kunden mit eigenem Stundensatz, den es im neuen Modell nicht mehr gibt', () => {
    assert.ok(result.warnings.some((w) => w.includes('Schmidt Immobilien GmbH')))
  })
  it('liefert die Altrechnungen für die Archiv-PDFs', () => {
    assert.deepEqual(result.legacyInvoices.map((i) => i.number), ['2026-001', '2026-002', '2026-003'])
  })
  it('vermerkt die Übernahme', () => {
    const app = records(result.changes, 'settings').find((r) => r.id === 'app')
    assert.deepEqual([app.deviceId, app.migratedFrom, app.migratedAt], ['handy', MIGRATION_MARK, '2026-12-01T08:00:00.000Z'])
    assert.equal(MIGRATION_MARK, 'rechnung.v1')
  })
})

describe('Entwurf', () => {
  it('ein Entwurf mit Inhalt wird zur offenen Rechnung', () => {
    const open = records(migrateLegacy(raw, draft, opts).changes, 'invoices').filter((i) => i.status === 'open')
    assert.equal(open.length, 1)
    assert.deepEqual([open[0].customerId, open[0].positions[0].text, open[0].positions[0].quantity, open[0].positions[0].unitCents], ['k1', 'Beet umgraben', 2, 4500])
  })
  it('ein leerer Entwurf wird verworfen', () => {
    const empty = { ...draft, items: [{ text: ' ', hours: '', rate: '45,00', rateTouched: false }] }
    assert.equal(records(migrateLegacy(raw, empty, opts).changes, 'invoices').filter((i) => i.status === 'open').length, 0)
  })
})

describe('Fehler', () => {
  it('kaputte Altdaten werfen mit der Meldung der Prüfung', () => {
    assert.throws(() => migrateLegacy({ version: 2 }, null, opts), /Version/)
  })
})
