/**
 * Die gerade entstehende Position (gewählter Eintrag, Menge, Datum, Helfer)
 * liegt im sessionStorage. Entlädt das Handy den Tab mitten im Schritt, ist
 * die Auswahl nach dem Neuladen wieder da. Kein DOM – testbar.
 */

export const DRAFT_KEY = 'rechnung.position-draft'

/**
 * @typedef {object} PositionDraft
 * @property {string} invoiceId
 * @property {import('../../model.js').CatalogEntry} entry
 * @property {boolean} newEntry Eintrag ist neu (noch nicht im Katalog)
 * @property {number} quantity
 * @property {string} date
 * @property {1 | 2 | 3} helperCount
 * @property {number} helperHours
 */
/** @typedef {Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>} DraftStorage */

/** @returns {DraftStorage | null} */
function defaultStorage() {
  try {
    return globalThis.sessionStorage ?? null
  } catch {
    return null
  }
}

/**
 * @param {PositionDraft} draft
 * @param {DraftStorage | null} [storage]
 */
export function savePositionDraft(draft, storage = defaultStorage()) {
  try {
    storage?.setItem(DRAFT_KEY, JSON.stringify(draft))
  } catch {
    // Bequemlichkeit – ohne Speicher geht nur der Zwischenstand verloren.
  }
}

/**
 * @param {string} invoiceId
 * @param {DraftStorage | null} [storage]
 * @returns {PositionDraft | null}
 */
export function loadPositionDraft(invoiceId, storage = defaultStorage()) {
  try {
    const text = storage?.getItem(DRAFT_KEY)
    if (!text) return null
    const draft = JSON.parse(text)
    if (draft?.invoiceId !== invoiceId || typeof draft.entry !== 'object' || draft.entry === null || typeof draft.quantity !== 'number') return null
    return draft
  } catch {
    return null
  }
}

/** @param {DraftStorage | null} [storage] */
export function clearPositionDraft(storage = defaultStorage()) {
  try {
    storage?.removeItem(DRAFT_KEY)
  } catch {
    // siehe oben
  }
}
