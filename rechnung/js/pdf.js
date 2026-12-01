/**
 * Zeichnet das Rechnungs-PDF (A4, angelehnt an DIN 5008) aus einem
 * `PdfModel` (siehe `pdf-model.js`): Briefkopf, Anschriftfeld für den
 * Fensterumschlag, Infoblock, Positionstabelle in Gruppen, Summen je
 * Steuersatz, Hinweise, Bankverbindung, Fußzeile auf jeder Seite.
 *
 * Schrift: Noto Sans (eingebettet), damit auch „Yılmaz“ oder „Łukasz“ richtig
 * erscheinen. jsPDF wird übergeben, nicht importiert.
 */

import { formatIban } from './format.js'

/** @typedef {import('./pdf-model.js').PdfModel} PdfModel */
/** @typedef {import('./model.js').Company} Company */
/** @typedef {import('./model.js').Customer} Customer */
/** @typedef {import('./pdf-fonts.js').PdfFonts} PdfFonts */

// Maße in Millimetern.
const LEFT = 25
const RIGHT = 190
const ADDRESS_WIDTH = 85
const INFO_LEFT = 118
const CONTENT_BOTTOM = 262
const FOOTER_RULE = 276
const FONT = 'NotoSans'

// Tabelle: linke Kanten (Text) bzw. rechte Kanten (Zahlen).
const COL_POS = LEFT
const COL_DATE = 32.5
const COL_TEXT = 51
const COL_TEXT_WIDTH = 55
const COL_QTY = 136
const COL_PRICE = 158
const COL_VAT = 170
const COL_NET = RIGHT

const LINE = 4.3
const INK = 30
const MUTED = 105
const RULE = 205
const ACCENT = /** @type {const} */ ([13, 148, 136])

/**
 * @param {PdfModel} model
 * @param {Company} company Kopie aus der Rechnung
 * @param {Customer} customer Kopie aus der Rechnung
 * @param {JsPdfConstructor} JsPdf
 * @param {PdfFonts} fonts
 * @returns {JsPdfDoc}
 */
