# Rechnung – Umsatzsteuer, Führungsmodus, Pi-fähige Datenablage

Entwurf, Stand 2026-11-29. Grundlage für den Umsetzungsplan unter
`docs/superpowers/plans/`. Klickbarer Entwurf der Oberfläche:
<https://claude.ai/artifact/FqhfPCurRGfyiqER1xfsMz> (Beispieldaten).

Kennzeichnung im Text:
- **[N]** vom Nutzer entschieden,
- **[F]** Festlegung im Planungsgespräch (Vorschlag von Claude, vom Nutzer nicht
  widersprochen oder ausdrücklich so übernommen),
- **[U]** dem Umsetzer überlassen.

## 1. Zweck und Hintergrund

`rechnung/` wurde als Rechnungs-App für Kleinunternehmer (§ 19 UStG, ohne
Umsatzsteuer) gebaut: Stammdaten einmal pflegen, dann Kunde, Stunden, Satz,
Tätigkeit eintragen, PDF herunterladen. Die Arbeit hat sich als anders
herausgestellt:

- Der Nutzer arbeitet **hauptsächlich für Privatkunden auf der Baustelle und im
  Garten** und muss **19 % Umsatzsteuer** ausweisen. **[N]**
- Auf eine Rechnung kommen neben Arbeitsstunden auch **Material, Anfahrt und
  Entsorgung**. **[N]**
- Erfasst wird **vor Ort**, oft mit Handschuhen, in der Sonne, ohne Empfang, und
  ein Auftrag läuft oft **über mehrere Tage**. Am Tagesende soll die App fragen:
  „Rechnung abgeschlossen?“ – Ja: PDF. Nein: Rechnung bleibt offen, morgen
  weitere Positionen. **[N]**
- Es soll eine **Statistik** geben. **[N]**
- Vorerst bleibt alles im Browser. Später soll ein **eigener Server (Raspberry
  Pi)** als eigenes Projekt hinzukommen; die Daten werden jetzt schon so
  angelegt, dass das ohne zweiten Umzug geht. **[N]**
- Datenschutz (DSGVO) und Rechtssicherheit (GoBD) sollen von Anfang an
  mitgedacht werden, Sicherungen nach dem Prinzip **Gürtel und Hosenträger**. **[N]**

Erfolg heißt: Nach einem Arbeitstag im Garten sind alle Positionen mit wenigen
Tipps erfasst, ohne Netz und ohne Tastatur bis auf Ausnahmen; die fertige
Rechnung ist steuerlich vollständig, lässt sich per Teilen-Menü verschicken,
und kein Datensatz geht verloren.

## 2. Ziele, Nicht-Ziele, Anti-Ziele

**Ziele**

1. Umsatzsteuer ausweisen (19 %, auch 7 %), mit Umstellung von der
   Kleinunternehmerregelung per Stichtag. Alte Rechnungen bleiben unverändert.
2. Positionsarten Arbeit, Material, Anfahrt, Entsorgung; **Tätigkeitskatalog**
   mit Einheit, Nettopreis, Steuersatz und Kennzeichen „Arbeitskosten (§ 35a)“.
3. **Offene Rechnungen** über mehrere Tage, mehrere gleichzeitig (auch für
   verschiedene Kunden am selben Tag). **[N, Vorschlag 4]**
4. **Führungsmodus** (Startseite) in Design B „Baustelle“: Kunde antippen →
   Position erfassen → „Für heute fertig“ → „Rechnung abgeschlossen?“. **[N]**
5. Stammdaten (Kunden, Tätigkeiten) **von jedem Schritt aus** erreichbar und
   ergänzbar, danach zurück an dieselbe Stelle. **[N]**
6. **Büro-Bereiche** im bisherigen Design: Rechnungen, Stammdaten, Statistik,
   Sicherung. Das bisherige Formular „Neue Rechnung“ geht im Führungsmodus auf
   (siehe 6.6).
7. Offline nutzbar (Service Worker). **[N, Vorschlag 1]**
8. „Rückgängig“ nach jedem Speichern; Positionen änderbar, solange die Rechnung
   offen ist. **[N, Vorschlag 2]**
