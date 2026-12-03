# pdf.js

PDF-Anzeige im Browser, unverändert von [pdf.js](https://github.com/mozilla/pdf.js)
(`pdfjs-dist`, Ordner `legacy/build/`, Version in `VERSION`, Lizenz Apache-2.0 in
`LICENSE`). Die Rechnungs-Vorschau (`js/ui/pdf-preview.js`) lädt `pdf.min.mjs` erst,
wenn „Vorschau" geöffnet wird; der Worker `pdf.worker.min.mjs` rechnet im Hintergrund.
Die „legacy"-Fassung läuft auch auf älteren Handys.

Aktualisieren: `npm pack pdfjs-dist@<Version>`, die zwei Dateien aus `legacy/build/`
kopieren, `VERSION` anpassen, in `rechnung/` eine Vorschau öffnen.
