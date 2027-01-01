# CLAUDE.md

Private Web-Projekte: `Travel-Map-Generator/`, `raum/` (Raumrechner),
`poster/` (Musik-Poster-Generator), `bodennivel/` (Ausgleichsmassen-Rechner)
und `rechnung/` (Rechnungen mit Führungsmodus und Umsatzsteuer). Übersicht und Aufbau: `README.md`.
Gemeinsamer Code: `shared/`.

## Regeln, die überall gelten

- Reines HTML/CSS/JavaScript (ES-Module), **kein Build-Schritt, keine
  npm-Pakete im Repo**. Fremdbibliotheken liegen unverändert in
  `<Projekt>/vendor/<name>/` samt Lizenz und `VERSION`. Hilfsprogramme
  (TypeScript, Playwright, Python) laufen über `npx`/`pip`, nie als
  Abhängigkeit im Repository.
- Code-Kommentare und Dokumentation auf **Deutsch**, Bezeichner im Code
  **englisch**. Commit-Betreff deutsch im Imperativ.
- Nur relative Pfade (läuft lokal mit `python3 -m http.server` und auf GitHub
  Pages unter `/Privat-Projekte/`). Design und Hell/Dunkel aus `shared/`.
- Jeder Ordner mit einer `index.html` wird von `pages.yml` veröffentlicht:
  **`index.html` erst anlegen, wenn die Seite vorzeigbar ist.**
- Browser-Speicher: Schlüssel mit dem Projektnamen beginnen
  (`travel-map-generator.…`), Hell/Dunkel steht für alle in
  `privat-projekte.theme`.
- Typsicherheit ohne Build: öffentliche Funktionen bekommen JSDoc-Typen,
  `npm run typecheck` prüft sie mit `tsc --noEmit` (`tsconfig.json`,
  `checkJs`, `strict`).
- Vor jedem Commit `npm run check` laufen lassen (Typen, Unit-Tests,
  Verweis-Prüfung). Neue Tests gehören nach `<Projekt>/tests/` und in
  `package.json` sowie `tests.yml`.
- Ohne Build meldet nichts einen falschen Pfad. `tools/check-links.mjs` prüft
  deshalb jeden `href`, `src` und Import – neue Verweisarten dort ergänzen,
  statt den Test zu umgehen.

## Travel-Map-Generator

**Vor jeder Arbeit lesen:** `Travel-Map-Generator/PLAN.md` (nächster
Meilenstein) und `ARCHITECTURE.md` (Festlegungen und Grenzen). Die Reihenfolge
der Meilensteine ist verbindlich: M0 ist fertig, als Nächstes kommt M1.

- **Keylos zuerst.** Jeder Provider (Karte, Routing, Geocoding, Höhe, Wetter)
  braucht einen funktionierenden Weg ohne API-Key. Was einen Key braucht, wird
  in der Oberfläche ausgegraut – es scheitert nie erst beim Klick. Keys stehen
  ausschließlich im `localStorage` des Nutzers, niemals im Repository.
- **Die Zeitachse ist eine reine Funktion.** `stateAt(project, t)` kennt keine
  Wanduhr und kein `requestAnimationFrame`. Vorschau und Export rufen dieselbe
  Funktion, sonst sieht das Video anders aus als die Vorschau und Frames lassen
  sich nicht testen.
- **Routen-Geometrie wird im Projekt gespeichert**, nicht bei jedem Öffnen neu
  angefragt: sonst hängt ein fertiges Video am Tageskontingent eines
  Gratis-Dienstes.
- **Motorrad gibt es bei den Gratis-Anbietern nicht** (GraphHopper nur auf
  Anfrage, ORS gar nicht). Es wird als Auto-Profil mit „Autobahnen vermeiden"
  plus Vorliebe für kurvige Strecken abgebildet, und die Oberfläche sagt das
  offen. Nicht stillschweigend als echtes Motorrad-Routing ausgeben.
- **MapLibre-Fallstricke** (beide stehen in `ARCHITECTURE.md`, Abschnitt 6a):
  `setWorkerUrl()` ausdrücklich setzen, und `preserveDrawingBuffer` gehört in
  `canvasContextAttributes` und lässt sich nachträglich nicht ändern.
- MapLibre aktualisieren nur nach
  `Travel-Map-Generator/vendor/maplibre-gl/README.md`, danach `npm run check`:
  Zwischen großen Versionen wandern Optionen, und das findet nur der Typprüfer.

## Raumrechner und Poster-Generator (`raum/`, `poster/`)

