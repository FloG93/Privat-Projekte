import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { describe, it } from 'node:test'
import {
  backupFileName, exportAll, readBackupFile, reminderState, restoreAll, restoreSnapshot, shouldSnapshot, takeSnapshot, verifyPayload,
} from '../js/backup.js'
import { bytesToBase64, encryptJson, sha256Hex } from '../js/crypto.js'
import { createMemoryRepo } from '../js/repo.js'

const pdfBytes = new TextEncoder().encode('%PDF-1.3 Beispiel')

async function filledRepo() {
  const repo = createMemoryRepo({ deviceId: 'handy' })
  await repo.apply([
    { store: 'customers', op: 'put', record: { id: 'k1', name: 'Familie Berger' } },
    { store: 'invoices', op: 'put', record: { id: 'r1', status: 'issued', number: '2026-001', pdfId: 'p1' } },
    { store: 'invoices', op: 'put', record: { id: 'o1', status: 'open', positions: [] } },
    { store: 'pdfs', op: 'put', record: { id: 'p1', invoiceId: 'r1', sha256: await sha256Hex(pdfBytes), data: bytesToBase64(pdfBytes) } },
  ])
  return repo
}

describe('Export und Prüfung', () => {
  it('exportiert alle Speicher außer Zwischenständen', async () => {
    const repo = await filledRepo()
    await takeSnapshot(repo, 'test')
    const payload = await exportAll(repo)
    assert.deepEqual([payload.format, payload.version], ['rechnung-daten', 1])
    assert.deepEqual(Object.keys(payload.stores).sort(), ['catalog', 'customers', 'invoices', 'log', 'payments', 'pdfs', 'quotes', 'reminders', 'settings'])
    assert.equal(payload.stores.invoices?.length, 2)
  })
  it('jedes PDF steht nur einmal in der Sicherung, auch wenn das Protokoll es noch enthält', async () => {
    const repo = await filledRepo()
    const content = bytesToBase64(pdfBytes)
    const all = repo.all
    // Stand vor Version 26: PDF-Inhalt auch im Protokoll.
    repo.all = async (name) => (name === 'log' ? (await all('log')).map((e) => (e.store === 'pdfs' ? { ...e, data: { ...e.data, data: content } } : e)) : all(name))
    const payload = await exportAll(repo)
    assert.equal(JSON.stringify(payload).split(content).length - 1, 1)
    assert.equal((await verifyPayload(payload)).ok, true)
  })
  it('eine vollständige Sicherung ist in Ordnung', async () => {
    const result = await verifyPayload(await exportAll(await filledRepo()))
    assert.deepEqual(result, { ok: true, counts: { invoices: 2, customers: 1, pdfs: 1 }, problems: [] })
  })
  it('findet ein verändertes und ein fehlendes PDF', async () => {
    const payload = await exportAll(await filledRepo())
    const changed = structuredClone(payload)
    const pdf = changed.stores.pdfs?.[0]
    if (pdf) pdf.data = bytesToBase64(new TextEncoder().encode('%PDF-1.3 gefälscht'))
    const changedResult = await verifyPayload(changed)
    assert.equal(changedResult.ok, false)
    assert.ok(changedResult.problems.some((p) => p.includes('2026-001') && p.includes('verändert')))
    const missing = structuredClone(payload)
    missing.stores.pdfs = []
    assert.ok((await verifyPayload(missing)).problems.some((p) => p.includes('2026-001') && p.includes('fehlt')))
  })
  it('weist Unsinn ab', async () => {
    assert.equal((await verifyPayload({ format: 'x' })).ok, false)
    assert.equal((await verifyPayload(null)).ok, false)
  })
})

