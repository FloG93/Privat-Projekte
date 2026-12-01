/**
 * ALTBESTAND: PDF-Layout der ersten Fassung. Erzeugt beim Übernehmen die
 * Archiv-PDFs alter Rechnungen, damit sie aussehen wie damals verschickt.
 *
 * Rechnungs-PDF (A4, angelehnt an DIN 5008): Briefkopf, Anschriftfeld im
 * Fensterbriefumschlag, Infoblock, Positionstabelle, Summe, Hinweis nach § 19
 * UStG, Zahlungsangabe, Fußzeile mit Kontakt und Steuernummer auf jeder Seite.
 *
 * Die Funktion bekommt die fertige `Invoice` samt Kopie von Absender und Kunde
 * und kennt sonst nichts: Dieselbe Rechnung ergibt immer dasselbe PDF, auch
 * Monate später nach geänderten Stammdaten. jsPDF wird übergeben, nicht
 * importiert – so lässt sich die Datei ohne Browser laden.
 */

import { lineCents, totalCents } from './calc-legacy.js'
import { addDays, daysText, formatDate, formatHours, formatIban, formatMoney } from './format.js'

/** @typedef {import('./model-legacy.js').Invoice} Invoice */

// Maße in Millimetern.
const LEFT = 25
// Anschriftfeld bis 110 mm, Infoblock ab 118 mm (Fensterumschlag DIN 5008).
const ADDRESS_WIDTH = 85
const INFO_LEFT = 118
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

  /**
   * Kürzt Text mit „…“, bis er in der aktuellen Schrift `maxWidth` mm breit ist.
   * @param {string} text
   * @param {number} maxWidth
   */
  const truncate = (text, maxWidth) => {
    if (doc.getTextWidth(text) <= maxWidth) return text
    let cut = text
    while (cut.length > 1 && doc.getTextWidth(`${cut}…`) > maxWidth) cut = cut.slice(0, -1)
    return `${cut.trimEnd()}…`
  }

  /**
   * Passt eine Zeile in `maxWidth` mm: erst die Schrift verkleinern (bis
   * `minSize`), dann kürzen. Lange Namen und Adressen laufen so nie in
   * Nachbarspalten oder über den Rand. Setzt die Schrift für den Aufruf von
   * `doc.text` danach.
   * @param {string} text
   * @param {number} maxWidth
   * @param {number} size pt
   * @param {number} minSize pt
   * @param {'normal' | 'bold'} [style]
   * @param {number} [gray]
   * @returns {string}
   */
  const fitLine = (text, maxWidth, size, minSize, style = 'normal', gray = INK) => {
    let current = size
    font(current, style, gray)
    while (doc.getTextWidth(text) > maxWidth && current > minSize) {
      current = Math.max(minSize, current - 0.5)
      font(current, style, gray)
    }
    return truncate(text, maxWidth)
  }

  /**
   * Bricht Text auf höchstens `maxLines` Zeilen um (in der aktuellen Schrift);
   * was nicht passt, wird in der letzten Zeile mit „…“ gekürzt.
   * @param {string} text
   * @param {number} maxWidth
   * @param {number} maxLines
   * @returns {string[]}
   */
  const wrap = (text, maxWidth, maxLines) => {
    const lines = doc.splitTextToSize(text, maxWidth)
    if (lines.length <= maxLines) return lines
    const kept = lines.slice(0, maxLines)
    kept[maxLines - 1] = truncate(`${kept[maxLines - 1] ?? ''} ${lines.slice(maxLines).join(' ')}`, maxWidth)
    return kept
  }

  /** Briefkopf der ersten Seite: Name links, Kontakt rechts. */
  const drawLetterhead = () => {
    doc.setFillColor(...ACCENT)
    doc.rect(LEFT, 14, 14, 1.1, 'F')
    const contact = [
      sender.street,
      `${sender.zip} ${sender.city}`.trim(),
      sender.phone === '' ? '' : `Tel. ${sender.phone}`,
      sender.email,
    ].filter((line) => line.trim() !== '')
    let contactWidth = 0
    contact.forEach((line, index) => {
      const fitted = fitLine(line, 75, 8.5, 7, 'normal', MUTED)
      contactWidth = Math.max(contactWidth, doc.getTextWidth(fitted))
      doc.text(fitted, RIGHT, 16 + index * 3.9, { align: 'right' })
    })
    // Der Name bekommt den Platz links vom Kontaktblock: eine Zeile in 15 bis
    // 12 pt, sonst zwei Zeilen in 12 pt.
    const nameWidth = RIGHT - LEFT - contactWidth - 8
    const single = fitLine(sender.name, nameWidth, 15, 12, 'bold')
    if (single === sender.name) {
      doc.text(single, LEFT, 24)
    } else {
      font(12, 'bold')
      doc.text(wrap(sender.name, nameWidth, 2), LEFT, 21.5)
    }
  }

  /** Kopf der Folgeseiten. */
  const drawContinuationHeader = () => {
    doc.text(fitLine(`${sender.name} · Rechnung ${invoice.number} an ${customer.name}`, RIGHT - LEFT, 9, 7, 'normal', MUTED), LEFT, 16)
    doc.setDrawColor(RULE)
    doc.setLineWidth(0.2)
    doc.line(LEFT, 19, RIGHT, 19)
  }

  /** Anschriftfeld mit Absenderzeile (Fensterumschlag) und Empfänger. */
  const drawAddress = () => {
    const returnLine = joinFilled([sender.name, sender.street, `${sender.zip} ${sender.city}`]).replace(/, /g, ' · ')
    doc.text(fitLine(returnLine, ADDRESS_WIDTH, 7, 5.5, 'normal', MUTED), LEFT, 46)
    doc.setDrawColor(RULE)
    doc.setLineWidth(0.2)
    doc.line(LEFT, 47.2, LEFT + ADDRESS_WIDTH, 47.2)
    font(11)
    // Jede Angabe höchstens zwei Zeilen, zusammen höchstens sechs: Das passt
    // ins Fenster und läuft nie in den Infoblock rechts daneben.
    const lines = [
      customer.name,
      customer.contact === '' ? '' : `z. H. ${customer.contact}`,
      customer.street,
      `${customer.zip} ${customer.city}`.trim(),
    ]
      .filter((line) => line.trim() !== '')
      .flatMap((line) => wrap(line, ADDRESS_WIDTH, 2))
      .slice(0, 6)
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
      doc.text(label, INFO_LEFT, rowY)
      const valueWidth = RIGHT - INFO_LEFT - doc.getTextWidth(label) - 3
      doc.text(fitLine(value, valueWidth, 10, 8, 'bold'), RIGHT, rowY, { align: 'right' })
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
      ? `Bitte überweisen Sie den Rechnungsbetrag bis zum ${formatDate(dueDate(invoice))} (${daysText(invoice.paymentDays)})${hasBank ? ' auf folgendes Konto' : ''}.`
      : `Der Rechnungsbetrag ist sofort ohne Abzug fällig${hasBank ? '. Bitte überweisen Sie auf folgendes Konto' : ''}.`
  const dueLines = doc.splitTextToSize(dueText, RIGHT - LEFT)
  /** @type {[string, string][]} */
  const bankRows = hasBank
    ? [
        ['Kontoinhaber', sender.name],
        ['IBAN', formatIban(sender.iban)],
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
    doc.text(fitLine(value, RIGHT - LEFT - 36, 10, 8, label === 'IBAN' ? 'bold' : 'normal'), LEFT + 36, y)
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
    const columns = [
      [sender.name, sender.street, `${sender.zip} ${sender.city}`.trim()],
      [sender.phone === '' ? '' : `Tel. ${sender.phone}`, sender.email],
      [
        sender.taxNumber === '' ? '' : `Steuernr. ${sender.taxNumber}`,
        sender.iban === '' ? '' : `IBAN ${formatIban(sender.iban)}`,
        sender.bic === '' ? '' : `BIC ${sender.bic}`,
      ],
    ]
    // Linke Kante und Breite jeder Spalte; zu lange Zeilen werden kleiner oder gekürzt.
    /** @type {[number, number][]} */
    const slots = [[LEFT, 51], [78, 48], [128, 62]]
    columns.forEach((lines, column) => {
      const [x, width] = slots[column] ?? [LEFT, 50]
      lines
        .filter((line) => line.trim() !== '')
        .forEach((line, row) => doc.text(fitLine(line, width, 8, 6.5, 'normal', MUTED), x, FOOTER_RULE + 4.2 + row * 3.6))
    })
    if (pages > 1) {
      font(8, 'normal', MUTED)
      doc.text(`Seite ${page} von ${pages}`, RIGHT, FOOTER_RULE - 2.2, { align: 'right' })
    }
  }

  return doc
}
