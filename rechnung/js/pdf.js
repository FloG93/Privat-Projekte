/**
 * Rechnungs-PDF im neuen Look (V2): gleiche Pflichtangaben, gleicher
 * `PdfModel` (`rechnung/js/pdf-model.js`) und gleiche DIN-5008-Maße wie das PDF
 * der laufenden App, aber mit Smaragd als Hausfarbe: Kopfband, getönte
 * Tabellenkopfzeile, Gesamtbetrag als Farbfläche, § 35a-Kasten mit Farbbalken.
 *
 * Schrift: Noto Sans (eingebettet, OFL), damit „ı“ und „€“ sicher stimmen.
 * Hanken Grotesk liegt nur als variable WOFF2 vor; jsPDF braucht statische TTF.
 * jsPDF wird übergeben, nicht importiert.
 */

import { formatIban } from './format.js'
import { qrMatrix } from './girocode.js'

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
// GiroCode: Kantenlänge mit Ruhezone (mm) und Ruhezone in Modulen.
const QR_SIZE = 26
const QR_QUIET = 2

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
const ACCENT = /** @type {const} */ ([14, 122, 82]) // Smaragd #0E7A52
const ACCENT_SOFT = /** @type {const} */ ([220, 241, 231]) // #DCF1E7
const ACCENT_INK = /** @type {const} */ ([10, 74, 51]) // #0A4A33
const GRAY_FILL = /** @type {const} */ ([238, 238, 234])
const STORNO_INK = /** @type {const} */ ([90, 96, 107])
const HEAD_INK = /** @type {const} */ ([30, 30, 30])

/**
 * @param {PdfModel} model
 * @param {Company} company Kopie aus der Rechnung
 * @param {Customer} customer Kopie aus der Rechnung
 * @param {JsPdfConstructor} JsPdf
 * @param {PdfFonts} fonts
 * @param {any} [qrcodeLib] QR-Bibliothek (vendor/qrcode, global `qrcode`); fehlt sie, entfällt nur der GiroCode
 * @param {{ testMark?: boolean }} [opts] `testMark`: Testmodus – Wasserzeichen auf jeder Seite, kein GiroCode
 * @returns {JsPdfDoc}
 */
