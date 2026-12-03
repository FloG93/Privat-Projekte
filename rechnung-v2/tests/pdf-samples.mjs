/** Beispielrechnungen für die PDF-Tests und tools/make-sample-pdfs.mjs. */
import { buildPdfModel } from '../../rechnung/js/pdf-model.js'
import { buildCancellation, issueInvoice, newOpenInvoice, positionFromEntry } from '../../rechnung/js/model.js'
import { renderInvoicePdfV2 } from '../js/pdf-v2.js'
import { seedData } from '../js/seed.js'

/**
 * @param {JsPdfConstructor} JsPdf @param {import('../../rechnung/js/pdf-fonts.js').PdfFonts} fonts
 * @returns {[string, JsPdfDoc][]}
 */
export function buildSamples(JsPdf, fonts) {
  const d = seedData()
  const issued = d.invoices.filter((i) => i.status === 'issued' && i.cancels === null)
  const priv = issued.find((i) => i.customer?.kind === 'private' && i.positions.some((p) => p.helper))
  const firm = issued.find((i) => i.customer?.kind === 'business')
  if (!priv || !firm) throw new Error('Demodaten unvollständig')
  const storno = d.invoices.find((i) => i.cancels !== null)
  const orig = storno && d.invoices.find((i) => i.id === storno.cancels)
  /** @type {[string, import('../../rechnung/js/model.js').Invoice, import('../../rechnung/js/model.js').Invoice | undefined][]} */
  const list = [['privat-35a', priv, undefined], ['firma', firm, undefined]]
  if (storno && orig) list.push(['storno', storno, orig])
  // Mehrseitig, mit „ı“ und sehr langem Text
  const entry = d.catalog[0]
  const base = priv.customer ?? d.customers[0]
  if (!base) throw new Error('Kein Kunde')
  const cust = { ...base, name: 'Familie Yılmaz-Łukasz' }
  if (entry) {
    const open = { ...newOpenInvoice(cust.id), positions: Array.from({ length: 40 }, (_, n) => ({ ...positionFromEntry(entry, 1 + (n % 4), '2026-11-20'), text: n === 3 ? 'Heckenschnitt rund um das gesamte Grundstück inklusive Rückschnitt der Obstbäume und Entsorgung des Schnittguts im Container' : `Heckenschnitt Abschnitt ${n + 1}` })) }
    const big = issueInvoice(open, { company: d.company, customer: cust, invoices: [], issueDate: '2026-11-25' })
    list.push(['mehrseitig', big, undefined])
  }
  void buildCancellation
  return list.map(([name, inv, o]) => [name, renderInvoicePdfV2(buildPdfModel(inv, o), inv.company ?? d.company, inv.customer ?? cust, JsPdf, fonts)])
}
