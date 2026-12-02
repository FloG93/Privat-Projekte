# Rechnung – Briefing für Claude Design

> Für Claude Design geschrieben. Dazu gehören die Bildschirmfotos in
> [`screens/`](screens/) (Handy 390 × 844, jeweils `-hell` und `-dunkel`),
> das Rechnungs-PDF als Bild (`screens/19-rechnung-pdf.png`) und die laufende
> App: <https://flog93.github.io/Privat-Projekte/rechnung/>
> Erster abgestimmter Entwurf (Design B „Baustelle“):
> <https://claude.ai/artifact/FqhfPCurRGfyiqER1xfsMz>
> Die Bilder stammen aus einem Testbrowser mit Beispieldaten; das Datumsfeld
> zeigt dort US-Format, auf dem Handy steht TT.MM.JJJJ.

## 1. Worum es geht

Eine Rechnungs-App für einen Handwerker, der hauptsächlich für **Privatkunden
auf der Baustelle und im Garten** arbeitet (Heckenschnitt, Pflaster,
Grünschnitt, Entsorgung …). Er erfasst seine Arbeit **direkt vor Ort am
Handy** – oft mit Handschuhen, in praller Sonne, ohne Netz – und schreibt am
Ende des Auftrags mit wenigen Tipps eine steuerlich vollständige Rechnung mit
19 % Umsatzsteuer als PDF.

Die App funktioniert und wird im Alltag genutzt. **Sie soll jetzt runder
werden und meine eigene Designsprache bekommen** (Abschnitt 9). Die
Bedienlogik ist abgestimmt und erprobt – bitte gestalten, nicht neu erfinden.
Wo du an der Logik etwas verbessern würdest, schlag es getrennt vor.

## 2. Was ich von dir möchte

In dieser Reihenfolge, mit einer Abstimmung nach Schritt 2:

1. **Designsystem** passend zu meiner Designsprache (Abschnitt 9): Farben für
   hell und dunkel, Schrift und Größen, Abstände, Radien, Schatten, Zustände
   (gedrückt, ausgewählt, deaktiviert, Fehler, Warnung, Erfolg), Icons.
   Zwei Ausprägungen derselben Familie: **Baustelle** (groß, hart im
   Kontrast) und **Büro** (ruhiger, dichter). Heute wirken beide wie zwei
   verschiedene Apps – sie sollen eindeutig zusammengehören.
2. **Drei Schlüsselbildschirme** zur Abstimmung, Handy 390 × 844, hell und
   dunkel: *Für wen arbeitest du heute?* (01), *Menge und Tag* (06),
   *Rechnung prüfen* (11).
3. **Klickbarer Prototyp der Baustellen-Strecke** (Abschnitt 4.1, 01–12),
   inklusive Rückgängig-Hinweis und Stammdaten-Blatt.
4. **Büro-Ansichten** (13–18) für Handy und Desktop (1280 breit).
5. **Rechnungs-PDF** (A4) im neuen Look, mit allen Pflichtangaben aus 6.2.
6. **App-Icon** (Home-Bildschirm, auch als „maskable“ mit Rand) und Favicon.

Die Umsetzung macht danach Claude Code in diesem Repository – bitte die
Leitplanken in Abschnitt 7 beachten, dann lässt sich dein Entwurf eins zu
eins bauen.

## 3. Wer, wo, womit

- **Ein Nutzer**, selbstständig, ab und zu mit Helfern. Kein Büro-Mensch:
  Er will nach der Arbeit nicht am Schreibtisch sitzen.
- **Baustelle:** Handy (iPhone oder Android), einhändig, Handschuhe, Sonne,
  Staub, Regen, oft kein Empfang. Kurze Blicke, große Ziele, kaum Tippen.
- **Büro:** abends am Handy oder am Rechner: Rechnungen nachsehen, Zahlungen
  eintragen, Stammdaten pflegen, Statistik, Sicherung.
- Kunden: **meist Privatleute**, manchmal Firmen. Sie zahlen immer per
  Überweisung.

## 4. Was die App kann – und die Bildschirme heute

### 4.1 Baustelle (Führungsmodus) – die Hauptsache

Die App führt mit einfachen Fragen durch den Tag. Jede Frage ist ein eigener
Bildschirm mit großen Kacheln; die Zurück-Taste des Handys geht einen Schritt
zurück.

