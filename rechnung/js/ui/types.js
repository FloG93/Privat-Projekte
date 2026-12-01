/**
 * Gemeinsame Typen der Ansichten.
 *
 * @typedef {import('../model-legacy.js').AppState} AppState
 *
 * @typedef {object} Ctx
 * @property {AppState} state Der Zustand; Ansichten ändern ihn direkt …
 * @property {() => void} save … und rufen danach `save()`.
 * @property {(route: 'neu' | 'rechnungen' | 'stammdaten') => void} go Wechselt die Ansicht
 * @property {() => void} refresh Zeichnet die aktuelle Ansicht neu
 * @property {(text: string) => void} notify Zeigt kurz eine Meldung
 */

export {}