Beide stammen aus dem Repo `FloG93/Arbeit` und sind dort ohne JSDoc-Typen
gewachsen. Sie sind deshalb von der strengen Typprüfung ausgenommen
(`tsconfig.json`, `exclude`). Neue Dateien in diesen Ordnern trotzdem mit Typen
schreiben; geändert wird behutsam, beides läuft im Alltag.

- **Alle Apps liegen auf derselben Herkunft** (`flog93.github.io`) – auch die
  Kopien in `Arbeit`, solange es sie gibt. Jeder Service Worker beantwortet nur
  die eigenen Pfade (`SHELL`) und löscht beim Aktivieren nur Caches mit dem
  eigenen Präfix. Der Raumrechner hier heißt deshalb `pp-raumrechner-…`, nicht
  `raumrechner-…`. **Bei jeder Dateiänderung die `CACHE`-Version in `raum/sw.js`
  hochzählen** und neue Dateien in `ASSETS` eintragen.
- **Service Worker suchen nur im eigenen Cache** (`caches.open(CACHE)` → `match`),
  nie mit `caches.match()`: Das durchsucht alle Caches der Herkunft, und BodenNivel
  speichert dieselben `shared/`-Dateien. Seine alte `theme.js` (ohne `setTheme`)
  kam zuerst – die Rechnung-App startete danach bei jedem Öffnen nicht mehr.
  **Ändert sich etwas in `shared/`, die `CACHE`-Version jeder App hochzählen, die
  die Datei in `ASSETS` hat** (Rechnung, BodenNivel).
- `localStorage` und IndexedDB hängen an der Herkunft, nicht am Pfad: Schlüssel
  wie `raumrechner.v2` teilt sich der Raumrechner hier mit seinem Original in
  `Arbeit`. Datenformate nur abwärtskompatibel ändern.
- Der Poster-Generator hat **zwei Kanäle**: `/poster/` aus dem Commit in
  `poster/release.json`, `/poster/beta/` aus dem aktuellen Stand. Der Release-
  Stand `80d0611` ist ein echter Commit dieser Historie und darf **nie
  umgeschrieben, zusammengefasst (squash) oder durch Rebase verändert werden**,
  sonst verliert der Release-Kanal seinen Stand. Freigeben: `release.json`
  auf einen neuen Commit zeigen lassen, Version eintragen.
- Zahlenfelder im Raumrechner als `type="text" inputmode="decimal"` mit
  `parseNum`/`inputNum` (deutsches Komma) – `type="number"` verschluckt das
  Komma und macht aus 2,75 m eine Raumhöhe von 275 m.

## BodenNivel (`bodennivel/`)

Entwurf und Begründung: `docs/superpowers/specs/2026-11-23-bodennivel-design.md`,
Umsetzungsplan daneben unter `plans/`. Fachlogik (`js/calc.js`, `grid.js`,
`format.js`, `store.js`) ist DOM-frei und getestet; `js/ui/` zeichnet nur.

- **Rohwerte bleiben unverändert.** Der Laser-Versatz wird beim Rechnen
  angewandt (`corrected()`), nie in gespeicherte Messwerte geschrieben.
- Speicher-Schlüssel `bodennivel.v1`; Datenformat nur abwärtskompatibel
  ändern (`migrate()` in `store.js`). Importdateien werden streng geprüft.
- Zahlenfelder immer `type="text" inputmode="decimal"` und `parseMeasurement`.
- Service Worker: Präfix `pp-bodennivel-`. **Bei jeder Dateiänderung die
  `CACHE`-Version in `bodennivel/sw.js` hochzählen** und neue Dateien in
  `ASSETS` eintragen (`tests/sw.test.mjs` erinnert daran).
- Neue Icons: unverändert aus `lucide-static` nach `vendor/lucide/icons/`,
  Namen in `ICONS` (`js/ui/dom.js`) und `ASSETS` ergänzen.

## Rechnung V2 (`rechnung-v2/`)

Entwurf und Prototypen des neuen Designs (Baustelle/Büro, hell/dunkel); die
`index.html` ist nur eine Übersicht, veröffentlicht unter `/rechnung-v2/`. `tokens/tokens.json` ist die **Quelle
aller Design-Werte** (`npm run tokens` erzeugt `tokens.css`, `android/tokens.xml`
und `rechnung/css/tokens.css`). Die Prototypen (`prototype.html`, `buero.html`)
laufen auf der Ablage der App, aber in der eigenen IndexedDB `rechnung-v2`
(`js/db.js`) – nie in `rechnung`. `rechnung/` darf nichts aus `rechnung-v2/`
importieren. Übernahme und Prüfliste: `rechnung-v2/ZUSAMMENFUEHREN.md`.

