/**
 * Archiv als ZIP: alle Rechnungs-PDFs eines Jahres (oder aller Jahre),
 * lesbar ohne App und ohne Passwort – für Jahresabschluss, Steuerberatung,
 * USB-Stick. Dazu:
 * - `Rechnungsliste.csv` (öffnet direkt in Excel),
 * - `Pruefsummen.txt` (SHA-256 je PDF, Format von `sha256sum -c`),
 * - `LIESMICH.txt`, bei Auffälligkeiten `PROBLEME.txt`.
 *
 * Vor dem Packen wird jede Prüfsumme nachgerechnet; ein PDF, das nicht mehr
 * zu seinem Prüfwert passt oder fehlt, wird nicht stillschweigend gepackt.
 */

import { base64ToBytes, sha256Hex } from './crypto.js'
import { pdfFileName } from './file-names.js'
import { invoiceState, paidCents } from './model.js'
import { zipStore } from './zip.js'

/** @typedef {import('./model.js').Invoice} Invoice */
/** @typedef {import('./model.js').Payment} Payment */
/** @typedef {import('./backup.js').PdfRecord} PdfRecord */

/**
 * Jahre mit erstellten Rechnungen, neuestes zuerst.
 * @param {readonly Invoice[]} invoices
 * @returns {string[]}
 */
export function archiveYears(invoices) {
  return [...new Set(invoices.filter((i) => i.status === 'issued' && i.date).map((i) => String(i.date).slice(0, 4)))].sort().reverse()
}

/**
 * Erstellte Rechnungen eines Jahres (`null`: alle), nach Nummer.
 * @param {readonly Invoice[]} invoices
 * @param {string | null} year
 * @returns {Invoice[]}
 */
export function archiveInvoices(invoices, year) {
  return invoices
    .filter((i) => i.status === 'issued' && (year === null || String(i.date ?? '').startsWith(year)))
    .sort((a, b) => `${a.date}`.slice(0, 4).localeCompare(`${b.date}`.slice(0, 4)) || String(a.number ?? '').localeCompare(String(b.number ?? ''), 'de', { numeric: true }))
}

/**
 * Cent als Zahl mit Komma, ohne Tausenderpunkt (Excel rechnet damit).
 * @param {number} cents
 */
export function csvMoney(cents) {
  const sign = cents < 0 ? '-' : ''
  const abs = Math.abs(Math.round(cents))
  return `${sign}${Math.floor(abs / 100)},${String(abs % 100).padStart(2, '0')}`
}

/**
 * Ein Feld für CSV mit Semikolon. Texte, die Excel als Formel läse
 * (`=`, `+`, `-`, `@` am Anfang), bekommen ein Hochkomma davor.
 * Beträge (`text = false`) bleiben unangetastet, damit Excel mit ihnen rechnet.
 * @param {string} value
 * @param {boolean} [text]
 */
