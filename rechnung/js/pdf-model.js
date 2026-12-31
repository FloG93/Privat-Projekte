/**
 * Aufbereitung einer erstellten Rechnung für das PDF: alle Texte, Zeilen,
 * Gruppen und Summen als reine Daten. `pdf.js` zeichnet nur noch. So lässt
 * sich der Inhalt jeder Rechnung ohne Browser testen.
 */

import { lineCents } from './calc.js'
import { daysText, formatDate, formatHours, formatIban, formatMoney } from './format.js'
import { epcPayload } from './girocode.js'
import { dueDate, serviceRange } from './model.js'
import { KIND_NAMES } from './quote.js'

/** @typedef {import('./model.js').Invoice} Invoice */
/** @typedef {import('./model.js').Position} Position */
/** @typedef {{ pos: string, date: string, text: string, quantity: string, unitPrice: string, vat: string, net: string }} PdfRow */
/**
 * @typedef {object} PdfModel
 * @property {string} title
 * @property {[string, string][]} info Infoblock rechts neben der Anschrift
 * @property {{ title: string, rows: PdfRow[], subtotal: string | null }[]} groups
 * @property {[string, string, boolean][]} totals Bezeichnung, Betrag, fett
 * @property {string[]} boxes umrahmte Hinweise (§ 35a)
 * @property {string[]} notes Fließtext unter den Summen, in dieser Reihenfolge
 * @property {[string, string][]} bank Bankverbindung, leer bei Storno oder ohne IBAN
 * @property {string | null} giroCode Inhalt des GiroCodes (QR zum Bezahlen), null = keiner
 * @property {boolean} isCancellation
 * @property {boolean} [isQuote] Angebot: ohne Datumsspalte und ohne Bankdaten in der Fußzeile
 * @property {string} [intro] statt des Satzes aus den Firmendaten
 */

const RETENTION_NOTE = 'Sie sind gesetzlich verpflichtet, diese Rechnung zwei Jahre lang aufzubewahren (§ 14b Abs. 1 Satz 5 UStG).'
const DIRECT_DEBIT_NOTE = 'Die Steuerermäßigung setzt die unbare Zahlung auf das angegebene Konto voraus.'

/**
 * Menge mit typografischem Minus.
 * @param {number} quantity
 */
function quantityText(quantity) {
  return formatHours(quantity).replace('-', '−')
}

/**
 * @param {Position} p
 */
function quantityCell(p) {
  if (p.helper) return `${p.helper.count} × ${quantityText(p.helper.hoursEach)} = ${quantityText(p.quantity)} Std.`
  return `${quantityText(p.quantity)} ${p.unit}`
}

/**
 * Positionen in Gruppen (Arbeit und Fahrt, Material und Entsorgung).
 * @param {readonly Position[]} positions
 * @param {import('./calc.js').Totals} totals
 * @param {boolean} regular
 * @returns {PdfModel['groups']}
 */
function buildGroups(positions, totals, regular) {
  let pos = 0
  /** @param {Position} p @returns {PdfRow} */
  const row = (p) => ({
    pos: String(++pos),
    date: formatDate(p.date),
    text: p.text,
    quantity: quantityCell(p),
    unitPrice: formatMoney(p.unitCents),
    vat: regular ? `${p.vatRate} %` : '',
    net: formatMoney(lineCents(p.quantity, p.unitCents)),
  })
  const labor = positions.filter((p) => p.labor)
  const other = positions.filter((p) => !p.labor)
  return labor.length > 0 && other.length > 0
    ? [
        { title: 'Arbeits- und Fahrtkosten', rows: labor.map(row), subtotal: formatMoney(totals.labor.net) },
        { title: 'Material und Entsorgung', rows: other.map(row), subtotal: formatMoney(totals.other.net) },
      ]
    : [{ title: '', rows: [...labor, ...other].map(row), subtotal: null }]
}

/**
 * @param {import('./calc.js').Totals} totals
 * @param {boolean} regular
 * @param {string} label Bezeichnung des Endbetrags
 * @returns {PdfModel['totals']}
 */
function buildTotals(totals, regular, label) {
  return regular
    ? [
        ['Summe netto', formatMoney(totals.net), false],
        ...totals.byRate.map((r) => /** @type {[string, string, boolean]} */ ([`zzgl. ${r.rate} % USt`, formatMoney(r.vat), false])),
        [label, formatMoney(totals.gross), true],
      ]
    : [[label, formatMoney(totals.gross), true]]
}

/**
 * Angebot oder Kostenvoranschlag. Bewusst ohne alles, was nach Rechnung
 * aussieht: keine Zahlungsaufforderung, keine Bankverbindung, kein GiroCode.
 * @param {import('./quote.js').Quote} quote verschickt
 * @returns {PdfModel}
 */
