/**
 * Angebote: reine Regeln (kein DOM, kein Speicher).
 *
 * Ein Angebot ist erst Entwurf, dann verschickt (`sent`: Nummer, Datum und
 * Kopien von Firma und Kunde sind eingefroren, dazu ein PDF) und wird vom
 * Kunden angenommen oder abgelehnt. „Abgelaufen“ ergibt sich aus dem Datum.
 *
 * Zwei Arten: Kostenvoranschlag (unverbindliche Schätzung, § 649 BGB) und
 * Festpreis-Angebot. Angebote liegen in einem eigenen Speicher und haben
 * eigene Nummern – mit Umsatz, Steuer und Rechnungsnummern haben sie nichts
 * zu tun.
 */

import { invoiceTotals } from './calc.js'
import { addDays, formatDate, formatMoney, isValidDate } from './format.js'
import { companyMissing, copyPositions, newId, newOpenInvoice } from './model.js'
import { taxModeAt } from './taxmode.js'

/** @typedef {import('./model.js').Company} Company */
/** @typedef {import('./model.js').Customer} Customer */
/** @typedef {import('./model.js').Invoice} Invoice */
/** @typedef {import('./model.js').Position} Position */
/** @typedef {'estimate' | 'fixed'} QuoteKind */
/** @typedef {'draft' | 'sent' | 'expired' | 'accepted' | 'declined'} QuoteState */
/**
 * @typedef {object} Quote
 * @property {string} id
 * @property {'draft' | 'sent' | 'accepted' | 'declined'} status
 * @property {QuoteKind} kind
 * @property {string} customerId
 * @property {string} title nur für dich
 * @property {Position[]} positions das Datum darin ist ohne Bedeutung
 * @property {string} validUntil
 * @property {string | null} number
 * @property {string | null} date
 * @property {import('./taxmode.js').TaxMode | null} taxMode
 * @property {Company | null} company
 * @property {Customer | null} customer
 * @property {import('./calc.js').Totals | null} totals
 * @property {string | null} pdfId
 * @property {string | null} invoiceId Rechnung, die nach der Zusage entstanden ist
 */

/** So lange gilt ein neues Angebot. */
export const VALID_DAYS = 30
/** So viele Tage vor Ablauf erinnert die App ans Nachfassen. */
export const FOLLOW_UP_DAYS = 3
/** Ab so viel Prozent über dem Angebot weist die App deutlich darauf hin. */
export const OVERRUN_PERCENT = 10

export const KIND_NAMES = /** @type {const} */ ({ estimate: 'Kostenvoranschlag', fixed: 'Angebot' })

/** @param {string} customerId @param {string} todayISO @returns {Quote} */
export function newQuote(customerId, todayISO) {
  return {
    id: newId(), status: 'draft', kind: 'estimate', customerId, title: '', positions: [], validUntil: addDays(todayISO, VALID_DAYS),
    number: null, date: null, taxMode: null, company: null, customer: null, totals: null, pdfId: null, invoiceId: null,
  }
}

/** Nächste Nummer `A-JJJJ-NNN`, je Jahr fortlaufend. @param {readonly Pick<Quote, 'number'>[]} quotes @param {string} dateISO */
export function nextQuoteNumber(quotes, dateISO) {
  const prefix = `A-${dateISO.slice(0, 4)}-`
  const highest = quotes.reduce((max, q) => (q.number?.startsWith(prefix) ? Math.max(max, Number(q.number.slice(prefix.length)) || 0) : max), 0)
  return `${prefix}${String(highest + 1).padStart(3, '0')}`
}

/**
 * Was fehlt noch zum Erstellen? Leer heißt: in Ordnung.
 * @param {Quote} quote
 * @param {{ company: Company, customer: Customer | undefined, today: string }} ctx
 * @returns {string[]}
 */
export function validateQuote(quote, { company, customer, today }) {
  /** @type {string[]} */
  const errors = []
  if (quote.status !== 'draft') errors.push('Dieses Angebot ist schon erstellt.')
  const missing = companyMissing(company)
  if (missing.length > 0) errors.push(`Unter „Einstellungen → Meine Firma“ fehlen noch Angaben zu dir: ${missing.join(', ')}.`)
  if (!customer) errors.push('Der Kunde zu diesem Angebot fehlt.')
  else if (customer.name.trim() === '' || customer.street.trim() === '' || customer.city.trim() === '') errors.push('Beim Kunden fehlen Name, Straße oder Ort.')
  if (quote.positions.length === 0) errors.push('Es fehlt mindestens eine Position.')
  quote.positions.forEach((p, index) => {
    if (p.text.trim() === '') errors.push(`Position ${index + 1}: Die Beschreibung fehlt.`)
    if (!(p.quantity > 0)) errors.push(`Position ${index + 1}: Die Menge fehlt.`)
  })
  if (!isValidDate(quote.validUntil) || quote.validUntil < today) errors.push('„Gültig bis“ liegt in der Vergangenheit.')
  return errors
}

