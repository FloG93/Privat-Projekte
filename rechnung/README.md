# Rechnung

Rechnungen für Selbstständige als PDF – für **Kleinunternehmer nach § 19 UStG**
(keine Umsatzsteuer). Einmal Stammdaten eintragen, danach nach jeder Tätigkeit
nur noch Kunde wählen, Stunden, Stundensatz und Beschreibung eintragen und das
PDF herunterladen. Alles läuft im Browser, nichts wird hochgeladen.

**Online:** <https://flog93.github.io/Privat-Projekte/rechnung/>

## So benutzt du es

1. **Stammdaten** (einmalig): deine Angaben (Name, Adresse, Steuernummer, IBAN),
   Voreinstellungen (Standard-Stundensatz, Zahlungsziel), Kunden und – optional –
   Tätigkeitsvorlagen für Wiederkehrendes.
2. **Neue Rechnung**: Kunde aus der Liste, Stunden (`1,5` oder `1:30`),
   Stundensatz (kommt vom Kunden oder aus deinen Voreinstellungen) und
   Tätigkeit (frei oder per Vorlage). **PDF erstellen** speichert die Rechnung
   und lädt das PDF herunter. Mehrere Positionen sind möglich. Ein halb
   ausgefülltes Formular bleibt als Entwurf erhalten, auch nach dem Neuladen;
   **Formular leeren** verwirft ihn.
3. **Rechnungen**: alle erstellten Rechnungen, PDF erneut laden,
   Zahlungseingang mit Datum erfassen, Umsatz je Jahr.

Stunden werden auf zwei Nachkommastellen gerundet und genau so gerechnet,
wie sie auf der Rechnung stehen: `1:20` wird zu 1,33 Std. (das Formular zeigt
das unter dem Feld an). So lässt sich jede Zeile nachrechnen.

## Was auf der Rechnung steht

A4 im Stil von DIN 5008 (passt in einen Fensterumschlag): Briefkopf,
Empfängeranschrift, Rechnungsnummer, Datum, Leistungsdatum bzw. -zeitraum,
optional Kundennummer, Positionstabelle (Stunden, Satz, Betrag), Gesamtbetrag,
Hinweis nach § 19 UStG, Zahlungsziel mit Bankverbindung und Fußzeile mit
Kontakt und Steuernummer auf jeder Seite. Lange Rechnungen laufen über mehrere
Seiten.

- Rechnungsnummern: `JJJJ-NNN` (z. B. `2026-007`), je Jahr fortlaufend. Du kannst
  die Nummer überschreiben; doppelte Nummern lässt die App nicht zu. Wer schon
  Rechnungen woanders geschrieben hat, stellt unter *Voreinstellungen* die erste
  Nummer des Jahres ein.
- Eine erstellte Rechnung ist eine **Momentaufnahme**: Ändern sich später deine
  Adresse oder die Bankverbindung, bleibt das erneut geladene PDF so, wie es
  verschickt wurde.
- Pflichtangaben (Name, Anschrift, Steuernummer) prüft die App vor dem Erstellen,
  ebenso die Prüfsumme der IBAN – ein Tippfehler landet so nicht auf der Rechnung.
  Lange Namen und Adressen werden im PDF verkleinert, umbrochen oder gekürzt.
  Die rechtliche Richtigkeit der Rechnung bleibt deine Verantwortung.

## Daten und Sicherung

Gespeichert wird bei jeder Eingabe im `localStorage` dieses Browsers
(Schlüssel `rechnung.v1`, der Entwurf der neuen Rechnung unter
`rechnung.draft.v1`). Sind mehrere Tabs offen, übernimmt jeder sofort, was ein
anderer gespeichert hat. Geht der Browserspeicher verloren (Cache leeren,
anderes Gerät), sind auch die Rechnungen weg – deshalb unter *Stammdaten →
Sicherung* ab und zu eine JSON-Datei herunterladen. Beim Einspielen wird die Datei
streng geprüft; bei Fehlern bleibt alles unverändert.

## Aufbau

```
index.html          Einstieg
css/app.css         Gestaltung (Farben aus ../shared/css/ui.css)
js/format.js        Zahlen, Beträge, Datum (deutsch)
js/calc.js          Positionsbeträge und Summe in Cent
js/model.js         Datenmodell, Rechnungsnummern, Prüfung vor dem Erstellen
js/store.js         Speichern, Laden, Export/Import
js/pdf.js           PDF-Layout (jsPDF wird übergeben)
js/ui/              Ansichten: Neue Rechnung, Rechnungen, Stammdaten
tests/              Unit-Tests (node --test)
vendor/jspdf/       jsPDF 2.5.2 (unverändert, MIT)
```

Tests: `npm run test:rechnung` (oder `npm run check` für alles).

## Grenzen

- Nur Kleinunternehmer ohne Umsatzsteuer. Ausweisen von 19 % / 7 % ist nicht
  vorgesehen.
- Nur Stundenabrechnung (Stunden × Satz), keine Pauschalen oder Material.
- Kein Mahnwesen, keine E-Rechnung (XRechnung/ZUGFeRD). Nach meinem Kenntnisstand
  sind Kleinunternehmer von der Pflicht ausgenommen, E-Rechnungen *auszustellen*
  (empfangen müssen sie sie können) – bitte bei Bedarf mit der Steuerberatung
  prüfen.
