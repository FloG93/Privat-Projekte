import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { reminderState } from '../js/backup.js'
import { DEFAULT_COMPANY } from '../js/model.js'
import { settingsIssues } from '../js/settings-check.js'

const complete = {
  ...DEFAULT_COMPANY, name: 'Felix GmbH', street: 'Werkstattweg 5', zip: '53111', city: 'Bonn', taxNumber: '205/5742/1234',
  email: 'info@example.org', iban: 'DE89370400440532013000', taxPeriods: [{ from: '2026-01-01', mode: /** @type {const} */ ('regular') }],
}

describe('Einstellungen: Ampel', () => {
  it('vollständig: nichts zu melden', () => {
    assert.deepEqual(settingsIssues(complete, null), [])
  })
  it('leer: Pflichtangaben als Fehler, Empfehlungen als Hinweis, Fehler zuerst', () => {
    const issues = settingsIssues({ ...DEFAULT_COMPANY }, null)
    assert.deepEqual(issues.filter((i) => i.level === 'error').map((i) => i.field), ['name', 'street', 'zip', 'city', 'taxNumber'])
    assert.deepEqual(issues.filter((i) => i.level === 'hint').map((i) => i.field), ['iban', 'taxPeriods', 'email'])
    assert.equal(issues.findIndex((i) => i.level === 'hint'), 5)
  })
  it('ungültige IBAN ist ein Fehler', () => {
    const [issue] = settingsIssues({ ...complete, iban: 'DE89 3704 0044 0532 0130 01' }, null)
    assert.deepEqual([issue?.level, issue?.field], ['error', 'iban'])
  })
  it('Besteuerung: kein Hinweis mehr, wenn die Frage schon beantwortet ist', () => {
    assert.deepEqual(settingsIssues({ ...complete, taxPeriods: [] }, { askedTaxMode: true }), [])
  })
  it('Telefon reicht als Kontakt', () => {
    assert.deepEqual(settingsIssues({ ...complete, email: '', phone: '0228 123456' }, null), [])
  })
})

describe('Sicherungs-Erinnerung mit Abstand', () => {
  it('Vorgabe 7: fällig ab 7, überfällig ab 14 Tagen', () => {
    assert.equal(reminderState('2026-11-25', '2026-12-01'), 'ok')
    assert.equal(reminderState('2026-11-24', '2026-12-01'), 'due')
    assert.equal(reminderState('2026-11-17', '2026-12-01'), 'overdue')
  })
  it('monatlich: fällig ab 30, überfällig ab 60 Tagen', () => {
    assert.equal(reminderState('2026-11-02', '2026-12-01', 30), 'ok')
    assert.equal(reminderState('2026-11-01', '2026-12-01', 30), 'due')
    assert.equal(reminderState('2026-10-02', '2026-12-01', 30), 'overdue')
  })
  it('unbekannter Abstand fällt auf 7 zurück', () => {
    assert.equal(reminderState('2026-11-24', '2026-12-01', 3), 'due')
    assert.equal(reminderState('2026-11-28', '2026-12-01', 3), 'ok')
  })
})
