/**
 * Datenmodell: Firma, Kunden, Tätigkeitskatalog, Positionen, Rechnungen,
 * Zahlungen – und die reinen Regeln dazwischen (Helferzeilen, Nummern,
 * Prüfen, Erstellen, Storno, Zustand). Kein DOM, kein Speicher.
 *
 * Eine erstellte Rechnung (`status: 'issued'`) ist eine Momentaufnahme mit
 * Kopien von Firma und Kunde und wird nie mehr geändert. „Storniert“ ist kein
 * gespeicherter Zustand, sondern ergibt sich daraus, dass es eine
 * Stornorechnung mit `cancels === original.id` gibt; „bezahlt“ ergibt sich aus
 * den Zahlungen.
 */

import { invoiceTotals } from './calc.js'
import { addDays, isValidDate, isValidIban, roundHours } from './format.js'
import { needsSplit, taxModeAt } from './taxmode.js'

/** @typedef {import('./taxmode.js').TaxMode} TaxMode */
/** @typedef {import('./taxmode.js').TaxPeriod} TaxPeriod */
/** @typedef {import('./calc.js').Totals} Totals */
/** @typedef {'work' | 'material' | 'travel' | 'disposal'} PositionKind */

/**
 * @typedef {object} Company
 * @property {string} name
 * @property {string} street
 * @property {string} zip
 * @property {string} city
 * @property {string} email
 * @property {string} phone
 * @property {string} taxNumber Steuernummer oder USt-IdNr.
 * @property {string} iban
 * @property {string} bic
 * @property {string} bank
 * @property {number} paymentDays
 * @property {number} startNumber erste laufende Nummer eines Jahres
 * @property {string} intro Satz über der Tabelle
 * @property {string} closing Schlusssatz
 * @property {string} smallBusinessNote Hinweis bei Kleinunternehmer-Rechnungen
 * @property {TaxPeriod[]} taxPeriods
 * @property {boolean} retentionNotice Aufbewahrungshinweis bei Privatkunden
 * @property {boolean} show35a Arbeitskosten nach § 35a EStG ausweisen
 * @property {number} helperRateCents Helfer-Stundensatz netto
 * @property {boolean} giroCode GiroCode (QR-Code zum Bezahlen) auf Rechnungen
 * @property {string} shareText Begleittext beim Teilen einer Rechnung (Platzhalter siehe share-text.js)
 * @property {string} reminderText Text der Zahlungserinnerung
 * @property {string} quoteIntro Satz über der Tabelle im Angebot
 * @property {string} quoteShareText Begleittext beim Teilen eines Angebots (Platzhalter siehe quote.js)
 */

/**
 * @typedef {object} Customer
 * @property {string} id
 * @property {string} name
 * @property {string} contact
 * @property {string} street
 * @property {string} zip
 * @property {string} city
 * @property {string} customerNumber
 * @property {string} email freiwillig
 * @property {string} phone freiwillig
 * @property {'private' | 'business'} kind
 * @property {boolean} blocked gesperrt (Aufbewahrungsfrist läuft)
 * @property {number | null} paymentDays eigenes Zahlungsziel, null = Firmenvorgabe
 */

/**
 * @typedef {object} CatalogEntry
 * @property {string} id
 * @property {PositionKind} kind
 * @property {string} text
 * @property {string} unit
 * @property {number} unitCents netto
 * @property {0 | 7 | 19} vatRate
 * @property {boolean} labor zählt als Arbeitskosten (§ 35a EStG)
 * @property {number | null} helperRateCents eigener Helfer-Satz, null = Firmenvorgabe
 */

/**
 * @typedef {object} Position
 * @property {string} id
 * @property {PositionKind} kind
 * @property {string} text
 * @property {string} unit
 * @property {number} quantity höchstens 2 Nachkommastellen, negativ nur im Storno
 * @property {number} unitCents netto
 * @property {number} vatRate
 * @property {boolean} labor
 * @property {string} date Leistungstag JJJJ-MM-TT
 * @property {string | null} catalogId
 * @property {{ count: 1 | 2 | 3, hoursEach: number } | null} helper
 * @property {string | null} pairedWith bei Helferzeilen: Kennung der eigenen Zeile
 * @property {boolean} [planned] aus einem Angebot übernommen, Menge und Tag noch nicht bestätigt
 */