/**
 * Friert den Entwurf ein: Nummer, Datum, Kopien, Summen.
 * @param {Quote} quote
 * @param {{ company: Company, customer: Customer | undefined, quotes: readonly Quote[], today: string }} ctx
 * @returns {Quote}
 */
export function issueQuote(quote, ctx) {
  const errors = validateQuote(quote, ctx)
  if (errors.length > 0 || !ctx.customer) throw new Error(errors.join('\n'))
  const taxMode = taxModeAt(ctx.company.taxPeriods, ctx.today)
  return {
    ...quote,
    status: 'sent',
    positions: structuredClone(quote.positions),
    number: nextQuoteNumber(ctx.quotes, ctx.today),
    date: ctx.today,
    taxMode,
    company: structuredClone(ctx.company),
    customer: structuredClone(ctx.customer),
    totals: invoiceTotals(quote.positions, taxMode),
  }
}

/** @param {Pick<Quote, 'status' | 'validUntil'>} quote @param {string} todayISO @returns {QuoteState} */
export function quoteState(quote, todayISO) {
  return quote.status === 'sent' && quote.validUntil < todayISO ? 'expired' : quote.status
}

/** Läuft bald ab oder ist abgelaufen, ohne Antwort: nachfassen. @param {Pick<Quote, 'status' | 'validUntil'>} quote @param {string} todayISO */
export function needsFollowUp(quote, todayISO) {
  return quote.status === 'sent' && quote.validUntil <= addDays(todayISO, FOLLOW_UP_DAYS)
}

/**
 * Neuer Entwurf mit denselben Positionen – ein verschicktes Angebot selbst
 * bleibt, wie der Kunde es hat.
 * @param {Quote} quote @param {string} todayISO @returns {Quote}
 */
export function copyQuote(quote, todayISO) {
  return { ...newQuote(quote.customerId, todayISO), kind: quote.kind, title: quote.title, positions: copyPositions(quote.positions, todayISO) }
}

/**
 * Der Kunde hat zugesagt: offene Rechnung mit allen Positionen. Sie sind als
 * `planned` markiert, bis Menge und Tag bestätigt sind – sonst stünden
 * geschätzte Stunden an einem erfundenen Leistungstag auf der Rechnung.
 * @param {Quote} quote @param {string} todayISO
 * @returns {{ quote: Quote, invoice: Invoice }}
 */
export function acceptQuote(quote, todayISO) {
  const invoice = {
    ...newOpenInvoice(quote.customerId, quote.title || `aus ${quote.number ?? 'Angebot'}`),
    quoteId: quote.id,
    positions: copyPositions(quote.positions, todayISO).map((p) => ({ ...p, planned: true })),
  }
  return { quote: { ...quote, status: 'accepted', invoiceId: invoice.id }, invoice }
}

/**
 * Vergleicht den jetzigen Stand der Rechnung mit dem Angebot.
 * @param {Quote} quote @param {number} grossCents
 * @returns {{ text: string, over: boolean, hint: string }}
 */
export function compareWithQuote(quote, grossCents) {
  const quoted = quote.totals?.gross ?? 0
  const percent = quoted === 0 ? 0 : Math.round(((grossCents - quoted) / quoted) * 100)
  const over = quoted > 0 && grossCents > quoted * (1 + OVERRUN_PERCENT / 100)
  return {
    text: `${KIND_NAMES[quote.kind]} ${formatMoney(quoted)} · jetzt ${formatMoney(grossCents)}${percent === 0 ? '' : ` (${percent > 0 ? '+' : '−'}${Math.abs(percent)} %)`}`,
    over,
    hint: !over ? '' : quote.kind === 'fixed'
      ? 'Vereinbart ist ein Festpreis. Mehr geht nur für zusätzliche Leistungen, die der Kunde bestellt hat.'
      : 'Deutlich teurer als veranschlagt: Sag dem Kunden Bescheid, bevor du weiterarbeitest.',
  }
}

/** Werte für den Begleittext. @param {Quote} quote @returns {Record<string, string>} */
export function quoteValues(quote) {
  return {
    art: KIND_NAMES[quote.kind],
    kunde: quote.customer?.name ?? '',
    nummer: quote.number ?? '',
    datum: formatDate(quote.date ?? ''),
    betrag: formatMoney(quote.totals?.gross ?? 0),
    gueltig: formatDate(quote.validUntil),
    firma: quote.company?.name ?? '',
  }
}

/** Freundliche Nachfrage, wenn keine Antwort kommt. */
export const FOLLOW_UP_TEXT = 'Guten Tag,\n\nhaben Sie schon über das Angebot {nummer} vom {datum} nachgedacht? Es gilt noch bis {gueltig}. Bei Fragen melden Sie sich gern.\n\nViele Grüße\n{firma}'
export const FOLLOW_UP_TEXT_EXPIRED = 'Guten Tag,\n\nhaben Sie noch Interesse an den Arbeiten aus dem Angebot {nummer} vom {datum}? Es galt bis {gueltig}. Wenn ja, mache ich Ihnen gern ein aktuelles.\n\nViele Grüße\n{firma}'
