# Rechnung V2 – Designsystem und Schlüsselbildschirme

Umsetzung des Entwurfs „Rechnung Designsystem“ (Claude Design) als reines
HTML/CSS/JS ohne Build. Die laufende App `rechnung/` bleibt unverändert; V2
wird hier vorbereitet und später in `rechnung/css/` und `rechnung/js/ui/`
übernommen. Die `index.html` ist die Übersicht der Vorschauseiten; `pages.yml`
veröffentlicht sie unter `/Privat-Projekte/rechnung-v2/`. Lokal ansehen: `npm start`, dann
`http://localhost:8080/rechnung-v2/designsystem.html`.

## Inhalt

| Pfad | Zweck |
| --- | --- |
| `tokens/tokens.json` | **Quelle der Wahrheit** aller Design-Werte (Baustelle/Büro × hell/dunkel, Dichte, Radien, Abstände) |
| `tokens/tokens.css` | Web-Tokens, erzeugt (`npm run tokens`) |
| `android/tokens.xml` | Android-Farben und Maße, erzeugt |
| `css/components.css` | Bausteine (`rz-btn`, `rz-chip`, `rz-tile`, `rz-undo` …), nur `var(--…)` |
| `js/screens.js` | Bildschirme 01, 06, 11 als reine Funktionen (Zustand → HTML) |
| `js/qty.js` | Mengenlogik für 06, DOM-frei und getestet |
| `fonts/` | Space Grotesk und Hanken Grotesk (OFL), WOFF2 inkl. latin-ext („ı“) |
| `designsystem.html` | Showcase: Designsystem + Varianten 1a–1h, hell und dunkel |

## Übernahme in `rechnung/` (läuft in Stufen)

- **Stufe 1 (fertig):** Tokens (`css/tokens.css`, erzeugt), Schriften (WOFF2, lokal),
  `css/v2.css` als Brücke zu den vorhandenen Klassen, Rechnungs-PDF
  (`rechnung/js/pdf.js` ist jetzt der V2-Look; bereits archivierte PDFs bleiben
  unverändert), App-Icon, Favicon, Manifest, Service Worker (`CACHE` v7).
- **Stufe 2 (fertig):** Leiste unten (Baustelle | Büro | Stammdaten) auf dem Handy,
  Zurück als Pille mit Wort, schlanke Kopfzeile; ab 900 px bleibt die Leiste oben.
- **Stufe 3 (fertig):** Bildschirme in den gewählten Formen: Start als **1b**
  (große Kachel mit Pfeil je offener Rechnung, „Neuer Kunde“ gestrichelt, übrige
  Kunden klein), Menge als **1d** (große Zahl, Schnellwahl und Tag als Chips,
  „Hat jemand geholfen?“ im Fuß in Daumenreichweite), Prüfen als **1g** (Betrag
  zuerst, Abhakliste mit Warnpunkt bei Lücken, § 35a nur bei Privatkunden).
  Rückgängig-Hinweis im Fluss oben, Hell/Dunkel im Stammdaten-Blatt,
  Büro am Desktop mit Seitenleiste.
- **Stufe 4 (fertig):** Büro-Bildschirme (Rechnungen, Statistik, Firma, Tätigkeiten,
  Kunden, Sicherung) in den Formen aus `buero.html`: Status-Marken als Pillen
  (offen gestrichelt, bezahlt gefüllt, überfällig getönt, Storno durchgestrichen),
  Kennzahlen-Karten, Diagramm in Smaragd, Felder, Knöpfe und Chips in den Maßen
  der Tokens, Reiter als Pillen. Alles über `css/v2.css`, keine Logik geändert.
- **Offen:** Bedienung mit Handschuh und in praller Sonne am echten Gerät prüfen,
  dann Zusammenführen. Fachlogik und Tests von `rechnung/` sind nicht angefasst
  (nur `openIndexedDbRepo` bekam die Option `dbName`).

## Gemeinsamer Datenbestand

Baustelle (`prototype.html`) und Büro (`buero.html`) arbeiten auf **derselben
Ablage wie die laufende App** (`rechnung/js/repo.js`): atomare Schreibvorgänge,
Änderungsprotokoll mit lückenlosem `seq`, **erstellte Rechnungen unveränderbar**
(`ImmutableError`), Nummer nur einmal vergeben, PDF-Archiv mit SHA-256,
Zwischenstände, verschlüsselte Sicherung. Sie liegt in einer **eigenen
IndexedDB `rechnung-v2`** (ohne IndexedDB im Arbeitsspeicher); die echte
Datenbank `rechnung` bleibt unberührt.

- `js/db.js` öffnet Ablage und `createAppState`, füllt eine leere Ablage mit
  den Demodaten (`js/seed.js`, Felix GmbH, über `issueInvoice` erzeugt, mit PDFs).
  Beide Seiten melden Änderungen über BroadcastChannel und laden neu.
- `js/issue-v2.js`: Rechnung erstellen und stornieren mit PDF im V2-Look,
  danach Zwischenstand – wie `ui/issue.js` der App. „PDF“/„Teilen“ liefern
  immer das **archivierte** Original.
