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