| Nr. | Bild | Bildschirm | Inhalt und Zweck |
| --- | --- | --- | --- |
| 01 | `01-baustelle-start` | **Für wen arbeitest du heute?** | Zuerst Kunden mit **offenen Rechnungen** (Marke „Offen seit 02.12. · 4 Pos.“), dann übrige Kunden (zuletzt genutzt zuerst), Kachel „+ Neuer Kunde“. Ab ca. 8 Kunden ein Suchfeld. Mehrere offene Rechnungen gleichzeitig sind normal. |
| 02 | `02-baustelle-neuer-kunde` | Neuer Kunde | Privat/Firma, Name, Straße, PLZ, Ort – mehr nicht. Danach geht es sofort mit einer neuen Rechnung los. |
| 03 | `03-baustelle-rechnung` | **Rechnungsansicht** (offene Rechnung) | Großer Knopf „+ Position erfassen“, „↻ Wie beim letzten Mal“ (nur bei leerer Rechnung und früherer Rechnung an diesen Kunden), Positionen **nach Tagen** gruppiert, Summen *Netto / 19 % USt / Kunde zahlt*, Knopf „Für heute fertig“. Position antippen = ändern oder löschen. Optionaler Kurzname der Rechnung („Hecke November“, nur intern). |
| 04 | `04-position-art` | Was möchtest du erfassen? | 4 Kacheln: **Arbeit, Material, Anfahrt, Entsorgung**. |
| 05 | `05-position-eintrag` | Eintrag wählen | Einträge dieser Art aus dem Tätigkeitskatalog (Text, Preis je Einheit) und „+ Neu“ (Text, Nettopreis, Einheit; wird in den Stammdaten gemerkt). |
| 06 | `06-position-menge` | **Wie lange? / Wie viel?** + **Wann?** | − / + mit großer Zahl, Schnellwahl-Chips (Std.: 0,5 · 1 · 2 · 4 · 8), Tag als Chips „Heute · Gestern · Anderes …“, Betrag netto live. |
| 07 | `07-position-hat-jemand-geholfen` | **Hat jemand geholfen?** | **Nur bei Arbeit**, statt „Speichern“: zwei große Knöpfe **Nein** (speichert sofort) und **Ja**. |
| 08 | `08-position-helfer-details` | Helfer | „Wie viele Helfer?“ (1 / 2 / 3), „Wie lange je Helfer?“ (vorbelegt mit der eigenen Zeit, − / +), Vorschau der Helferzeile, Speichern. Ergibt eine **eigene Zeile** „Heckenschnitt – Helfer, 2 × 4 = 8 Std. × 35,00 €“. |
| – | (Hinweis unten) | **Gespeichert + Rückgängig** | Nach jedem Speichern 8 s lang „Gespeichert: Heckenschnitt, 4 Std.“ mit großem **Rückgängig** (nimmt bei Helfern beide Zeilen zurück). Darf nichts Wichtiges verdecken – heute verdeckt er den untersten Knopf. |
| 09 | `09-stammdaten-blatt` | **Stammdaten-Blatt** | Von jedem Schritt aus über „Stammdaten“ oben: Kunden und Tätigkeiten ansehen, anlegen, ändern. Schließen = zurück an genau dieselbe Stelle. |
| 10 | `10-tagesabschluss` | **Rechnung abgeschlossen?** | Nach „Für heute fertig“. **Nein, es geht weiter** → „Bleibt offen. Bis morgen!“; **Ja, Rechnung erstellen** → Prüfen. Das ist der Moment, der sich gut anfühlen soll. |
| 11 | `11-pruefen` | **Rechnung prüfen** | Nummer, Kunde, Netto, USt je Satz, Gesamt, Hinweis zum § 35a-Betrag (Privatkunden), Rechnungsdatum (heute, nicht vor dem letzten Leistungstag), Liste „Das fehlt noch:“ bei Lücken, „Vorschau ansehen“, **Rechnung erstellen**, Hinweis: danach unveränderbar. |
| 12 | `12-fertig` | Fertig | **PDF teilen** (Mail, WhatsApp … über das Teilen-Menü des Handys), Angebot „Jetzt sichern?“, zurück zum Start. |

### 4.2 Büro