export function csvField(value, text = true) {
  const safe = text && /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
  return /[;"\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

/** @param {string} iso */
const germanDate = (iso) => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}` : iso)

const STATE_TEXT = /** @type {const} */ ({ open: 'offen', issued: 'unbezahlt', overdue: 'überfällig', paid: 'bezahlt', cancelled: 'storniert', cancellation: 'Stornorechnung' })

/**
 * Rechnungsliste als CSV (Semikolon, deutsches Komma, UTF-8 mit BOM, CRLF).
 * @param {readonly Invoice[]} rows
 * @param {{ invoices: readonly Invoice[], payments: readonly Payment[], today: string, paths: ReadonlyMap<string, string>, hashes: ReadonlyMap<string, string> }} ctx
 * @returns {string}
 */
export function invoiceCsv(rows, ctx) {
  const head = ['Nummer', 'Datum', 'Kunde', 'Kundennummer', 'Netto', 'USt', 'Brutto', 'Steuer', 'Zustand', 'Bezahlt', 'Bezahlt am', 'Storno zu', 'Datei', 'SHA-256']
  const lines = [head.join(';')]
  for (const i of rows) {
    const t = i.totals ?? { net: 0, vat: 0, gross: 0 }
    const pays = ctx.payments.filter((p) => p.invoiceId === i.id).map((p) => p.date).sort()
    const original = i.cancels ? ctx.invoices.find((o) => o.id === i.cancels) : null
    /** @param {string} v */
    const money = (v) => csvField(v, false)
    lines.push([
      csvField(i.number ?? ''),
      csvField(germanDate(i.date ?? '')),
      csvField(i.customer?.name ?? ''),
      csvField(i.customer?.customerNumber ?? ''),
      money(csvMoney(t.net)),
      money(csvMoney(t.vat)),
      money(csvMoney(t.gross)),
      i.taxMode === 'small' ? 'Kleinunternehmer' : 'regulär',
      STATE_TEXT[invoiceState(i, ctx.invoices, ctx.payments, ctx.today)],
      money(csvMoney(paidCents(i.id, ctx.payments))),
      csvField(germanDate(pays[pays.length - 1] ?? '')),
      csvField(original?.number ?? ''),
      csvField(ctx.paths.get(i.id) ?? ''),
      ctx.hashes.get(i.id) ?? '',
    ].join(';'))
  }
  return `﻿${lines.join('\r\n')}\r\n`
}

/**
 * Name der ZIP-Datei: `Rechnungen_2026_Stand_2026-12-04.zip`.
 * @param {string | null} year
 * @param {string} today
 */
export function archiveFileName(year, today) {
  return `Rechnungen_${year ?? 'alle'}_Stand_${today}.zip`
}

/**
 * Baut das Archiv.
 * @param {{ invoices: readonly Invoice[], payments: readonly Payment[], year: string | null, today: string, getPdf: (id: string) => Promise<PdfRecord | undefined | null>, now?: Date }} opts
 * @returns {Promise<{ bytes: Uint8Array<ArrayBuffer>, fileName: string, included: string[], problems: string[] }>} `included`: Kennungen der Rechnungen mit geprüftem PDF
 */
export async function buildArchive({ invoices, payments, year, today, getPdf, now = new Date() }) {
  const rows = archiveInvoices(invoices, year)
  /** @type {import('./zip.js').ZipEntry[]} */
  const files = []
  /** @type {Map<string, string>} */
  const paths = new Map()
  /** @type {Map<string, string>} */
  const hashes = new Map()
  /** @type {string[]} */
  const included = []
  /** @type {string[]} */
  const problems = []
  for (const invoice of rows) {
    const record = invoice.pdfId ? await getPdf(invoice.pdfId) : null
    if (!record) {
      problems.push(`${invoice.number}: Das PDF fehlt im Archiv der App.`)
      continue
    }
    const bytes = base64ToBytes(record.data)
    const hash = await sha256Hex(bytes)
    if (hash !== record.sha256) {
      problems.push(`${invoice.number}: Das PDF passt nicht zu seinem Prüfwert und wurde nicht gepackt.`)
      continue
    }
    const path = `Rechnungen_${String(invoice.date ?? '').slice(0, 4)}/${pdfFileName(invoice)}`
    files.push({ name: path, bytes })
    paths.set(invoice.id, path)
    hashes.set(invoice.id, hash)
    included.push(invoice.id)
  }
  const encoder = new TextEncoder()
  const csv = invoiceCsv(rows, { invoices, payments, today, paths, hashes })
  const sums = rows.filter((i) => paths.has(i.id)).map((i) => `${hashes.get(i.id)}  ${paths.get(i.id)}`).join('\n')
  const readme = [
    `Rechnungsarchiv ${year ?? '(alle Jahre)'}, Stand ${germanDate(today)}`,
    '',
    `${included.length} ${included.length === 1 ? 'Rechnung' : 'Rechnungen'} als PDF – die Originale, so wie sie erstellt und verschickt wurden.`,
    'Rechnungsliste.csv: Übersicht aller Rechnungen (öffnet in Excel/Numbers).',
    'Pruefsummen.txt: SHA-256 je PDF. Damit lässt sich zeigen, dass ein PDF unverändert ist',
    '(z. B. am Computer: sha256sum -c Pruefsummen.txt).',
    '',
    'Diese Datei ist NICHT verschlüsselt. Nur an vertrauenswürdigen Orten ablegen.',
    'Aufbewahrungsfrist für Rechnungen: 8 Jahre ab Ende des Rechnungsjahres.',
  ].join('\r\n')
  files.push({ name: 'Rechnungsliste.csv', bytes: encoder.encode(csv) })
  files.push({ name: 'Pruefsummen.txt', bytes: encoder.encode(sums ? `${sums}\n` : '') })
  files.push({ name: 'LIESMICH.txt', bytes: encoder.encode(`${readme}\r\n`) })
  if (problems.length > 0) files.push({ name: 'PROBLEME.txt', bytes: encoder.encode(`${problems.join('\r\n')}\r\n`) })
  return { bytes: zipStore(files, now), fileName: archiveFileName(year, today), included, problems }
}