## Rechnung (`rechnung/`)

Einstellungen (`js/ui/settings.js`, `#/einstellungen`, auf der Baustelle als
Blatt) sammeln alles, was es nur einmal gibt (Firma, Rechnung, Texte,
Darstellung, Sicherung, Über die App); Stammdaten = Kunden und Tätigkeiten.
Testmodus: `rechnung/?test` (`js/test-mode.js`, `js/ui/test-mode-ui.js`) –
eigene IndexedDB `rechnung-test` und eigener BroadcastChannel, Testdaten aus
`js/demo-data.js` (auch Quelle für `rechnung-v2/js/seed.js`), PDFs mit
Wasserzeichen und ohne GiroCode, geteilte Dateien/Texte als TEST markiert.
E-Rechnung (XRechnung/ZUGFeRD) ist **nicht** eingebaut; Vorbereitung und
Datenlücken: `rechnung/E-RECHNUNG.md`. Neue Speicher in `repo.js` → `DB_VERSION`
hochzählen und in `backup.js` (Export, Zwischenstand, Einspielen) aufnehmen.

Entwurf: `docs/superpowers/specs/2026-11-29-rechnung-fuehrungsmodus-design.md`,
Plan daneben unter `plans/`. Fachlogik (`js/calc.js`, `taxmode.js`, `model.js`,
`repo.js`, `migrate.js`, `pdf-model.js`, `crypto.js`, `backup.js`, `stats.js`,
`privacy.js`) ist DOM-frei und getestet; `js/ui/` zeichnet nur (Baustelle in
`ui/baustelle/`, Büro in `ui/buero/`, Ansichten-Verzeichnis `ui/views.js`).

- **Beträge in Cent, Mengen höchstens zwei Nachkommastellen** (`roundHours`).
  Preise sind **netto**; USt je Steuersatz auf die Summe (`invoiceTotals`).
  Bildschirm und PDF rechnen mit derselben Funktion.
- **Besteuerung per Stichtag** (`company.taxPeriods`, `taxModeAt`), maßgeblich
  ist der letzte Leistungstag. Nie Umsatzsteuer auf einer
  Kleinunternehmer-Rechnung ausweisen (§ 14c UStG).
- **Erstellte Rechnungen sind unveränderbar** (`repo.apply` wirft
  `ImmutableError`); Korrektur nur per Stornorechnung. „Storniert“ und
  „bezahlt“ werden abgeleitet (`invoiceState`), nie gespeichert. Das PDF wird
  beim Erstellen archiviert (`pdfs`, SHA-256) und danach nur noch aus dem
  Archiv geöffnet, nie neu erzeugt.
- **Datenablage IndexedDB `rechnung`** mit Änderungsprotokoll (`log`, lückenloses
  `seq`) als Grundlage für einen späteren Pi-Abgleich. Alles über
  `repo.apply`/`app.save` schreiben; Formularfelder mit `{ redraw: false }`.
  Das Protokoll enthält nie PDF-Inhalte (`slimLogEntry`); beim Löschen leeren
  `purge` (Fristablauf, auch Zwischenstände) und `forget` die Kopien darin.
  Mehrere Tabs gleichen sich über `BroadcastChannel('rechnung')` ab.
- **Altdaten:** `rechnung.v1`/`rechnung.draft.v1` im localStorage werden beim
  ersten Start übernommen (`migrate.js`, `ui/import-legacy.js`) und nie
  gelöscht. `legacy-store.js`, `model-legacy.js`, `calc-legacy.js`,
  `pdf-legacy.js` bleiben dafür dauerhaft im Repo.
- **Doppeltipp:** Jeder Knopf, der speichert, teilt oder anlegt, läuft über
  `once()` aus `ui/dom.js` (`false` zurückgeben = Eingabe fehlt, wieder frei;
  `{ keep: true }`, wenn danach die Seite wechselt). `main.js` ignoriert Tipps
  kurz nach einem Seitenwechsel (`GHOST_MS`), `openSheet` öffnet kein zweites
  Blatt. Jedes Blatt legt einen Verlaufseintrag an, damit die Zurück-Taste es
  schließt; nach `close()` darf im selben Tipp navigiert werden.
  `app.save` wartet nicht auf den Zwischenstand (`afterSave` läuft im
  Hintergrund) – ein gescheiterter Zwischenstand ist kein „nicht gespeichert“.