export function renderInvoicePdf(model, company, customer, JsPdf, fonts) {
  const doc = new JsPdf({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true })
  doc.addFileToVFS('NotoSans-Regular.ttf', fonts.regular)
  doc.addFont('NotoSans-Regular.ttf', FONT, 'normal')
  doc.addFileToVFS('NotoSans-Bold.ttf', fonts.bold)
  doc.addFont('NotoSans-Bold.ttf', FONT, 'bold')
  doc.setProperties({ title: model.title, subject: `${model.title} an ${customer.name}`, author: company.name, creator: 'Rechnung (Privat-Projekte)' })
  doc.setLineHeightFactor(1.25)

  /**
   * @param {number} size pt
   * @param {'normal' | 'bold'} [style]
   * @param {number} [gray]
   */
  const font = (size, style = 'normal', gray = INK) => {
    doc.setFont(FONT, style)
    doc.setFontSize(size)
    doc.setTextColor(gray)
  }
  /** @param {string} text @param {number} maxWidth */
  const truncate = (text, maxWidth) => {
    if (doc.getTextWidth(text) <= maxWidth) return text
    let cut = text
    while (cut.length > 1 && doc.getTextWidth(`${cut}…`) > maxWidth) cut = cut.slice(0, -1)
    return `${cut.trimEnd()}…`
  }
  /**
   * Erst verkleinern, dann kürzen; setzt die Schrift für das folgende `text`.
   * @param {string} text @param {number} maxWidth @param {number} size @param {number} minSize
   * @param {'normal' | 'bold'} [style] @param {number} [gray]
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
  /** @param {string} text @param {number} maxWidth @param {number} maxLines */
  const wrap = (text, maxWidth, maxLines) => {
    const lines = doc.splitTextToSize(text, maxWidth)
    if (lines.length <= maxLines) return lines
    const kept = lines.slice(0, maxLines)
    kept[maxLines - 1] = truncate(`${kept[maxLines - 1] ?? ''} ${lines.slice(maxLines).join(' ')}`, maxWidth)
    return kept
  }

  let y = 0

  const drawLetterhead = () => {
    doc.setFillColor(...ACCENT)
    doc.rect(LEFT, 14, 14, 1.1, 'F')
    const contact = [company.street, `${company.zip} ${company.city}`.trim(), company.phone ? `Tel. ${company.phone}` : '', company.email].filter((l) => l.trim() !== '')
    let contactWidth = 0
    contact.forEach((line, index) => {
      const fitted = fitLine(line, 75, 8.5, 7, 'normal', MUTED)
      contactWidth = Math.max(contactWidth, doc.getTextWidth(fitted))
      doc.text(fitted, RIGHT, 16 + index * 3.9, { align: 'right' })
    })
    const nameWidth = RIGHT - LEFT - contactWidth - 8
    const single = fitLine(company.name, nameWidth, 15, 12, 'bold')
    if (single === company.name) doc.text(single, LEFT, 24)
    else {
      font(12, 'bold')
      doc.text(wrap(company.name, nameWidth, 2), LEFT, 21.5)
    }
  }

  const drawAddress = () => {
    const returnLine = [company.name, company.street, `${company.zip} ${company.city}`.trim()].filter((p) => p.trim() !== '').join(' · ')
    doc.text(fitLine(returnLine, ADDRESS_WIDTH, 7, 5.5, 'normal', MUTED), LEFT, 46)
    doc.setDrawColor(RULE)
    doc.setLineWidth(0.2)
    doc.line(LEFT, 47.2, LEFT + ADDRESS_WIDTH, 47.2)
    font(11)
    const lines = [customer.name, customer.contact ? `z. H. ${customer.contact}` : '', customer.street, `${customer.zip} ${customer.city}`.trim()]
      .filter((l) => l.trim() !== '')
      .flatMap((l) => wrap(l, ADDRESS_WIDTH, 2))
      .slice(0, 6)
    lines.forEach((line, index) => doc.text(line, LEFT, 53 + index * 5))
  }

  const drawInfo = () => {
    model.info.forEach(([label, value], index) => {
      const rowY = 52 + index * 6.2
      font(8, 'normal', MUTED)
      doc.text(label, INFO_LEFT, rowY)
      const width = RIGHT - INFO_LEFT - doc.getTextWidth(label) - 3
      doc.text(fitLine(value, width, 10, 8, 'bold'), RIGHT, rowY, { align: 'right' })
    })
  }

  const drawTableHeader = () => {
    font(8, 'bold', MUTED)
    doc.text('Pos.', COL_POS, y)
    doc.text('Datum', COL_DATE, y)
    doc.text('Beschreibung', COL_TEXT, y)
    doc.text('Menge', COL_QTY, y, { align: 'right' })
    doc.text('Einzelpreis', COL_PRICE, y, { align: 'right' })
    doc.text('USt', COL_VAT, y, { align: 'right' })
    doc.text('Netto', COL_NET, y, { align: 'right' })
    doc.setDrawColor(MUTED)
    doc.setLineWidth(0.3)
    doc.line(LEFT, y + 1.8, RIGHT, y + 1.8)
    y += 6.5
  }

  const newPage = () => {
    doc.addPage()
    doc.text(fitLine(`${company.name} · ${model.title} · ${customer.name}`, RIGHT - LEFT, 9, 7, 'normal', MUTED), LEFT, 16)
    doc.setDrawColor(RULE)
    doc.setLineWidth(0.2)
    doc.line(LEFT, 19, RIGHT, 19)
    y = 28
  }
  /** @param {number} height @param {boolean} [table] */
  const ensure = (height, table = false) => {
    if (y + height <= CONTENT_BOTTOM) return
    newPage()
    if (table) drawTableHeader()
  }

  // Erste Seite ---------------------------------------------------------------
  drawLetterhead()
  drawAddress()
  drawInfo()
  font(14, 'bold', model.isCancellation ? 60 : INK)
  const titleLines = wrap(model.title, RIGHT - LEFT, 2)
  doc.text(titleLines, LEFT, 94)
  y = 94 + titleLines.length * 6 + 2
  if (company.intro.trim() !== '' && !model.isCancellation) {
    font(10)
    const intro = doc.splitTextToSize(company.intro, RIGHT - LEFT)
    doc.text(intro, LEFT, y)
    y += intro.length * LINE + 3
  }

  // Tabelle -------------------------------------------------------------------
  drawTableHeader()
  for (const group of model.groups) {
    if (group.title !== '') {
      ensure(12, true)
      font(9, 'bold')
      doc.text(group.title, LEFT, y)
      y += 5
    }
    for (const row of group.rows) {
      font(9)
      let lines = doc.splitTextToSize(row.text, COL_TEXT_WIDTH)
      let first = true
      while (lines.length > 0) {
        let room = Math.floor((CONTENT_BOTTOM - y) / LINE)
        if (room < Math.min(2, lines.length)) {
          newPage()
          drawTableHeader()
          room = Math.floor((CONTENT_BOTTOM - y) / LINE)
        }
        const chunk = lines.slice(0, room)
        lines = lines.slice(room)
        font(9)
        doc.text(chunk, COL_TEXT, y)
        if (first) {
          font(9, 'normal', MUTED)
          doc.text(row.pos, COL_POS, y)
          doc.text(row.date, COL_DATE, y)
          font(9)
          doc.text(fitLine(row.quantity, COL_QTY - COL_TEXT - COL_TEXT_WIDTH - 2, 9, 7), COL_QTY, y, { align: 'right' })
          font(9)
          doc.text(row.unitPrice, COL_PRICE, y, { align: 'right' })
          doc.text(row.vat, COL_VAT, y, { align: 'right' })
          doc.text(row.net, COL_NET, y, { align: 'right' })
          first = false
        }
        y += (chunk.length - 1) * LINE + 2.2
        doc.setDrawColor(RULE)
        doc.setLineWidth(0.2)
        doc.line(LEFT, y, RIGHT, y)
        y += 4.4
      }
    }
    if (group.subtotal !== null) {
      ensure(8, true)
      font(8.5, 'normal', MUTED)
      doc.text('Zwischensumme', COL_TEXT, y)
      doc.text(group.subtotal, COL_NET, y, { align: 'right' })
      y += 6.5
    }
  }

  // Summen --------------------------------------------------------------------
  ensure(model.totals.length * 5.5 + 6)
  y += 1
  doc.setDrawColor(INK)
  doc.setLineWidth(0.4)
  doc.line(110, y - 3.4, RIGHT, y - 3.4)
  model.totals.forEach(([label, value, bold]) => {
    font(bold ? 11 : 9.5, bold ? 'bold' : 'normal')
    doc.text(label, 110, y + (bold ? 1 : 0))
    doc.text(value, RIGHT, y + (bold ? 1 : 0), { align: 'right' })
    y += bold ? 8 : 5
  })

  // Hinweise im Kasten (§ 35a) ------------------------------------------------
  for (const box of model.boxes) {
    font(9)
    const lines = doc.splitTextToSize(box, RIGHT - LEFT - 6)
    const height = lines.length * LINE + 4
    ensure(height + 3)
    doc.setDrawColor(RULE)
    doc.setLineWidth(0.3)
    doc.rect(LEFT, y - 3.5, RIGHT - LEFT, height, 'S')
    doc.text(lines, LEFT + 3, y + 0.5)
    y += height + 3
  }

  // Fließtext und Bankverbindung ------------------------------------------------
  model.notes.forEach((note) => {
    font(9.5, 'normal', note.startsWith('Sie sind gesetzlich') ? MUTED : INK)
    const lines = doc.splitTextToSize(note, RIGHT - LEFT)
    ensure(lines.length * LINE + 2)
    doc.text(lines, LEFT, y)
    y += lines.length * LINE + 2.5
    // Die Bankzeilen gehören direkt unter die Zahlungsaufforderung.
    if (note.startsWith('Bitte überweisen') || note.startsWith('Der Rechnungsbetrag')) {
      for (const [label, value] of model.bank) {
        ensure(5)
        font(8.5, 'normal', MUTED)
        doc.text(label, LEFT, y)
        doc.text(fitLine(value, RIGHT - LEFT - 34, 9.5, 8, label === 'IBAN' ? 'bold' : 'normal'), LEFT + 34, y)
        y += 4.8
      }
      y += 2
    }
  })

  // Fußzeile und Seitenzahl auf jeder Seite --------------------------------------
  const pages = doc.getNumberOfPages()
  for (let page = 1; page <= pages; page += 1) {
    doc.setPage(page)
    doc.setDrawColor(RULE)
    doc.setLineWidth(0.2)
    doc.line(LEFT, FOOTER_RULE, RIGHT, FOOTER_RULE)
    const columns = [
      [company.name, company.street, `${company.zip} ${company.city}`.trim()],
      [company.phone ? `Tel. ${company.phone}` : '', company.email],
      [company.taxNumber ? `Steuernr. ${company.taxNumber}` : '', company.iban ? `IBAN ${formatIban(company.iban)}` : '', company.bic ? `BIC ${company.bic}` : ''],
    ]
    /** @type {[number, number][]} */
    const slots = [[LEFT, 51], [78, 48], [128, 62]]
    columns.forEach((lines, column) => {
      const [x, width] = slots[column] ?? [LEFT, 50]
      lines.filter((l) => l.trim() !== '').forEach((line, row) => doc.text(fitLine(line, width, 7.5, 6, 'normal', MUTED), x, FOOTER_RULE + 4 + row * 3.4))
    })
    if (pages > 1) {
      font(8, 'normal', MUTED)
      doc.text(`Seite ${page} von ${pages}`, RIGHT, FOOTER_RULE - 2.2, { align: 'right' })
    }
  }
  return doc
}
