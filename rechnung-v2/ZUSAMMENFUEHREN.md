# Rechnung V2 zusammenführen – Unterlagen

Branch `RechnungsAppV2` → `main`. Der Branch liegt direkt auf dem aktuellen `main`
(a802c75), es gibt keine Konflikte. **Nicht squashen nötig, aber auch nicht
verboten:** Die Regel zum Poster-Release-Commit betrifft diesen Branch nicht.

## Was sich für die Nutzer ändert

- Neues Aussehen der App: Smaragd, Space Grotesk und Hanken Grotesk, Baustelle
  (groß, harter Kontrast) und Büro (ruhiger) aus **einer** Token-Familie, hell und
  dunkel.
- Handy: Leiste unten **Baustelle | Büro | Stammdaten**, „Zurück“ als Pille mit
  Wort, Hell/Dunkel im Stammdaten-Blatt statt in der Kopfzeile. Desktop: Navigation
  oben, im Büro Seitenleiste.
- Start (1b), Menge (1d), Prüfen (1g) in den abgestimmten Formen. Rückgängig-Hinweis
  steht im Fluss und verdeckt keinen Knopf.
- Neues Rechnungs-PDF (Smaragd-Look, gleiche Pflichtangaben). Schon erstellte
  Rechnungen behalten ihr archiviertes PDF unverändert.
- Neues App-Icon, Favicon, Themenfarbe.

## Was sich **nicht** ändert

Fachlogik (`calc`, `model`, `taxmode`, `stats`, `privacy`, `backup`, `crypto`,
`migrate`, `pdf-model`), Datenbank `rechnung` (Version 1, kein Umbau), Datenformat,
Sicherungsdateien, Routen. Die Unit-Tests von `rechnung/` sind unverändert grün.

## Änderungen an `rechnung/` im Überblick

| Bereich | Dateien |
| --- | --- |
| Design-Tokens, Schriften, Brücke | `css/tokens.css` (erzeugt), `css/fonts.css`, `css/v2.css`, `vendor/fonts/*.woff2` + Lizenzen |
| Schale | `index.html`, `js/main.js` (setzt `body[data-rt]`), `js/ui/bottom-nav.js`, `js/ui/icons.js` |
| Baustelle | `ui/baustelle/start.js`, `finish.js` (Prüfen), `position-steps.js` (Fuß), `common.js` (Zurück), `master-sheet.js` (Hell/Dunkel) |
| Büro | `ui/buero/invoices.js` (nur Status-Klasse), sonst CSS |
| PDF | `js/pdf.js` (neuer Look, gleicher `PdfModel`) |
| GiroCode | `js/girocode.js` (EPC-Inhalt, UTF-8), Zeichnen in `js/pdf.js`, QR-Bibliothek `vendor/qrcode/` (MIT), Schalter in Büro → Firma |
| PDF-Vorschau | `ui/pdf-preview.js` + `css/pdf-preview.css`, zeigt die echte PDF-Datei mit pdf.js (`vendor/pdfjs/`, Apache-2.0) im Vollbild; Knopf „Vorschau“ in Prüfen, Fertig und Büro → Rechnungen |
| Icons | `icons/*.png`, `favicon.svg`, `manifest.webmanifest` |
| Ablage | `js/repo.js`: `openIndexedDbRepo` nimmt optional `dbName` (Vorgabe `rechnung`) |
| Offline | `sw.js` (`CACHE` v3 → v11, neue Dateien in `ASSETS`), `tests/sw.test.mjs` (prüft auch WOFF2) |

Außerdem im Repo: `rechnung-v2/` (Entwurf, Prototypen, **Quelle der Tokens**),
`tools/build-tokens.mjs`, `tools/make-icons.mjs`, `tools/make-sample-pdfs.mjs`,
Test-Job `rechnung-v2` in `tests.yml`, Abschnitt in `CLAUDE.md`.

## Was geprüft ist

- `npm run check` grün (Typen, alle Unit-Tests, Verweise).
- Im Browser (Chromium) bei 390 und 1280 px: Baustellen-Strecke bis „Rechnung
  erstellen“, alle sechs Büro-Ansichten, Zahlung, Storno, Sicherung, PDF öffnen;
  keine Konsolenfehler, kein seitlicher Überlauf.
- **Veröffentlichungsform nachgebaut** (wie `pages.yml`: nur `rechnung/` und
  `shared/`, ohne Tests, unter `/Privat-Projekte/`): Service Worker installiert,
  App und Schriften laufen **offline**.
