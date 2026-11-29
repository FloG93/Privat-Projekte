/**
 * Rechnungs-PDF (A4, angelehnt an DIN 5008): Briefkopf, Anschriftfeld im
 * Fensterbriefumschlag, Infoblock, Positionstabelle, Summe, Hinweis nach § 19
 * UStG, Zahlungsangabe, Fußzeile mit Kontakt und Steuernummer auf jeder Seite.
 *
 * Die Funktion bekommt die fertige `Invoice` samt Kopie von Absender und Kunde
 * und kennt sonst nichts: Dieselbe Rechnung ergibt immer dasselbe PDF, auch
 * Monate später nach geänderten Stammdaten. jsPDF wird übergeben, nicht
 * importiert – so lässt sich die Datei ohne Browser laden.
 */

import { lineCents, totalCents } from './calc.js'
import { addDays, formatDate, formatHours, formatMoney } from './format.js'

/** @typedef {import('./model.js').Invoice} Invoice */

// Maße in Millimetern.
const LEFT = 25
const RIGHT = 190
const CONTENT_BOTTOM = 262
const FOOTER_RULE = 276

// Spalten der Tabelle (rechte Kanten bei Zahlen).
const COL_POS = LEFT
const COL_TEXT = 33
const COL_TEXT_WIDTH = 84
const COL_HOURS = 139
const COL_RATE = 164
const COL_AMOUNT = RIGHT

// 10 pt × Zeilenfaktor 1,3 ≈ 4,6 mm (jsPDF-Standard wäre 1,15 – zu eng für Fließtext).
const LINE_HEIGHT = 4.6
const ROW_PAD = 2.2

const INK = 30
const MUTED = 110
const RULE = 205
const ACCENT = /** @type {const} */ ([13, 148, 136])

/**
 * @param {string[]} parts
 * @returns {string} Teile ohne leere, mit „, “ verbunden
 */
function joinFilled(parts) {
  return parts.map((part) => part.trim()).filter((part) => part !== '').join(', ')
}

/**
 * Erzeugt den Dateinamen: `Rechnung_2026-001_Beispiel-GmbH.pdf`.
 * @param {Pick<Invoice, 'number' | 'customer'>} invoice
 * @returns {string}
 */
export function invoiceFileName(invoice) {
  const customer = invoice.customer.name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ß/g, 'ss')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  const number = invoice.number.replace(/[^A-Za-z0-9._-]+/g, '-')
  return customer === '' ? `Rechnung_${number}.pdf` : `Rechnung_${number}_${customer}.pdf`
}

/**
 * Fälligkeitsdatum der Rechnung.
 * @param {Pick<Invoice, 'date' | 'paymentDays'>} invoice
 * @returns {string} JJJJ-MM-TT
 */
export function dueDate(invoice) {
  return addDays(invoice.date, invoice.paymentDays)
}

/**
 * @param {Pick<Invoice, 'serviceFrom' | 'serviceTo'>} invoice
 * @returns {{ label: string, value: string }}
 */
function servicePeriod(invoice) {
  if (invoice.serviceTo === '' || invoice.serviceTo === invoice.serviceFrom) {
    return { label: 'Leistungsdatum', value: formatDate(invoice.serviceFrom) }
  }
  return {
    label: 'Leistungszeitraum',
    value: `${formatDate(invoice.serviceFrom)} – ${formatDate(invoice.serviceTo)}`,
  }
}

/**
 * Baut das PDF.
 * @param {Invoice} invoice
 * @param {JsPdfConstructor} JsPdf der Konstruktor aus `window.jspdf.jsPDF`
 * @returns {JsPdfDoc}
 */