9. „Wie beim letzten Mal“: Positionen der letzten Rechnung an diesen Kunden als
   Vorlage übernehmen. **[N, Vorschlag 3]**
10. PDF über das Teilen-Menü des Handys verschicken. **[N, Vorschlag 5]**
11. Sicherungs-Erinnerung, verschlüsselte Sicherung, Sicherung prüfen. **[N, Vorschlag 6]**
12. Statistik (siehe 9). **[N]**
13. **Helfer:** Arbeitszeit von Helfern als eigene Zeile mit eigenem
    Stundensatz, abgefragt mit „Hat jemand geholfen?“ (siehe 6.3). **[N]**
14. Datenablage in IndexedDB mit Änderungsprotokoll, Rechnungen nach dem
    Erstellen unveränderbar, Storno statt Löschen, Original-PDF archiviert. **[N, Ansatz A]**

**Nicht-Ziele (diese Runde)** **[N: vertagt]**

- Raspberry Pi / Server / Abgleich zwischen Geräten (eigenes Projekt danach).
- Kundenunterschrift, Fotos, Mahnwesen, E-Rechnung (XRechnung/ZUGFeRD).
- Stoppuhr. **[N]**
- Angebote, Abschlags- und Schlussrechnungen, Rabatt, Skonto, Mitarbeiter,
  mehrere Benutzer. **[F]**
- Eine Verfahrensdokumentation nach GoBD (gehört zum Pi-Projekt). **[F]**
- **Barzahlung, Quittungen, Kassenbuch:** Kunden zahlen immer unbar. **[N]**
- **Umkehr der Steuerschuld (§ 13b UStG):** keine Arbeit als Subunternehmer. **[N]**
- Verwaltung oder Bezahlung von Helfern, Helfernamen. **[F]**

**Anti-Ziele** (ein Fehlschlag, auch wenn es „funktioniert“)

- Eine Rechnung oder Position geht verloren, oder eine erstellte Rechnung lässt
  sich nachträglich verändern.
- Umsatzsteuer erscheint auf einer Rechnung aus der Kleinunternehmer-Zeit
  (§ 14c UStG: ausgewiesene Steuer wird geschuldet).
- Zahlen auf dem Bildschirm und im PDF weichen voneinander ab, oder die
  Rechnung lässt sich nicht nachrechnen.
- Auf der Baustelle muss mehr getippt werden als eine Menge oder ausnahmsweise
  ein neuer Name.
- Die App startet ohne Empfang nicht.
- Eine Sicherungsdatei enthält Kundendaten unverschlüsselt.
- Ein Name mit Zeichen außerhalb von Latin-1 (z. B. „Yılmaz“) erscheint im PDF
  falsch (siehe 7.5).

## 3. Rahmenbedingungen

- Repo-Regeln aus `CLAUDE.md`: kein Build, keine npm-Pakete im Repo,
  Fremdbibliotheken unverändert unter `rechnung/vendor/<name>/` mit Lizenz und
  `VERSION`, JSDoc-Typen und `npm run typecheck`, Tests unter
  `rechnung/tests/` und in `package.json`/`tests.yml`, deutsche Kommentare,
  englische Bezeichner, nur relative Pfade.
- **Gleiche Herkunft** `flog93.github.io` mit allen anderen Apps: Speicher-
  Schlüssel, IndexedDB-Name und Service-Worker-Caches beginnen mit
  `rechnung`/`pp-rechnung-`. Der SW beantwortet nur `rechnung/`-Pfade.
- iPhone/Safari: Webseiten-Daten werden nach 7 Tagen ohne Nutzung gelöscht,
  wenn die App **nicht** auf dem Home-Bildschirm installiert ist. IndexedDB
  ist in privaten Fenstern teils nicht verfügbar.
- jsPDF 2.5.2 kann mit den eingebauten Schriften nur Latin-1/WinAnsi.
- WebCrypto (`crypto.subtle`) gibt es nur in sicheren Kontexten (https,
  localhost) – auf GitHub Pages und lokal gegeben; in Node 22 ebenfalls, also
  testbar.
- Das ist keine Rechts- oder Steuerberatung. Die steuerlichen Festlegungen
  unten entsprechen dem üblichen Vorgehen; Einzelfälle klärt der Nutzer mit
  seiner Steuerberatung.