- **Update vom alten Stand** (`main` mit Cache v3 → neue Dateien): Cache v3 wird
  durch v11 ersetzt, vorhandene Daten bleiben sichtbar, kein Fehler.
- `rechnung-v2/` wird als Vorschau veröffentlicht (`index.html` mit Übersicht, eigene
  Testdaten in IndexedDB `rechnung-v2`); `rechnung/` importiert nichts daraus.

## Bekannte Grenzen (bewusst offen)

- **Nicht am echten Gerät geprüft:** Bedienung mit Handschuh, praller Sonne,
  iPhone/Android, „Teilen“-Menü, Installation, Safari-Eigenheiten. Vor dem
  Zusammenführen einmal auf dem Handy durchspielen (Liste unten).
- PDF-Schrift bleibt Noto Sans (Hanken Grotesk nur als variable WOFF2 vorhanden).
- Die V2-Prototypen (`prototype.html`, `buero.html`) bleiben Entwurfswerkzeug mit
  Demodaten in der eigenen Datenbank `rechnung-v2`.
- Keine Statistik- oder Tabellen-Umbauten über das Aussehen hinaus.

## Prüfliste fürs Handy (vor dem Zusammenführen)

1. App neu laden. Ab Cache v13 meldet die App ein Update selbst („Neue Version der
   App ist da“ → Neu laden); davor zweimal öffnen. Vorhandene Rechnungen und Kunden da?
2. Baustelle: Kunde → Position (Arbeit mit „Ja, Helfer“, Material) → Rückgängig →
   „Für heute fertig“ → Prüfen → „Vorschau“ (Vollbild, Zoom +/−, Schließen mit Knopf
   und mit der Zurück-Taste) → Rechnung erstellen → PDF teilen. Vorschau prüfen
   (Umlaute, „ı“, €, § 35a-Kasten). Büro → Rechnungen → „Vorschau“ → Drucken.
   GiroCode auf einer neuen Rechnung mit der eigenen Banking-App scannen:
   Empfänger, IBAN, Betrag und Verwendungszweck richtig? (Nicht überweisen.)
   Teilen per WhatsApp und per Mail: kommt der Begleittext mit? Sonst aus der
   Zwischenablage einfügen. Gefahrlos im Testmodus (`…/rechnung/?test`,
   Einstellungen → Über die App → Testmodus öffnen): Büro → überfällige Rechnung → „Erinnerung schicken“
   → Vermerk „Erinnert am …“, Rückgängig. Android: Vibrieren beim Speichern
   (Einstellungen → Darstellung → Vibrieren an/aus).
   Einstellungen: Ampel oben antippen → springt ins Feld; Hell/Dunkel/Wie das
   Handy; „Nach Update suchen“; Leiste unten mit vier Punkten auch mit Handschuh?
3. Mit Handschuh: Knöpfe und Kacheln treffsicher? Lesbar in der Sonne (hell) und
   mit schwarzem Grund (dunkel)?
4. Büro: Zahlung erfassen und zurücknehmen, Storno einer Testrechnung, Statistik,
   Sicherung erstellen und prüfen. Ablage (im Testmodus): „Alle ablegen“ → öffnet das
   Teilen-Menü mit mehreren PDFs → Drive → Ordner wählen → kommen alle an?
   Fertig-Bildschirm „Im Archiv ablegen“. Sicherung → ZIP erstellen → speichern →
   in der Dateien-App öffnen (Excel-Liste lesbar?). Komplettsicherung: öffnet jetzt
   das Teilen-Menü (Drive) statt nur herunterzuladen? Danach „Sicherung prüfen …“
   mit der Datei aus Drive.
5. Flugmodus: App starten, Position erfassen.
6. Hell/Dunkel im Stammdaten-Blatt, Querformat, 320 px schmales Gerät.

## Nach dem Zusammenführen

- Bei jeder weiteren Dateiänderung in `rechnung/` `CACHE` in `sw.js` hochzählen.
- Design-Werte nur in `rechnung-v2/tokens/tokens.json` ändern, dann `npm run tokens`.
- Entscheiden, ob `rechnung-v2/pdf-beispiele/` (Demo-PDFs, 376 KB) im Repo bleiben soll.
- Optional später: Büro-Seitenleiste und Kartenformen weiter angleichen, statische
  Hanken-Grotesk-TTF für das PDF.
