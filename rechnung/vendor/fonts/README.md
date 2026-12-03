# Noto Sans (Regular, Bold)

Schrift für das Rechnungs-PDF, unverändert aus dem Noto-Projekt übernommen
(`notofonts/notofonts.github.io`, `fonts/NotoSans/hinted/ttf/`), Version in
`VERSION`, Lizenz in `LICENSE` (SIL Open Font License 1.1).

Warum eine eigene Schrift: Die eingebauten PDF-Schriften von jsPDF können nur
Latin-1. Namen wie „Yılmaz“, „Łukasz“ oder „Čapek“ erschienen damit falsch.
Noto Sans enthält alle europäischen Buchstaben und das €-Zeichen.

Geladen wird sie in `js/pdf-fonts.js`; der Service Worker hält sie für den
Offline-Betrieb vor (`ASSETS` in `sw.js`).

Aktualisieren: neue TTF-Dateien aus derselben Quelle kopieren, `VERSION`
anpassen, eine Rechnung mit Umlauten, „ı“, „ł“, „č“ und € erzeugen und das PDF
ansehen.

## Space Grotesk und Hanken Grotesk (Oberfläche)

Seit Rechnung V2 die Schriften der App-Oberfläche (Space Grotesk für Zahlen
und Fragen, Hanken Grotesk für den Rest), als variable WOFF2 (Teilmengen
`latin` und `latin-ext`, dieses enthält „ı“) aus den Paketen
`@fontsource-variable/space-grotesk` und `@fontsource-variable/hanken-grotesk`
5.3.0. Lizenzen: `LICENSE-SpaceGrotesk`, `LICENSE-HankenGrotesk` (SIL OFL 1.1).
Eingebunden über `css/fonts.css`. Für das PDF bleibt Noto Sans (jsPDF braucht
statische TTF).