## 4. Ansätze

**A · Eine App, Führungsmodus als Startseite, neue Datenablage** – gewählt **[N]**.
Eine App mit zwei Bereichen auf denselben Daten: „Baustelle“ (Führungsmodus,
Design B) und „Büro“ (bisheriges Design). Daten aus dem einzelnen
`localStorage`-Dokument in IndexedDB mit getrennten Speichern und einem
Änderungsprotokoll. Größter Umbau, dafür eine Datenquelle, Pi-fähig, Platz für
das PDF-Archiv.

**B · Zweite App nur für die Baustelle** – verworfen. Die heutige App bliebe
fast unverändert, aber zwei Apps mit doppelten Stammdaten-Wegen; die neue
Datenablage bräuchten beide trotzdem.

**C · Alles im bisherigen `localStorage` weiterbauen** – verworfen. Am
schnellsten, aber das PDF-Archiv passt nicht in ca. 5 MB, und für den Pi wäre
ein zweiter Umzug nötig.

## 5. Steuerlogik

### 5.1 Besteuerungsart mit Stichtag **[N: 19 %; F: Stichtag]**

Unter Stammdaten → Firma eine Liste von Zeiträumen:

```
ab 2026-01-01  Kleinunternehmer (§ 19 UStG)
ab 2026-12-01  Regelbesteuerung (19 % / 7 %)
```

- Maßgeblich für eine Rechnung ist das **Leistungsdatum** (letzter Tag der
  Leistung), nicht das Rechnungsdatum. **[F]**
- Liegen die Positionen einer offenen Rechnung beiderseits eines Stichtags,
  verlangt die App vor dem Erstellen, sie in zwei Rechnungen zu teilen (Hinweis
  mit Knopf „Aufteilen“). **[F]**
- Eine Stornorechnung übernimmt immer die Besteuerungsart der stornierten
  Rechnung, auch nach einem Stichtag. **[F]**
- Ohne Eintrag gilt für bestehende Daten „Kleinunternehmer“ (heutiger Stand).
  Beim ersten Start nach dem Update fragt die App einmal: „Weist du ab jetzt
  Umsatzsteuer aus? Ab welchem Datum?“ **[F]**

### 5.2 Steuersätze und Rechnen **[N: netto; F: Rest]**

- Preise im Katalog und in Positionen sind **netto**, in Cent. **[N]**
- Zulässige Sätze: 19 %, 7 %, 0 % (0 % nur bei ausdrücklicher Wahl im Katalog,
  z. B. für Sonderfälle). Vorbelegung 19 %. **[F]**
- Positionsbetrag netto = `round(Menge × Einzelpreis)` auf Cent (Menge mit
  höchstens 2 Nachkommastellen, wie heute bei Stunden, `roundHours`).
- **Umsatzsteuer je Steuersatz auf die Summe** der Nettobeträge dieses Satzes,
  kaufmännisch gerundet (nicht je Position). Brutto = Netto + Steuer. **[F]**
- Bildschirm und PDF rufen dieselbe reine Funktion
  (`invoiceTotals(positions, taxMode)`), damit nichts auseinanderläuft.
- Kleinunternehmer-Rechnungen: keine Steuer, Hinweis nach § 19 UStG (wie heute).
- Welcher Satz für welche Leistung gilt (z. B. 7 % für reine Pflanzenlieferung
  gegenüber 19 % für Pflanzen samt Einpflanzen), entscheidet der Nutzer je
  Katalogeintrag; die App rechnet nur, sie berät nicht.

### 5.3 Pflichtangaben auf der Rechnung (Regelbesteuerung)

Zusätzlich zu den heutigen Angaben (Name/Anschrift beider Seiten, Steuernummer
oder USt-IdNr., Datum, fortlaufende Nummer, Leistungszeitraum, Art und Menge):

- Nettobeträge **nach Steuersätzen aufgeschlüsselt**, Steuersatz, Steuerbetrag,
  Bruttobetrag.
- **Hinweis auf die Aufbewahrungspflicht** bei Leistungen im Zusammenhang mit
  einem Grundstück an Privatkunden (§ 14 Abs. 4 Satz 1 Nr. 9 UStG), Text:
  „Sie sind gesetzlich verpflichtet, diese Rechnung zwei Jahre lang
  aufzubewahren (§ 14b Abs. 1 Satz 5 UStG).“ – nur bei Kundentyp **Privat**,
  abschaltbar in den Stammdaten. **[F]**

