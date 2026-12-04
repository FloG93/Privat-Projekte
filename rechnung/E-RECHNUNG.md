# E-Rechnung – Prozessbeschreibung (nicht umgesetzt)

Stand: Dezember 2026. Nur Vorbereitung, damit später schnell angeknüpft werden
kann. **In der App ist nichts davon eingebaut.** Rechtliches und Fristen vor
der Umsetzung mit Steuerberatung bzw. aktuellem BMF-Schreiben abgleichen.

## 1. Worum es geht

Eine E-Rechnung ist eine **strukturierte Datei** (XML nach EN 16931), die eine
Buchhaltungssoftware ohne Abtippen einlesen kann. Ein PDF – auch unser PDF mit
GiroCode – ist rechtlich **keine** E-Rechnung, sondern eine „sonstige Rechnung“.

| Wer | Pflicht |
|---|---|
| Rechnungen an Privatkunden (B2C) | keine – PDF bleibt wie es ist |
| Empfangen von E-Rechnungen (B2B) | seit 1.1.2025 für alle Unternehmen |
| Ausstellen an Firmenkunden (B2B, Inland) | Übergang: bis Ende 2026 PDF/Papier erlaubt; 2027 nur noch bei Vorjahresumsatz ≤ 800.000 €; **ab 1.1.2028 für alle** |
| Kleinunternehmer (§ 19 UStG) | vom Ausstellen ausgenommen |
| Kleinbetragsrechnungen (≤ 250 € brutto) | ausgenommen |
| Behörden (B2G) | XRechnung mit **Leitweg-ID**, Einreichung über Portale (ZRE, OZG-RE) |

Aufbewahrt wird bei einer E-Rechnung **die XML-Datei** (sie ist das Original),
nicht das PDF.

## 2. Entscheidung: welches Format

| Format | Was | Aufwand hier | Empfehlung |
|---|---|---|---|
| **XRechnung (CII-Syntax)** | reine XML-Datei, geht neben dem PDF mit | mittel: XML aus vorhandenen Daten erzeugen | **zuerst** |
| ZUGFeRD / Factur-X (Profil EN 16931) | PDF/A-3 mit eingebetteter XML, ein Dokument für Mensch und Maschine | hoch: jsPDF kann weder PDF/A-3 noch Anhänge; bräuchte Nachbearbeitung (z. B. pdf-lib) samt XMP-Metadaten und ICC-Profil, Prüfung mit veraPDF | später, falls Kunden es verlangen |

ZUGFeRD-Profile MINIMUM und BASIC-WL gelten **nicht** als E-Rechnung.

## 3. Ablauf in der App (Zielbild)

1. **Stammdaten vorbereiten** (einmalig, Einstellungen → Meine Firma, Büro → Stammdaten → Kunden) – siehe Abschnitt 4.
2. **Prüfen** (`ui/baustelle/finish.js`): Bei Firmenkunden zusätzlich die
   E-Rechnungs-Pflichtangaben prüfen (`validateIssue` in `model.js` erweitern),
   fehlende Angaben in der Checkliste wie heute „Kunde“/„Leistung“ anzeigen.
3. **Erstellen** (`ui/issue.js` → `issueAndArchive`): neben dem PDF die XML aus
   **derselben** erstellten Rechnung erzeugen (die Kopien `invoice.company` /
   `invoice.customer` sind unveränderlich – nie aus aktuellen Stammdaten) und
   im selben Schreibvorgang archivieren, mit SHA-256 wie beim PDF.
4. **Teilen und Ablage** (`ui/share.js`, `ui/filing-ui.js`, `archive.js`): PDF und XML zusammen; XML auch ins Archiv-ZIP. Siehe Hürde „Web Share“.
5. **Storno** (`cancelAndArchive`): eigene XML mit Typ 384 (korrigierte
   Rechnung) oder 381 (Gutschrift) und Verweis auf die Ursprungsrechnung.
6. **Sicherung** (`backup.js`): neuer Bereich mit in Export, Prüfung
   (Prüfsumme) und Einspielen – wie `pdfs`.

Technisch: neue reine Funktion `js/xrechnung.js`
(`buildXRechnung(invoice, original?) → string`), testbar in Node wie
`pdf-model.js`. Neuer Speicher z. B. `einvoices` → `DB_VERSION` hochzählen; das
sichere Datenbank-Update (anderer Tab gibt frei, `onOutdated`/`onBlocked` in
`repo.js`) ist seit Version 2 vorhanden.

## 4. Datenlücken im heutigen Modell

