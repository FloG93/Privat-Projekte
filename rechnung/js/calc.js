/**
 * Rechnen: Positionsbeträge, Umsatzsteuer je Steuersatz, Arbeitskosten.
 * Alles in Cent (ganze Zahlen). Bildschirm und PDF rufen dieselbe Funktion
 * `invoiceTotals`, damit nichts auseinanderläuft.
 */

/** @typedef {import('./taxmode.js').TaxMode} TaxMode */
/** @typedef {{ quantity: number, unitCents: number, vatRate: number, labor: boolean }} Priced */
/**
 * @typedef {object} Totals
 * @property {number} net
 * @property {number} vat
 * @property {number} gross
 * @property {{ rate: number, net: number, vat: number }[]} byRate absteigend nach Satz
 * @property {{ net: number, vat: number, gross: number }} labor Arbeits- und Fahrtkosten (§ 35a EStG)
 * @property {{ net: number }} other Material, Entsorgung usw.
 */

/**
 * Betrag einer Position, kaufmännisch auf Cent gerundet. Negative Mengen
 * (Storno) werden spiegelbildlich gerundet. Das `toFixed` schneidet
 * Gleitkomma-Rauschen ab (0,1 × 65 € bleibt 6,50 €).
 * @param {number} quantity
 * @param {number} unitCents
 * @returns {number}
 */
export function lineCents(quantity, unitCents) {
  const raw = Number((quantity * unitCents).toFixed(6))
  return Math.sign(raw) * Math.round(Math.abs(raw))
}

/**
 * Umsatzsteuer auf einen Nettobetrag, kaufmännisch und spiegelbildlich gerundet.
 * @param {number} netCents
 * @param {number} rate Prozent, z. B. 19
 * @returns {number}
 */
export function vatCents(netCents, rate) {
  const raw = Number(((netCents * rate) / 100).toFixed(6))
  return Math.sign(raw) * Math.round(Math.abs(raw)) || 0
}

/**
 * Summen einer Rechnung. Die Steuer wird je Steuersatz auf die Summe der
 * Nettobeträge gerechnet, nicht je Zeile.
 * @param {readonly Priced[]} positions
 * @param {TaxMode} mode
 * @returns {Totals}
 */
export function invoiceTotals(positions, mode) {
  /** @type {Map<number, { net: number, laborNet: number }>} */
  const rates = new Map()
  let net = 0
  let laborNet = 0
  for (const p of positions) {
    const cents = lineCents(p.quantity, p.unitCents)
    net += cents
    if (p.labor) laborNet += cents
    const entry = rates.get(p.vatRate) ?? { net: 0, laborNet: 0 }
    entry.net += cents
    if (p.labor) entry.laborNet += cents
    rates.set(p.vatRate, entry)
  }
  if (mode === 'small') {
    return { net, vat: 0, gross: net, byRate: [], labor: { net: laborNet, vat: 0, gross: laborNet }, other: { net: net - laborNet } }
  }
  const sorted = [...rates.entries()].sort((a, b) => b[0] - a[0])
  const byRate = sorted.map(([rate, entry]) => ({ rate, net: entry.net, vat: vatCents(entry.net, rate) }))
  const vat = byRate.reduce((sum, r) => sum + r.vat, 0)
  const laborVat = sorted.reduce((sum, [rate, entry]) => sum + vatCents(entry.laborNet, rate), 0)
  return {
    net,
    vat,
    gross: net + vat,
    byRate,
    labor: { net: laborNet, vat: laborVat, gross: laborNet + laborVat },
    other: { net: net - laborNet },
  }
}
