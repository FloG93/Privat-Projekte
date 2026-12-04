/**
 * Ampel oben in den Einstellungen: Was fehlt noch für gültige Rechnungen, was
 * wäre gut? Reine Funktion; die Felder heißen wie in `Company`, damit die
 * Einstellungen direkt dorthin springen können.
 */

import { isValidIban } from './format.js'
import { companyMissing } from './model.js'

/** @typedef {import('./model.js').Company} Company */
/**
 * @typedef {object} SettingsIssue
 * @property {'error' | 'hint'} level error = ohne das geht keine Rechnung, hint = empfohlen
 * @property {'firma' | 'rechnung'} section Gruppe in den Einstellungen
 * @property {string} field Feld zum Anspringen (Schlüssel in `Company` oder `taxPeriods`)
 * @property {string} text
 */

/** Feldschlüssel zu den Bezeichnungen aus `companyMissing`. */
const FIELD_OF = /** @type {Record<string, keyof Company>} */ ({
  Name: 'name',
  'Straße und Hausnummer': 'street',
  PLZ: 'zip',
  Ort: 'city',
  Steuernummer: 'taxNumber',
})

/**
 * @param {Company} company
 * @param {{ askedTaxMode?: boolean } | null} app Geräte-Einstellungen
 * @returns {SettingsIssue[]} Fehler zuerst
 */
export function settingsIssues(company, app) {
  /** @type {SettingsIssue[]} */
  const issues = companyMissing(company).map((label) => ({
    level: /** @type {const} */ ('error'),
    section: /** @type {const} */ ('firma'),
    field: FIELD_OF[label] ?? 'name',
    text: `${label} fehlt`,
  }))
  if (company.iban.trim() === '') {
    issues.push({ level: 'hint', section: 'firma', field: 'iban', text: 'IBAN fehlt – ohne sie steht keine Bankverbindung und kein GiroCode auf der Rechnung' })
  } else if (!isValidIban(company.iban)) {
    issues.push({ level: 'error', section: 'firma', field: 'iban', text: 'IBAN ist ungültig (Tippfehler?)' })
  }
  if (company.taxPeriods.length === 0 && !app?.askedTaxMode) {
    issues.push({ level: 'hint', section: 'rechnung', field: 'taxPeriods', text: 'Besteuerung noch nicht gewählt – bis dahin gilt Kleinunternehmer' })
  }
  if (company.email.trim() === '' && company.phone.trim() === '') {
    issues.push({ level: 'hint', section: 'firma', field: 'email', text: 'E-Mail oder Telefon fehlt – für Rückfragen der Kunden' })
  }
  return issues.sort((a, b) => (a.level === b.level ? 0 : a.level === 'error' ? -1 : 1))
}
