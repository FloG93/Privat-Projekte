/** Hell/Dunkel: eine Einstellung für Baustelle und Büro (localStorage, kein Fachdatum). */
const KEY = 'rechnung-v2.theme'

/** @returns {'hell'|'dunkel'} */
export function getTheme() {
  try {
    const v = localStorage.getItem(KEY)
    if (v === 'hell' || v === 'dunkel') return v
  } catch { /* ohne Speicher */ }
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'dunkel' : 'hell'
}

/** @param {'hell'|'dunkel'} t */
export function setTheme(t) {
  try { localStorage.setItem(KEY, t) } catch { /* ignorieren */ }
}
