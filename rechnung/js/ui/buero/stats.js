/**
 * Büro – Statistik: Kennzahlen, Umsatz je Monat (nach Rechnungsdatum oder
 * Zahlungseingang), Umsatzsteuer je Quartal für die Voranmeldung, Anteile der
 * Positionsarten, Kunden und Tätigkeiten. Diagramme als inline SVG.
 */

import { formatHours, formatMoney, todayISO } from '../../format.js'
import { yearStats } from '../../stats.js'
import { compact, el } from '../dom.js'
import { officeTabs } from './common.js'

/** @typedef {import('../app-state.js').AppState} AppState */

const MONTHS = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez']
const SVG = 'http://www.w3.org/2000/svg'
/** @type {{ year: string, mode: 'byInvoice' | 'byPayment' }} */
const view = { year: todayISO().slice(0, 4), mode: 'byInvoice' }

/**
 * @param {string} tag
 * @param {Record<string, string | number>} attrs
 * @param {...(Node | string)} children
 */
function svg(tag, attrs, ...children) {
  const node = document.createElementNS(SVG, tag)
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value))
  node.append(...children)
  return node
}

/**
 * Balken je Monat; Achse in Tausend Euro.
 * @param {number[]} values Cent
 * @param {number} highlight Index des aktuellen Monats oder -1
 */
