# Rechnung

Rechnungen für Handwerk und Garten, direkt auf der Baustelle erfasst. Die App
fragt Schritt für Schritt nach, was gemacht wurde – Arbeit (auch mit Helfern),
Material, Anfahrt, Entsorgung –, hält offene Rechnungen über mehrere Tage und
fragt am Ende: „Rechnung abgeschlossen?“ Heraus kommt ein PDF mit
Umsatzsteuer, dem Arbeitskosten-Betrag nach § 35a EStG und dem
Aufbewahrungshinweis für Privatkunden. Läuft im Browser, offline und als
installierte App; die Daten verlassen das Gerät nicht.

**Online:** <https://flog93.github.io/Privat-Projekte/rechnung/>

## So benutzt du es

### Einmalig: Stammdaten (Büro → Stammdaten)

- **Firma:** Name, Anschrift, Steuernummer, IBAN (wird geprüft), Zahlungsziel,
  **Besteuerung** (Kleinunternehmer oder Regelbesteuerung, jeweils ab einem
  Datum), Helfer-Stundensatz, Texte auf der Rechnung.
- **Tätigkeiten:** Katalog mit Art (Arbeit, Material, Anfahrt, Entsorgung),
  Einheit, **Nettopreis**, Steuersatz (19 / 7 / 0 %) und ob der Eintrag als
  Arbeitskosten (§ 35a) zählt. Neue Einträge lassen sich auch unterwegs
  anlegen.
- **Kunden:** Privat oder Firma, Anschrift; Telefon und E-Mail sind freiwillig.

### Auf der Baustelle (Führungsmodus)

1. **Für wen arbeitest du heute?** Kunde antippen. Offene Rechnungen stehen
   oben; mehrere gleichzeitig sind möglich.
2. **+ Position erfassen:** Art → Eintrag → Menge (− / + oder Schnellwahl) und
   Tag (heute, gestern, anderes). Bei Arbeit folgt **„Hat jemand geholfen?“** –
   *Nein* speichert sofort, *Ja* fragt nach Anzahl und Zeit der Helfer und legt
   eine eigene Helferzeile an.
   Die große Zahl lässt sich antippen und eintippen (`137`, `12,75`, `1:30`).
   Beim Ändern einer Position gehen Text, Preis, Menge und jedes Datum.
3. Nach jedem Speichern gibt es ein paar Sekunden lang **Rückgängig**.
   Positionen antippen zum Ändern oder Löschen, solange die Rechnung offen ist.
   **„Wie beim letzten Mal“** übernimmt die Positionen der letzten Rechnung an
   diesen Kunden.
4. **Für heute fertig → Rechnung abgeschlossen?**
   *Nein:* sie bleibt offen, morgen geht es weiter.
   *Ja:* Prüfen (Summen, § 35a-Betrag, Rechnungsdatum, Vorschau) → **Rechnung
   erstellen** → PDF über das Teilen-Menü verschicken.

Die Stammdaten sind von jedem Schritt aus erreichbar; nach dem Schließen geht
es genau dort weiter.

### Im Büro

- **Rechnungen:** offen, erstellt, bezahlt, überfällig, storniert. PDF öffnen
  oder teilen (immer das archivierte Original), Zahlung erfassen, stornieren
  (auch „Stornieren und neu erstellen“).
- **Statistik:** Umsatz je Monat nach Rechnungsdatum oder Zahlungseingang,
  Umsatzsteuer je Quartal (Hilfe für die Voranmeldung), offene Beträge,
  Stunden mit Helferanteil, Kunden, Tätigkeiten, Anteile Arbeit/Material.
- **Sicherung:** siehe unten.

## Steuerliches, kurz

- Preise sind **netto**; die Umsatzsteuer wird je Steuersatz auf die Summe
  gerechnet. Maßgeblich für Kleinunternehmer oder Regelbesteuerung ist das
  **Leistungsdatum**. Fallen die Positionen einer Rechnung auf beide Seiten
  eines Stichtags, bietet die App das Aufteilen an.
- Bei Privatkunden stehen auf der Rechnung die Arbeits- und Fahrtkosten nach
  § 35a EStG (mit dem Hinweis auf unbare Zahlung) und der Hinweis auf die
  zweijährige Aufbewahrungspflicht.
- Erstellte Rechnungen lassen sich nicht mehr ändern, nur stornieren. Die
  Stornorechnung bekommt die nächste Nummer.
- Das ist keine Steuerberatung; welcher Satz für welche Leistung gilt, klärt
  im Zweifel die Steuerberatung.

## Angebote

Startseite → **Neues Angebot**: Kunde wählen, Positionen wie bei einer Rechnung
erfassen (ohne Datum), dann **Kostenvoranschlag** (unverbindliche Schätzung,
Vorgabe) oder **Festpreis** und „Gültig bis“ wählen. „Fertigstellen“ vergibt eine
eigene Nummer (`A-2027-001`) und erstellt das PDF. Danach bleibt es unverändert;
„Kopieren und ändern“ macht ein neues daraus.

- **Zugesagt** legt eine offene Rechnung mit allen Positionen an. Sie zählen als
  geplant, bis Menge und Tag bestätigt sind; vorher lässt sich die Rechnung nicht
  erstellen. Darüber steht der Vergleich mit dem Angebot, ab 10 % mehr mit Hinweis.
- Drei Tage vor Ablauf erscheint das Angebot auf der Startseite unter „Nachfassen“.
- Umsatz, Steuer und Rechnungsnummern bleiben unberührt.

## Daten, Datenschutz und Sicherung

