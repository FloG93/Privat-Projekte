/** Erzeugt Plattform-Dateien aus tokens.json (Aufruf: node tools/build-tokens.mjs). Reine Funktionen, kein Dateizugriff. */

/** @typedef {Record<string, string>} Dict */
/** @typedef {{ base: Dict, density: Record<string, Dict>, themes: Record<string, Dict> }} Tokens */

/** @param {Dict} d @param {string} pad */
const lines = (d, pad = '  ') => Object.entries(d).map(([k, v]) => `${pad}--${k}: ${v};`).join('\n')

/** @param {Tokens} t */
export function toCss(t) {
  const out = [
    '/* GENERIERT aus tokens.json (node tools/build-tokens.mjs) – nicht von Hand ändern.',
    '   Anwendung: <html data-rt="bs-hell"> | bs-dunkel | bu-hell | bu-dunkel.',
    '   bs = Baustelle (groß, harter Kontrast), bu = Büro (ruhiger, dichter). */',
    '',
    `[data-rt] {\n${lines(t.base)}\n}`,
  ]
  for (const [key, d] of Object.entries(t.density)) out.push(`\n[data-rt^="${key}"] {\n${lines(d)}\n}`)
  for (const [key, d] of Object.entries(t.themes)) out.push(`\n[data-rt="${key}"] {\n${lines(d)}\n}`)
  out.push(`
/* Fokus und Bewegung */
[data-rt] button:focus-visible,
[data-rt] a:focus-visible,
[data-rt] input:focus-visible { outline: var(--focus-w) solid var(--focus); outline-offset: 3px; }
@media (prefers-reduced-motion: reduce) { [data-rt] * { transition: none !important; animation: none !important; } }
`)
  return out.join('\n')
}

/** @param {string} v */
const isColor = (v) => /^#[0-9a-f]{6}$/i.test(v)

/** @param {Tokens} t */
export function toAndroid(t) {
  const out = ['<?xml version="1.0" encoding="utf-8"?>', '<!-- GENERIERT aus tokens.json (node tools/build-tokens.mjs). rgba()-Werte stehen nur im Web-CSS. -->', '<resources>']
  for (const [key, d] of Object.entries(t.themes)) {
    out.push(`  <!-- ${key} -->`)
    for (const [k, v] of Object.entries(d)) if (isColor(v)) out.push(`  <color name="rz_${key.replace('-', '_')}_${k.replace(/-/g, '_')}">${v}</color>`)
  }
  for (const [key, d] of Object.entries(t.density)) {
    out.push(`  <!-- Dichte ${key} (px = dp) -->`)
    for (const [k, v] of Object.entries(d)) if (/^\d+(px)$/.test(v)) out.push(`  <dimen name="rz_${key}_${k.replace(/-/g, '_')}">${v.replace('px', 'dp')}</dimen>`)
  }
  out.push('</resources>', '')
  return out.join('\n')
}