/**
 * @typedef {object} Invoice
 * @property {string} id
 * @property {'open' | 'issued'} status
 * @property {string} customerId
 * @property {string} title kurzer Name einer offenen Rechnung, darf leer sein
 * @property {Position[]} positions
 * @property {string | null} number
 * @property {string | null} date Rechnungsdatum
 * @property {TaxMode | null} taxMode
 * @property {number | null} paymentDays
 * @property {Company | null} company Kopie beim Erstellen
 * @property {Customer | null} customer Kopie beim Erstellen
 * @property {Totals | null} totals
 * @property {string | null} cancels bei Stornorechnungen: Kennung des Originals
 * @property {boolean} legacy aus der ersten Fassung übernommen
 * @property {string} [quoteId] Angebot, aus dem die Rechnung entstanden ist
 * @property {string | null} pdfId archiviertes PDF
 */

/** @typedef {{ id: string, invoiceId: string, date: string, cents: number }} Payment */
/** @typedef {{ id: string, invoiceId: string, date: string }} Reminder Zahlungserinnerung, verschickt am `date` */

/** @typedef {{ company: Company, customer: Customer | undefined, invoices: readonly Invoice[], issueDate: string, now?: Date }} IssueContext */

/** @type {Readonly<Company>} */
export const DEFAULT_COMPANY = Object.freeze({
  name: '',
  street: '',
  zip: '',
  city: '',
  email: '',
  phone: '',
  taxNumber: '',
  iban: '',
  bic: '',
  bank: '',
  paymentDays: 14,
  startNumber: 1,
  intro: 'Für meine Leistungen berechne ich Ihnen:',
  closing: 'Vielen Dank für die gute Zusammenarbeit.',
  smallBusinessNote: 'Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.',
  taxPeriods: /** @type {TaxPeriod[]} */ ([]),
  retentionNotice: true,
  show35a: true,
  helperRateCents: 0,
  giroCode: true,
  quoteIntro: 'Vielen Dank für Ihre Anfrage. Ich biete Ihnen an:',
  quoteShareText: 'Guten Tag,\n\nwie besprochen anbei: {art} {nummer} über {betrag}, gültig bis {gueltig}. Bei Fragen melden Sie sich gern.\n\nViele Grüße\n{firma}',
  shareText: 'Guten Tag,\n\nanbei erhalten Sie die Rechnung {nummer} über {betrag}, zahlbar bis {faellig}.\n\nViele Grüße\n{firma}',
  reminderText: 'Guten Tag,\n\nsicher ist es Ihnen im Alltag entgangen: Die Rechnung {nummer} vom {datum} war am {faellig} fällig. Offen sind noch {offen}. Bitte überweisen Sie den Betrag in den nächsten Tagen, die Rechnung hängt noch einmal an.\n\nFalls sich Ihre Zahlung mit dieser Nachricht überschnitten hat, betrachten Sie sie bitte als gegenstandslos.\n\nViele Grüße\n{firma}',
})