- Alles liegt in der Browser-Datenbank dieses Geräts (IndexedDB `rechnung`),
  mit einem Änderungsprotokoll, das ein späterer eigener Server (z. B.
  Raspberry Pi) abgleichen kann. Daten der ersten Fassung (`rechnung.v1`)
  werden beim ersten Start übernommen und bleiben als Rückfallkopie liegen.
- **Sicherung nach dem Prinzip Gürtel und Hosenträger:** automatische
  Zwischenstände (die letzten 30, mindestens stündlich bei Änderungen und
  nach jeder Rechnung), archivierte Original-PDFs mit Prüfwert,
  **verschlüsselte Sicherungsdatei** (`.rsich.txt` – als Text, damit Android
  sie direkt nach Drive teilen kann; ältere `.rsich` lassen sich weiter
  einspielen; Passwort) zum Teilen in Cloud,
  Mail oder auf einen USB-Stick („Auf dem Handy speichern“ zählt erst, wenn
  bestätigt ist, dass die Datei auch woanders liegt), Erinnerung nach 7 bzw. 14 Tagen und
  „Sicherung prüfen“, ohne etwas zu verändern. Beim Einspielen einer älteren
  Sicherung bleiben danach erstellte Rechnungen samt PDF erhalten; eine
  fremde Sicherung mit denselben Rechnungsnummern wird abgewiesen.
- **NAS-Ablage** (Einstellungen → NAS-Ablage): sichert von selbst und
  verschlüsselt auf ein eigenes NAS oder einen eigenen Server. Anleitung und
  Container: [`rechnung-ablage/`](../rechnung-ablage/README.md).
- **Ablage** (Büro → Sicherung, Ebene 1): Jede erstellte Rechnung wird einmal
  über das Teilen-Menü außerhalb des Handys gespeichert (Google Drive o. Ä.) –
  auf dem Fertig-Bildschirm („Im Archiv ablegen“), je Karte oder gesammelt
  (bis 10 auf einmal). Nicht abgelegte Rechnungen sind markiert; nach 3 Tagen
  leuchtet der Punkt im Menü. Der Vermerk steht in `settings/filing`
  (`js/filing.js`), weil erstellte Rechnungen unveränderbar sind; er wird beim
  Einspielen zusammengeführt und beim Zurückholen nie zurückgedreht.
- **Archiv als ZIP** (`js/archive.js`, `js/zip.js`): alle PDFs eines Jahres,
  dazu `Rechnungsliste.csv` (Excel), `Pruefsummen.txt` (`sha256sum -c`) und
  `LIESMICH.txt`. Prüfwerte werden vorher nachgerechnet; Auffälligkeiten
  stehen in `PROBLEME.txt`. Unverschlüsselt. Android lädt ZIPs herunter
  (nicht teilbar), danach lässt sich der Inhalt als abgelegt vermerken.
- Auf dem **iPhone** die App zum Home-Bildschirm hinzufügen – sonst löscht
  Safari die Daten nach 7 Tagen ohne Nutzung.
- Kunden mit Rechnungen lassen sich nur sperren; gelöscht werden können sie
  nach Ablauf der 8-jährigen Aufbewahrungsfrist – dann samt Kopien im
  Protokoll und in den Zwischenständen. Dateien außerhalb der App (Sicherungen,
  abgelegte PDFs) und die Rückfallkopie `rechnung.v1` bleiben. Je Kunde gibt es einen
  Datenauszug. Vorlagen für Verzeichnis und Datenschutzhinweis:
  [`DATENSCHUTZ.md`](DATENSCHUTZ.md).

## Aufbau

```
index.html, sw.js, manifest.webmanifest, icons/
css/app.css          Büro und Grundgerüst (Farben aus ../shared/css/ui.css)
css/baustelle.css    Design „Baustelle“ (groß, harter Kontrast)
js/calc.js           Beträge, USt je Satz, Arbeitskosten
js/taxmode.js        Besteuerung nach Stichtag
js/model.js          Datenmodell, Helferzeilen, Nummern, Erstellen, Storno
js/repo.js           IndexedDB mit Änderungsprotokoll (und Speicher-Variante)
js/migrate.js        Übernahme der ersten Fassung
js/pdf-model.js      Inhalt des PDFs (getestet), js/pdf.js zeichnet
js/quote.js          Angebote: Regeln, Zusage, Vergleich mit der Rechnung
js/nas.js            Automatische Sicherung aufs eigene NAS
js/crypto.js, backup.js   Verschlüsselte Sicherung, Prüfen, Zwischenstände
js/stats.js, privacy.js   Statistik, Sperren/Löschfristen/Datenauszug
js/ui/               Oberfläche: baustelle/ (Führungsmodus), buero/
*-legacy.js          Module der ersten Fassung, nur für die Übernahme
vendor/              jsPDF (MIT), Noto Sans (OFL)
tests/               Unit-Tests (node --test)
```

Tests: `npm run test:rechnung` (oder `npm run check` für alles).

## Grenzen

- Kein eigener Server und kein Abgleich zwischen Geräten (geplant als eigenes
  Projekt). Bis dahin ist die verschlüsselte Sicherungsdatei der Weg auf ein
  anderes Gerät.
- Keine Barzahlung/Kasse, keine Umkehr der Steuerschuld (§ 13b UStG), keine
  E-Rechnung (XRechnung/ZUGFeRD), kein Mahnwesen, keine
  Abschlagsrechnungen. Angebote ohne Widerrufsbelehrung und Unterschrift:
  Bei Privatkunden, die zu Hause beauftragen, muss die Belehrung getrennt
  übergeben werden.