function monthChart(values, highlight) {
  const W = 340
  const H = 160
  const left = 30
  const bottom = 18
  const top = 8
  const maxEuro = Math.max(...values, 0) / 100
  const step = maxEuro <= 1000 ? 250 : maxEuro <= 4000 ? 1000 : maxEuro <= 10000 ? 2500 : Math.ceil(maxEuro / 4 / 5000) * 5000
  const max = Math.max(step, Math.ceil(maxEuro / step) * step)
  const plot = H - bottom - top
  const bw = 18
  const gap = (W - left - 12 * bw) / 11
  const ticks = []
  for (let v = 0; v <= max; v += step) {
    const y = top + plot - (v / max) * plot
    ticks.push(svg('line', { x1: left - 2, x2: W, y1: y, y2: y, stroke: 'var(--line)', 'stroke-width': 1 }))
    ticks.push(svg('text', { x: left - 5, y: y + 3.5, 'text-anchor': 'end' }, v >= 1000 ? `${String(v / 1000).replace('.', ',')}k` : String(v)))
  }
  const bars = values.flatMap((cents, i) => {
    const h = Math.max((cents / 100 / max) * plot, cents > 0 ? 1 : 0)
    const x = left + i * (bw + gap)
    return [
      svg('rect', { x, y: top + plot - h, width: bw, height: h, rx: 3, fill: i === highlight ? 'var(--accent)' : 'var(--line-strong)' }, svg('title', {}, `${MONTHS[i]}: ${formatMoney(cents)}`)),
      svg('text', { x: x + bw / 2, y: H - 4, 'text-anchor': 'middle' }, MONTHS[i] ?? ''),
    ]
  })
  return svg('svg', { class: 'chart', viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Umsatz netto je Monat' }, ...ticks, ...bars)
}

/**
 * @param {AppState} app
 * @returns {HTMLElement}
 */
export function renderOfficeStats(app) {
  const root = el('section', { class: 'view' })
  const draw = () => {
    const today = todayISO()
    const years = [...new Set([today.slice(0, 4), ...app.data.invoices.filter((i) => i.date).map((i) => (i.date ?? '').slice(0, 4))])].sort().reverse()
    const s = yearStats(app.data.invoices, app.data.payments, Number(view.year), today)
    const currentYear = view.year === today.slice(0, 4)
    const quarter = Math.floor((Number(today.slice(5, 7)) - 1) / 3)
    const vatAny = [...s.vatByQuarter.byInvoice, ...s.vatByQuarter.byPayment].some((v) => v !== 0)
    const totalKind = Object.values(s.shareByKind).reduce((a, b) => a + b, 0)
    /** @type {[string, number, string][]} */
    const kinds = [['Arbeit', s.shareByKind.work, 'var(--accent)'], ['Anfahrt', s.shareByKind.travel, '#6f8fd6'], ['Material', s.shareByKind.material, '#d6a23a'], ['Entsorgung', s.shareByKind.disposal, '#9a7bc9']]
    const percent = (/** @type {number} */ v) => (totalKind > 0 ? Math.round((v / totalKind) * 100) : 0)
    const yearSelect = el('select', { 'aria-label': 'Jahr' }, ...years.map((y) => el('option', { value: y }, y)))
    yearSelect.value = view.year
    yearSelect.addEventListener('change', () => { view.year = yearSelect.value; draw() })
    root.replaceChildren(...compact(
      officeTabs('statistik'),
      el('div', { class: 'row' }, el('h1', { style: 'flex:1' }, 'Statistik'), yearSelect),
      el('div', { class: 'kpis' },
        el('div', { class: 'kpi' }, el('span', {}, `Umsatz netto ${view.year}`), el('b', {}, formatMoney(s.revenueNet))),
        el('div', { class: `kpi${s.open.overdueCount > 0 ? ' warn' : ''}` }, el('span', {}, 'Offen · davon überfällig'), el('b', {}, formatMoney(s.open.cents)),
          el('span', {}, `${s.open.count} ${s.open.count === 1 ? 'Rechnung' : 'Rechnungen'}${s.open.overdueCount > 0 ? `, überfällig ${formatMoney(s.open.overdueCents)}` : ''}`)),
        el('div', { class: 'kpi' }, el('span', {}, `Stunden ${view.year}`), el('b', {}, `${formatHours(s.hours.own + s.hours.helper)} Std.`), el('span', {}, `davon Helfer ${formatHours(s.hours.helper)} Std.`)),
        currentYear
          ? el('div', { class: 'kpi' }, el('span', {}, `USt ${quarter + 1}. Quartal (bisher)`), el('b', {}, formatMoney(s.vatByQuarter.byInvoice[quarter] ?? 0)))
          : el('div', { class: 'kpi' }, el('span', {}, `USt ${view.year}`), el('b', {}, formatMoney(s.vatByQuarter.byInvoice.reduce((a, b) => a + b, 0))))),
      el('div', { class: 'card stack' },
        el('b', {}, 'Umsatz netto je Monat'),
        el('div', { class: 'chips', role: 'group', 'aria-label': 'Sichtweise' },
          el('button', { class: 'chip', type: 'button', 'aria-pressed': String(view.mode === 'byInvoice'), onclick: () => { view.mode = 'byInvoice'; draw() } }, 'nach Rechnungsdatum'),
          el('button', { class: 'chip', type: 'button', 'aria-pressed': String(view.mode === 'byPayment'), onclick: () => { view.mode = 'byPayment'; draw() } }, 'nach Zahlungseingang')),
        monthChart(s.netByMonth[view.mode], currentYear ? Number(today.slice(5, 7)) - 1 : -1)),
      vatAny
        ? el('div', { class: 'card stack' },
            el('b', {}, 'Umsatzsteuer für die Voranmeldung'),
            el('div', { class: 'scroll' }, el('table', { class: 'tbl' },
              el('thead', {}, el('tr', {}, el('th', {}, 'Quartal'), el('th', { class: 'r' }, 'Rechnung'), el('th', { class: 'r' }, 'Zahlung'))),
              el('tbody', {}, ...[0, 1, 2, 3].map((q) => el('tr', {}, el('td', {}, `${['I', 'II', 'III', 'IV'][q]}${currentYear && q === quarter ? ' (bisher)' : ''}`),
                el('td', { class: 'r' }, formatMoney(s.vatByQuarter.byInvoice[q] ?? 0)), el('td', { class: 'r' }, formatMoney(s.vatByQuarter.byPayment[q] ?? 0))))))),
            el('small', {}, '„Nach Zahlung“ gilt bei Ist-Versteuerung. Welche Sichtweise für dich gilt, weiß deine Steuerberatung.'))
        : null,
      totalKind !== 0
        ? el('div', { class: 'card stack' },
            el('b', {}, 'Wofür bezahlt wird'),
            el('div', { class: 'split', role: 'img', 'aria-label': kinds.map(([l, v]) => `${l} ${percent(v)} %`).join(', ') },
              ...kinds.filter(([, v]) => v > 0).map(([, v, color]) => el('span', { style: `width:${(v / totalKind) * 100}%;background:${color}` }))),
            el('div', { class: 'legend' }, ...kinds.map(([l, v, color]) => el('span', {}, el('i', { style: `background:${color}` }), `${l} ${percent(v)} %`))))
        : null,
      s.topCustomers.length > 0
        ? el('div', { class: 'card stack' },
            el('b', {}, 'Kunden mit dem meisten Umsatz'),
            el('div', { class: 'scroll' }, el('table', { class: 'tbl' },
              el('thead', {}, el('tr', {}, el('th', {}, 'Kunde'), el('th', { class: 'r' }, 'Std.'), el('th', { class: 'r' }, 'Netto'))),
              el('tbody', {}, ...s.topCustomers.map((c) => el('tr', {}, el('td', {}, c.name), el('td', { class: 'r' }, formatHours(c.hours)), el('td', { class: 'r' }, formatMoney(c.net))))))),
            el('b', {}, 'Tätigkeiten'),
            el('div', { class: 'scroll' }, el('table', { class: 'tbl' },
              el('tbody', {}, ...s.byActivity.map((a) => el('tr', {}, el('td', {}, a.text), el('td', { class: 'r' }, formatMoney(a.net))))))))
        : el('p', { class: 'muted' }, `Für ${view.year} gibt es noch keine erstellten Rechnungen.`),
    ))
  }
  draw()
  return root
}