export function buildQuoteModel(quote) {
  const { company, customer, totals } = quote
  if (quote.status === 'draft' || !company || !customer || !totals || !quote.number || !quote.date) throw new Error('Ein PDF gibt es nur für fertige Angebote.')
  const regular = quote.taxMode === 'regular'
  const estimate = quote.kind === 'estimate'
  /** @type {[string, string][]} */
  const info = [['Nummer', quote.number], ['Datum', formatDate(quote.date)], ['Gültig bis', formatDate(quote.validUntil)]]
  if (customer.customerNumber.trim() !== '') info.push(['Kundennummer', customer.customerNumber])
  const notes = [
    estimate
      ? 'Dieser Kostenvoranschlag ist unverbindlich. Berechnet wird der tatsächliche Aufwand. Zeichnet sich ab, dass es wesentlich teurer wird, melde ich mich vorher bei Ihnen.'
      : 'Die genannten Leistungen führe ich zum angegebenen Festpreis aus. Zusätzliche Leistungen berechne ich nur nach Absprache.',
    `${estimate ? 'Die Preise gelten' : 'Dieses Angebot gilt'} bis zum ${formatDate(quote.validUntil)}.`,
  ]
  if (!regular && company.smallBusinessNote.trim() !== '') notes.push(company.smallBusinessNote)
  notes.push('Ich freue mich auf Ihren Auftrag.')
  const boxes = customer.kind === 'private' && company.show35a && totals.labor.net > 0
    ? [`Darin enthalten sind voraussichtlich ${formatMoney(totals.labor.gross)} Arbeits- und Fahrtkosten, die nach § 35a EStG steuerlich begünstigt sein können.`]
    : []
  return {
    title: `${KIND_NAMES[quote.kind]} Nr. ${quote.number}`,
    info,
    groups: buildGroups(quote.positions, totals, regular),
    totals: buildTotals(totals, regular, estimate ? 'Geschätzter Gesamtbetrag' : 'Gesamtbetrag'),
    boxes,
    notes,
    bank: [],
    giroCode: null,
    isCancellation: false,
    isQuote: true,
    intro: company.quoteIntro,
  }
}

/**
 * @param {Invoice} invoice erstellte Rechnung oder Stornorechnung
 * @param {Invoice} [original] bei Stornorechnungen: die stornierte Rechnung
 * @returns {PdfModel}
 */
export function buildPdfModel(invoice, original) {
  const { company, customer, totals } = invoice
  if (invoice.status !== 'issued' || !company || !customer || !totals || !invoice.number || !invoice.date) {
    throw new Error('Ein PDF gibt es nur für erstellte Rechnungen.')
  }
  const regular = invoice.taxMode === 'regular'
  const isCancellation = invoice.cancels !== null
  const isPrivate = customer.kind === 'private'

  const range = serviceRange(invoice.positions)
  /** @type {[string, string][]} */
  const info = [
    ['Rechnungsnummer', invoice.number],
    ['Rechnungsdatum', formatDate(invoice.date)],
    range.from === range.to
      ? ['Leistungsdatum', formatDate(range.from)]
      : ['Leistungszeitraum', `${formatDate(range.from)} – ${formatDate(range.to)}`],
  ]
  if (customer.customerNumber.trim() !== '') info.push(['Kundennummer', customer.customerNumber])

  const groups = buildGroups(invoice.positions, totals, regular)
  const totalLines = buildTotals(totals, regular, 'Gesamtbetrag')

  /** @type {string[]} */
  const boxes = []
  if (isPrivate && company.show35a && totals.labor.net !== 0) {
    const amounts = regular
      ? `${formatMoney(totals.labor.net)} netto zzgl. ${formatMoney(totals.labor.vat)} USt = ${formatMoney(totals.labor.gross)}`
      : formatMoney(totals.labor.net)
    boxes.push(`Enthaltene Arbeits- und Fahrtkosten im Sinne von § 35a EStG: ${amounts}. ${DIRECT_DEBIT_NOTE}`)
  }

  const hasBank = company.iban.trim() !== '' && !isCancellation
  /** @type {string[]} */
  const notes = []
  if (!regular && company.smallBusinessNote.trim() !== '') notes.push(company.smallBusinessNote)
  if (isCancellation) {
    notes.push(`Diese Stornorechnung hebt die Rechnung ${original?.number ?? ''} vollständig auf.`)
  } else {
    const days = invoice.paymentDays ?? 0
    notes.push(
      days > 0
        ? `Bitte überweisen Sie den Rechnungsbetrag bis zum ${formatDate(dueDate(invoice))} (${daysText(days)})${hasBank ? ' auf folgendes Konto' : ''}.`
        : `Der Rechnungsbetrag ist sofort ohne Abzug fällig${hasBank ? '. Bitte überweisen Sie auf folgendes Konto' : ''}.`,
    )
  }
  if (isPrivate && company.retentionNotice) notes.push(RETENTION_NOTE)
  if (company.closing.trim() !== '' && !isCancellation) notes.push(company.closing)

  /** @type {[string, string][]} */
  const bank = hasBank
    ? [
        ['Kontoinhaber', company.name],
        ['IBAN', formatIban(company.iban)],
        ...(company.bic.trim() === '' ? [] : /** @type {[string, string][]} */ ([['BIC', company.bic]])),
        ...(company.bank.trim() === '' ? [] : /** @type {[string, string][]} */ ([['Bank', company.bank]])),
        ['Verwendungszweck', `Rechnung ${invoice.number}`],
      ]
    : []

  // Ältere Firmen-Kopien kennen den Schalter nicht: dort gilt die Vorgabe (an).
  const giroCode = hasBank && company.giroCode !== false
    ? epcPayload({ name: company.name, iban: company.iban, bic: company.bic, cents: totals.gross, reference: `Rechnung ${invoice.number}` })
    : null

  const title = isCancellation
    ? `Stornorechnung Nr. ${invoice.number} zu Rechnung ${original?.number ?? ''} vom ${formatDate(original?.date ?? '')}`
    : `Rechnung Nr. ${invoice.number}`

  return { title, info, groups, totals: totalLines, boxes, notes, bank, giroCode, isCancellation }
}