describe('Einspielen', () => {
  it('stellt den Stand wieder her und legt vorher einen Zwischenstand an', async () => {
    const source = await filledRepo()
    const payload = await exportAll(source)
    const target = createMemoryRepo({ deviceId: 'pc' })
    await target.apply([{ store: 'customers', op: 'put', record: { id: 'alt', name: 'Alt' } }])
    await restoreAll(target, payload)
    assert.deepEqual((await target.all('customers')).map((c) => c.id), ['k1'])
    const snapshots = await target.all('snapshots')
    assert.equal(snapshots.length, 1)
    assert.equal(snapshots[0].reason, 'vor dem Einspielen')
  })
  it('eine ältere Sicherung löscht keine danach erstellten Rechnungen', async () => {
    // Sonst wären Rechnung und archiviertes PDF weg und die nächste Rechnung
    // bekäme eine Nummer, die ein Kunde schon hat.
    const device = await filledRepo()
    const older = await exportAll(device)
    await device.apply([
      { store: 'invoices', op: 'put', record: { id: 'r2', status: 'issued', number: '2026-002', pdfId: 'p2' } },
      { store: 'pdfs', op: 'put', record: { id: 'p2', invoiceId: 'r2', sha256: 'x', data: '' } },
      { store: 'payments', op: 'put', record: { id: 'z2', invoiceId: 'r2', date: '2026-12-01', cents: 100 } },
      { store: 'invoices', op: 'put', record: { id: 'o2', status: 'open', positions: [] } },
    ])
    const result = await restoreAll(device, older)
    assert.deepEqual(result.keptIssued, ['2026-002'])
    assert.deepEqual((await device.all('invoices')).map((i) => i.id).sort(), ['o1', 'r1', 'r2'])
    assert.deepEqual((await device.all('pdfs')).map((p) => p.id).sort(), ['p1', 'p2'])
    assert.deepEqual((await device.all('payments')).map((p) => p.id), ['z2'])
  })
  it('Erinnerungen: kommen mit der Sicherung zurück, die zu behaltenen Rechnungen bleiben', async () => {
    const device = await filledRepo()
    await device.apply([{ store: 'reminders', op: 'put', record: { id: 'e1', invoiceId: 'r1', date: '2026-12-01' } }])
    const older = await exportAll(device)
    await device.apply([
      { store: 'invoices', op: 'put', record: { id: 'r2', status: 'issued', number: '2026-002' } },
      { store: 'reminders', op: 'put', record: { id: 'e2', invoiceId: 'r2', date: '2026-12-05' } },
    ])
    await restoreAll(device, older)
    assert.deepEqual((await device.all('reminders')).map((r) => r.id).sort(), ['e1', 'e2'])
  })
  it('eine Sicherung aus der Zeit vor den Erinnerungen löscht keine Erinnerungen', async () => {
    const device = await filledRepo()
    const old = await exportAll(device)
    delete old.stores.reminders
    await device.apply([{ store: 'reminders', op: 'put', record: { id: 'e1', invoiceId: 'r1', date: '2026-12-01' } }])
    await restoreAll(device, old)
    assert.deepEqual((await device.all('reminders')).map((r) => r.id), ['e1'])
  })
  it('eine fremde Sicherung mit denselben Nummern wird nicht eingespielt', async () => {
    // Beides sind verschickte Rechnungen: weder löschen noch doppelte Nummern.
    const device = createMemoryRepo({ deviceId: 'handy' })
    await device.apply([{ store: 'invoices', op: 'put', record: { id: 'hier', status: 'issued', number: '2026-001' } }])
    const foreign = await exportAll(await filledRepo())
    await assert.rejects(restoreAll(device, foreign), /2026-001/)
    assert.deepEqual((await device.all('invoices')).map((i) => i.id), ['hier'])
    assert.equal((await device.all('snapshots')).length, 0)
  })
})

describe('Sicherungsdatei lesen', () => {
  it('verschlüsselte Sicherung mit Passwort', async () => {
    const payload = await exportAll(await filledRepo())
    const text = JSON.stringify(await encryptJson(payload, 'pw', 1000))
    const result = await readBackupFile(text, 'pw')
    assert.equal(result.kind, 'payload')
    await assert.rejects(() => readBackupFile(text, null), /Passwort/)
  })
  it('alte Sicherung der ersten Fassung', async () => {
    const text = await readFile(new URL('./fixtures/rechnung-v1.json', import.meta.url), 'utf8')
    const result = await readBackupFile(text, null)
    assert.equal(result.kind, 'legacy')
  })
  it('unverschlüsselte neue Sicherung und Unsinn werden abgelehnt', async () => {
    const payload = await exportAll(await filledRepo())
    await assert.rejects(() => readBackupFile(JSON.stringify(payload), null), /unverschlüsselt/i)
    await assert.rejects(() => readBackupFile('kein json', null), /keine Sicherung dieser App/)
    await assert.rejects(() => readBackupFile('{"a":1}', null), /keine Sicherung dieser App/)
  })
  it('Dateiname', () => {
    assert.equal(backupFileName('2026-12-01'), 'rechnung-sicherung-2026-12-01.rsich.txt')
  })
})

