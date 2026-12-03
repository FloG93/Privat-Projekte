# Rechnung V2 – Designsystem und Schlüsselbildschirme

Umsetzung des Entwurfs „Rechnung Designsystem“ (Claude Design) als reines
HTML/CSS/JS ohne Build. Die laufende App `rechnung/` bleibt unverändert; V2
wird hier vorbereitet und später in `rechnung/css/` und `rechnung/js/ui/`
übernommen. **Absichtlich keine `index.html`** (`pages.yml` würde den Ordner
sonst veröffentlichen). Ansehen: `npm start`, dann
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