| Nr. | Bild | Bildschirm | Inhalt und Zweck |
| --- | --- | --- | --- |
| 13 | `13-buero-rechnungen` | **Rechnungen** | Offene und erstellte Rechnungen, Filter (Alle, Offen, Unbezahlt, Bezahlt) und Jahr. Status-Marken: **offen, erstellt, bezahlt (mit Datum), überfällig, storniert, Storno zu …**. Aktionen: PDF, Teilen, Zahlung erfassen (Datum, Betrag), Zahlung zurücknehmen, Stornieren (auch „Stornieren und neu erstellen“), offene fortsetzen oder löschen. |
| 14 | `14-buero-statistik` | **Statistik** | Kennzahlen (Umsatz netto, Offen/überfällig, Stunden mit Helferanteil, USt im Quartal), Umsatz je Monat (Umschalter *nach Rechnungsdatum / nach Zahlungseingang*), USt je Quartal für die Voranmeldung, Anteile Arbeit/Anfahrt/Material/Entsorgung, Top-Kunden, Tätigkeiten. |
| 15 | `15-buero-stammdaten-firma` | Stammdaten · Firma | Name, Anschrift, Kontakt, Steuernummer/USt-IdNr., Bank (IBAN wird geprüft), Zahlungsziel, **Besteuerung ab Datum** (Kleinunternehmer / Regelbesteuerung), Helfer-Stundensatz, Texte auf der Rechnung, Schalter (§ 35a, Aufbewahrungshinweis). |
| 16 | `16-buero-stammdaten-taetigkeiten` | Stammdaten · Tätigkeiten | Katalog: Art, Bezeichnung, Einheit, Nettopreis, Steuersatz (19/7/0 %), zählt als Arbeitskosten (§ 35a), bei Arbeit optional eigener Helfer-Satz. |
| 17 | `17-buero-stammdaten-kunden` | Stammdaten · Kunden | Privat/Firma, Anschrift, Telefon/E-Mail freiwillig. Kunden mit Rechnungen nur **sperren**, löschen erst nach 8 Jahren; **Datenauszug** je Kunde. |
| 18 | `18-buero-sicherung` | **Sicherung** | Erinnerung (ok / fällig nach 7 / überfällig nach 14 Tagen), verschlüsselte Sicherung mit Passwort erstellen und teilen, Sicherung prüfen oder einspielen, automatische Zwischenstände zurückholen, Gerätestatus (dauerhafter Speicher, als App installiert). |
| 19 | `19-rechnung-pdf` | **Rechnungs-PDF** | A4, eine Seite, Positionen nach Gruppen (Arbeits- und Fahrtkosten / Material und Entsorgung) mit Zwischensummen, § 35a-Kasten, Bankverbindung, Fußzeile. |

### 4.3 Rund um die App

- Kopfleiste: Umschalter **Baustelle | Büro**, Status-Pille „offline bereit /
  offline / nicht offline“, Hell/Dunkel. Start ist immer Baustelle.
- Rote Marke am Reiter „Sicherung“, wenn eine Sicherung fällig ist.
- Hinweis auf dem iPhone, die App zum Home-Bildschirm hinzuzufügen (sonst
  löscht Safari die Daten nach 7 Tagen) – wegklickbar.
- Rotes Band bei Problemen (Speicher nicht verfügbar, etwas konnte nicht
  gespeichert werden), Info-Band nach der Datenübernahme.
- Einmalige Frage „Weist du ab jetzt Umsatzsteuer aus?“ als Blatt.

## 5. Feste Regeln der Bedienung (bitte nicht aufweichen)

1. **Auf der Baustelle wird nicht getippt** – außer einer Menge oder
   ausnahmsweise einem neuen Namen/Preis. Alles andere sind Kacheln, Chips,
   − / +.
2. **Treffer groß:** Knöpfe mindestens ca. 68 px hoch, Kacheln ca. 96 px,
   Abstand zwischen Zielen so, dass man mit Handschuh nicht daneben tippt.
   Grundschrift auf der Baustelle ca. 19 px.
3. **Lesbar in der Sonne:** harter Kontrast (WCAG AAA für Text auf der
   Baustelle anstreben), im Dunkelmodus schwarzer Grund. Nichts nur über Farbe
   unterscheiden.
4. **Eine Frage je Bildschirm**, die Frage steht groß oben, die Antworten
   darunter. Der wichtigste Knopf ist unten in Daumenreichweite.
5. **„Hat jemand geholfen?“ – Nein darf nichts kosten:** gleich viele Tipps
   wie ohne Helfer-Funktion, keine zusätzlichen Schaltflächen auf dem Weg.
6. **Rückgängig statt Rückfragen:** Speichern geht sofort, danach 8 s
   Rückgängig. Rückfragen nur bei Endgültigem (Rechnung erstellen, löschen,
   Sicherung einspielen).
7. **Stammdaten immer erreichbar**, ohne den Platz zu verlieren.
8. **Nichts geht verloren:** Neuladen mitten in der Erfassung stellt den
   Schritt wieder her; offline funktioniert alles, der Status ist sichtbar.