describe('Zwischenstände', () => {
  it('höchstens 30 bleiben, der älteste geht', async () => {
    const repo = await filledRepo()
    for (let i = 0; i < 31; i++) await takeSnapshot(repo, `Nr. ${i}`, new Date(Date.UTC(2026, 11, 1, 0, i)))
    const snapshots = await repo.all('snapshots')
    assert.equal(snapshots.length, 30)
    assert.ok(!snapshots.some((s) => s.reason === 'Nr. 0'))
    assert.equal((await repo.logSince(0)).filter((e) => e.store === 'snapshots').length, 0)
  })
  it('ein Zwischenstand enthält keine PDFs', async () => {
    const repo = await filledRepo()
    await takeSnapshot(repo, 'x')
    const [snapshot] = await repo.all('snapshots')
    assert.equal(snapshot.stores.pdfs, undefined)
    assert.equal(snapshot.stores.customers.length, 1)
  })
  it('Zurückholen setzt Stammdaten und offene Rechnungen zurück, erstellte bleiben', async () => {
    const repo = await filledRepo()
    await takeSnapshot(repo, 'vorher')
    await repo.apply([
      { store: 'customers', op: 'put', record: { id: 'k1', name: 'Falsch geändert' } },
      { store: 'customers', op: 'put', record: { id: 'k2', name: 'Neu' } },
      { store: 'invoices', op: 'put', record: { id: 'r2', status: 'issued', number: '2026-002' } },
    ])
    const [snapshot] = await repo.all('snapshots')
    const result = await restoreSnapshot(repo, snapshot.id)
    assert.deepEqual((await repo.all('customers')).map((c) => c.name), ['Familie Berger'])
    assert.ok(await repo.get('invoices', 'r2'), 'erstellte Rechnung darf nicht verschwinden')
    assert.deepEqual(result.keptIssued, ['2026-002'])
  })
  it('ein Zwischenstand von vor den Erinnerungen lässt die Erinnerungen in Ruhe', async () => {
    const repo = await filledRepo()
    await takeSnapshot(repo, 'vorher')
    const [snapshot] = await repo.all('snapshots')
    delete snapshot.stores.reminders
    await repo.apply([{ store: 'snapshots', op: 'put', record: snapshot }], { log: false })
    await repo.apply([{ store: 'reminders', op: 'put', record: { id: 'e1', invoiceId: 'r1', date: '2026-12-01' } }])
    await restoreSnapshot(repo, snapshot.id)
    assert.deepEqual((await repo.all('reminders')).map((r) => r.id), ['e1'])
  })
  it('shouldSnapshot: nur bei Änderung, höchstens stündlich', () => {
    const now = new Date('2026-12-01T10:00:00Z')
    assert.equal(shouldSnapshot('2026-12-01T09:00:00.000Z', null, now), false)
    assert.equal(shouldSnapshot('2026-12-01T09:01:00.000Z', '2026-12-01T09:30:00.000Z', now), false)
    assert.equal(shouldSnapshot('2026-12-01T09:00:00.000Z', '2026-12-01T09:30:00.000Z', now), true)
    assert.equal(shouldSnapshot('2026-12-01T09:00:00.000Z', '2026-12-01T08:30:00.000Z', now), false)
    assert.equal(shouldSnapshot(null, '2026-12-01T09:30:00.000Z', now), true)
  })
})

describe('Erinnerung', () => {
  it('ok, fällig ab 7, überfällig ab 14 Tagen oder ohne Sicherung', () => {
    assert.equal(reminderState(null, '2026-12-01'), 'overdue')
    assert.equal(reminderState('2026-11-25T18:00:00.000Z', '2026-12-01'), 'ok')
    assert.equal(reminderState('2026-11-24', '2026-12-01'), 'due')
    assert.equal(reminderState('2026-11-17', '2026-12-01'), 'overdue')
  })
})

describe('Ablage-Vermerke beim Einspielen und Zurückholen', () => {
  const filing = (/** @type {Record<string, string>} */ ats) => ({ id: 'filing', filed: Object.fromEntries(Object.entries(ats).map(([id, at]) => [id, { at, via: 'share' }])) })
  it('Einspielen führt die Vermerke zusammen statt sie zu ersetzen', async () => {
    const source = await filledRepo()
    await source.apply([{ store: 'settings', op: 'put', record: filing({ r1: '2026-12-02T10:00:00.000Z' }) }])
    const payload = await exportAll(source)
    const target = await filledRepo()
    await target.apply([{ store: 'settings', op: 'put', record: filing({ r9: '2026-12-03T10:00:00.000Z', r1: '2026-12-01T10:00:00.000Z' }) }])
    await restoreAll(target, payload)
    const merged = await target.get('settings', 'filing')
    assert.deepEqual(Object.keys(merged.filed).sort(), ['r1', 'r9'])
    assert.equal(merged.filed.r1.at, '2026-12-01T10:00:00.000Z', 'das frühere Ablegen zählt')
  })
  it('Sicherung ohne Vermerke lässt vorhandene stehen', async () => {
    const payload = await exportAll(await filledRepo())
    const target = await filledRepo()
    await target.apply([{ store: 'settings', op: 'put', record: filing({ r1: '2026-12-01T10:00:00.000Z' }) }])
    await restoreAll(target, payload)
    assert.ok((await target.get('settings', 'filing')).filed.r1)
  })
  it('Zurückholen eines Zwischenstands dreht Vermerke nicht zurück', async () => {
    const repo = await filledRepo()
    await takeSnapshot(repo, 'vorher')
    const [snapshot] = await repo.all('snapshots')
    await repo.apply([{ store: 'settings', op: 'put', record: filing({ r1: '2026-12-04T10:00:00.000Z' }) }])
    await restoreSnapshot(repo, snapshot.id)
    assert.ok((await repo.get('settings', 'filing')).filed.r1)
  })
})
