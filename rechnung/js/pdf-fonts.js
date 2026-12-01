/**
 * Lädt die PDF-Schrift (Noto Sans) als Base64 für jsPDF. Die Dateien liegen
 * unter `vendor/fonts/` und werden vom Service Worker für den Offline-Betrieb
 * vorgehalten. Einmal geladen, bleibt das Ergebnis im Speicher.
 */

/** @typedef {{ regular: string, bold: string }} PdfFonts */

/** @type {Promise<PdfFonts> | null} */
let cache = null

/**
 * @param {ArrayBuffer} buffer
 * @returns {string}
 */
export function toBase64(buffer) {
  const bytes = new Uint8Array(buffer)
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  }
  return btoa(binary)
}

/**
 * @param {URL} url
 * @returns {Promise<string>}
 */
async function loadBase64(url) {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`Die PDF-Schrift konnte nicht geladen werden (${response.status}).`)
  return toBase64(await response.arrayBuffer())
}

/** @returns {Promise<PdfFonts>} */
export function loadPdfFonts() {
  cache ??= Promise.all([
    loadBase64(new URL('../vendor/fonts/NotoSans-Regular.ttf', import.meta.url)),
    loadBase64(new URL('../vendor/fonts/NotoSans-Bold.ttf', import.meta.url)),
  ])
    .then(([regular, bold]) => ({ regular, bold }))
    .catch((error) => {
      cache = null
      throw error
    })
  return cache
}
