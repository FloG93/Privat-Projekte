# qrcode-generator

QR-Codes für den GiroCode auf der Rechnung, unverändert von
[qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) übernommen
(Version in `VERSION`, Lizenz MIT in `LICENSE`). Dieselbe Datei wie in
`poster/vendor/`. Geladen per `<script>`; legt `window.qrcode` an.

Achtung: Die Bibliothek wandelt Text standardmäßig **nicht** in UTF-8 um.
`js/girocode.js` übergibt deshalb schon fertige UTF-8-Bytes und stellt an der
Bibliothek nichts um.

Aktualisieren: `qrcode.js` aus dem npm-Paket `qrcode-generator` kopieren,
`VERSION` anpassen, `npm run test:rechnung` (Umlaut-Test in `girocode.test.mjs`).
