import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { exportAll, restoreAll, restoreSnapshot, takeSnapshot, verifyPayload } from '../js/backup.js'
import { bytesToBase64, sha256Hex } from '../js/crypto.js'
import { quoteFileName } from '../js/file-names.js'
import { DEFAULT_COMPANY, emptyCustomer, helperPosition, issueInvoice, positionFromEntry, validateIssue } from '../js/model.js'
import { buildQuoteModel } from '../js/pdf-model.js'
import { customerExtract, quoteChanges } from '../js/privacy.js'
import { acceptQuote, compareWithQuote, copyQuote, issueQuote, needsFollowUp, newQuote, nextQuoteNumber, quoteState, validateQuote } from '../js/quote.js'
import { createMemoryRepo } from '../js/repo.js'
import { fillTemplate } from '../js/share-text.js'
import { quoteValues } from '../js/quote.js'

const company = { ...DEFAULT_COMPANY, name: 'Felix GmbH', street: 'Weg 5', zip: '53111', city: 'Bonn', taxNumber: '205/5742/1234', iban: 'DE89370400440532013000', taxPeriods: [{ from: '2020-01-01', mode: /** @type {const} */ ('regular') }] }
const customer = { ...emptyCustomer(), id: 'k1', name: 'Ute Hofmann', street: 'Rosenweg 9', zip: '53129', city: 'Bonn' }
/** @type {import('../js/model.js').CatalogEntry} */
const hecke = { id: 'h', kind: 'work', text: 'Heckenschnitt', unit: 'Std.', unitCents: 5000, vatRate: 19, labor: true, helperRateCents: null }
const own = positionFromEntry(hecke, 10, '2027-01-04')
const draft = { ...newQuote('k1', '2027-01-04'), positions: [own, helperPosition(own, 1, 10, 3500)] }
const ctx = { company, customer, quotes: [], today: '2027-01-04' }
const sent = issueQuote(draft, ctx)

describe('Angebot erstellen', () => {
  it('friert Nummer, Datum, Kopien und Summen ein; Vorgabe Kostenvoranschlag, 30 Tage', () => {
    assert.deepEqual([sent.status, sent.kind, sent.number, sent.date, sent.validUntil], ['sent', 'estimate', 'A-2027-001', '2027-01-04', '2027-02-03'])
    assert.equal(sent.totals?.gross, 101150)
    assert.notEqual(sent.customer, customer)
    assert.throws(() => issueQuote(sent, ctx), /schon erstellt/)
  })
  it('zählt je Jahr und unabhängig von Rechnungen', () => {
    assert.equal(nextQuoteNumber([sent, { number: null }, { number: 'A-2026-009' }], '2027-05-01'), 'A-2027-002')
    assert.equal(nextQuoteNumber([sent], '2028-01-01'), 'A-2028-001')
  })
  it('meldet, was fehlt', () => {
    const errors = validateQuote({ ...draft, positions: [], validUntil: '2026-12-31' }, { ...ctx, customer: undefined })
    assert.equal(errors.length, 3)
  })
  it('PDF sieht nicht nach Rechnung aus', () => {
    const text = JSON.stringify(buildQuoteModel(sent))
    assert.match(text, /Kostenvoranschlag Nr\. A-2027-001/)
    assert.match(text, /unverbindlich/)
    for (const word of ['Rechnungsnummer', 'überweisen', 'IBAN', 'DE89', 'Leistungsdatum']) assert.ok(!text.includes(word), word)
    const fixed = JSON.stringify(buildQuoteModel(issueQuote({ ...draft, kind: 'fixed' }, ctx)))
    assert.match(fixed, /Angebot Nr\./)
    assert.match(fixed, /Festpreis/)
    assert.throws(() => buildQuoteModel(draft), /fertige/)
    assert.equal(quoteFileName(sent), 'Kostenvoranschlag_A-2027-001_Ute-Hofmann.pdf')
  })
  it('Begleittext füllt alle Platzhalter', () => {
    assert.doesNotMatch(fillTemplate(company.quoteShareText, quoteValues(sent)), /[{}]/)
  })
})