export function createInvoicePdf(invoice, JsPdf) {
  const doc = new JsPdf({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true })
  const { sender, customer } = invoice
  doc.setProperties({
    title: `Rechnung ${invoice.number}`,
    subject: `Rechnung an ${customer.name}`,
    author: sender.name,
    creator: 'Rechnung (Privat-Projekte)',
  })

  doc.setLineHeightFactor(1.3)
  let y = 0

  /**
   * @param {number} size pt
   * @param {'normal' | 'bold'} [style]
   * @param {number} [gray]
   */
  const font = (size, style = 'normal', gray = INK) => {
    doc.setFont('helvetica', style)
    doc.setFontSize(size)
    doc.setTextColor(gray)
  }

  /** Briefkopf der ersten Seite: Name links, Kontakt rechts. */
  const drawLetterhead = () => {
    doc.setFillColor(...ACCENT)
    doc.rect(LEFT, 14, 14, 1.1, 'F')
    font(15, 'bold')
    doc.text(sender.name, LEFT, 24)
    font(8.5, 'normal', MUTED)
    const lines = [
      sender.street,
      joinFilled([`${sender.zip} ${sender.city}`]),
      sender.phone === '' ? '' : `Tel. ${sender.phone}`,
      sender.email,
    ].filter((line) => line.trim() !== '')
    lines.forEach((line, index) => doc.text(line, RIGHT, 16 + index * 3.9, { align: 'right' }))
  }

  /** Kopf der Folgeseiten. */
  const drawContinuationHeader = () => {
    font(9, 'normal', MUTED)
    doc.text(`${sender.name} · Rechnung ${invoice.number} an ${customer.name}`, LEFT, 16)
    doc.setDrawColor(RULE)
    doc.setLineWidth(0.2)
    doc.line(LEFT, 19, RIGHT, 19)
  }

  /** Anschriftfeld mit Absenderzeile (Fensterumschlag) und Empfänger. */
  const drawAddress = () => {
    font(7, 'normal', MUTED)
    const returnLine = joinFilled([sender.name, sender.street, `${sender.zip} ${sender.city}`]).replace(/, /g, ' · ')
    doc.text(returnLine, LEFT, 46)
    doc.setDrawColor(RULE)
    doc.setLineWidth(0.2)
    doc.line(LEFT, 47.2, LEFT + 80, 47.2)
    font(11)
    const lines = [
      customer.name,
      customer.contact === '' ? '' : `z. H. ${customer.contact}`,
      customer.street,
      `${customer.zip} ${customer.city}`.trim(),
    ].filter((line) => line.trim() !== '')
    lines.forEach((line, index) => doc.text(line, LEFT, 53 + index * 5))
  }

  /** Rechnungsnummer, Datum, Leistungszeitraum, Kundennummer. */
  const drawInfoBlock = () => {
    const period = servicePeriod(invoice)
    /** @type {[string, string][]} */
    const rows = [
      ['Rechnungsnummer', invoice.number],
      ['Rechnungsdatum', formatDate(invoice.date)],
      [period.label, period.value],
    ]
    if (customer.customerNumber.trim() !== '') rows.push(['Kundennummer', customer.customerNumber])
    rows.forEach(([label, value], index) => {
      const rowY = 52 + index * 6.2
      font(8, 'normal', MUTED)
      doc.text(label, 118, rowY)
      font(10, 'bold')
      doc.text(value, RIGHT, rowY, { align: 'right' })
    })
  }

  const drawTableHeader = () => {
    font(8.5, 'bold', MUTED)
    doc.text('Pos.', COL_POS, y)
    doc.text('Beschreibung', COL_TEXT, y)
    doc.text('Stunden', COL_HOURS, y, { align: 'right' })
    doc.text('Stundensatz', COL_RATE, y, { align: 'right' })
    doc.text('Betrag', COL_AMOUNT, y, { align: 'right' })
    doc.setDrawColor(MUTED)
    doc.setLineWidth(0.3)
    doc.line(LEFT, y + 2, RIGHT, y + 2)
    y += 2 + ROW_PAD + 2.6
  }

  const newPage = () => {
    doc.addPage()
    drawContinuationHeader()
    y = 30
  }

  /**
   * Sorgt dafür, dass noch `height` mm auf die Seite passen – sonst neue Seite.
   * @param {number} height
   */
  const ensure = (height) => {
    if (y + height > CONTENT_BOTTOM) newPage()
  }

  // Erste Seite -------------------------------------------------------------
  drawLetterhead()
  drawAddress()
  drawInfoBlock()

  font(14, 'bold')
  doc.text(`Rechnung Nr. ${invoice.number}`, LEFT, 94)
  font(10)
  y = 102
  if (sender.intro.trim() !== '') {
    const introLines = doc.splitTextToSize(sender.intro, RIGHT - LEFT)
    doc.text(introLines, LEFT, y)
    y += introLines.length * LINE_HEIGHT + 4
  }

  // Tabelle -----------------------------------------------------------------
  drawTableHeader()
  invoice.items.forEach((item, index) => {
    font(10)
    let lines = doc.splitTextToSize(item.text, COL_TEXT_WIDTH)
    let first = true
    while (lines.length > 0) {
      // Auf eine Seite passt mindestens eine Zeile; eine einzelne Zeile am
      // Seitenende würde allein stehen, deshalb lieber umbrechen.
      let room = Math.floor((CONTENT_BOTTOM - y - ROW_PAD) / LINE_HEIGHT)
      if (room < Math.min(2, lines.length)) {
        newPage()
        drawTableHeader()
        room = Math.floor((CONTENT_BOTTOM - y - ROW_PAD) / LINE_HEIGHT)
      }
      const chunk = lines.slice(0, room)
      lines = lines.slice(room)
      const baseline = y + 0.6
      font(10)
      doc.text(chunk, COL_TEXT, baseline)
      if (first) {
        font(10, 'normal', MUTED)
        doc.text(String(index + 1), COL_POS, baseline)
        font(10)
        doc.text(formatHours(item.hours), COL_HOURS, baseline, { align: 'right' })
        doc.text(formatMoney(item.rateCents), COL_RATE, baseline, { align: 'right' })
        doc.text(formatMoney(lineCents(item.hours, item.rateCents)), COL_AMOUNT, baseline, { align: 'right' })
        first = false
      }
      y = baseline + (chunk.length - 1) * LINE_HEIGHT + ROW_PAD + 1.6
      doc.setDrawColor(RULE)
      doc.setLineWidth(0.2)
      doc.line(LEFT, y, RIGHT, y)
      y += ROW_PAD + 2.4
    }
  })

  // Summe -------------------------------------------------------------------
  ensure(28)
  y += 1
  doc.setDrawColor(INK)
  doc.setLineWidth(0.4)
  doc.line(110, y - 3.6, RIGHT, y - 3.6)
  font(11, 'bold')
  doc.text('Gesamtbetrag', 110, y + 1.2)
  font(12, 'bold')
  // Aus den Positionen gerechnet, damit Summe und Tabelle nie auseinanderlaufen.
  doc.text(formatMoney(totalCents(invoice.items)), RIGHT, y + 1.2, { align: 'right' })
  y += 9
  if (sender.taxNote.trim() !== '') {
    font(9, 'normal', MUTED)
    const noteLines = doc.splitTextToSize(sender.taxNote, RIGHT - LEFT)
    doc.text(noteLines, LEFT, y)
    y += noteLines.length * 4 + 3
  }

  // Zahlung -----------------------------------------------------------------
  const hasBank = sender.iban.trim() !== ''
  /** @type {string} */
  const dueText =
    invoice.paymentDays > 0
      ? `Bitte überweisen Sie den Rechnungsbetrag bis zum ${formatDate(dueDate(invoice))} (${invoice.paymentDays} Tage)${hasBank ? ' auf folgendes Konto' : ''}.`
      : `Der Rechnungsbetrag ist sofort ohne Abzug fällig${hasBank ? '. Bitte überweisen Sie auf folgendes Konto' : ''}.`
  const dueLines = doc.splitTextToSize(dueText, RIGHT - LEFT)
  /** @type {[string, string][]} */
  const bankRows = hasBank
    ? [
        ['Kontoinhaber', sender.name],
        ['IBAN', sender.iban],
        ...(sender.bic.trim() === '' ? [] : /** @type {[string, string][]} */ ([['BIC', sender.bic]])),
        ...(sender.bank.trim() === '' ? [] : /** @type {[string, string][]} */ ([['Bank', sender.bank]])),
        ['Verwendungszweck', `Rechnung ${invoice.number}`],
      ]
    : []
  ensure(dueLines.length * LINE_HEIGHT + bankRows.length * 5 + 22)
  y += 4
  font(10)
  doc.text(dueLines, LEFT, y)
  y += dueLines.length * LINE_HEIGHT + 2
  bankRows.forEach(([label, value]) => {
    font(9, 'normal', MUTED)
    doc.text(label, LEFT, y)
    font(10, label === 'IBAN' ? 'bold' : 'normal')
    doc.text(value, LEFT + 36, y)
    y += 5
  })
  if (sender.closing.trim() !== '') {
    y += 5
    font(10)
    const closingLines = doc.splitTextToSize(sender.closing, RIGHT - LEFT)
    doc.text(closingLines, LEFT, y)
  }

  // Fußzeile und Seitenzahl auf jeder Seite ----------------------------------
  const pages = doc.getNumberOfPages()
  for (let page = 1; page <= pages; page += 1) {
    doc.setPage(page)
    doc.setDrawColor(RULE)
    doc.setLineWidth(0.2)
    doc.line(LEFT, FOOTER_RULE, RIGHT, FOOTER_RULE)
    font(8, 'normal', MUTED)
    const columns = [
      [sender.name, sender.street, `${sender.zip} ${sender.city}`.trim()],
      [sender.phone === '' ? '' : `Tel. ${sender.phone}`, sender.email],
      [
        sender.taxNumber === '' ? '' : `Steuernr. ${sender.taxNumber}`,
        sender.iban === '' ? '' : `IBAN ${sender.iban}`,
        sender.bic === '' ? '' : `BIC ${sender.bic}`,
      ],
    ]
    const xs = [LEFT, 78, 128]
    columns.forEach((lines, column) => {
      lines
        .filter((line) => line.trim() !== '')
        .forEach((line, row) => doc.text(line, xs[column] ?? LEFT, FOOTER_RULE + 4.2 + row * 3.6))
    })
    if (pages > 1) doc.text(`Seite ${page} von ${pages}`, RIGHT, FOOTER_RULE - 2.2, { align: 'right' })
  }

  return doc
}