9. **Erstellte Rechnungen sind unveränderbar** – die Oberfläche bietet dafür
   nur PDF, Teilen, Zahlung und Storno an, nie „Bearbeiten“.
10. Sprache: **Du**, kurze Fragen, Alltagswörter („Kunde zahlt“ statt
    „Bruttobetrag“). Fachbegriffe nur, wo das Finanzamt sie verlangt.
11. Barrierefrei: echte Knöpfe mit Beschriftung, sichtbarer Fokus,
    Bewegungen dezent und bei „weniger Bewegung“ abgeschaltet.

## 6. Inhalte, die sichtbar bleiben müssen

### 6.1 In der App

- Bei **Regelbesteuerung**: Netto, USt **je Steuersatz** (19 %, ggf. 7 %),
  Gesamt („Kunde zahlt“). Preise werden netto gepflegt.
- Bei **Kleinunternehmer**-Rechnungen (ältere Zeit): **niemals** USt zeigen,
  stattdessen „Kleinunternehmer, ohne USt“.
- Bei **Privatkunden**: Betrag der Arbeits- und Fahrtkosten nach § 35a EStG
  (damit der Kunde ihn absetzen kann).
- Bildschirm und PDF zeigen dieselben Zahlen.

### 6.2 Auf dem PDF (Pflichtangaben, Gestaltung frei)

Name und Anschrift von mir und vom Kunden · Steuernummer oder USt-IdNr. ·
Rechnungsdatum · fortlaufende Rechnungsnummer · Menge und Art jeder Leistung ·
Leistungsdatum bzw. -zeitraum · Netto je Steuersatz, Steuersatz und
Steuerbetrag, Gesamt · bei Privatkunden: § 35a-Betrag mit Hinweis auf unbare
Zahlung und der Hinweis auf die zweijährige Aufbewahrungspflicht ·
Bankverbindung, Zahlungsziel, Verwendungszweck. Stornorechnungen tragen
„Stornorechnung zu Nr. …“. Die Schrift muss Umlaute und Sonderzeichen wie
„ı“ (Yılmaz) und „€“ können; mehrseitige Rechnungen brauchen sauberen
Seitenumbruch.

## 7. Leitplanken für die Umsetzung

Damit dein Entwurf ohne Umbau gebaut werden kann:

- **Reines HTML/CSS/JavaScript, kein Build, kein Framework**, keine
  npm-Pakete. Bitte gestalte so, dass es mit normalem CSS geht (Custom
  Properties, Grid/Flex, `:has()` ist ok).
- **Design-Werte als CSS-Variablen** (Tokens), je für hell und dunkel und je
  für Baustelle und Büro. Heutige Namen in Abschnitt 8 – gern umbenennen,
  aber bitte als vollständige Liste liefern.
- **Offline:** keine Schriften, Bilder oder Icons von fremden Servern zur
  Laufzeit. Eigene Schriften nur mit freier Lizenz (z. B. OFL), sie werden
  mitgeliefert. Für das PDF ist heute Noto Sans eingebettet; eine andere
  Schrift geht, wenn sie als TTF mit OFL vorliegt.
- **Icons** als SVG; im Repo wird schon Lucide (ISC-Lizenz) verwendet.
- **Bildschirmbreiten:** Handy 320–430 px ist die Hauptsache (320 darf nicht
  überlaufen), Büro zusätzlich Desktop. Hoch- und Querformat.
- Bewegung: kurze Übergänge sind willkommen, aber nichts, was auf einem
  älteren Handy ruckelt.
- Die App teilt sich die Hell/Dunkel-Einstellung mit meinen anderen kleinen
  Apps (`shared/css/ui.css`); Baustelle und Büro überschreiben nur Tokens.

## 8. Heutige Design-Werte (Ausgangspunkt, nicht Vorgabe)

Schrift: Systemschrift (`system-ui, -apple-system, Segoe UI, Roboto`).