describe('Antwort des Kunden', () => {
  it('läuft ab und erinnert drei Tage vorher', () => {
    assert.equal(quoteState(sent, '2027-02-03'), 'sent')
    assert.equal(quoteState(sent, '2027-02-04'), 'expired')
    assert.deepEqual(['2027-01-30', '2027-01-31', '2027-03-01'].map((d) => needsFollowUp(sent, d)), [false, true, true])
    assert.equal(needsFollowUp({ ...sent, status: 'declined' }, '2027-03-01'), false)
  })
  it('Zusage: offene Rechnung, erst nach Bestätigung der Positionen erstellbar', () => {
    const { quote, invoice } = acceptQuote(sent, '2027-01-20')
    assert.deepEqual([quote.status, quote.invoiceId, invoice.status, invoice.quoteId], ['accepted', invoice.id, 'open', sent.id])
    assert.equal(invoice.positions[1]?.pairedWith, invoice.positions[0]?.id)
    assert.notEqual(invoice.positions[0]?.id, own.id)
    const issue = { company, customer, invoices: [], issueDate: '2027-01-25' }
    assert.ok(validateIssue(invoice, issue).some((e) => /2 Positionen aus dem Angebot sind noch nicht bestätigt/.test(e)))
    const confirmed = { ...invoice, positions: invoice.positions.map(({ planned: _p, ...p }) => { void _p; return p }) }
    assert.equal(issueInvoice(confirmed, issue).totals?.gross, sent.totals?.gross)
  })
  it('Kopie ist ein neuer Entwurf', () => {
    const copy = copyQuote({ ...sent, kind: 'fixed' }, '2027-02-10')
    assert.deepEqual([copy.status, copy.number, copy.kind, copy.validUntil, copy.pdfId], ['draft', null, 'fixed', '2027-03-12', null])
  })
  it('vergleicht Rechnung und Angebot, warnt ab 10 Prozent', () => {
    const gross = sent.totals?.gross ?? 0
    assert.equal(compareWithQuote(sent, gross).over, false)
    assert.equal(compareWithQuote(sent, Math.round(gross * 1.1)).over, false)
    const over = compareWithQuote(sent, Math.round(gross * 1.2))
    assert.ok(over.over && /\+20 %/.test(over.text) && /Bescheid/.test(over.hint))
    assert.match(compareWithQuote({ ...sent, kind: 'fixed' }, gross * 2).hint, /Festpreis/)
    assert.match(compareWithQuote(sent, gross / 2).text, /−50 %/)
  })
})

describe('Angebote in Sicherung und Datenschutz', () => {
  async function filled() {
    const repo = createMemoryRepo({ deviceId: 'handy' })
    const bytes = new TextEncoder().encode('%PDF Angebot')
    await repo.apply([
      { store: 'customers', op: 'put', record: customer },
      { store: 'quotes', op: 'put', record: { ...sent, pdfId: 'pdf-q' } },
      { store: 'quotes', op: 'put', record: { ...draft, id: 'entwurf' } },
      { store: 'pdfs', op: 'put', record: { id: 'pdf-q', quoteId: sent.id, sha256: await sha256Hex(bytes), data: bytesToBase64(bytes) } },
    ])
    return repo
  }
  it('gehen mit, und das PDF wird geprüft', async () => {
    const payload = await exportAll(await filled())
    assert.equal((await verifyPayload(payload)).ok, true)
    const target = createMemoryRepo({ deviceId: 'neu' })
    await restoreAll(target, payload)
    assert.deepEqual([(await target.all('quotes')).length, (await target.all('pdfs')).length], [2, 1])
    payload.stores.pdfs = []
    assert.match((await verifyPayload(payload)).problems.join(), /Angebot A-2027-001: Das PDF fehlt/)
  })
  it('ältere Sicherung ohne Angebote löscht keine', async () => {
    const repo = await filled()
    const payload = await exportAll(createMemoryRepo({ deviceId: 'alt' }))
    delete payload.stores.quotes
    await restoreAll(repo, payload)
    assert.deepEqual([(await repo.all('quotes')).length, (await repo.all('pdfs')).length], [2, 1])
  })
  it('Zwischenstand dreht ein verschicktes Angebot nicht zurück', async () => {
    const repo = await filled()
    await takeSnapshot(repo, 'test')
    await repo.apply([{ store: 'quotes', op: 'put', record: { ...sent, status: 'accepted', pdfId: 'pdf-q' } }, { store: 'quotes', op: 'delete', id: 'entwurf' }])
    await restoreSnapshot(repo, (await repo.all('snapshots'))[0].id)
    assert.equal((await repo.get('quotes', sent.id)).status, 'accepted')
    assert.ok(await repo.get('quotes', 'entwurf'))
  })
  it('Kunde löschen nimmt Angebote und PDFs mit; Auskunft nennt sie', async () => {
    const repo = await filled()
    await repo.apply([{ store: 'customers', op: 'delete', id: 'k1' }, ...quoteChanges('k1', await repo.all('quotes'))], { forget: true })
    assert.deepEqual([(await repo.all('quotes')).length, (await repo.all('pdfs')).length], [0, 0])
    assert.ok(!JSON.stringify(await repo.logSince(0)).includes('Hofmann'))
    assert.match(customerExtract(customer, [], [sent]), /A-2027-001 vom 04\.01\.2027/)
  })
})