/** @returns {string} zufällige Kennung */
export function newId() {
  const crypto = globalThis.crypto
  if (crypto && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

/** @returns {Customer} */
export function emptyCustomer() {
  return {
    id: newId(),
    name: '',
    contact: '',
    street: '',
    zip: '',
    city: '',
    customerNumber: '',
    email: '',
    phone: '',
    kind: 'private',
    blocked: false,
    paymentDays: null,
  }
}

/**
 * Vorbelegung je Positionsart: Einheit und ob sie als Arbeitskosten zählt.
 * Entsorgung ist Einzelfall und deshalb nicht vorbelegt.
 * @param {PositionKind} kind
 * @returns {{ unit: string, labor: boolean }}
 */
export function defaultsForKind(kind) {
  switch (kind) {
    case 'work':
      return { unit: 'Std.', labor: true }
    case 'travel':
      return { unit: 'psch.', labor: true }
    case 'material':
      return { unit: 'Stück', labor: false }
    case 'disposal':
      return { unit: 'm³', labor: false }
  }
}

/**
 * Schrittweite der − / +-Knöpfe.
 * @param {string} unit
 */
export function quantityStep(unit) {
  if (unit === 'Std.') return 0.25
  if (unit === 'm³') return 0.5
  return 1
}

/**
 * Schnellwahl-Mengen je Einheit.
 * @param {string} unit
 * @returns {number[]}
 */
export function quickQuantities(unit) {
  if (unit === 'Std.') return [0.5, 1, 2, 4, 8]
  if (unit === 'km') return [10, 20, 35, 50]
  if (unit === 'm³') return [0.5, 1, 2, 3]
  return [1, 2, 5, 10]
}

/**
 * @param {string} customerId
 * @param {string} [title]
 * @returns {Invoice}
 */
export function newOpenInvoice(customerId, title = '') {
  return {
    id: newId(),
    status: 'open',
    customerId,
    title,
    positions: [],
    number: null,
    date: null,
    taxMode: null,
    paymentDays: null,
    company: null,
    customer: null,
    totals: null,
    cancels: null,
    legacy: false,
    pdfId: null,
  }
}

/**
 * Neue Position aus einem Katalogeintrag.
 * @param {CatalogEntry} entry
 * @param {number} quantity
 * @param {string} dateISO
 * @returns {Position}
 */
export function positionFromEntry(entry, quantity, dateISO) {
  return {
    id: newId(),
    kind: entry.kind,
    text: entry.text,
    unit: entry.unit,
    quantity: roundHours(quantity),
    unitCents: entry.unitCents,
    vatRate: entry.vatRate,
    labor: entry.labor,
    date: dateISO,
    catalogId: entry.id,
    helper: null,
    pairedWith: null,
  }
}

/**
 * Rundet eine Menge auf höchstens zwei Nachkommastellen.
 * @param {number} quantity
 */
export function roundQuantity(quantity) {
  return roundHours(quantity)
}

/**
 * Helferzeile zu einer eigenen Arbeitszeile.
 * @param {Position} own
 * @param {1 | 2 | 3} count
 * @param {number} hoursEach
 * @param {number} rateCents Helfer-Stundensatz netto
 * @returns {Position}
 */
export function helperPosition(own, count, hoursEach, rateCents) {
  return {
    id: newId(),
    kind: 'work',
    text: `${own.text} – Helfer`,
    unit: 'Std.',
    quantity: roundHours(count * hoursEach),
    unitCents: rateCents,
    vatRate: own.vatRate,
    labor: true,
    date: own.date,
    catalogId: own.catalogId,
    helper: { count, hoursEach: roundHours(hoursEach) },
    pairedWith: own.id,
  }
}

/**
 * Ersetzt eine geänderte Position. Ihre Helferzeile zieht bei Datum und Text
 * mit, solange beides noch zusammengehörte – sonst stünde die Hilfe an einem
 * anderen Tag als die Arbeit.
 * @param {readonly Position[]} positions
 * @param {Position} changed
 * @returns {Position[]}
 */
export function changePosition(positions, changed) {
  const old = positions.find((p) => p.id === changed.id)
  return positions.map((p) => {
    if (p.id === changed.id) return changed
    if (!old || p.pairedWith !== changed.id) return p
    return {
      ...p,
      date: p.date === old.date ? changed.date : p.date,
      text: p.text === `${old.text} – Helfer` ? `${changed.text} – Helfer` : p.text,
    }
  })
}

/**
 * Katalog nach Häufigkeit: zuerst, was in den letzten zwölf Monaten am
 * öftesten erfasst wurde, dann alphabetisch. Stornos und Helferzeilen zählen
 * nicht mit.
 * @param {readonly CatalogEntry[]} entries
 * @param {readonly Pick<Invoice, 'positions' | 'cancels'>[]} invoices
 * @param {string} todayISO
 * @returns {CatalogEntry[]}
 */
export function byUsage(entries, invoices, todayISO) {
  const since = addDays(todayISO, -365)
  /** @type {Map<string, number>} */
  const used = new Map()
  for (const invoice of invoices) {
    if (invoice.cancels !== null) continue
    for (const p of invoice.positions) {
      if (p.catalogId && !p.helper && p.date >= since) used.set(p.catalogId, (used.get(p.catalogId) ?? 0) + 1)
    }
  }
  return [...entries].sort((a, b) => (used.get(b.id) ?? 0) - (used.get(a.id) ?? 0) || a.text.localeCompare(b.text, 'de'))
}

/**
 * Passt eine Rechnung zur Suche? Alle Wörter müssen vorkommen – in Kunde,
 * Nummer, Name der Rechnung oder Positionen.
 * @param {Invoice} invoice
 * @param {string} customerName
 * @param {string} query
 */
export function matchesSearch(invoice, customerName, query) {
  const text = [customerName, invoice.number ?? '', invoice.title, ...invoice.positions.map((p) => p.text)].join(' ').toLocaleLowerCase('de')
  return query.toLocaleLowerCase('de').split(/\s+/).every((word) => text.includes(word))
}

/**
 * Helfer-Satz: der eigene der Tätigkeit, sonst die Firmenvorgabe.
 * @param {CatalogEntry | null} entry
 * @param {Company} company
 */
export function helperRate(entry, company) {
  return entry?.helperRateCents ?? company.helperRateCents
}

/**
 * Kopiert Positionen („Wie beim letzten Mal“): neue Kennungen, neues Datum,
 * Helferzeilen bleiben an ihrer (kopierten) eigenen Zeile.
 * @param {readonly Position[]} positions
 * @param {string} dateISO
 * @returns {Position[]}
 */
export function copyPositions(positions, dateISO) {
  /** @type {Map<string, string>} */
  const ids = new Map(positions.map((p) => [p.id, newId()]))
  return positions.map((p) => ({
    ...structuredClone(p),
    id: ids.get(p.id) ?? newId(),
    date: dateISO,
    pairedWith: p.pairedWith === null ? null : (ids.get(p.pairedWith) ?? null),
  }))
}

/**
 * Positionen der letzten Rechnung als Vorlage für eine neue („Wie beim
 * letzten Mal“): nur positive Mengen, Datum neu. Kam die Vorlage aus der
 * Kleinunternehmer-Zeit (Steuersatz dort bedeutungslos), gilt der Satz des
 * Katalogeintrags, sonst 19 %.
 * @param {Invoice} last
 * @param {readonly CatalogEntry[]} catalog
 * @param {string} dateISO
 * @returns {Position[]}
 */
export function repeatPositions(last, catalog, dateISO) {
  const copies = copyPositions(last.positions.filter((p) => p.quantity > 0), dateISO)
  if (last.taxMode !== 'small') return copies
  return copies.map((p) => ({ ...p, vatRate: catalog.find((e) => e.id === p.catalogId)?.vatRate ?? 19 }))
}

/**
 * Erster und letzter Leistungstag.
 * @param {readonly Pick<Position, 'date'>[]} positions
 * @returns {{ from: string, to: string }}
 */
export function serviceRange(positions) {
  const dates = positions.map((p) => p.date).sort()
  return { from: dates[0] ?? '', to: dates[dates.length - 1] ?? '' }
}

/**
 * Nächste Rechnungsnummer `JJJJ-NNN`, fortlaufend je Jahr über alle erstellten
 * Rechnungen (Stornorechnungen eingeschlossen).
 * @param {readonly Pick<Invoice, 'status' | 'number'>[]} invoices
 * @param {string} dateISO
 * @param {number} startNumber
 * @returns {string}
 */
export function nextInvoiceNumber(invoices, dateISO, startNumber) {
  const year = dateISO.slice(0, 4)
  const pattern = new RegExp(`^${year}-(\\d+)$`)
  let highest = startNumber - 1
  for (const invoice of invoices) {
    if (invoice.status !== 'issued' || invoice.number === null) continue
    const match = pattern.exec(invoice.number)
    if (match) highest = Math.max(highest, Number(match[1]))
  }
  return `${year}-${String(highest + 1).padStart(3, '0')}`
}

/**
 * Fehlende Pflichtangaben der Firma.
 * @param {Company} company
 * @returns {string[]}
 */
export function companyMissing(company) {
  /** @type {[string, string][]} */
  const required = [
    ['Name', company.name],
    ['Straße und Hausnummer', company.street],
    ['PLZ', company.zip],
    ['Ort', company.city],
    ['Steuernummer', company.taxNumber],
  ]
  return required.filter(([, value]) => value.trim() === '').map(([label]) => label)
}

/**
 * Prüft, ob eine offene Rechnung erstellt werden kann. Leer heißt: in Ordnung.
 * @param {Invoice} invoice
 * @param {IssueContext} ctx
 * @returns {string[]}
 */
export function validateIssue(invoice, ctx) {
  const { company, customer, issueDate } = ctx
  /** @type {string[]} */
  const errors = []
  if (invoice.status !== 'open') errors.push('Diese Rechnung ist schon erstellt.')
  const missing = companyMissing(company)
  if (missing.length > 0) errors.push(`Unter „Einstellungen → Meine Firma“ fehlen noch Angaben zu dir: ${missing.join(', ')}.`)
  if (company.iban.trim() !== '' && !isValidIban(company.iban)) {
    errors.push('Die IBAN unter „Einstellungen → Meine Firma“ ist ungültig (Tippfehler?). Bitte prüfen, bevor sie auf der Rechnung steht.')
  }
  if (!customer) errors.push('Der Kunde dieser Rechnung fehlt.')
  else if (customer.name.trim() === '' || customer.street.trim() === '' || customer.city.trim() === '') {
    errors.push('Beim Kunden fehlen Name, Straße oder Ort.')
  }
  if (invoice.positions.length === 0) errors.push('Es fehlt mindestens eine Position.')
  invoice.positions.forEach((p, index) => {
    if (p.text.trim() === '') errors.push(`Position ${index + 1}: Die Beschreibung fehlt.`)
    if (!(p.quantity > 0)) errors.push(`Position ${index + 1}: Die Menge fehlt.`)
  })
  const planned = invoice.positions.filter((p) => p.planned).length
  if (planned > 0) errors.push(`${planned === 1 ? 'Eine Position' : `${planned} Positionen`} aus dem Angebot sind noch nicht bestätigt: Menge und Tag prüfen.`.replace('Eine Position aus dem Angebot sind', 'Eine Position aus dem Angebot ist'))
  if (!isValidDate(issueDate)) errors.push('Das Rechnungsdatum ist kein gültiges Datum.')
  const range = serviceRange(invoice.positions)
  if (range.to !== '' && isValidDate(issueDate) && issueDate < range.to) {
    errors.push(`Das Rechnungsdatum liegt vor dem letzten Leistungsdatum (${range.to.split('-').reverse().join('.')}).`)
  }
  if (needsSplit(company.taxPeriods, invoice.positions.map((p) => p.date))) {
    errors.push('Die Positionen liegen vor und nach einem Stichtag der Besteuerung. Bitte die Rechnung aufteilen.')
  }
  return errors
}

/**
 * Erstellt die Rechnung: Nummer, Datum, Besteuerungsart nach dem letzten
 * Leistungstag, Kopien von Firma und Kunde, Summen.
 * @param {Invoice} invoice offen
 * @param {IssueContext} ctx
 * @returns {Invoice}
 */
export function issueInvoice(invoice, ctx) {
  const errors = validateIssue(invoice, ctx)
  const { company, customer, invoices, issueDate } = ctx
  if (errors.length > 0 || !customer) throw new Error(errors.join('\n'))
  const positions = structuredClone(invoice.positions)
  const taxMode = taxModeAt(company.taxPeriods, serviceRange(positions).to)
  return {
    ...invoice,
    status: 'issued',
    positions,
    number: nextInvoiceNumber(invoices, issueDate, company.startNumber),
    date: issueDate,
    taxMode,
    paymentDays: customer.paymentDays ?? company.paymentDays,
    company: structuredClone(company),
    customer: structuredClone(customer),
    totals: invoiceTotals(positions, taxMode),
  }
}

/**
 * Stornorechnung zu einer erstellten Rechnung: eigene nächste Nummer, gleiche
 * Besteuerungsart wie das Original, alle Mengen negativ.
 * @param {Invoice} original
 * @param {{ company: Company, invoices: readonly Invoice[], issueDate: string, now?: Date }} ctx
 * @returns {Invoice}
 */
export function buildCancellation(original, ctx) {
  if (original.status !== 'issued') throw new Error('Diese Rechnung ist noch nicht erstellt.')
  if (original.cancels !== null) throw new Error('Eine Stornorechnung lässt sich nicht stornieren.')
  const existing = ctx.invoices.find((other) => other.cancels === original.id)
  if (existing) throw new Error(`Diese Rechnung ist schon storniert (${existing.number ?? 'Storno'}).`)
  const taxMode = original.taxMode ?? 'small'
  const positions = copyPositions(original.positions, '').map((p, index) => ({
    ...p,
    date: original.positions[index]?.date ?? '',
    quantity: -p.quantity,
  }))
  return {
    ...newOpenInvoice(original.customerId, `Storno ${original.number ?? ''}`.trim()),
    status: 'issued',
    positions,
    number: nextInvoiceNumber(ctx.invoices, ctx.issueDate, ctx.company.startNumber),
    date: ctx.issueDate,
    taxMode,
    paymentDays: original.paymentDays,
    company: structuredClone(ctx.company),
    customer: structuredClone(original.customer),
    totals: invoiceTotals(positions, taxMode),
    cancels: original.id,
  }
}

/**
 * Bereits gezahlter Betrag einer Rechnung.
 * @param {string} invoiceId
 * @param {readonly Payment[]} payments
 */
export function paidCents(invoiceId, payments) {
  return payments.filter((p) => p.invoiceId === invoiceId).reduce((sum, p) => sum + p.cents, 0)
}

/**
 * Fälligkeitsdatum.
 * @param {Pick<Invoice, 'date' | 'paymentDays'>} invoice
 */
export function dueDate(invoice) {
  return addDays(invoice.date ?? '', invoice.paymentDays ?? 0)
}

/**
 * Zustand für Listen und Statistik.
 * @param {Invoice} invoice
 * @param {readonly Invoice[]} invoices
 * @param {readonly Payment[]} payments
 * @param {string} todayISO
 * @returns {'open' | 'issued' | 'paid' | 'overdue' | 'cancelled' | 'cancellation'}
 */
export function invoiceState(invoice, invoices, payments, todayISO) {
  if (invoice.status === 'open') return 'open'
  if (invoice.cancels !== null) return 'cancellation'
  if (invoices.some((other) => other.cancels === invoice.id)) return 'cancelled'
  if (paidCents(invoice.id, payments) >= (invoice.totals?.gross ?? 0)) return 'paid'
  if (dueDate(invoice) < todayISO) return 'overdue'
  return 'issued'
}

/**
 * Neueste erstellte, nicht stornierte Rechnung an einen Kunden (keine
 * Stornorechnung) – Vorlage für „Wie beim letzten Mal“.
 * @param {string} customerId
 * @param {readonly Invoice[]} invoices
 * @returns {Invoice | null}
 */
export function lastIssuedFor(customerId, invoices) {
  const candidates = invoices.filter(
    (i) =>
      i.status === 'issued' &&
      i.customerId === customerId &&
      i.cancels === null &&
      !invoices.some((other) => other.cancels === i.id),
  )
  candidates.sort((a, b) => `${b.date}${b.number}`.localeCompare(`${a.date}${a.number}`))
  return candidates[0] ?? null
}