### 5.4 Arbeitskosten nach § 35a EStG **[F]**

- Jeder Katalogeintrag und jede Position trägt `labor: boolean`.
  Vorbelegung: Arbeit **ja**, Anfahrt **ja**, Material **nein**, Entsorgung
  **nein** (Einzelfall; der Nutzer kann es je Eintrag umstellen).
- Das PDF zeigt bei Privatkunden einen Absatz:
  „Enthaltene Arbeits- und Fahrtkosten im Sinne von § 35a EStG: X € netto
  zzgl. Y € USt = Z €.“ (bei Kleinunternehmer ohne USt-Teil).
- Der Absatz endet mit: „Die Steuerermäßigung setzt die unbare Zahlung auf das
  angegebene Konto voraus.“ (Kunden zahlen immer unbar. **[N]**)
- Arbeitspositionen und übrige Positionen erscheinen in der Tabelle **in zwei
  Blöcken** mit Zwischensumme („Arbeits- und Fahrtkosten“, „Material und
  Entsorgung“), damit der Kunde den Betrag nachvollziehen kann.

### 5.5 Storno **[F]**

- Erstellte Rechnungen sind unveränderbar. Korrektur = **Stornorechnung**:
  eigene, nächste fortlaufende Nummer (`JJJJ-NNN`, gleiche Folge), Bezug
  „Storno zu Rechnung 2026-007 vom …“, alle Beträge negativ, gleiche
  Steuersätze. Danach kann eine neue, korrigierte Rechnung erstellt werden
  (Knopf „Stornieren und neu erstellen“ übernimmt die Positionen als offene
  Rechnung).
- „Löschen“ gibt es nur noch für **offene** Rechnungen.
- Auch eine bereits bezahlte Rechnung kann storniert werden; ihre Zahlungen
  bleiben erfasst, eine Rückzahlung geschieht außerhalb der App. **[F]**

## 6. Bedienung

### 6.1 Aufbau

Kopfleiste: Umschalter **Baustelle | Büro**, Status „offline bereit“, Hell/Dunkel.
Start ist immer „Baustelle“. **[F]** Büro hat die Reiter Rechnungen,
Statistik, Stammdaten, Sicherung. Hash-Routen je Schritt, damit die
Zurück-Taste des Handys einen Schritt zurück geht statt die App zu verlassen. **[F]**

### 6.2 Design **[N: B]**

- Führungsmodus in **Design B „Baustelle“**: Grundschrift ca. 19 px,
  Knöpfe ≥ 68 px hoch, Kacheln ≥ 96 px, starker Kontrast; im Dunkelmodus
  schwarzer Hintergrund. Werte als Tokens wie im Mockup.
- Büro im heutigen Design aus `shared/`.
- Eingaben auf der Baustelle: Kacheln, − / +, Schnellwahl-Chips. Tastatur nur
  für neue Namen/Preise.

### 6.3 Ablauf Führungsmodus **[N, Details F]**

1. **Für wen arbeitest du heute?** Kacheln: zuerst Kunden mit offenen
   Rechnungen (Badge „Offen seit 27.11. · 3 Positionen“), dann zuletzt
   genutzte, dann „+ Neuer Kunde“ (nur Name, Straße, PLZ/Ort, Privat/Firma).
   Suche ab ca. 8 Kunden. **[U: Schwelle]**
2. Kunde mit offener Rechnung → **„Offene Rechnung weiterführen?“** (Liste der
   offenen Rechnungen dieses Kunden; Knopf „Neue Rechnung beginnen“). Eine
   offene Rechnung kann einen kurzen Namen haben („Hecke November“). **[F]**
3. **Rechnungsansicht:** Positionen nach Tagen, Netto/USt/„Kunde zahlt“,
   großer Knopf „+ Position erfassen“, darunter „Wie beim letzten Mal“ (nur
   wenn es eine frühere Rechnung an diesen Kunden gibt) und „Für heute fertig“.
