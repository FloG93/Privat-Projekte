/**
 * Lucide-Icons (ISC-Lizenz), 24 px, Strich 2,2 – nur die für die Leiste unten
 * gebrauchten. Gibt SVG-Elemente zurück (kein innerHTML).
 */

/** @type {Record<string, string[]>} */
const PATHS = {
  back: ['m15 18-6-6 6-6'],
  hammer: ['M2 22v-5l5-5 5 5-5 5z', 'M9.5 14.5 16 8', 'm17 2 5 5-.5.5a3.53 3.53 0 0 1-5 0 3.53 3.53 0 0 1 0-5L17 2'],
  briefcase: ['M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16', 'M4 7h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2z'],
  database: ['M3 5v14a9 3 0 0 0 18 0V5', 'M3 12a9 3 0 0 0 18 0'],
}

const NS = 'http://www.w3.org/2000/svg'

/**
 * @param {'back' | 'hammer' | 'briefcase' | 'database'} name
 * @param {number} [size]
 * @returns {SVGSVGElement}
 */
export function icon(name, size = 24) {
  const svg = document.createElementNS(NS, 'svg')
  for (const [k, v] of Object.entries({ width: String(size), height: String(size), viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '2.2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) svg.setAttribute(k, v)
  if (name === 'database') {
    const e = document.createElementNS(NS, 'ellipse')
    for (const [k, v] of Object.entries({ cx: '12', cy: '5', rx: '9', ry: '3' })) e.setAttribute(k, v)
    svg.append(e)
  }
  for (const d of PATHS[name] ?? []) {
    const p = document.createElementNS(NS, 'path')
    p.setAttribute('d', d)
    svg.append(p)
  }
  return svg
}