| Token | Büro hell | Büro dunkel | Baustelle hell | Baustelle dunkel |
| --- | --- | --- | --- | --- |
| `--bg` | `#eef1f4` | `#0e1116` | `#f7f7f5` | `#000000` |
| `--card` | `#ffffff` | `#171b22` | `#ffffff` | `#111214` |
| `--chip` | `#f1f3f6` | `#222731` | `#ecece8` | `#1e2024` |
| `--line` | `#e0e4ea` | `#272d38` | `#c9c9c2` | `#3a3d44` |
| `--line-strong` | `#c7ced8` | `#39414f` | `#8d8d85` | `#6b707a` |
| `--text` | `#1b1f25` | `#e7eaef` | `#0b0c0d` | `#ffffff` |
| `--text-muted` | `#535c68` | `#a2abb8` | `#3a3d42` | `#d0d4da` |
| `--accent` | `#0d9488` | `#2dd4bf` | `#0a6e65` | `#3ff0d8` |
| `--accent-ink` | `#ffffff` | `#06201c` | `#ffffff` | `#001a17` |
| `--accent-soft` | – | – | `#cfeae6` | `#0b3a35` |
| `--warn-soft` / `--warn-ink` | – | – | `#ffe08a` / `#3d2b00` | `#4a3a00` / `#ffe27a` |

Weitere: `--radius: 14px`, Baustelle `--tap: 4.25rem` (Knopfhöhe),
`--tile: 6rem` (Kachelhöhe), Grundschrift Baustelle 19 px, Büro 16 px.

### Was heute noch holpert (gute Ansatzpunkte)

- Die **Kopfleiste** braucht bei 390 px zwei Zeilen (Name, Umschalter,
  Offline-Pille, Hell/Dunkel) und frisst Platz.
- **Titel brechen mitten im Wort** („Heckenschni|tt“), weil der
  Stammdaten-Knopf daneben viel Breite nimmt. Der Zurück-Knopf „‹“ ist ein
  schmales Zeichen ohne Text.
- Der **Rückgängig-Hinweis** verdeckt unten Inhalte und Knöpfe.
- **Baustelle und Büro** wirken wie zwei Apps (andere Farben, andere
  Knöpfe, andere Dichte).
- Zeilenumbruch zwischen „§“ und „35a“.
- Leere Zustände (keine Kunden, keine Positionen, keine Statistik) sind nur
  grauer Text.
- Eingabefelder im Büro (dunkel) sind kaum als Felder erkennbar, z. B. die
  Passwortfelder unter Sicherung.
- Der antippbare Rechnungstitel (Kurzname vergeben) ist nur durch eine
  gepunktete Unterstreichung erkennbar.
- Die Statistik ist funktional, aber ohne Freude; die Diagramme sind klein.
- Das PDF ist sachlich-korrekt, hat aber noch keinen eigenen Auftritt
  (Logo, Farbe, Absender).

## 9. Meine Designsprache

> **Bitte vor dem Start ausfüllen** und passende Dateien (Logo, Fotos von
> Fahrzeug/Arbeitskleidung/Visitenkarte, Screenshots von Websites, die mir
> gefallen) mit hochladen.

- **Firmenname und Logo:** …
- **Farben** (Hausfarbe, gern mit Hex-Wert oder Foto): …
- **Schrift(en)**, die ich nutze oder mag: …
- **Drei Wörter**, wie sich die App anfühlen soll (z. B. robust, warm,
  aufgeräumt): …
- **Vorbilder** (Apps, Marken, Websites) – und was mir daran gefällt: …
- **Was ich nicht will:** …
- Soll das **PDF** wie mein Briefpapier aussehen? Gibt es eins? …

## 10. Nicht in dieser Runde

Kundenunterschrift, Fotos, Mahnwesen, E-Rechnung (XRechnung/ZUGFeRD),
Angebote, Abschlagsrechnungen, Rabatt/Skonto, Stoppuhr, mehrere Benutzer,
eigener Server (Raspberry Pi) – kommt später als eigenes Projekt. Bitte
keine Bildschirme dafür entwerfen; wo eine spätere Erweiterung Platz
braucht, reicht ein Hinweis.

## 11. Übergabe an Claude Code

Bitte am Ende liefern:

1. Die **Token-Liste** (CSS-Variablen) für Baustelle/Büro × hell/dunkel.
2. Die **Bildschirme** als HTML-Prototyp oder Übergabepaket, mit den Maßen
   (Abstände, Schriftgrößen, Radien) und den Zuständen (gedrückt,
   ausgewählt, deaktiviert, Fehler).
3. **Icons** (SVG, Lizenz angeben) und **App-Icon** (512 px, auch maskable).
4. Das **PDF-Layout** (A4, mit Maßen in mm oder pt).
5. Eine kurze Liste, **wo du von diesem Briefing abweichst** und warum.

Claude Code baut das danach in `rechnung/css/` und `rechnung/js/ui/` um,
ohne Fachlogik, Datenablage oder Rechnungsinhalte zu ändern, und prüft es im
Browser bei 320 und 390 px in hell und dunkel.