4. **Position erfassen:** Art (4 Kacheln) → Eintrag aus dem Katalog oder
   „+ Neu“ (Text, Nettopreis, Einheit; „In Stammdaten merken“ vorausgewählt)
   → **Menge** (− / +, Schnellwahl; Schritt je Einheit: Std. 0,25, m³ 0,5,
   sonst 1) → **Datum** (Chips „Heute“, „Gestern“, „Anderes“) → Speichern.
   Netto und brutto werden live angezeigt.
   **Nur bei Art Arbeit** steht unter Menge und Datum statt „Speichern“ die
   Frage **„Hat jemand geholfen?“** mit zwei großen Knöpfen: **Nein** speichert
   sofort (gleich viele Tipps wie ohne Helfer-Funktion, keine weiteren
   Schaltflächen). **Ja** führt zu einem Schritt mit „Wie viele Helfer?“
   (1 / 2 / 3) und „Wie lange je Helfer?“ (vorbelegt mit der eigenen Zeit,
   − / +) und speichert dann **zwei Positionen**: die eigene Zeile und die
   Helferzeile „Heckenschnitt – Helfer, 2 × 3,5 Std. = 7 Std. × 35,00 €“.
   Beide zählen als Arbeitskosten. **[N: Frage, Ja/Nein, eigene Zeile; F: Ablauf]**
5. Nach dem Speichern: Hinweis „Gespeichert: Heckenschnitt, 2 Std.“ mit großem
   **Rückgängig** (8 s); bei Arbeit mit Helfern nimmt es beide Zeilen zurück. Positionen in der Rechnungsansicht antippen →
   ändern/löschen, solange die Rechnung offen ist.
6. **„Wie beim letzten Mal“:** übernimmt die Positionen der letzten erstellten
   Rechnung an diesen Kunden mit Datum heute; danach Mengen prüfen. **[F]**
7. **„Für heute fertig“ → „Rechnung abgeschlossen?“**
   - **Ja** → Prüfansicht (Netto je Satz, USt, Gesamt, § 35a-Betrag,
     Rechnungsdatum – vorbelegt heute, änderbar für Nachträge, nicht vor dem
     letzten Leistungsdatum –, Nummer) → „Rechnung erstellen“ → PDF wird erzeugt,
     archiviert, und das **Teilen-Menü** öffnet sich (Fallback: Download).
     Danach Angebot „Jetzt sichern?“ (siehe 8).
   - **Nein** → „Bleibt offen. Bis morgen!“ → Start.
8. **Stammdaten** oben in jedem Schritt als Blatt (Kunden | Tätigkeiten):
   ansehen, anlegen, ändern; Schließen kehrt zum selben Schritt zurück.

### 6.4 Büro: Rechnungen

Liste mit Status-Chips: **offen**, **erstellt**, **bezahlt** (mit Datum),
**überfällig**, **storniert**; Filter nach Status und Jahr. Aktionen: PDF
öffnen (aus dem Archiv), Teilen, Zahlung erfassen (Datum wählbar, wie heute),
Stornieren. Offene Rechnungen lassen sich hier ebenfalls fortsetzen oder
löschen.

### 6.5 Büro: Stammdaten

- **Firma:** heutige Felder + Besteuerungszeiträume (5.1) + Schalter
  Aufbewahrungshinweis + Texte + **Helfer-Stundensatz netto** (Vorgabe für
  alle Arbeitseinträge).
- **Kunden:** + Typ Privat/Firma (Vorbelegung Privat), Telefon/E-Mail
  ausdrücklich optional. Kunden mit erstellten Rechnungen lassen sich **nicht
  löschen, nur sperren** (siehe 10). Knopf „Datenauszug“ je Kunde.
- **Tätigkeiten (Katalog):** Art, Text, Einheit, Nettopreis, Steuersatz,
  Arbeitskosten ja/nein, bei Art Arbeit optional ein eigener Helfer-Satz, Reihenfolge (zuletzt/am häufigsten genutzt zuerst
  im Führungsmodus **[U]**). Die heutigen „Tätigkeitsvorlagen“ werden zu
  Katalogeinträgen der Art Arbeit, Einheit Std., Preis = heutiger
  Standard-Stundensatz.

### 6.6 Was aus dem heutigen Formular wird **[F]**

