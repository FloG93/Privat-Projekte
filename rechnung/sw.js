'use strict';
// Cache-Version bei JEDER Dateiänderung hochzählen – sonst bekommen installierte
// Geräte weiter die alten Dateien aus dem Cache.
//
// Alle Apps dieses Repositories liegen auf derselben Herkunft
// (flog93.github.io) und teilen sich den Cache-Speicher. Deshalb hat dieser
// Worker ein eigenes Präfix, beantwortet nur seine eigenen Dateien (SHELL) und
// löscht beim Aktivieren nur eigene Altstände.
const CACHE_PREFIX = 'pp-rechnung-';
const CACHE = CACHE_PREFIX + 'v29';
const ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './favicon.svg',
  './css/app.css',
  './css/baustelle.css',
  './css/fonts.css',
  './css/pdf-preview.css',
  './css/tokens.css',
  './css/v2.css',
  './icons/apple-touch-icon.png',
  './icons/favicon-32.png',
  './icons/icon-192-maskable.png',
  './icons/icon-192.png',
  './icons/icon-512-maskable.png',
  './icons/icon-512.png',
  './js/archive.js',
  './js/backup.js',
  './js/boot-guard.js',
  './js/calc-legacy.js',
  './js/calc.js',
  './js/crypto.js',
  './js/demo-data.js',
  './js/file-names.js',
  './js/filing.js',
  './js/format.js',
  './js/girocode.js',
  './js/greeting.js',
  './js/legacy-store.js',
  './js/main.js',
  './js/migrate.js',
  './js/model-legacy.js',
  './js/model.js',
  './js/nas.js',
  './js/pdf-fonts.js',
  './js/pdf-legacy.js',
  './js/pdf-model.js',
  './js/pdf.js',
  './js/privacy.js',
  './js/quote.js',
  './js/repo.js',
  './js/settings-check.js',
  './js/share-text.js',
  './js/stats.js',
  './js/taxmode.js',
  './js/test-mode.js',
  './js/zip.js',
  './js/ui/app-state.js',
  './js/ui/bottom-nav.js',
  './js/ui/icons.js',
  './js/ui/dom.js',
  './js/ui/filing-ui.js',
  './js/ui/form-fields.js',
  './js/ui/import-legacy.js',
  './js/ui/install-hint.js',
  './js/ui/issue.js',
  './js/ui/nas-ui.js',
  './js/ui/pdf-preview.js',
  './js/ui/router.js',
  './js/ui/settings.js',
  './js/ui/share.js',
  './js/ui/splash.js',
  './js/ui/test-mode-ui.js',
  './js/ui/views.js',
  './vendor/fonts/hanken-grotesk-latin-ext-wght-normal.woff2',
  './vendor/fonts/hanken-grotesk-latin-wght-normal.woff2',
  './vendor/fonts/NotoSans-Bold.ttf',
  './vendor/fonts/NotoSans-Regular.ttf',
  './vendor/fonts/space-grotesk-latin-ext-wght-normal.woff2',
  './vendor/fonts/space-grotesk-latin-wght-normal.woff2',
  './vendor/jspdf/jspdf.umd.min.js',
  './vendor/pdfjs/pdf.min.mjs',
  './vendor/pdfjs/pdf.worker.min.mjs',
  './vendor/qrcode/qrcode-generator.js',
  './js/ui/baustelle/common.js',
  './js/ui/baustelle/draft-doc.js',
  './js/ui/baustelle/finish.js',
  './js/ui/baustelle/invoice.js',
  './js/ui/baustelle/master-sheet.js',
  './js/ui/baustelle/position-draft.js',
  './js/ui/baustelle/position-edit.js',
  './js/ui/baustelle/position-steps.js',
  './js/ui/baustelle/quotes.js',
  './js/ui/baustelle/resume.js',
  './js/ui/baustelle/start.js',
  './js/ui/buero/backup.js',
  './js/ui/buero/common.js',
  './js/ui/buero/invoices.js',
  './js/ui/buero/master.js',
  './js/ui/buero/stats.js',
  '../shared/css/ui.css',
  '../shared/js/theme.js',
];

const SHELL = new Set(ASSETS.map((p) => new URL(p, self.location).pathname));

self.addEventListener('install', (e) => {
  e.waitUntil(
    // „reload“ am Browser-Cache vorbei: sonst können kurz nach einer Veröffentlichung
    // alte und neue Dateien gemischt im neuen Cache landen.
    caches.open(CACHE)
      .then((c) => c.addAll(ASSETS.map((p) => new Request(p, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys
        .filter((k) => k.indexOf(CACHE_PREFIX) === 0 && k !== CACHE)
        .map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Nur aus dem EIGENEN Cache antworten. `caches.match()` sucht in allen Caches
// der Herkunft – und BodenNivel speichert dieselben Dateien aus `shared/`. Dessen
// alte `theme.js` (ohne `setTheme`) kam so zuerst und die App startete nicht.
//
// Kein Aktualisieren im Hintergrund: Ein Cache-Stand ist unveränderlich, neue
// Dateien kommen nur mit neuer CACHE-Version (install lädt alles frisch). Sonst
// könnten einzelne neue Dateien neben alten im Cache landen und sich beißen.
// Ohne Netz bleibt die App so auf der Baustelle und im Garten benutzbar.
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== location.origin) return;
  if (!SHELL.has(url.pathname)) return; // Fremdes im Scope unangetastet lassen

  e.respondWith(
    caches.open(CACHE)
      .then((c) => c.match(e.request, { ignoreSearch: true }))
      .then((cached) => cached || fetch(e.request))
  );
});
