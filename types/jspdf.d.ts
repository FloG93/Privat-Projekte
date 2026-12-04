/**
 * Minimale Typen für jsPDF (rechnung/vendor/jspdf, Version 2.5.2).
 *
 * jsPDF kommt als fertige UMD-Datei ohne Typen und legt `window.jspdf` an. Hier
 * steht genau das, was die Rechnungs-App aufruft – nicht mehr. Wer eine weitere
 * Methode braucht, ergänzt sie; die Wahrheit bleibt die Bibliothek selbst.
 */

interface JsPdfDoc {
  setFont(name: string, style?: 'normal' | 'bold' | 'italic'): JsPdfDoc
  setFontSize(size: number): JsPdfDoc
  setLineHeightFactor(factor: number): JsPdfDoc
  setTextColor(gray: number): JsPdfDoc
  setTextColor(r: number, g: number, b: number): JsPdfDoc
  setDrawColor(gray: number): JsPdfDoc
  setDrawColor(r: number, g: number, b: number): JsPdfDoc
  setFillColor(r: number, g: number, b: number): JsPdfDoc
  setLineWidth(width: number): JsPdfDoc
  text(text: string | string[], x: number, y: number, options?: { align?: 'left' | 'right' | 'center'; angle?: number }): JsPdfDoc
  /** Deckkraft (Erweiterung „GState“); im Testmodus fürs Wasserzeichen. */
  GState?: new (options: { opacity?: number }) => unknown
  setGState?(state: unknown): JsPdfDoc
  line(x1: number, y1: number, x2: number, y2: number): JsPdfDoc
  rect(x: number, y: number, w: number, h: number, style?: 'F' | 'S' | 'FD'): JsPdfDoc
  addPage(): JsPdfDoc
  setPage(page: number): JsPdfDoc
  getNumberOfPages(): number
  splitTextToSize(text: string, maxWidth: number): string[]
  getTextWidth(text: string): number
  setProperties(properties: { title?: string; subject?: string; author?: string; creator?: string }): JsPdfDoc
  output(type: 'blob'): Blob
  output(type: 'arraybuffer'): ArrayBuffer
  addFileToVFS(fileName: string, base64: string): JsPdfDoc
  addFont(fileName: string, fontName: string, fontStyle: 'normal' | 'bold'): string
  save(fileName: string): JsPdfDoc
}

interface JsPdfConstructor {
  new (options: { orientation: 'portrait'; unit: 'mm'; format: 'a4'; compress?: boolean }): JsPdfDoc
}

interface Window {
  jspdf?: { jsPDF: JsPdfConstructor }
}