Das Formular „Neue Rechnung“ entfällt als eigene Seite; seine Fälle deckt der
Führungsmodus ab (auch am Schreibtisch nutzbar). Ein angefangener Entwurf
(`rechnung.draft.v1`) wird bei der Übernahme zu einer offenen Rechnung.

### 6.7 Installation und Offline

- Service Worker mit Präfix `pp-rechnung-`, `CACHE`-Version und `ASSETS`-Liste
  samt Test wie bei BodenNivel (`tests/sw.test.mjs`). Manifest und Icons für
  „Zum Home-Bildschirm“.
- Beim Start `navigator.storage.persist()` anfordern; Status unter Sicherung
  anzeigen.
- Auf iPhone ohne Installation ein deutlicher, wegklickbarer Hinweis mit
  Anleitung (Teilen → Zum Home-Bildschirm), Begründung: Safari löscht sonst
  nach 7 Tagen. **[F]**

## 7. Datenablage (Pi-fähig)

### 7.1 IndexedDB

Datenbank `rechnung`, Version 1, Speicher (Object Stores):

| Speicher | Inhalt |
| --- | --- |
| `settings` | ein Datensatz `company` (Absender, Besteuerungszeiträume, Texte, Nummernstart), ein Datensatz `app` (Geräte-ID, letzte Sicherung, Hinweise gesehen) |
| `customers` | Kunden (+ `kind: 'private'\|'business'`, `blocked: boolean`) |
| `catalog` | Tätigkeitskatalog |
| `invoices` | Rechnungen in allen Zuständen; offene enthalten ihre Positionen, erstellte zusätzlich die eingefrorenen Kopien von Absender, Kunde, Summen |
| `payments` | Zahlungseingänge (Rechnung, Datum, Betrag) |
| `pdfs` | Archiv: PDF-Bytes + SHA-256, je erstellter Rechnung/Storno |
| `log` | Änderungsprotokoll, nur anhängen |
| `snapshots` | automatische Zwischenstände (ohne PDFs), die letzten 30 |

Eine Position: `id`, `kind` (`work`/`material`/`travel`/`disposal`),
`text`, `unit`, `quantity`, `unitCents` (netto), `vatRate`, `labor`,
`date` (Leistungstag), `catalogId` (falls aus dem Katalog) und bei
Helferzeilen `helper: { count, hoursEach }` mit `quantity = count × hoursEach`
sowie `pairedWith` (Kennung der eigenen Zeile, damit „Rückgängig“ und Ändern
beide finden). **[F]**

Jeder Datensatz: `id` (UUID), `createdAt`, `updatedAt` (ISO), `rev` (Zähler),
`deviceId`. Zugriff nur über ein Modul `repo.js` mit Promise-Schnittstelle;
dahinter eine IndexedDB- und eine Speicher-Implementierung für Node-Tests. **[F]**
Die Fachlogik bleibt DOM- und IndexedDB-frei.

### 7.2 Rechnungszustände

`open` → `issued` → (`cancelled` durch Storno). „Bezahlt“ ist kein Zustand,
sondern ergibt sich aus `payments`. Beim Übergang nach `issued`: Nummer
vergeben, Rechnungsdatum setzen, Absender/Kunde/Summen einfrieren, PDF
erzeugen, im Archiv mit Hash ablegen, alles **in einer Transaktion**. Ein
`issued`-Datensatz wird danach nie mehr geschrieben (Test).

### 7.3 Änderungsprotokoll

Jede Schreiboperation hängt einen Eintrag an:
`{ seq, at, deviceId, store, id, op: 'put'|'delete', rev, data }` (bei
`delete` nur die Kennung). `seq` steigt lückenlos je Gerät. Der spätere
Abgleich mit dem Pi liest „alles ab seq X“. Konfliktregel für später:
erstellte Rechnungen und Zahlungen kollidieren nie (nur anlegen), Stammdaten
„neuester `updatedAt` gewinnt“, offene Rechnungen gehören dem Gerät, das sie
angelegt hat. Diese Regeln werden jetzt nur dokumentiert, nicht gebaut. **[F]**

### 7.4 Übernahme der heutigen Daten

Beim ersten Start mit leerer IndexedDB und vorhandenem `rechnung.v1`:

- Absender → `company`; Besteuerung „Kleinunternehmer ab Beginn“.
- Kunden → `customers`; Typ **Firma**, wenn der Name eine Rechtsform enthält
  (GmbH, AG, KG, OHG, UG, e. K., GbR), sonst **Privat**; einmaliger Hinweis,
  die Zuordnung zu prüfen. **[F]** Vorlagen → `catalog` (siehe 6.5).
- Rechnungen → `issued` (Kleinunternehmer), `paidOn` → `payments`.
- Für jede übernommene Rechnung wird das PDF mit dem **bisherigen** Layout
  erzeugt und archiviert, markiert als „nachträglich archiviert“. Das
  bisherige `pdf.js` bleibt dafür als `pdf-legacy.js` erhalten. **[F]**
- `rechnung.draft.v1` → offene Rechnung.
- `rechnung.v1` wird **nicht gelöscht**, sondern bleibt als Rückfallkopie
  stehen; ein Vermerk in `settings.app` verhindert eine zweite Übernahme.
- Die Übernahme ist getestet (Fixture mit Altdaten wie bei BodenNivel
  `compat.test.mjs`).

### 7.5 PDF

- Neues Layout für Regelbesteuerung (5.3, 5.4): Tabelle mit Pos., Datum,
  Beschreibung, Menge, Einheit, Einzelpreis netto, USt-Satz, Gesamt netto; zwei
  Blöcke mit Zwischensumme; Summenblock je Steuersatz; § 35a-Absatz;
  Aufbewahrungshinweis; Storno-Variante. Lange Texte weiter einpassen wie heute.
- **Schrift:** eine Unicode-TTF (z. B. Noto Sans oder Inter, Lizenz OFL)
  unverändert unter `rechnung/vendor/fonts/` einbetten, damit Namen wie
  „Yılmaz“ richtig erscheinen. **[F; U: welche Schrift]**
- Erneutes Öffnen zeigt **immer das archivierte PDF**, nie eine Neuerzeugung.

## 8. Sicherung (Gürtel und Hosenträger) **[N: Prinzip; F: Ausgestaltung]**

1. Speichern bei jeder Eingabe (IndexedDB-Transaktion).
2. Dauerhafter Speicher angefordert; Installationshinweis auf dem iPhone.
3. **Zwischenstände:** nach jeder erstellten Rechnung sowie – wenn sich seit dem
   letzten Zwischenstand etwas geändert hat – höchstens einmal pro Stunde ein Abbild aller Daten außer PDFs in `snapshots`; die letzten
   30 bleiben; unter Sicherung wiederherstellbar.
4. **PDF-Archiv** mit SHA-256.
5. **Verschlüsselte Sicherungsdatei** `rechnung-sicherung-JJJJ-MM-TT.rsich`:
   JSON-Hülle `{ format, version, kdf: PBKDF2-SHA256 (600 000 Runden), salt,
   iv, ciphertext }`, Inhalt AES-256-GCM: alle Speicher inkl. PDFs. Passwort
   wird nicht gespeichert; Hinweis „Passwort weg = Sicherung weg“.
   Weitergabe über Teilen-Menü (Cloud, Mail, USB) oder Download.
6. **Erinnerung:** wöchentlich und nach jeder erstellten Rechnung das Angebot
   „Jetzt sichern?“; im Büro sichtbar „Letzte Sicherung vor 9 Tagen“, ab 14
   Tagen deutlich gewarnt.
7. **Sicherung prüfen:** Datei + Passwort → entschlüsseln, Aufbau prüfen,
   Anzahl Rechnungen/Kunden und PDF-Hashes vergleichen, Ergebnis anzeigen,
   **ohne** etwas zu überschreiben.
8. **Einspielen:** wie heute mit strenger Prüfung und Bestätigung; vorher wird
   automatisch ein Zwischenstand angelegt.
9. Die bisherige unverschlüsselte JSON-Sicherung kann weiterhin **eingespielt**
   werden (Altbestand), erstellt werden nur noch verschlüsselte.

## 9. Statistik **[N; Inhalt F]**

Im Büro, Jahr wählbar, alles aus erstellten (nicht stornierten) Rechnungen:

- Kennzahlen: Umsatz netto im Jahr, offene Beträge (Anzahl, Summe,
  davon überfällig), Stunden im Jahr **getrennt nach eigenen und
  Helferstunden**, letzte Sicherung.
- Umsatz netto je Monat als Balken; umschaltbar **nach Rechnungsdatum** /
  **nach Zahlungseingang** (für die Ist-Versteuerung).
- **Umsatzsteuer je Monat und Quartal** (beide Sichtweisen) als Hilfe für
  die Voranmeldung.
- Umsatz und Stunden je Kunde (Top 10), Umsatz je Tätigkeit, Anteile
  Arbeit / Material / Anfahrt / Entsorgung.
- Diagramme als inline SVG ohne Bibliothek; Aggregationen als reine,
  getestete Funktionen (`stats.js`).

## 10. Datenschutz (DSGVO) **[F]**

- Rechtsgrundlage Vertrag und gesetzliche Aufbewahrung; keine Einwilligung
  nötig. Nur nötige Felder sind Pflicht (Name, Anschrift).
- **Sperren statt löschen:** Kunden mit erstellten Rechnungen bis zum Ende der
  Aufbewahrungsfrist (8 Jahre ab Ende des Jahres der letzten Rechnung) nur
  sperren; gesperrte erscheinen nicht mehr im Führungsmodus. Eine Liste
  „Kann gelöscht werden“ zeigt Kunden, deren Frist abgelaufen ist; Löschen
  entfernt dann Stammsatz und – soweit die Frist für alle ihre Rechnungen
  abgelaufen ist – Rechnungen und PDFs.
- **Datenauszug** je Kunde (Auskunftsrecht): lesbare Übersicht der
  gespeicherten Stammdaten und Rechnungsnummern, als Text zum Teilen.
- Sicherungsdateien nur verschlüsselt (8.5).
- Von Helfern wird nichts Personenbezogenes gespeichert, nur Anzahl und
  Stunden.
- `rechnung/DATENSCHUTZ.md`: kurze Vorlage für das Verzeichnis der
  Verarbeitungstätigkeiten und einen Datenschutzhinweis für Kunden, mit dem
  Hinweis, dass sie den Rat der Steuer-/Rechtsberatung nicht ersetzt.

## 11. Tests und Prüfung

- Unit-Tests (Node, `rechnung/tests/`): Helferzeile (Menge = Anzahl × Stunden,
  Rückgängig entfernt beide), Steuerberechnung je Satz und Rundung,
  § 35a-Summen, Besteuerungsart per Stichtag inkl. Grenzfall, Nummernvergabe
  mit Storno, Zustandsübergänge und Unveränderbarkeit, Protokoll (lückenlose
  `seq`), Übernahme der Altdaten (Fixture), Verschlüsselung Hin- und Rückweg
  sowie falsches Passwort, Statistik-Aggregationen, SW-`ASSETS` vollständig.
- `repo.js` gegen die Speicher-Implementierung getestet; die IndexedDB-
  Implementierung über Browser-Proben (Playwright per `npx`, nicht im Repo).
- PDF-Layout als Bild ansehen: Regelbesteuerung, Kleinunternehmer, Storno,
  lange Texte, „Yılmaz“, mehrere Seiten.
- Browser-Proben: kompletter Tag im Führungsmodus bei 320/390 px, offline
  (Netz aus nach erstem Laden), Neuladen mitten in der Erfassung, zwei Tabs,
  Übernahme echter Altdaten.

## 12. Dem Umsetzer überlassen **[U]**

- Aufteilung in Dateien/Module unterhalb der genannten Schnittstellen.
- Schwelle für die Kundensuche, Sortierung des Katalogs.
- Welche OFL-Schrift, solange Umlaute, € und türkische/osteuropäische Zeichen
  abgedeckt sind und die Lizenz beiliegt.
- Gestaltung der Diagramme im Rahmen des bestehenden Designs.
- Reihenfolge der Umsetzung, solange jede Zwischenstufe auf `main` lauffähig
  ist und keine Daten verliert (Vorschlag: 1. Datenablage + Übernahme +
  Steuerlogik + PDF, 2. Führungsmodus, 3. Büro inkl. Statistik, 4. Offline,
  Sicherung, Teilen).
