/** Beispieldaten für die Bildschirme (Felix GmbH). Keine echten Kunden. */

/** @typedef {{ name: string, since: string, pos: number }} OpenCustomer */
/** @typedef {{ name: string, meta: string }} Customer */

/** @type {OpenCustomer[]} */
export const OPEN_CUSTOMERS = [
  { name: 'Familie Yılmaz', since: '02.12.', pos: 4 },
  { name: 'Schulz Immobilien GmbH', since: '01.12.', pos: 3 },
  { name: 'Ute Hofmann', since: '28.11.', pos: 2 },
]

/** @type {Customer[]} */
export const OTHER_CUSTOMERS = [
  { name: 'Peter Becker', meta: 'zuletzt 25.11.' },
  { name: 'Familie Weber', meta: 'zuletzt 19.11.' },
  { name: 'Inge Lange', meta: 'zuletzt 12.11.' },
  { name: 'Krüger Hausverwaltung', meta: 'Firma · 30.10.' },
  { name: 'Familie Neumann', meta: 'zuletzt 22.10.' },
  { name: 'Jonas Schmidt', meta: 'zuletzt 09.10.' },
]

/** Ab so vielen Kunden erscheint das Suchfeld. */
export const SEARCH_FROM = 8

export const DAYS = [
  { label: 'Heute', short: 'Mi 03.12.', full: 'Mittwoch, 03.12.2026' },
  { label: 'Gestern', short: 'Di 02.12.', full: 'Dienstag, 02.12.2026' },
  { label: 'Anderes …', short: 'Tag wählen', full: 'Tag wählen …' },
]

export const UNIT_CENTS = 4500 // Heckenschnitt, 45,00 € je Std., netto

/** @typedef {{ ok?: boolean, na?: boolean, k: string, v: string }} CheckRow */
/** @typedef {{ id: string, label: string, short: string, total: string, net: string, tax: string, rows: CheckRow[] }} CheckInvoice */

/** @type {CheckInvoice[]} */
export const CHECK_INVOICES = [
  { id: '1g', label: 'Betrag zuerst, dann Abhakliste · Privatkunde mit § 35a', short: 'Familie Yılmaz', total: '797,30 €', net: '670,00 €', tax: '127,30 €',
    rows: [
      { ok: true, k: 'Kunde', v: 'Familie Yılmaz, Lindenweg 4, 53115 Bonn' },
      { ok: true, k: 'Leistung', v: '01.12.–03.12.2026 · 4 Positionen' },
      { ok: true, k: 'Rechnung', v: 'Nr. 2026-047 · Datum heute, 03.12.2026' },
      { ok: true, k: 'Zahlungsziel', v: '14 Tage, bis 17.12.2026' },
      { ok: true, k: '§ 35a EStG', v: '714,00 € Arbeits- und Fahrtkosten, steht auf der Rechnung' },
    ] },
  { id: '1h', label: 'Wie 1g · Firmenkunde, ohne § 35a', short: 'Schulz Immobilien GmbH', total: '1.084,09 €', net: '911,00 €', tax: '173,09 €',
    rows: [
      { ok: true, k: 'Kunde', v: 'Schulz Immobilien GmbH, Hafenstraße 12, 53111 Bonn' },
      { ok: true, k: 'Leistung', v: '24.11.–01.12.2026 · 3 Positionen' },
      { ok: true, k: 'Rechnung', v: 'Nr. 2026-048 · Datum heute, 03.12.2026' },
      { ok: true, k: 'Zahlungsziel', v: '14 Tage, bis 17.12.2026' },
      { na: true, k: '§ 35a EStG', v: 'Entfällt bei Firmenkunden' },
    ] },
]