| Pflichtangabe (EN 16931 / XRechnung) | heute | Lücke / Lösung |
|---|---|---|
| BT-31 USt-IdNr. **oder** BT-32 Steuernummer des Verkäufers | ein Feld `company.taxNumber` („Steuernummer oder USt-IdNr.“) | in zwei Felder trennen; Bestand automatisch zuordnen (`DE` + 9 Ziffern = USt-IdNr.) |
| BT-34 elektronische Adresse Verkäufer | `company.email` (freiwillig) | Pflicht, sobald E-Rechnung an |
| BG-6 Kontakt Verkäufer (Name, Telefon, E-Mail) | `company.name/phone/email` | Pflicht prüfen |
| BT-40 / BT-55 Ländercode | fehlt (immer Deutschland) | fest `DE`, später Feld |
| BT-49 elektronische Adresse Käufer | `customer.email` (freiwillig) | bei Firmenkunden mit E-Rechnung Pflicht |
| BT-10 Käuferreferenz (Leitweg-ID bei Behörden) | fehlt | neues Kundenfeld; ohne Eintrag Kundennummer |
| BT-130 Mengeneinheit (Code) | freier Text (`UNITS` in `ui/baustelle/master-sheet.js`) | Zuordnungstabelle, siehe 5.; unbekannte Einheit beim Anlegen der Tätigkeit melden |
| BT-72 Leistungsdatum / BG-14 Leistungszeitraum | `serviceRange(positions)` | vorhanden |
| BT-9 Fälligkeit / BT-20 Zahlungsbedingungen | `dueDate(invoice)` | vorhanden |
| BG-16 Zahlungsanweisung (Code 58 SEPA, IBAN, BIC) | `company.iban/bic` | vorhanden |
| BT-151 Steuerkategorie | nur Steuersatz (19/7/0) | 19/7 → `S`; Kleinunternehmer → `E` mit Befreiungsgrund „Kleinunternehmer gemäß § 19 UStG“; **0 %: klären**, ob `Z` (Nullsatz) oder `E` (befreit) |
| § 35a-Hinweis | im PDF-Kasten | nicht Pflicht in XML; als Freitext (BT-22) möglich |

## 5. Einheiten → UN/ECE-Codes (vor Umsetzung gegen aktuelle Codeliste prüfen)

| App | Code | Bedeutung |
|---|---|---|
| Std. | `HUR` | Stunde |
| Stück | `H87` | Stück |
| Sack | `XSA` | Sack (Packungscode, Rec. 21) |
| m² | `MTK` | Quadratmeter |
| m³ | `MTQ` | Kubikmeter |
| kg | `KGM` | Kilogramm |
| psch. | `LS` | Pauschale |
| km | `KMT` | Kilometer |

## 6. Rechenregeln (passen schon)

- Zeilen-Netto = Menge × Einzelpreis, je Zeile auf Cent gerundet (`lineCents`
  in `calc.js`) → Summe der Zeilen = Gesamt-Netto (BR-CO-10).
- Steuer je Steuersatz auf die Summe der Netto-Beträge dieses Satzes
  (`invoiceTotals` / `vatCents`) → passt zu BR-CO-17.
- Helferzeilen sind normale Zeilen (Menge = Helfer × Stunden).
- Trotzdem: Tests mit allen Beispielrechnungen aus `js/demo-data.js` (Testmodus)
  (privat, Firma, Storno, Kleinunternehmer, gemischte Sätze, 40 Positionen).

## 7. Hürden, die schon bekannt sind

1. **Web Share und XML:** Android/Chrome erlaubt beim Teilen nur bestimmte
   Dateitypen; `application/xml` wird ggf. abgelehnt (`navigator.canShare`).
   Ausweichen: XML herunterladen, oder Teilen nur des PDFs und XML per
   „Speichern“. Auf echten Geräten testen.
2. **Prüfen der XML:** Offizieller Prüfer ist der **KoSIT-Validator** (Java)
   mit der XRechnung-Konfiguration – lokal ausführen, **keine Kundendaten an
   Online-Prüfer** schicken (`tests/privacy.test.mjs` beachten). Ob die
   Downloads in der Entwicklungsumgebung erlaubt sind, vorher klären;
   Prüfdateien als Test-Fixtures ablegen.
3. **Unveränderlichkeit:** XML wird beim Erstellen erzeugt und nie wieder neu.
   Alte Rechnungen bekommen nachträglich keine XML.
4. **Empfangsweg:** Viele Firmenkunden wollen die E-Rechnung per Mail an eine
   bestimmte Adresse oder über ein Portal – Adresse gehört an den Kunden
   (BT-49), nicht an die Rechnung.
5. **Behörden:** zusätzlich Leitweg-ID und Portal-Upload; erst angehen, wenn es
   solche Kunden gibt.

## 8. Reihenfolge für die Umsetzung

1. Stammdaten trennen/ergänzen (Steuernummer/USt-IdNr., Käuferreferenz,
   Einheiten-Codes) – mit Datenübernahme und Tests.
2. `js/xrechnung.js` (CII) + Tests gegen Beispielrechnungen; Prüfung mit
   KoSIT-Validator.
3. Archivieren beim Erstellen (neuer Speicher, Sicherung, Prüfsumme).
4. Prüfen-Bildschirm: Pflichtangaben bei Firmenkunden.
5. Teilen/Herunterladen, auf Android und iPhone testen.
6. Optional später: ZUGFeRD (PDF/A-3 + XML).

## 9. Offene Fragen an den Betrieb

- Vorjahresumsatz über 800.000 €? (Pflicht ab 2027 oder erst 2028)
- Gibt es Behörden als Kunden (Leitweg-ID)?
- Welche Kunden wollen schon heute E-Rechnungen, in welchem Format?
- 0-%-Positionen: Nullsatz oder steuerbefreit?