- Büro-Aktionen sind reine Funktionen, die `Change[]` liefern
  (`js/buero-logic.js`); Baustelle rechnet mit `positionFromEntry`,
  `helperPosition`, `invoiceTotals`, `validateIssue` der App (`js/flow.js`).
- Nur der Bedienzustand (Schritt, Entwurf, Rückgängig) liegt in `localStorage`
  `rechnung-v2.ui`, Hell/Dunkel in `rechnung-v2.theme`.
- Einzige Änderung an der echten App: `openIndexedDbRepo` nimmt optional
  `dbName` (Vorgabe unverändert), `CACHE` in `sw.js` auf v4.
- „Beispieldaten zurücksetzen“: Stammdaten-Blatt (Baustelle) oder Büro → Sicherung.
- Tests (`tests/buero-logic.test.mjs`) laufen auf der Ablage: Zahlung, Storno,
  Unveränderbarkeit, Protokoll, Sicherung samt Prüfen/Einspielen, Zwischenstände.

## Prototyp 01–12 (gewählt: 1b, 1d, 1g)

`prototype.html` ist die klickbare Baustellen-Strecke. Daten liegen in der
gemeinsamen Ablage (`rechnung-v2`); Neuladen stellt den Schritt wieder
her; Stammdaten → „Beispieldaten zurücksetzen“ setzt alles zurück.

- 01 Start (1b, leer = 1c, Suche ab 8 Kunden) · 02 Neuer Kunde · 03 Rechnung
  (Tage, Summen, „Wie beim letzten Mal“, Position antippen = ändern/löschen) ·
  04 Art · 05 Eintrag (+ Neu) · 06 Menge + Tag (1d) · 08 Helfer · 09 Stammdaten-
  Blatt (Kunden, Tätigkeiten mit Preis, Hell/Dunkel) · 10 Tagesabschluss ·
  11 Prüfen (1g, Warnpunkt bei Lücken) · 12 Fertig.
- **07 entfällt als Bildschirm:** „Hat jemand geholfen?“ steht unten auf 06.
- Rückgängig 8 s unter der Frage; bei Helfern nimmt es beide Zeilen zurück.
- Logik DOM-frei in `js/flow.js` (getestet), Bildschirme in `js/proto-screens.js`.
- Noch ohne PDF (12 zeigt einen Hinweis), ohne Büro 13–18 und ohne Datenablage
  in IndexedDB; Kunden ändern/sperren fehlt im Blatt.

## Büro 13–18

`buero.html` (Handy: Leiste unten und Reiter oben; ab 900 px: Seitenleiste).
Benutzt die **Fachlogik der laufenden App unverändert** (`rechnung/js/`:
`model`, `calc`, `stats`, `privacy`, `backup`, `crypto`, `format`) – V2 ersetzt
nur die Oberfläche. (jetzt gemeinsam mit der Baustelle, siehe oben).

- 13 Rechnungen: Filter, Jahr, Status-Marken, PDF/Teilen, Zahlung erfassen und
  zurücknehmen, Stornieren (auch „und neu erstellen“) mit Rückfrage, offene
  löschen. Erstellte Rechnungen bieten nie „Bearbeiten“.
- 14 Statistik: Kennzahlen, Umsatz je Monat (nach Rechnungs- oder Zahlungsdatum,
  mit Tabelle), USt je Quartal, Anteile, Top-Kunden, Tätigkeiten.
- 15 Firma (IBAN-Prüfung, Besteuerung ab Datum, Schalter) · 16 Tätigkeiten
  (Art, Steuersatz, § 35a, Helfer-Satz) · 17 Kunden (sperren, Löschen erst nach
  8 Jahren, Datenauszug).
- 18 Sicherung: Erinnerung, echte Verschlüsselung (PBKDF2 + AES-GCM), Prüfen und
  Einspielen, Zwischenstände, Gerätestatus.
- Logik in `js/buero-logic.js`, getestet.
- Noch offen: Service Worker für V2, Zahlungen teilweise ändern, Kunden-Nummern.

## Rechnungs-PDF (A4)

`js/pdf-v2.js` zeichnet das PDF im neuen Look. Es nimmt denselben `PdfModel`
(`rechnung/js/pdf-model.js`) wie die laufende App, also **dieselben Zahlen und
Pflichtangaben** (Anschriften, Steuernummer, Nummer, Datum, Leistungszeitraum,
Netto je Satz, § 35a-Kasten mit Hinweis auf unbare Zahlung, Aufbewahrungshinweis,
Bankverbindung, Zahlungsziel, Storno-Bezug). Maße und Anschriftfeld bleiben
nach DIN 5008 unverändert, Seitenumbruch und Fußzeile auch.

Neuer Look: Smaragd-Kopfband und Farbquadrat vor dem Firmennamen · Titel mit
kurzer Farblinie · getönte Tabellenkopfzeile · Gruppen mit Farbmarke · der
Gesamtbetrag als Farbfläche · § 35a-Kasten getönt mit Farbbalken · Fußlinie in
Smaragd. Stornorechnungen sind grau statt grün.