export function renderInvoicePdf(model, company, customer, JsPdf, fonts, qrcodeLib = /** @type {any} */ (globalThis).qrcode, opts = {}) {
  // Testrechnungen dürfen nicht bezahlbar aussehen: kein GiroCode.
  if (opts.testMark) model = { ...model, giroCode: null }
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

  /** @typedef {readonly [number, number, number]} Rgb */
  const setFill = (/** @type {Rgb} */ c) => doc.setFillColor(c[0], c[1], c[2])
  const setInk = (/** @type {Rgb} */ c) => doc.setTextColor(c[0], c[1], c[2])
  const setLine = (/** @type {Rgb} */ c) => doc.setDrawColor(c[0], c[1], c[2])

  // Angebote haben keine Datumsspalte; der Text bekommt deren Platz.
  const textLeft = model.isQuote ? COL_DATE : COL_TEXT
  const textWidth = COL_TEXT + COL_TEXT_WIDTH - textLeft

  let y = 0

  const drawLetterhead = () => {
    setFill((model.isCancellation ? GRAY_FILL : ACCENT))
    doc.rect(0, 0, 210, 5, 'F')
    setFill((model.isCancellation ? STORNO_INK : ACCENT))
    doc.rect(LEFT, 20.6, 3.2, 3.2, 'F')
    const contact = [company.street, `${company.zip} ${company.city}`.trim(), company.phone ? `Tel. ${company.phone}` : '', company.email].filter((l) => l.trim() !== '')
    let contactWidth = 0
    contact.forEach((line, index) => {
      const fitted = fitLine(line, 75, 8.5, 7, 'normal', MUTED)
      contactWidth = Math.max(contactWidth, doc.getTextWidth(fitted))
      doc.text(fitted, RIGHT, 16 + index * 3.9, { align: 'right' })
    })
    // Name rechts neben dem Quadrat; passt er nicht in eine Zeile, auf zwei
    // (bei sehr langen Namen drei) Zeilen umbrechen – nie über das Quadrat.
    const nameWidth = RIGHT - LEFT - 6 - contactWidth - 8
    const single = fitLine(company.name, nameWidth, 15, 12, 'bold')
    if (single === company.name) doc.text(single, LEFT + 6, 24)
    else {
      font(12, 'bold')
      let lines = doc.splitTextToSize(company.name, nameWidth)
      if (lines.length > 2) {
        font(10.5, 'bold')
        lines = wrap(company.name, nameWidth, 3)
      }
      doc.text(lines, LEFT + 6, 23.6)
    }
  }

  const drawAddress = () => {
    const returnLine = [company.name, company.street, `${company.zip} ${company.city}`.trim()].filter((p) => p.trim() !== '').join(' · ')
    doc.text(fitLine(returnLine, ADDRESS_WIDTH, 7, 5.5, 'normal', MUTED), LEFT, 46)
    doc.setDrawColor(RULE)
    doc.setLineWidth(0.2)
    doc.line(LEFT, 47.2, LEFT + ADDRESS_WIDTH, 47.2)
    // Name und Anschrift des Empfängers gehören vollständig auf die Rechnung
    // (§ 14 Abs. 4 UStG): umbrechen statt kürzen, bei vielen Zeilen kleiner.
    /** @type {[string, number][]} Text, höchstens so viele Zeilen */
    const parts = /** @type {[string, number][]} */ ([
      [customer.name, 4],
      [customer.contact ? `z. H. ${customer.contact}` : '', 2],
      [customer.street, 2],
      [`${customer.zip} ${customer.city}`.trim(), 2],
    ]).filter(([l]) => l.trim() !== '')
    const layout = (/** @type {number} */ size) => {
      font(size)
      return parts.flatMap(([l, max]) => wrap(l, ADDRESS_WIDTH, max))
    }
    let lines = layout(11)
    let step = 5
    if (lines.length > 6) {
      lines = layout(9.5)
      step = 4.2
    }
    lines.forEach((line, index) => doc.text(line, LEFT, 53 + index * step))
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
    setFill((model.isCancellation ? GRAY_FILL : ACCENT_SOFT))
    doc.rect(LEFT - 2, y - 4.2, RIGHT - LEFT + 4, 6.6, 'F')
    font(8, 'bold', model.isCancellation ? INK : 0)
    setInk((model.isCancellation ? HEAD_INK : ACCENT_INK))
    doc.text('Pos.', COL_POS, y)
    if (!model.isQuote) doc.text('Datum', COL_DATE, y)
    doc.text('Beschreibung', textLeft, y)
    doc.text('Menge', COL_QTY, y, { align: 'right' })
    doc.text('Einzelpreis', COL_PRICE, y, { align: 'right' })
    doc.text('USt', COL_VAT, y, { align: 'right' })
    doc.text('Netto', COL_NET, y, { align: 'right' })
    y += 7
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

  /**
   * Zeichnet den QR-Code als Vektorflächen (scharf auch beim Drucken), mit der
   * vorgeschriebenen Ruhezone ringsum.
   * @param {boolean[][]} matrix @param {number} x @param {number} top @param {number} size
   */
  const drawQr = (matrix, x, top, size) => {
    const count = matrix.length
    const cell = size / (count + 2 * QR_QUIET)
    doc.setFillColor(255, 255, 255)
    doc.rect(x, top, size, size, 'F')
    doc.setFillColor(0, 0, 0)
    matrix.forEach((row, r) => {
      // Nebeneinanderliegende dunkle Module als ein Rechteck – kleinere Datei.
      let start = -1
      for (let c = 0; c <= count; c += 1) {
        const dark = c < count && row[c]
        if (dark && start < 0) start = c
        if (!dark && start >= 0) {
          doc.rect(x + (start + QR_QUIET) * cell, top + (r + QR_QUIET) * cell, (c - start) * cell, cell, 'F')
          start = -1
        }
      }
    })
  }

  // Erste Seite ---------------------------------------------------------------
  drawLetterhead()
  drawAddress()
  drawInfo()
  font(14, 'bold', model.isCancellation ? 60 : INK)
  const titleLines = wrap(model.title, RIGHT - LEFT, 2)
  doc.text(titleLines, LEFT, 94)
  setFill((model.isCancellation ? STORNO_INK : ACCENT))
  doc.rect(LEFT, 94 + titleLines.length * 6 - 3.4, 14, 0.9, 'F')
  y = 94 + titleLines.length * 6 + 3
  const introText = (model.intro ?? company.intro ?? '').trim()
  if (introText !== '' && !model.isCancellation) {
    font(10)
    const intro = doc.splitTextToSize(introText, RIGHT - LEFT)
    doc.text(intro, LEFT, y)
    y += intro.length * LINE + 3
  }

  // Tabelle -------------------------------------------------------------------
  drawTableHeader()
  for (const group of model.groups) {
    if (group.title !== '') {
      ensure(12, true)
      setFill(ACCENT)
      doc.rect(LEFT, y - 2.6, 1.2, 3.2, 'F')
      font(9, 'bold')
      doc.text(group.title, LEFT + 3, y)
      y += 5
    }
    for (const row of group.rows) {
      font(9)
      let lines = doc.splitTextToSize(row.text, textWidth)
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
        doc.text(chunk, textLeft, y)
        if (first) {
          font(9, 'normal', MUTED)
          doc.text(row.pos, COL_POS, y)
          if (!model.isQuote) doc.text(row.date, COL_DATE, y)
          font(9)
          doc.text(fitLine(row.quantity, COL_QTY - COL_TEXT - COL_TEXT_WIDTH - 2, 9, 7), COL_QTY, y, { align: 'right' })
          // Große Beträge (ab 100.000 €) etwas kleiner, damit sie nicht in die Nachbarspalte laufen.
          doc.text(fitLine(row.unitPrice, COL_PRICE - COL_QTY - 3, 9, 6.5), COL_PRICE, y, { align: 'right' })
          font(9)
          doc.text(row.vat, COL_VAT, y, { align: 'right' })
          doc.text(fitLine(row.net, COL_NET - COL_VAT - 2.5, 9, 6.5), COL_NET, y, { align: 'right' })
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
      doc.text('Zwischensumme', textLeft, y)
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
    if (bold) {
      y += 1
      setFill((model.isCancellation ? GRAY_FILL : ACCENT))
      doc.rect(110, y - 5, RIGHT - 110, 9, 'F')
      font(11, 'bold', model.isCancellation ? INK : 255)
      doc.text(label, 113, y + 1)
      doc.text(value, RIGHT - 3, y + 1, { align: 'right' })
      y += 9
    } else {
      font(9.5)
      doc.text(label, 110, y)
      doc.text(value, RIGHT, y, { align: 'right' })
      y += 5
    }
  })

  // Hinweise im Kasten (§ 35a) ------------------------------------------------
  for (const box of model.boxes) {
    font(9)
    const lines = doc.splitTextToSize(box, RIGHT - LEFT - 8)
    const height = lines.length * LINE + 4
    ensure(height + 3)
    setFill(model.isCancellation ? GRAY_FILL : ACCENT_SOFT)
    doc.rect(LEFT, y - 3.5, RIGHT - LEFT, height, 'F')
    setFill(model.isCancellation ? STORNO_INK : ACCENT)
    doc.rect(LEFT, y - 3.5, 1.4, height, 'F')
    font(9)
    setInk(model.isCancellation ? HEAD_INK : ACCENT_INK)
    doc.text(lines, LEFT + 5, y + 0.5)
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
      const matrix = model.giroCode && typeof qrcodeLib === 'function' ? qrMatrix(model.giroCode, qrcodeLib) : null
      // Bankzeilen und GiroCode bleiben zusammen auf einer Seite.
      ensure(Math.max(model.bank.length * 4.8, matrix ? QR_SIZE + 4.5 : 0))
      const top = y
      const valueWidth = RIGHT - LEFT - 34 - (matrix ? QR_SIZE + 6 : 0)
      for (const [label, value] of model.bank) {
        font(8.5, 'normal', MUTED)
        doc.text(label, LEFT, y)
        doc.text(fitLine(value, valueWidth, 9.5, 8, label === 'IBAN' ? 'bold' : 'normal'), LEFT + 34, y)
        y += 4.8
      }
      if (matrix) {
        const x = RIGHT - QR_SIZE
        const qrTop = top - 3.2
        drawQr(matrix, x, qrTop, QR_SIZE)
        font(6.5, 'normal', MUTED)
        doc.text('Mit der Banking-App scannen', RIGHT, qrTop + QR_SIZE + 2.2, { align: 'right' })
        y = Math.max(y, qrTop + QR_SIZE + 4.5)
      }
      y += 2
    }
  })

  // Fußzeile und Seitenzahl auf jeder Seite --------------------------------------
  const pages = doc.getNumberOfPages()
  for (let page = 1; page <= pages; page += 1) {
    doc.setPage(page)
    setLine(model.isCancellation ? STORNO_INK : ACCENT)
    doc.setLineWidth(0.3)
    doc.line(LEFT, FOOTER_RULE, RIGHT, FOOTER_RULE)
    /** @type {[number, number][]} Spalte: x, Breite */
    const slots = [[LEFT, 49], [77, 53], [133, RIGHT - 133]]
    font(7.5, 'normal', MUTED)
    // Langer Firmenname: zwei Zeilen statt abgeschnitten.
    const nameLines = /** @type {string[]} */ (doc.splitTextToSize(company.name, slots[0]?.[1] ?? 49)).length > 1 ? wrap(company.name, slots[0]?.[1] ?? 49, 2) : [company.name]
    const columns = [
      [...nameLines, company.street, `${company.zip} ${company.city}`.trim()],
      [company.phone ? `Tel. ${company.phone}` : '', company.email],
      [company.taxNumber ? `Steuernr. ${company.taxNumber}` : '', company.iban && !model.isQuote ? `IBAN ${formatIban(company.iban)}` : '', company.bic && !model.isQuote ? `BIC ${company.bic}` : ''],
    ]
    columns.forEach((lines, column) => {
      const [x, width] = slots[column] ?? [LEFT, 50]
      lines.filter((l) => l.trim() !== '').forEach((line, row) => doc.text(fitLine(line, width, 7.5, 5.5, 'normal', MUTED), x, FOOTER_RULE + 4 + row * 3.3))
    })
    if (pages > 1) {
      font(8, 'normal', MUTED)
      doc.text(`Seite ${page} von ${pages}`, RIGHT, FOOTER_RULE - 2.2, { align: 'right' })
    }
    if (opts.testMark) drawTestMark()
  }
  return doc

  /** Schräges Wasserzeichen über die Seite, halb durchsichtig (sonst sehr hell). */
  function drawTestMark() {
    const faint = doc.GState && doc.setGState ? new doc.GState({ opacity: 0.18 }) : null
    if (faint) doc.setGState?.(faint)
    doc.setFont(FONT, 'bold')
    doc.setFontSize(46)
    if (faint) doc.setTextColor(200, 30, 30)
    else doc.setTextColor(245, 200, 200)
    doc.text(model.isQuote ? 'TEST-ANGEBOT' : 'TESTRECHNUNG', 105, 150, { align: 'center', angle: 35 })
    doc.setFontSize(22)
    doc.text('ungültig – nur zum Ausprobieren', 112, 168, { align: 'center', angle: 35 })
    if (faint && doc.GState) doc.setGState?.(new doc.GState({ opacity: 1 }))
  }
}