- Sicherungen nur verschlüsselt (`crypto.js`, PBKDF2 600 000 + AES-GCM).
  Kunden mit Rechnungen nur sperren, löschen erst nach 8 Jahren (`privacy.js`).
- **Angebote** (`js/quote.js`, `ui/baustelle/quotes.js`): eigener Speicher
  `quotes`, eigene Nummern, nie in Statistik oder Rechnungsnummern. Positionen
  erfassen Rechnung und Angebot über dieselben Schritte (`draftDoc` findet das
  Dokument an der id). Verschickte Angebote nie ändern oder zurückdrehen, nur
  `status`/`invoiceId`. Positionen aus einer Zusage tragen `planned`, bis Menge
  und Tag bestätigt sind; `validateIssue` sperrt so lange.
- **NAS-Ablage** (`js/nas.js`, `ui/nas-ui.js`, Server in `rechnung-ablage/`):
  sichert verschlüsselt auf den eigenen Server des Nutzers. Adresse, Schlüssel
  und Wiederherstellungscode stehen nur in `localStorage` (`rechnung.nas`),
  nie in Datenbank, Protokoll oder Sicherung. PDFs gehen einzeln und einmal,
  der Rest als „Stand“. Ein Stand muss auf dem letzten aufbauen (`X-Basis`),
  sonst Rückfrage statt Überschreiben. Neue Speicher in `SNAPSHOT_STORES`
  gehen von selbst mit. Der Server hat absichtlich kein Löschen. Format der
  Dateien nicht ändern, ohne alte weiter lesen zu können.
- Service Worker: Präfix `pp-rechnung-`. **Bei jeder Dateiänderung die
  `CACHE`-Version in `rechnung/sw.js` hochzählen** und neue Dateien in
  `ASSETS` eintragen (`tests/sw.test.mjs` prüft das, auch Schriften).
  Kein Aktualisieren im Hintergrund: Ein Cache-Stand ist unveränderlich, neue
  Dateien kommen nur über eine neue Version (sonst mischen sich alte und neue
  Module). `boot-guard.js` hilft, wenn die App nicht startet: Übernimmt ein
  neuer Service Worker, lädt er neu; bei Skript-/Importfehler aus dem
  Offline-Speicher repariert er ihn einmal selbst (nur mit Netz, danach 2 min
  Pause – kein Kreislauf). Jeder Fehlstart landet mit Ursache in
  `localStorage` (`rechnung.start-problems`) und steht unter Einstellungen →
  Über die App – bei Problemen auf dem Handy dort ein Bildschirmfoto erbitten.
- Startbildschirm `#splash` steht samt Stil direkt in `index.html` (Farbe =
  `background_color` im Manifest, ein Test prüft das). `js/ui/splash.js`
  blendet ihn aus, wenn die App bereit ist (frühestens nach 2,4 s); `addBanner`
  und der Startschutz entfernen ihn sofort – er darf nie einen Hinweis
  verdecken. Ohne Skript geht er nach 8 s per CSS weg. Die Begrüßung
  (Tageszeit, Wochentag, Feiertage, Advent, Name) setzt das klassische Skript
  `js/greeting.js` direkt dahinter; der Name steht nur in `localStorage`
  (`rechnung.greeting-name`, Einstellungen → Darstellung), weil die Datenbank
  beim ersten Bild noch nicht offen ist.
- **Design-Tokens** (Baustelle/Büro × hell/dunkel) stehen in `rechnung-v2/tokens/tokens.json`;
  `npm run tokens` erzeugt daraus `rechnung/css/tokens.css` (nie von Hand ändern, ein
  Test prüft es). Sie liegen auf `<body data-rt=…>` (gesetzt in `main.js`), `css/v2.css`
  bildet sie auf die Namen aus `shared/css/ui.css` ab und kommt als letzte CSS-Datei.
- PDF-Schrift Noto Sans unter `vendor/fonts/` (OFL); Layout-Änderungen immer
  als PDF ansehen (Umlaute, „ı“, €, Seitenumbruch, sehr lange Namen, Beträge
  ab 100.000 €), kein Test ersetzt das. Name und Anschrift des Empfängers nie
  kürzen (§ 14 Abs. 4 UStG) – umbrechen.
- Handy-Darstellung: Auswahl-Knöpfe (`.b-chips`) brechen um statt zu
  quetschen; vor dem Veröffentlichen bei 320/360/384/412 px und großer
  Schrift ansehen (Galaxy S24+ = 384 px).