- Büro 13: „PDF“ öffnet, „Teilen“ übergibt die echte Datei (Teilen-Menü oder
  Download). Im Prototyp wird sie frisch erzeugt; in der App kommt sie aus dem
  Archiv (`pdfs`, SHA-256), nie neu.
- Schrift bleibt **Noto Sans** (OFL, deckt „ı“ und „€“ ab). Hanken Grotesk gibt es
  hier nur als variable WOFF2, jsPDF braucht statische TTF. Wer die Hausschrift
  im PDF will, legt statische TTF unter `rechnung/vendor/fonts/` ab.
- Beispiele (Privat mit § 35a und Helfern, Firma, Storno, mehrseitig mit „ı“/„Ł“):
  `pdf-beispiele/`, neu erzeugen mit `node tools/make-sample-pdfs.mjs <Ordner>`.
- Noch offen: Logo und Briefpapier-Elemente (es gab kein Logo), PDF/A, E-Rechnung.

## App-Icon und Favicon

Zeichen: weißer Kassenbon mit Zackenkante auf Smaragd (#0E7A52), die kurze dicke
Zeile steht für den Gesamtbetrag. Es gab kein Logo, das Zeichen ist neu und
bleibt in der Formfamilie des bisherigen Icons.

- `icons/icon.svg` (abgerundet) und `icons/icon-maskable.svg` (randlos, Motiv auf
  68 % verkleinert: bleibt in der Sicherheitszone, die Android als Kreis zuschneidet)
- PNG: `icon-192`, `icon-512`, `icon-192-maskable`, `icon-512-maskable`,
  `apple-touch-icon` (180, randlos), `favicon-32`, `favicon-48`; SVG-Favicon
  `favicon.svg`
- `manifest.webmanifest` (Themenfarbe Smaragd) und die Kopfzeilen der drei
  Seiten sind eingetragen.
- Neu rendern nach Änderung der SVG: `npx --yes -p playwright node tools/make-icons.mjs`
  (Playwright nur als Hilfsprogramm).
- Beim Übernehmen in `rechnung/`: Dateien kopieren, `manifest.webmanifest`
  und `<link>`-Zeilen anpassen, **`CACHE` in `rechnung/sw.js` hochzählen** und neue
  Icons in `ASSETS` eintragen.

## Varianten

01: **1a** 2er-Raster mit Suchfeld ab 8 Kunden · **1b** große Kachel je offener
Rechnung · **1c** leerer Zustand. 06: **1d** gestapelt · **1e** große Zahl in
Karte. 11: **1f** Beleg-Karte (Privat, § 35a) · **1g** Betrag zuerst + Abhakliste
· **1h** wie 1g für Firmenkunden.

## Vorbereitung für Android und React

- **Ein Werte-Satz:** `tokens.json` ändern, `npm run tokens` ausführen. Der Test
  schlägt fehl, wenn die erzeugten Dateien veraltet sind.
- **React:** `tokens.json` direkt importieren oder `tokens.css` verwenden. Die
  Bildschirme sind Funktionen `Zustand → Ansicht`; Ereignisse hängen an
  `data-act` (dec, inc, quick, day, save, undo). Jede Funktion wird zu einer
  Komponente, `qty.js` bleibt unverändert.
- **Android (Compose/XML):** `android/tokens.xml` liefert Farben je Thema
  (`rz_bs_hell_accent` …) und Dichte-Maße in dp. rgba-Werte (Büro-Linien)
  fehlen dort bewusst und müssen mit Alpha nachgebaut werden.
- **Web/PWA zuerst:** wahrscheinlichster Weg; Plattformwahl bleibt offen.

## Abweichungen vom Briefing

- Kopfleiste entfällt: Baustelle | Büro | Stammdaten als untere Leiste, oben nur
  Zurück und die Frage. Hell/Dunkel gehört ins Stammdaten-Blatt (09), der
  Offline-Status steht als Pille nur auf 01.
- „Hat jemand geholfen?“ steht unten auf 06 statt auf einem eigenen Bildschirm
  07. „Nein, speichern“ kostet keinen zusätzlichen Tipp, „Ja“ öffnet 08.
- Rückgängig-Hinweis steht im Fluss unter der Frage und verdeckt keinen Knopf.
- Prüfen (11) in 1g als Abhakliste; fehlt etwas, wird aus dem Haken ein
  Warnpunkt (noch nicht gebaut, nur Vorschlag).
- Schrift: PDF bleibt vorerst bei Noto Sans, bis geprüft ist, dass Hanken
  Grotesk als TTF „ı“ und „€“ abdeckt.

## Noch offen

Bildschirme 02–05, 07–10, 12, Büro (13–18), PDF-Layout, App-Icon; Anbindung an
`rechnung/js/ui/`; Service-Worker-Einträge und `CACHE`-Version, sobald Dateien
in `rechnung/` wandern. Entwurf wurde ohne die Bildschirmfotos des Briefings
erstellt.
