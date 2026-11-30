# Rechnung – Umsatzsteuer, Führungsmodus, Pi-fähige Datenablage: Umsetzungsplan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `rechnung/` wird zur Baustellen-App mit 19 % USt, Führungsmodus, offenen Rechnungen über mehrere Tage, Helfer-Zeilen, Storno, Statistik, verschlüsselter Sicherung und Offline-Betrieb – Daten in IndexedDB mit Änderungsprotokoll, bereit für einen späteren Pi-Abgleich.

**Architecture:** Teil 1 baut den Fachkern als reine, in Node getestete Module neben der laufenden App (die App selbst ändert sich noch nicht). Teil 2 baut die neue Oberfläche auf diesem Kern, übernimmt die Altdaten beim ersten Start und schaltet `index.html` um. Jeder Teil endet mit einem eigenen PR; `main` bleibt nach jedem Teil lauffähig.

**Tech Stack:** Reines HTML/CSS/JavaScript (ES-Module, JSDoc + `tsc --noEmit`), IndexedDB, WebCrypto, jsPDF 2.5.2 (vorhanden), eine OFL-Schrift für das PDF, Service Worker, `node --test`, Browser-Proben mit Playwright über `npx` (nicht im Repo).

**Spec:** `docs/superpowers/specs/2026-11-29-rechnung-fuehrungsmodus-design.md` (Abschnittsnummern unten = §n dort). Mockup der Oberfläche: <https://claude.ai/artifact/FqhfPCurRGfyiqER1xfsMz>.

## Global Constraints

- Kein Build, keine npm-Pakete im Repo; Fremddateien unverändert unter `rechnung/vendor/<name>/` mit `LICENSE` und `VERSION`.
- Kommentare und Doku deutsch, Bezeichner englisch, Commit-Betreff deutsch im Imperativ; Commit-Nachrichten enden mit den Attribution-Zeilen der Sitzung.
- Jede öffentliche Funktion mit JSDoc-Typen; vor jedem Commit `npm run check` grün.
- Neue Testdateien landen automatisch in `npm run test:rechnung` (`rechnung/tests/*.test.mjs`).
- Nur relative Pfade; neue Verweisarten über `new URL('…', import.meta.url)` (prüft `tools/check-links.mjs`).
- Beträge in Cent (Integer); Mengen höchstens 2 Nachkommastellen (`roundHours` aus `format.js`).
- Preise netto **[spec §5.2]**; USt je Steuersatz auf die Summe, kaufmännisch gerundet; zulässige Sätze 19, 7, 0.
- Besteuerungsart nach Leistungsdatum (letzter Positionstag) **[§5.1]**.
- Eine Rechnung mit `status: 'issued'` wird nie mehr geschrieben **[§7.2]**.
- IndexedDB-Name `rechnung`, Version 1; Altschlüssel `rechnung.v1` und `rechnung.draft.v1` werden nie gelöscht **[§7.4]**.
- Service Worker: Präfix `pp-rechnung-`, beantwortet nur `rechnung/`-Pfade.
- Zahlenfelder `type="text" inputmode="decimal"`; keine Helfernamen speichern **[§10]**.
- Keine Rechts- oder Steuerberatung in Texten der App über das in der Spec Festgelegte hinaus.

## Review Focus

1. **Neuladen oder Tab schließen mitten in der Erfassung** (Handy entlädt den Tab): gespeicherte Positionen sind da, eine halb gewählte Position (Menge-Schritt) ist wiederhergestellt. → Test in Task 11.
2. **Zwei offene Tabs:** Eine Änderung in Tab A erscheint in Tab B ohne Neuladen; B überschreibt nichts. Mit IndexedDB gibt es kein `storage`-Ereignis mehr. → `BroadcastChannel('rechnung')`, Test in Task 9.
3. **IndexedDB nicht verfügbar** (privates Fenster, gesperrte Website-Daten): Die App startet trotzdem, arbeitet im Arbeitsspeicher und zeigt eine rote Warnung statt einer leeren Seite. → Test in Task 9.
4. **Offline nach dem ersten Laden – inklusive PDF-Schrift und jsPDF:** Ein PDF lässt sich ohne Netz erstellen. → `ASSETS`-Test und Probe in Task 17.
5. **Echte Altdaten mit Sonderfällen:** gelöschter Kunde mit vorhandener Rechnung, Rechnung ohne `serviceTo`, leerer Entwurf, Stunden mit 3 Nachkommastellen aus Altbestand. → Tests in Task 4.

---

## Dateistruktur

| Datei | Verantwortung | Task |
| --- | --- | --- |
| `rechnung/js/taxmode.js` | Besteuerungsart je Datum, Stichtag-Prüfung | 1 |
| `rechnung/js/calc.js` (neu geschrieben) | Positionsbetrag, Summen je Satz, Arbeitskosten, Gruppen | 1 |
| `rechnung/js/model.js` (neu geschrieben) | Typen, Positionen/Helfer, Nummern, Prüfen, Erstellen, Storno, Zustand | 2 |
| `rechnung/js/repo.js` | Datenablage: Speicher- und IndexedDB-Implementierung, Protokoll | 3 |
| `rechnung/js/migrate.js` | Übernahme `rechnung.v1` → neue Datensätze | 4 |
| `rechnung/js/pdf-legacy.js` | bisheriges `pdf.js`, nur für Altrechnungen | 4 |
| `rechnung/js/legacy-store.js` | bisheriges `store.js` (nur Lesen/Prüfen alter Daten) | 4 |
| `rechnung/js/pdf-model.js` | reine Aufbereitung: Zeilen, Gruppen, Summen, Hinweistexte | 5 |
| `rechnung/js/pdf.js` (neu geschrieben) | Zeichnen mit jsPDF + Schrift | 5 |
| `rechnung/js/pdf-fonts.js` | Schrift laden (Base64) | 5 |
| `rechnung/vendor/fonts/` | Noto Sans Regular/Bold TTF, `LICENSE` (OFL), `VERSION` | 5 |
| `rechnung/js/crypto.js` | SHA-256, Verschlüsseln/Entschlüsseln | 6 |
| `rechnung/js/backup.js` | Export, Prüfen, Einspielen, Zwischenstände, Erinnerung | 6 |
| `rechnung/js/stats.js` | Statistik-Aggregationen | 7 |
| `rechnung/js/privacy.js` | Sperren, Löschfristen, Datenauszug | 8 |
| `rechnung/DATENSCHUTZ.md` | Vorlage Verzeichnis + Kundenhinweis | 8 |
| `rechnung/js/main.js` (neu geschrieben) | Start, Übernahme, Router, Bereiche, Mehr-Tab | 9 |
| `rechnung/js/ui/router.js` | Hash-Routen | 9 |
| `rechnung/js/ui/dom.js` (erweitert) | `el`, `field`, Blatt (Sheet), Hinweis mit Rückgängig | 9 |
| `rechnung/css/baustelle.css` | Design-B-Tokens und Bausteine | 9 |
| `rechnung/js/ui/baustelle/*.js` | Schritte des Führungsmodus | 10–12 |
| `rechnung/js/ui/buero/*.js` | Rechnungen, Stammdaten, Statistik, Sicherung | 13–16 |
| `rechnung/js/ui/share.js` | Teilen-Menü mit Fallback Download | 12 |
| `rechnung/sw.js`, `manifest.webmanifest`, `icons/` | Offline, Installation | 17 |

Gelöscht in Task 9: `rechnung/js/ui/new-invoice.js`, `invoices.js`, `master-data.js`, `types.js` (ersetzt). `store.js` wird in Task 4 zu `legacy-store.js`, `pdf.js` zu `pdf-legacy.js`; zusammen mit `calc-legacy.js` und `model-legacy.js` (Tasks 1–2) bleiben sie dauerhaft für die Übernahme alter Daten und Sicherungen.

---

# Teil 1 – Fachkern (App bleibt unverändert)

### Task 1: Besteuerungsart und Summen

**Files:**
- Create: `rechnung/js/taxmode.js`, `rechnung/tests/taxmode.test.mjs`
- Modify: `rechnung/js/calc.js` (neu schreiben; `lineCents` bleibt), `rechnung/tests/calc.test.mjs`

**Interfaces:**
- Produces:
  - `/** @typedef {'small' | 'regular'} TaxMode */` (`small` = Kleinunternehmer)
  - `/** @typedef {{ from: string, mode: TaxMode }} TaxPeriod */`
  - `taxModeAt(periods: TaxPeriod[], dateISO: string): TaxMode` – letzter Zeitraum mit `from <= dateISO`; keiner → `'small'`.
  - `needsSplit(periods: TaxPeriod[], datesISO: string[]): boolean`
  - `lineCents(quantity: number, unitCents: number): number` (wie bisher, auch negativ symmetrisch: `lineCents(-2, 4500) === -9000`)
  - `vatCents(netCents: number, rate: number): number` – kaufmännisch, symmetrisch für negative Beträge.
  - `/** @typedef {{ quantity: number, unitCents: number, vatRate: number, labor: boolean }} Priced */`
  - `invoiceTotals(positions: Priced[], mode: TaxMode): Totals` mit
    `Totals = { net, vat, gross, byRate: { rate, net, vat }[], labor: { net, vat, gross }, other: { net } }` – `byRate` absteigend nach Satz, nur Sätze mit Positionen; bei `small` ist `vat` überall 0 und `byRate` leer.

- [ ] **Step 1: Failing tests schreiben**

```js
// taxmode.test.mjs
const periods = [{ from: '2026-01-01', mode: 'small' }, { from: '2026-12-01', mode: 'regular' }]
assert.equal(taxModeAt(periods, '2026-11-30'), 'small')
assert.equal(taxModeAt(periods, '2026-12-01'), 'regular')
assert.equal(taxModeAt([], '2026-12-05'), 'small')
assert.equal(taxModeAt([{ from: '2026-12-01', mode: 'regular' }, { from: '2026-01-01', mode: 'small' }], '2026-12-02'), 'regular') // unsortiert
assert.equal(needsSplit(periods, ['2026-11-30', '2026-12-01']), true)
assert.equal(needsSplit(periods, ['2026-12-01', '2026-12-03']), false)
// calc.test.mjs
assert.equal(vatCents(38400, 19), 7296)
assert.equal(vatCents(-38400, 19), -7296)
assert.equal(vatCents(50, 19), 10) // 9,5 → 10
const t = invoiceTotals([
  { quantity: 4, unitCents: 4500, vatRate: 19, labor: true },   // 18000
  { quantity: 1, unitCents: 2500, vatRate: 19, labor: true },   // 2500
  { quantity: 2.5, unitCents: 3000, vatRate: 19, labor: false },// 7500
  { quantity: 3, unitCents: 1290, vatRate: 7, labor: false },   // 3870
], 'regular')
assert.deepEqual(t.byRate, [{ rate: 19, net: 28000, vat: 5320 }, { rate: 7, net: 3870, vat: 271 }])
assert.deepEqual([t.net, t.vat, t.gross], [31870, 5591, 37461])
assert.deepEqual(t.labor, { net: 20500, vat: 3895, gross: 24395 })
assert.equal(t.other.net, 11370)
const s = invoiceTotals([{ quantity: 2, unitCents: 4500, vatRate: 19, labor: true }], 'small')
assert.deepEqual([s.net, s.vat, s.gross, s.byRate.length, s.labor.gross], [9000, 0, 9000, 0, 9000])
```

- [ ] **Step 2:** `npm run test:rechnung` → FAIL (Module/Exporte fehlen).
- [ ] **Step 3:** Alte `calc.js` nach `calc-legacy.js` kopieren und die alte `model.js` darauf umstellen. Dann `taxmode.js` und `calc.js` umsetzen. `labor.vat` = Summe über Sätze von `vatCents(laborNet je Satz, Satz)`. `totalCents`/`totalHours` entfallen aus `calc.js`; alte Tests für sie wandern mit nach `calc-legacy`.
- [ ] **Step 4:** `npm run check` → PASS.
- [ ] **Step 5:** Commit „Rechnung: Besteuerungsart nach Stichtag und Summen je Steuersatz rechnen“.

### Task 2: Datenmodell, Erstellen, Storno

**Files:**
- Modify: `rechnung/js/model.js` (neu schreiben), `rechnung/tests/model.test.mjs` (neu schreiben)
- Create: `rechnung/js/model-legacy.js` (Kopie der alten `model.js`, nur bis Task 9 für die alte UI)

**Interfaces:**
- Consumes: Task 1; `roundHours`, `isValidIban`, `isValidDate`, `addDays` aus `format.js`.
- Produces (Typen als JSDoc in `model.js`):
  - `Meta = { id, createdAt, updatedAt, rev, deviceId }` – setzt die Ablage (Task 3), nicht das Modell.
  - `Company = { name, street, zip, city, email, phone, taxNumber, iban, bic, bank, paymentDays, startNumber, intro, closing, smallBusinessNote, taxPeriods: TaxPeriod[], retentionNotice: boolean, show35a: boolean, helperRateCents: number }`
  - `Customer = { id, name, contact, street, zip, city, customerNumber, email, phone, kind: 'private'|'business', blocked: boolean, paymentDays: number|null }`
  - `CatalogEntry = { id, kind: PositionKind, text, unit, unitCents, vatRate: 0|7|19, labor: boolean, helperRateCents: number|null }`, `PositionKind = 'work'|'material'|'travel'|'disposal'`
  - `Position = { id, kind, text, unit, quantity, unitCents, vatRate, labor, date, catalogId: string|null, helper: { count: 1|2|3, hoursEach: number }|null, pairedWith: string|null }`
  - `Invoice = { id, status: 'open'|'issued', customerId, title, positions: Position[], number: string|null, date: string|null, taxMode: TaxMode|null, paymentDays: number|null, company: Company|null, customer: Customer|null, totals: Totals|null, cancels: string|null, legacy: boolean, pdfId: string|null }`
  - `Payment = { id, invoiceId, date, cents }`
  - `DEFAULT_COMPANY: Company` (`retentionNotice: true`, `show35a: true`, `helperRateCents: 0`, `taxPeriods: []`, Texte wie bisheriges `emptySender`)
  - `defaultsForKind(kind): { unit, labor }` – work `Std.`/true, travel `psch.`/true, material `Stück`/false, disposal `m³`/false **[§5.4]**
  - `quantityStep(unit): number` – `Std.` 0,25, `m³` 0,5, sonst 1; `quickQuantities(unit): number[]` – Std. `[0.5,1,2,4,8]`, km `[10,20,35,50]`, m³ `[0.5,1,2,3]`, sonst `[1,2,5,10]`
  - `newOpenInvoice(customerId, title?): Invoice`
  - `positionFromEntry(entry: CatalogEntry, quantity: number, dateISO: string): Position`
  - `helperPosition(own: Position, count: 1|2|3, hoursEach: number, rateCents: number): Position` – Text `` `${own.text} – Helfer` ``, `quantity = roundHours(count × hoursEach)`, `labor: true`, `pairedWith: own.id`, `kind: 'work'`, `unit: 'Std.'`
  - `helperRate(entry: CatalogEntry|null, company: Company): number` – `entry.helperRateCents ?? company.helperRateCents`
  - `copyPositions(positions: Position[], dateISO): Position[]` – neue IDs, `pairedWith` auf die neuen IDs umgehängt
  - `serviceRange(positions): { from: string, to: string }`
  - `nextInvoiceNumber(invoices: Invoice[], dateISO, startNumber): string` – Logik von `suggestNumber`, zählt nur `status: 'issued'`
  - `validateIssue(invoice, ctx): string[]` mit `ctx = { company, customer, invoices, issueDate }`
  - `issueInvoice(invoice, ctx & { now: Date }): Invoice` – wirft, wenn `validateIssue` Fehler liefert
  - `buildCancellation(original: Invoice, { company, invoices, issueDate, now }): Invoice`
  - `invoiceState(invoice, invoices, payments, todayISO): 'open'|'issued'|'paid'|'overdue'|'cancelled'|'cancellation'`
  - `dueDate(invoice): string` (aus `pdf.js` hierher)
  - `lastIssuedFor(customerId, invoices): Invoice|null` (neueste erstellte, keine Storno-Rechnung, nicht storniert)

Entscheidung zur Spec §7.2: „storniert“ ist **abgeleitet** (es gibt eine Rechnung mit `cancels === original.id`), damit das Original nie geschrieben wird. Das hält „issued wird nie mehr geschrieben“ ein.

- [ ] **Step 1: Failing tests** (Ausschnitt, alle als eigene `it`):

```js
const own = positionFromEntry(heckenschnitt /* 4500, work */, 4, '2026-12-02')
const helper = helperPosition(own, 2, 3.5, 3500)
assert.deepEqual([helper.text, helper.quantity, helper.pairedWith, helper.labor], ['Heckenschnitt – Helfer', 7, own.id, true])
assert.equal(helperPosition(own, 3, 1 / 3, 3500).quantity, 1) // roundHours(3 × 0,33…)
assert.equal(helperRate({ ...heckenschnitt, helperRateCents: null }, { ...DEFAULT_COMPANY, helperRateCents: 3500 }), 3500)
const copies = copyPositions([own, helper], '2026-12-09')
assert.equal(copies[1].pairedWith, copies[0].id); assert.notEqual(copies[0].id, own.id)
// Erstellen
const errs = validateIssue(openInv /* Positionen 30.11. und 01.12. */, ctxWithPeriods)
assert.ok(errs.some((e) => e.includes('Stichtag')))
assert.ok(validateIssue(openInv1, { ...ctx, issueDate: '2026-12-01' /* letzte Position 02.12. */ }).some((e) => e.includes('Leistungsdatum')))
assert.ok(validateIssue(openInv1, { ...ctx, company: { ...company, iban: 'DE89 3704 0044 0532 0130 01' } }).some((e) => e.includes('IBAN')))
const issued = issueInvoice(openInv1, { ...ctx, now })
assert.deepEqual([issued.status, issued.number, issued.taxMode, issued.totals.gross], ['issued', '2026-001', 'regular', 24395])
assert.equal(issued.customer.name, ctx.customer.name) // Kopie
assert.equal(issued.paymentDays, 14) // customer.paymentDays ?? company.paymentDays
// Storno
const storno = buildCancellation(issued, { company, invoices: [issued], issueDate: '2026-12-10', now })
assert.deepEqual([storno.number, storno.cancels, storno.taxMode, storno.totals.gross], ['2026-002', issued.id, 'regular', -24395])
assert.ok(storno.positions.every((p) => p.quantity < 0))
assert.equal(invoiceState(issued, [issued, storno], [], '2026-12-20'), 'cancelled')
assert.equal(invoiceState(storno, [issued, storno], [], '2026-12-20'), 'cancellation')
assert.equal(invoiceState(issued, [issued], [], '2026-12-31'), 'overdue')
assert.equal(invoiceState(issued, [issued], [{ invoiceId: issued.id, date: '2026-12-05', cents: 24395 }], '2026-12-31'), 'paid')
// Storno einer Kleinunternehmer-Rechnung nach dem Stichtag bleibt 'small' [§5.1]
assert.equal(buildCancellation(smallIssued, { ...c, issueDate: '2026-12-15' }).taxMode, 'small')
assert.deepEqual(quickQuantities('m³'), [0.5, 1, 2, 3]); assert.equal(quantityStep('Std.'), 0.25)
```

- [ ] **Step 2:** FAIL. **Step 3:** Alte `model.js` nach `model-legacy.js` kopieren (importiert `calc-legacy.js`) und alle Importe der alten UI sowie von `store.js` darauf umstellen; alte Modelltests entfallen (die alte UI lebt nur bis Task 9). Dann `model.js` neu schreiben; Fehlertexte enthalten die Wörter `Stichtag`, `Leistungsdatum`, `IBAN` sowie die bisherigen Pflichtfeld-Meldungen aus `senderMissing`. Taxmode = `taxModeAt(company.taxPeriods, serviceRange.to)`.
- [ ] **Step 4:** `npm run check` → PASS. **Step 5:** Commit „Rechnung: Datenmodell mit offenen Rechnungen, Helferzeilen und Storno“.

### Task 3: Datenablage mit Änderungsprotokoll

**Files:**
- Create: `rechnung/js/repo.js`, `rechnung/tests/repo.test.mjs`

**Interfaces:**
- Produces:
  - `STORES = ['settings','customers','catalog','invoices','payments','pdfs','log','snapshots']`; `DB_NAME = 'rechnung'`; `DB_VERSION = 1`
  - `/** @typedef {{ store: string, op: 'put'|'delete', record?: object, id?: string }} Change */`
  - `/** @typedef {{ seq: number, at: string, deviceId: string, store: string, id: string, op: 'put'|'delete', rev: number, data: object|null }} LogEntry */`
  - `Repo = { get(store, id): Promise<object|undefined>, all(store): Promise<object[]>, apply(changes: Change[], opts?: { log?: boolean, purge?: boolean }): Promise<void>, logSince(seq: number): Promise<LogEntry[]>, replaceAll(stores: Record<string, object[]>): Promise<void>, close(): void }`
  - `createMemoryRepo({ deviceId, now?: () => Date }): Repo`
  - `openIndexedDbRepo({ deviceId }): Promise<Repo>` – Object Stores mit `keyPath: 'id'`, `log` mit `keyPath: 'seq'`.
  - `class ImmutableError extends Error`
- Regeln: `apply` ist atomar (alles oder nichts); stempelt `createdAt` (nur neu), `updatedAt`, `rev` (+1), `deviceId`; schreibt je Änderung einen `LogEntry` mit lückenlosem `seq` (außer `opts.log === false`, nur für `snapshots`); `put` auf eine gespeicherte Rechnung mit `status: 'issued'` und `delete` einer solchen werfen `ImmutableError`, außer `opts.purge === true` (nur Task 8, Fristablauf). `replaceAll` ersetzt alle Speicher roh (für Einspielen), ohne Stempel.

- [ ] **Step 1: Failing tests** gegen `createMemoryRepo`: Stempel und `rev`; `seq` lückenlos 1,2,3 über zwei `apply`; Atomarität (zweite Änderung wirft → erste nicht gespeichert, kein Log); `ImmutableError` bei `put`/`delete` einer `issued`-Rechnung, aber Erlaubnis mit `purge`; `log: false` erzeugt keinen Eintrag; `logSince(1)` liefert nur `seq > 1`; `replaceAll` + `all` gibt dieselben Datensätze zurück.
- [ ] **Step 2:** FAIL. **Step 3:** umsetzen. IndexedDB-Variante mit einer `readwrite`-Transaktion über alle betroffenen Speicher plus `log`; das letzte `seq` aus dem `log`-Cursor lesen.
- [ ] **Step 4:** `npm run check` → PASS.
- [ ] **Step 5: Browser-Probe IndexedDB** (Playwright per `npx`, Skript im Scratchpad): Seite unter `http://localhost:8080/rechnung/` mit dynamischem `import('./js/repo.js')`, dieselben Fälle wie in Step 1 gegen `openIndexedDbRepo` ausführen, dann neu laden und prüfen, dass Daten und `seq` erhalten sind. Erwartet: alle Fälle wie im Node-Test.
- [ ] **Step 6:** Commit „Rechnung: Datenablage mit Änderungsprotokoll und unveränderbaren Rechnungen“.

### Task 4: Übernahme der Altdaten

**Files:**
- Rename: `rechnung/js/store.js` → `rechnung/js/legacy-store.js`, `rechnung/js/pdf.js` → `rechnung/js/pdf-legacy.js` (Importe der alten UI anpassen)
- Create: `rechnung/js/migrate.js`, `rechnung/tests/migrate.test.mjs`, `rechnung/tests/fixtures/rechnung-v1.json`
- Modify: `rechnung/tests/store.test.mjs` (Import umbenennen)

**Interfaces:**
- Consumes: `parseState`, `parseDraft` aus `legacy-store.js`; Tasks 1–3.
- Produces:
  - `guessCustomerKind(name: string): 'private'|'business'` – `/\b(GmbH|AG|KG|OHG|UG|GbR)\b|e\.\s?K\./i` → business
  - `migrateLegacy(raw: unknown, draftRaw: unknown, { deviceId, now }): { changes: Change[], legacyInvoices: import('./legacy-store.js').LegacyInvoice[], warnings: string[] }`
  - `MIGRATION_MARK = 'rechnung.v1'` (Wert von `settings.app.migratedFrom`)
- Abbildung **[§7.4]**: Absender → `settings` `{ id: 'company', ...DEFAULT_COMPANY, ...Felder, taxPeriods: [{ from: '2000-01-01', mode: 'small' }], smallBusinessNote: taxNote }`; Kunden → `customers` (Typ per `guessCustomerKind`, `blocked: false`); Vorlagen → `catalog` (`kind: 'work'`, `unit: 'Std.'`, `unitCents: sender.defaultRateCents`, `vatRate: 19`, `labor: true`, `helperRateCents: null`); Rechnungen → `invoices` `status: 'issued'`, `legacy: true`, `taxMode: 'small'`, Positionen `kind: 'work'`, `unit: 'Std.'`, `quantity = hours`, `unitCents = rateCents`, `date = serviceTo || serviceFrom`, Kopien `company`/`customer` aus der Rechnung; `paidOn` → `payments` mit `cents = totalCents`; Entwurf mit Inhalt → offene Rechnung; `settings` `{ id: 'app', deviceId, migratedFrom: 'rechnung.v1', migratedAt }`.

- [ ] **Step 1: Fixture** `rechnung-v1.json` mit: 2 Kunden (davon „Schmidt Immobilien GmbH“), 1 Vorlage, 3 Rechnungen (eine bezahlt, eine ohne `serviceTo`, eine an einen **inzwischen gelöschten** Kunden, eine mit `hours: 1.333` aus Altbestand).
- [ ] **Step 2: Failing tests:** Kundentypen (`'business'` für die GmbH); Anzahl Datensätze je Speicher; Summe jeder übernommenen Rechnung `invoiceTotals(positions,'small').gross === legacy.totalCents` (bei `1.333` Stunden: Abweichung wird **nicht** korrigiert, sondern `quantity` bleibt 1.333 und `warnings` nennt die Rechnungsnummer); Rechnung an gelöschten Kunden behält ihre Kopie `customer` und `customerId` zeigt auf die Kopie-ID; Zahlung mit Datum; leerer Entwurf → keine offene Rechnung, Entwurf mit Text → eine; `settings.app.migratedFrom === 'rechnung.v1'`; ungültige Altdaten → `parseState`-Fehler wird durchgereicht.
- [ ] **Step 3:** FAIL. **Step 4:** umsetzen. **Step 5:** `npm run check` → PASS.
- [ ] **Step 6:** Commit „Rechnung: Altdaten in die neue Datenablage übernehmen“.

### Task 5: PDF mit Umsatzsteuer, Helfern, § 35a und Storno

**Files:**
- Create: `rechnung/js/pdf-model.js`, `rechnung/tests/pdf-model.test.mjs`, `rechnung/js/pdf.js` (neu), `rechnung/js/pdf-fonts.js`, `rechnung/vendor/fonts/NotoSans-Regular.ttf`, `NotoSans-Bold.ttf`, `LICENSE`, `VERSION`, `README.md`
- Modify: `types/jspdf.d.ts` (+ `addFileToVFS(name, base64)`, `addFont(file, name, style)`, `output('arraybuffer')`)

**Interfaces:**
- Consumes: Tasks 1–2; `formatMoney`, `formatDate`, `formatIban`, `daysText`, `formatHours` aus `format.js`.
- Produces:
  - `buildPdfModel(invoice: Invoice, original?: Invoice): PdfModel` (nur `issued`)
  - `PdfModel = { title, info: [string, string][], groups: { title, rows: PdfRow[], subtotal: string|null }[], totals: [string, string, boolean][], boxes: string[], notes: string[], isCancellation: boolean }`, `PdfRow = { pos, date, text, quantity, unitPrice, vat, net }`
  - `renderInvoicePdf(model: PdfModel, company: Company, customer: Customer, JsPdf, fonts: { regular: string, bold: string }): JsPdfDoc`
  - `loadPdfFonts(): Promise<{ regular: string, bold: string }>` – lädt per `new URL('../vendor/fonts/…', import.meta.url)`, Base64.
- Feste Texte (wörtlich):
  - Titel: `Rechnung Nr. ${number}` bzw. `Stornorechnung Nr. ${number} zu Rechnung ${original.number} vom ${formatDate(original.date)}`
  - Gruppen (nur wenn beide Arten vorkommen, sonst eine Gruppe ohne Zwischensumme): `Arbeits- und Fahrtkosten`, `Material und Entsorgung`; Zwischensumme `Zwischensumme`
  - Summen `regular`: `Summe netto`, je Satz `zzgl. ${rate} % USt`, `Gesamtbetrag` (fett); `small`: nur `Gesamtbetrag`, Notiz = `company.smallBusinessNote`
  - § 35a-Kasten (nur `customer.kind === 'private'`, `company.show35a`, `labor.net !== 0`): regular `Enthaltene Arbeits- und Fahrtkosten im Sinne von § 35a EStG: ${net} netto zzgl. ${vat} USt = ${gross}. Die Steuerermäßigung setzt die unbare Zahlung auf das angegebene Konto voraus.`; small `… § 35a EStG: ${net}. Die Steuerermäßigung setzt …`
  - Aufbewahrung (nur `private` und `company.retentionNotice`): `Sie sind gesetzlich verpflichtet, diese Rechnung zwei Jahre lang aufzubewahren (§ 14b Abs. 1 Satz 5 UStG).`
  - Storno-Notiz: `Diese Stornorechnung hebt die Rechnung ${original.number} vollständig auf.` (keine Zahlungsaufforderung)
  - Menge bei Helfer: `${count} × ${formatHours(hoursEach)} = ${formatHours(quantity)} Std.`
  - Zahlungstext wie bisher (`daysText`), Kontozeilen wie bisher.

- [ ] **Step 1: Failing tests** für `buildPdfModel`: zwei Gruppen mit Zwischensummen bei gemischten Positionen; eine Gruppe ohne Zwischensumme bei nur Arbeit; `totals` regular = `[['Summe netto','318,70 €',false],['zzgl. 19 % USt','53,20 €',false],['zzgl. 7 % USt','2,71 €',false],['Gesamtbetrag','374,61 €',true]]` (Werte aus Task 1, mit ` €`); § 35a-Text vorhanden bei privat, fehlt bei Firma und bei `show35a: false`; Aufbewahrung fehlt bei Firma; Helferzeile mit Mengentext `2 × 3,5 = 7 Std.`; Storno: Titel wie oben, negative Beträge mit `−`, keine Zahlungsaufforderung in `notes`; Kleinunternehmer: keine USt-Zeilen, Notiz `smallBusinessNote`.
- [ ] **Step 2:** FAIL. **Step 3:** `pdf-model.js` umsetzen. **Step 4:** PASS.
- [ ] **Step 5:** Schrift ablegen: Noto Sans Regular und Bold (TTF, OFL) unverändert, `LICENSE` (OFL-Text), `VERSION`, `README.md` (Herkunft, Aktualisieren). Darf eine andere OFL-Schrift sein, wenn sie `ı`, `ş`, `ğ`, `ł`, `ć`, `€` enthält **[U]**.
- [ ] **Step 6:** `pdf.js` umsetzen: Seitenaufbau, `fitLine`/`wrap`/Fußzeile aus `pdf-legacy.js` übernehmen, Tabelle mit Spalten `Pos.`, `Datum`, `Beschreibung`, `Menge`, `Einzelpreis`, `USt`, `Netto`; Schrift per `addFileToVFS`/`addFont` als `NotoSans`.
- [ ] **Step 7: Sichtprüfung:** PDFs im Browser erzeugen und mit `pdftoppm` als Bild ansehen: regular privat (gemischt, Helfer), Firma, Kleinunternehmer, Storno, 25 Positionen (Seitenumbruch), Kunde „Herr Yılmaz“, lange Namen. Erwartet: Umlaute, `ı`, `€` korrekt, nichts überlappt, Summen = Bildschirmwerte.
- [ ] **Step 8:** `npm run check` → PASS. Commit „Rechnung: PDF mit Umsatzsteuer, Helfern, § 35a, Storno und Unicode-Schrift“.

### Task 6: Verschlüsselte Sicherung und Zwischenstände

**Files:**
- Create: `rechnung/js/crypto.js`, `rechnung/js/backup.js`, `rechnung/tests/crypto.test.mjs`, `rechnung/tests/backup.test.mjs`

**Interfaces:**
- Consumes: Task 3 (`Repo`), Task 4 (`migrateLegacy`, für alte JSON-Sicherungen).
- Produces:
  - `sha256Hex(bytes: Uint8Array): Promise<string>`
  - `encryptJson(value: unknown, password: string, iterations = 600000): Promise<Envelope>`; `Envelope = { format: 'rechnung-sicherung', version: 1, kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations, salt }, cipher: { name: 'AES-GCM', iv }, data }` (Base64-Strings; Salt 16 Byte, IV 12 Byte, Schlüssel 256 Bit)
  - `decryptJson(envelope: Envelope, password: string): Promise<unknown>`; `class WrongPasswordError extends Error`
  - `exportAll(repo): Promise<Payload>`; `Payload = { format: 'rechnung-daten', version: 1, exportedAt, stores: Record<'settings'|'customers'|'catalog'|'invoices'|'payments'|'pdfs'|'log', object[]> }` (PDF-Bytes Base64; `snapshots` nicht)
  - `verifyPayload(payload: unknown): Promise<{ ok: boolean, counts: { invoices: number, customers: number, pdfs: number }, problems: string[] }>` – Aufbau, jede `issued`-Rechnung hat ein PDF, SHA-256 jedes PDFs stimmt
  - `restoreAll(repo, payload): Promise<void>` – vorher `takeSnapshot(repo, 'vor dem Einspielen')`, dann `replaceAll`
  - `readBackupFile(text: string, password: string|null): Promise<{ kind: 'payload', payload: Payload } | { kind: 'legacy', raw: unknown }>` – verschlüsselte Hülle → entschlüsseln und `verifyPayload`; alte `rechnung.v1`-JSON (`version: 1` mit `sender`) → `kind: 'legacy'` (die Übernahme samt Alt-PDFs macht `importLegacy` aus Task 9, weil PDFs nur im Browser entstehen); alles andere → Fehler „Das ist keine Sicherung dieser App.“
  - `backupFileName(todayISO): string` → `rechnung-sicherung-${todayISO}.rsich`
  - `reminderState(lastBackupISO: string|null, todayISO): 'ok'|'due'|'overdue'` – `due` ab 7 Tagen, `overdue` ab 14 Tagen oder `null`
  - `takeSnapshot(repo, reason: string, now = new Date()): Promise<void>` (Payload ohne `pdfs` in `snapshots`, `log: false`, hält die neuesten 30)
  - `shouldSnapshot(lastSnapshotAt: string|null, lastChangeAt: string|null, now: Date): boolean` – nur wenn seither geändert und ≥ 60 min vergangen

- [ ] **Step 1: Failing tests:** Hin- und Rückweg (`iterations` 1000 in Tests); falsches Passwort → `WrongPasswordError`; ein verändertes Byte in `data` → `WrongPasswordError`; `verifyPayload` findet verfälschtes PDF (`problems` nennt die Rechnungsnummer) und fehlendes PDF; `restoreAll` legt vorher einen Zwischenstand an; 31 Zwischenstände → 30 bleiben, der älteste ist weg; `reminderState(null,…) === 'overdue'`, 6 Tage `'ok'`, 7 `'due'`, 14 `'overdue'`; `shouldSnapshot` false ohne Änderung, false nach 59 min, true nach 60 min; alte JSON-Sicherung (Fixture aus Task 4) liefert `kind: 'legacy'`; unverschlüsseltes neues Format wird abgelehnt.
- [ ] **Step 2:** FAIL. **Step 3:** umsetzen (nur `crypto.subtle`). **Step 4:** `npm run check` → PASS.
- [ ] **Step 5:** Commit „Rechnung: verschlüsselte Sicherung, Prüfung und Zwischenstände“.

### Task 7: Statistik

**Files:**
- Create: `rechnung/js/stats.js`, `rechnung/tests/stats.test.mjs`, `rechnung/tests/fixtures/stats-jahr.json`

**Interfaces:**
- Consumes: Tasks 1–2.
- Produces: `yearStats(invoices: Invoice[], payments: Payment[], year: number, todayISO: string): YearStats` mit
  `YearStats = { netByMonth: { byInvoice: number[12], byPayment: number[12] }, vatByQuarter: { byInvoice: number[4], byPayment: number[4] }, revenueNet: number, hours: { own: number, helper: number }, open: { count, cents, overdueCount, overdueCents }, topCustomers: { customerId, name, hours, net }[], byActivity: { text, net }[], shareByKind: Record<PositionKind, number> }`
- Regeln: nur `issued`, ohne stornierte Originale und ohne Storno-Rechnungen **[§9]**; „nach Zahlung“ verteilt Netto und USt einer Rechnung anteilig `cents / gross` auf den Monat der Zahlung; Stunden = Positionen mit `unit === 'Std.'`, `helper` getrennt; `byActivity` nach `text` ohne „ – Helfer“-Zusatz zusammengefasst; `topCustomers` höchstens 10, nach `net` absteigend; `open` = Zustand `issued` oder `overdue`.

- [ ] **Step 1: Failing tests** mit der Fixture (3 Rechnungen über 2 Monate, 1 Teilzahlung, 1 Storno-Paar, 1 Helferzeile): konkrete Monats- und Quartalswerte, Stornopaar zählt nicht, Teilzahlung landet anteilig im Zahlungsmonat, `hours = { own: 12, helper: 7 }`, `byActivity` fasst „Heckenschnitt“ und „Heckenschnitt – Helfer“ zusammen.
- [ ] **Step 2:** FAIL. **Step 3:** umsetzen. **Step 4:** PASS. **Step 5:** Commit „Rechnung: Statistik je Jahr, Monat, Quartal und Kunde“.

### Task 8: Datenschutz

**Files:**
- Create: `rechnung/js/privacy.js`, `rechnung/tests/privacy.test.mjs`, `rechnung/DATENSCHUTZ.md`

**Interfaces:**
- Produces:
  - `retentionEnds(lastInvoiceDateISO: string): string` – `${Jahr + 9}-01-01` (8 Jahre ab Ende des Jahres) **[§10]**
  - `canDeleteCustomer(customer, invoices, todayISO): boolean` – keine erstellten Rechnungen, oder Frist aller seiner Rechnungen abgelaufen
  - `purgeChanges(customer, invoices, payments, pdfs, todayISO): Change[]` – Kunde + abgelaufene Rechnungen, Zahlungen, PDFs; nur mit `repo.apply(changes, { purge: true })` anzuwenden; leeres Array, wenn nicht erlaubt
  - `customerExtract(customer, invoices): string` – Klartext: gespeicherte Felder, Rechnungsnummern mit Datum und Betrag, Hinweis auf Aufbewahrungspflicht

- [ ] **Step 1: Failing tests:** `retentionEnds('2026-12-01') === '2035-01-01'`; Kunde ohne Rechnungen löschbar; mit Rechnung 2026 am `2034-12-31` nicht, am `2035-01-01` ja; `purgeChanges` enthält Rechnung, Zahlung und PDF; Auszug enthält Name, Adresse, Rechnungsnummern, aber keine anderen Kunden.
- [ ] **Step 2:** FAIL. **Step 3:** umsetzen; `DATENSCHUTZ.md` mit Vorlage Verzeichnis (Zweck, Daten, Rechtsgrundlage Art. 6 Abs. 1 b/c DSGVO, Frist 8 Jahre, Speicherort Gerät, Sicherung verschlüsselt) und Kundenhinweis, plus Satz „ersetzt keine Rechts- oder Steuerberatung“.
- [ ] **Step 4:** `npm run check` → PASS. **Step 5:** Commit „Rechnung: Sperren, Löschfristen und Datenauszug“.

### Abschluss Teil 1

- [ ] `npm run check` grün; App unter `/rechnung/` im Browser unverändert benutzbar (alte UI über `calc-legacy.js`, `model-legacy.js`, `legacy-store.js`, `pdf-legacy.js`).
- [ ] PR „Rechnung: Fachkern für Umsatzsteuer, Führungsmodus und neue Datenablage“ gegen `main`; nach Merge prüfen, dass die Seite online geladen wird.

---

# Teil 2 – Neue Oberfläche, Übernahme, Offline

Ab Task 9 zeigt `index.html` auf die neue App. Zwischenstände dieses Teils werden nicht auf `main` gemerged, erst der fertige Teil.

**Gemeinsame Browser-Proben:** Skripte im Scratchpad, `python3 -m http.server` im Repo, Chromium bei 390×844 und 320×700, hell und dunkel, Konsole ohne Fehler, kein waagerechtes Scrollen (`scrollWidth - clientWidth === 0`).

### Task 9: App-Start, Übernahme, Router, Mehr-Tab

**Files:**
- Modify: `rechnung/index.html`, `rechnung/js/main.js` (neu), `rechnung/js/ui/dom.js`, `rechnung/css/app.css`
- Create: `rechnung/js/ui/router.js`, `rechnung/js/ui/app-state.js`, `rechnung/css/baustelle.css`, `rechnung/tests/router.test.mjs`
- Create: `rechnung/js/ui/import-legacy.js`
- Delete: `rechnung/js/ui/new-invoice.js`, `invoices.js`, `master-data.js`, `types.js` (`calc-legacy.js`, `model-legacy.js`, `legacy-store.js`, `pdf-legacy.js` bleiben: Übernahme und Alt-PDFs brauchen sie)

**Interfaces:**
- Produces:
  - `parseRoute(hash: string): Route`, `routeHash(route: Route): string` mit `Route = { area: 'baustelle'|'buero', screen: string, params: Record<string,string> }`. Routen: `#/baustelle`, `#/baustelle/neuer-kunde`, `#/baustelle/kunde/:customerId`, `#/baustelle/rechnung/:id`, `…/:id/art`, `…/:id/auswahl/:kind`, `…/:id/neu/:kind`, `…/:id/menge`, `…/:id/helfer`, `…/:id/abschluss`, `…/:id/pruefen`, `…/:id/fertig`; `#/buero/rechnungen`, `#/buero/statistik`, `#/buero/stammdaten/:tab` (`firma|kunden|taetigkeiten`), `#/buero/sicherung`. Unbekannt → `#/baustelle`.
  - `AppState` (in `app-state.js`): `{ repo: Repo, persistent: boolean, data: { company, app, customers, catalog, invoices, payments }, reload(): Promise<void>, save(changes: Change[]): Promise<void>, notify(text: string, undo?: () => Promise<void>): void }` – `save` ruft `repo.apply`, lädt neu, sendet `BroadcastChannel('rechnung').postMessage('changed')` und zeichnet neu.
  - `dom.js` neu: `openSheet(content: Node, onClose: () => void): () => void`; `toast(text, undo?: { label: 'Rückgängig', run: () => void }, ms = 8000)`.
  - `importLegacy(app: AppState, raw: unknown, draftRaw: unknown): Promise<{ warnings: string[] }>` in `rechnung/js/ui/import-legacy.js` – `migrateLegacy` + Alt-PDFs (`pdf-legacy.js`) + Hash + ein `repo.apply`; genutzt beim Start und in Task 16.
- Start-Ablauf in `main.js`: Repo öffnen (`openIndexedDbRepo`; Fehler → `createMemoryRepo` + rote Warnung „Daten können in diesem Browser nicht gespeichert werden …“) → wenn `settings.app` fehlt und `localStorage['rechnung.v1']` existiert: `importLegacy` (setzt `invoice.pdfId` **vor** dem Anwenden, die Rechnung wird nur einmal geschrieben); `warnings` als Hinweis anzeigen → `navigator.storage?.persist?.()` → wenn `company.taxPeriods` nur Kleinunternehmer enthält und `app.askedTaxMode` fehlt: Blatt „Weist du ab jetzt Umsatzsteuer aus? Ab welchem Datum?“ (Ja + Datum → Zeitraum `regular` anfügen; Nein → merken) **[§5.1]** → Router starten.
- Kopfleiste: Umschalter `Baustelle | Büro`, Pill „offline bereit“ (Task 17 schaltet sie scharf), Hell/Dunkel aus `shared/js/theme.js`. `baustelle.css` gilt unter `html[data-area="baustelle"]` mit den Mockup-Tokens: hell `--bg #f7f7f5`, `--card #fff`, `--chip #ecece8`, `--line #c9c9c2`, `--line-strong #8d8d85`, `--text #0b0c0d`, `--muted #3a3d42`, `--accent #0a6e65`, `--accent-soft #cfeae6`, `--warn-soft #ffe08a`, `--warn-ink #3d2b00`; dunkel `--bg #000`, `--card #111214`, `--chip #1e2024`, `--line #3a3d44`, `--line-strong #6b707a`, `--text #fff`, `--muted #d0d4da`, `--accent #3ff0d8`, `--accent-ink #001a17`, `--accent-soft #0b3a35`, `--warn-soft #4a3a00`, `--warn-ink #ffe27a`; Grundschrift 19 px, `--tap 4.25rem`, `--tile 6rem`, Knopfschrift 800 **[§6.2]**.

- [ ] **Step 1: Failing tests** `router.test.mjs`: `parseRoute('#/baustelle/rechnung/abc/menge')` → `{ area:'baustelle', screen:'menge', params:{ id:'abc' } }`; `routeHash` ist die Umkehrung für alle Routen; `parseRoute('#/irgendwas')` → Start.
- [ ] **Step 2:** FAIL. **Step 3:** umsetzen (Router, App-Zustand, Start, Übernahme, Kopfleiste, Platzhalter-Ansichten „kommt in Task 10–16“).
- [ ] **Step 4: Browser-Proben:**
  - Altdaten aus der Fixture in `localStorage` legen, laden → Büro/Rechnungen-Platzhalter zeigt Anzahl 3; IndexedDB enthält 3 PDFs; `localStorage['rechnung.v1']` unverändert; zweites Laden übernimmt nicht noch einmal.
  - IndexedDB per `addInitScript` sperren (`indexedDB.open` wirft) → rote Warnung sichtbar, App bedienbar. *(Review Focus 3)*
  - Zwei Tabs: in A `save` mit einem neuen Kunden → B zeigt ihn ohne Neuladen. *(Review Focus 2)*
  - Zurück-Taste (`page.goBack()`) wechselt zum vorherigen Schritt.
- [ ] **Step 5:** `npm run check` → PASS. Commit „Rechnung: neue App-Schale mit Datenübernahme, Router und Mehr-Tab-Abgleich“.

### Task 10: Führungsmodus – Kunde, offene Rechnungen, Rechnungsansicht, Stammdaten-Blatt

**Files:**
- Create: `rechnung/js/ui/baustelle/start.js`, `customer-new.js`, `resume.js`, `invoice.js`, `master-sheet.js`

**Interfaces:**
- Consumes: `AppState`, Router, Task 2 (`newOpenInvoice`, `invoiceTotals`, `lastIssuedFor`, `copyPositions`).
- Produces: `renderStart(app)`, `renderCustomerNew(app)`, `renderResume(app, customerId)`, `renderInvoice(app, invoiceId)`, `openMasterSheet(app, tab: 'kunden'|'taetigkeiten')` – jede liefert ein `HTMLElement`.
- Inhalt wie Mockup **[§6.3 1–3, 6, 8]**: Frage „Für wen arbeitest du heute?“; Abschnitt „Offene Rechnungen“ zuerst (Badge „Offen seit TT.MM. · Titel · N Pos.“), dann übrige, nicht gesperrte Kunden nach letzter Nutzung, Kachel „+ Neuer Kunde“; ab mehr als 8 Kunden ein Suchfeld oben **[U: Schwelle]**. Neuer Kunde: Privat/Firma, Name, Straße, PLZ und Ort – speichert und öffnet sofort eine neue offene Rechnung. Rechnungsansicht: Knopf „+ Position erfassen“, „↻ Wie beim letzten Mal“ (nur bei leerer Rechnung und vorhandener `lastIssuedFor`), Positionen nach Tag, Summen `Netto` / `${rate} % USt` / `Kunde zahlt` (bei `small` nur „Kunde zahlt“), Knopf „Für heute fertig“, optionaler Titel über Antippen der Überschrift. Stammdaten-Blatt: Kunden und Tätigkeiten ansehen, anlegen, ändern; Schließen kehrt zur selben Route zurück.

- [ ] **Step 1:** Ansichten umsetzen.
- [ ] **Step 2: Browser-Probe:** Start zeigt offene Rechnung zuerst; neuer Kunde → Rechnungsansicht; „Wie beim letzten Mal“ übernimmt 3 Positionen mit Datum heute und Hinweis mit Rückgängig, Rückgängig entfernt alle 3; Stammdaten-Blatt aus der Rechnungsansicht öffnen, Tätigkeit anlegen, schließen → gleiche Route; bei 320 px keine Überbreite.
- [ ] **Step 3:** `npm run check` → PASS. Commit „Rechnung: Führungsmodus – Kundenwahl, offene Rechnungen, Stammdaten-Blatt“.

### Task 11: Führungsmodus – Position erfassen, Helfer, Rückgängig, Ändern

**Files:**
- Create: `rechnung/js/ui/baustelle/position-kind.js`, `position-pick.js`, `position-free.js`, `position-amount.js`, `position-helper.js`, `position-edit.js`, `rechnung/js/ui/baustelle/position-draft.js`, `rechnung/tests/position-draft.test.mjs`

**Interfaces:**
- Consumes: Task 2 (`positionFromEntry`, `helperPosition`, `helperRate`, `quantityStep`, `quickQuantities`, `defaultsForKind`), `AppState.save`, `toast`.
- Produces: `PositionDraft = { invoiceId, entry: CatalogEntry, quantity, date, helperCount: 1|2|3, helperHours }`; `saveDraft(draft)`, `loadDraft(invoiceId): PositionDraft|null`, `clearDraft()` in `sessionStorage['rechnung.position-draft']` (testbar mit Speicher-Attrappe wie in `store.test.mjs`).
- Ablauf **[§6.3 4–5]**: Art (4 Kacheln) → Eintrag aus dem Katalog (Text, `X € netto je Einheit · Y € brutto`) oder „+ Neuer Eintrag“ (Text, Nettopreis, Einheit-Chips `Std. Stück Sack m² m³ kg psch. km`, „In Stammdaten merken“ vorausgewählt) → Menge (− / Anzeige / +, Schnellwahl, Datum-Chips „Heute“ „Gestern“ „Anderes …“) → **nur bei `work`**: Frage „Hat jemand geholfen?“ mit **Nein** (speichert sofort) und **Ja** (→ Helfer: „Wie viele Helfer?“ 1/2/3, „Wie lange je Helfer?“ vorbelegt mit eigener Menge, − / + in 0,25, Summe, Speichern → eigene Zeile + Helferzeile in **einem** `save`); sonst Knopf „Speichern“. Nach dem Speichern: `toast('Gespeichert: … [+ Helfer]', Rückgängig)` entfernt alle in diesem Schritt angelegten Zeilen. Position antippen → Blatt mit − / +, Datum, „Position löschen“; bei gekoppelten Zeilen (`pairedWith`) löscht „Position löschen“ beide nach Rückfrage im Blatt.

- [ ] **Step 1: Failing tests** `position-draft.test.mjs`: Speichern/Laden/Löschen; anderer `invoiceId` → `null`; kaputter Inhalt → `null`.
- [ ] **Step 2:** FAIL. **Step 3:** umsetzen. **Step 4:** PASS.
- [ ] **Step 5: Browser-Probe:** Arbeit → Pflasterarbeiten → 2 Std. → „Nein“ → eine Zeile, Hinweis „Gespeichert: Pflasterarbeiten, 2 Std.“; Arbeit → Heckenschnitt → 4 → „Ja“ → 2 Helfer → 3,75 → Speichern → zwei Zeilen, Helferzeile `2 × 3,75 = 7,5 Std. × 35,00 €`; Rückgängig → beide weg; Material „+ Anderes Material“ mit „5,90“ und „Sack“ → Katalogeintrag angelegt; **auf dem Menge-Schritt neu laden → Menge und Datum sind wieder da** *(Review Focus 1)*; nach dem Speichern neu laden → Positionen da; 320 px ohne Überbreite.
- [ ] **Step 6:** `npm run check` → PASS. Commit „Rechnung: Positionen mit Helfer-Frage, Rückgängig und Ändern erfassen“.

### Task 12: Tagesabschluss, Erstellen, Teilen

**Files:**
- Create: `rechnung/js/ui/baustelle/day-end.js`, `review.js`, `done.js`, `rechnung/js/ui/share.js`

**Interfaces:**
- Consumes: Task 2 (`validateIssue`, `issueInvoice`), Task 5 (`buildPdfModel`, `renderInvoicePdf`, `loadPdfFonts`), Task 6 (`sha256Hex`, `takeSnapshot`, `reminderState`).
- Produces: `sharePdf(bytes: Uint8Array, fileName: string): Promise<'shared'|'downloaded'|'cancelled'>` – `navigator.canShare({ files })` → `navigator.share`, sonst Download; `issueAndArchive(app, invoiceId, issueDate): Promise<Invoice>` – PDF erzeugen, Hash, **ein** `save` mit Rechnung (`status: 'issued'`, `pdfId`) und PDF-Datensatz, danach `takeSnapshot(repo, 'nach Rechnung ' + number)`.
- Ablauf **[§6.3 7]**: „Für heute fertig“ → „Rechnung abgeschlossen?“ mit `N Positionen · X € inkl. USt`; **Nein** → „Bleibt offen. Bis morgen!“ → Start; **Ja** → Prüfansicht (Summen je Satz, § 35a-Betrag bei Privat, Rechnungsdatum vorbelegt heute und änderbar, Fehler aus `validateIssue` als Liste, bei Stichtag-Fehler Knopf „Aufteilen“ = Positionen ab Stichtag in eine neue offene Rechnung verschieben) → „Rechnung erstellen“ → Fertig-Ansicht mit „PDF teilen (Mail, WhatsApp …)“, Karte „Jetzt sichern?“ (Text aus `reminderState`, Knöpfe „Jetzt sichern“ → `#/buero/sicherung`, „Später“), „Zur Startseite“.

- [ ] **Step 1:** umsetzen.
- [ ] **Step 2: Browser-Probe:** Rechnung mit Positionen beiderseits des Stichtags → Fehler und „Aufteilen“ erzeugt zweite offene Rechnung; normale Rechnung erstellen → IndexedDB: Rechnung `issued` mit `number`, PDF mit Hash, ein Zwischenstand; Teilen in Chromium ohne Share → Download mit Dateinamen `Rechnung_2026-001_<Kunde>.pdf`; erneutes `save` auf die Rechnung wirft `ImmutableError` (Probe ruft es direkt auf).
- [ ] **Step 3:** `npm run check` → PASS. Commit „Rechnung: Tagesabschluss, Rechnung erstellen, archivieren und teilen“.

### Task 13: Büro – Rechnungen

**Files:**
- Create: `rechnung/js/ui/buero/invoices.js`

**Interfaces:**
- Consumes: `invoiceState`, `buildCancellation`, `issueAndArchive`-Teile (PDF für Storno), `sharePdf`.
- Inhalt **[§6.4, §5.5]**: Filter `Alle | Offen | Unbezahlt | Bezahlt`, Jahr; Karten mit Nummer, Kunde, Datum, Betrag, Status-Chip (`offen seit …`, `erstellt`, `bezahlt TT.MM.JJJJ`, `überfällig seit …`, `storniert`, `Storno zu …`, Altrechnungen mit Zusatz „Kleinunternehmer“); Aktionen: „PDF“ (öffnet das **archivierte** PDF als Blob-URL), „Teilen“, „Zahlung erfassen“ (Datum, Betrag vorbelegt = offener Rest), „Stornieren“ (Bestätigung im Karteninhalt mit Text „Es entsteht eine Stornorechnung … Das Original bleibt unverändert erhalten.“, danach Knopf „Stornieren und neu erstellen“ = Positionen als neue offene Rechnung), offene Rechnungen: „Fortsetzen“, „Löschen“ (Bestätigung).

- [ ] **Step 1:** umsetzen. **Step 2: Browser-Probe:** Storno einer bezahlten Rechnung erzeugt Stornorechnung mit nächster Nummer und eigenem PDF, Original zeigt „storniert“, Zahlungen bleiben; „Stornieren und neu erstellen“ öffnet die Positionen als offene Rechnung; PDF-Knopf öffnet Bytes mit gleichem Hash wie gespeichert.
- [ ] **Step 3:** `npm run check` → PASS. Commit „Rechnung: Büro-Rechnungsliste mit Zahlungen und Storno“.

### Task 14: Büro – Stammdaten

**Files:**
- Create: `rechnung/js/ui/buero/master-company.js`, `master-customers.js`, `master-catalog.js`

**Interfaces:**
- Consumes: `privacy.js`, `isValidIban`, `formatIban`, `defaultsForKind`.
- Inhalt **[§6.5, §10]**: Firma = bisherige Felder (inkl. IBAN-Prüfung wie heute) + Besteuerungszeiträume (Liste, „+ Zeitraum hinzufügen“ mit Datum und Art, Hinweis „Maßgeblich ist das Leistungsdatum …“) + Schalter Aufbewahrungshinweis und § 35a + Helfer-Stundensatz netto + Texte (Satz über der Tabelle, Kleinunternehmer-Hinweis, Schlusssatz); Hinweis „Alles wird bei jeder Eingabe sofort gespeichert …“ (wie heute). Kunden = Typ Privat/Firma, Felder, Telefon/E-Mail ausdrücklich optional, „Sperren“/„Entsperren“, „Datenauszug“ (Text im Blatt + Teilen), „Löschen“ nur wenn `canDeleteCustomer`, Abschnitt „Kann gelöscht werden“ mit `purgeChanges`. Katalog = Tabelle Art, Text, Einheit, Netto, USt-Satz (19/7/0), § 35a ja/nein, Helfer-Satz (nur Arbeit), Anlegen/Ändern/Löschen (Löschen ändert keine Positionen).

- [ ] **Step 1:** umsetzen. **Step 2: Browser-Probe:** Zeitraum ab morgen anlegen → neue Position morgen wird `regular`; Kunde mit Rechnung: kein „Löschen“, „Sperren“ blendet ihn im Führungsmodus aus; Katalogeintrag mit 7 % erscheint in der Prüfansicht als eigene USt-Zeile.
- [ ] **Step 3:** `npm run check` → PASS. Commit „Rechnung: Büro-Stammdaten mit Besteuerung, Kundentyp, Sperren und Katalog“.

### Task 15: Büro – Statistik

**Files:**
- Create: `rechnung/js/ui/buero/stats.js`

**Interfaces:**
- Consumes: `yearStats`.
- Inhalt **[§9]** wie Mockup: Jahr-Auswahl; Kennzahlen „Umsatz netto JJJJ“, „Offen · davon überfällig“ (rot umrandet bei überfälligen), „Stunden JJJJ“ mit „davon Helfer N Std.“, „USt laufendes Quartal (bisher)“; Balken je Monat als inline SVG mit Umschalter „nach Rechnungsdatum | nach Zahlungseingang“, aktueller Monat in Akzentfarbe, Achse in Tausend €; Tabelle „Umsatzsteuer für die Voranmeldung“ je Quartal in beiden Sichtweisen (bei Kleinunternehmer-Jahr ausgeblendet); Anteile Arbeit/Anfahrt/Material/Entsorgung als gestapelter Balken mit Legende; Top-Kunden (Std., Netto); Tätigkeiten.

- [ ] **Step 1:** umsetzen. **Step 2: Browser-Probe** mit Fixture aus Task 7: Werte im DOM = Testerwartungen; 320 px ohne Überbreite (Tabellen in eigenem `overflow-x: auto`).
- [ ] **Step 3:** `npm run check` → PASS. Commit „Rechnung: Statistik im Büro“.

### Task 16: Büro – Sicherung

**Files:**
- Create: `rechnung/js/ui/buero/backup.js`
- Modify: `rechnung/js/main.js` (stündlicher Zwischenstand bei Änderung, Erinnerung)

**Interfaces:**
- Consumes: Task 6 komplett, `sharePdf`-Muster für Dateien (`share.js` um `shareFile(blob, name)` erweitern).
- Inhalt **[§8]**: Hinweisband nach `reminderState` („Letzte Sicherung vor N Tagen …“, ab 14 Tagen rot); Passwortfeld (zweimal bei Erstellen, wird nicht gespeichert, Text „Ohne Passwort lässt sie sich nicht öffnen – auch nicht von dir.“); „Sicherung erstellen und teilen“ → `.rsich` über `shareFile`, setzt `app.lastBackupAt`; „Sicherung prüfen“ (Datei + Passwort → Ergebnis „✓ … lesbar: N Rechnungen, N Kunden, N PDFs, alle Prüfwerte stimmen“ oder Liste der Probleme, ändert nichts); „Sicherung einspielen …“ (Datei, Passwort falls nötig, Bestätigung im Blatt; `kind: 'payload'` → `restoreAll`, `kind: 'legacy'` → Zwischenstand, Speicher leeren, `importLegacy`); Liste „Automatische Zwischenstände“ mit „Zurückholen“ (Bestätigung, vorher eigener Zwischenstand); Gerätestatus „Dauerhafter Speicher erlaubt“ (`navigator.storage.persisted()`), „Als App installiert“ (`display-mode: standalone`). In `main.js`: nach jedem `save` `shouldSnapshot` prüfen; beim Start und nach jedem Erstellen `reminderState` → bei `due`/`overdue` Hinweis im Büro und auf der Fertig-Ansicht.

- [ ] **Step 1:** umsetzen. **Step 2: Browser-Probe:** Sicherung erstellen (Download abfangen), Daten ändern, „prüfen“ meldet OK, falsches Passwort → klare Meldung ohne Änderung; einspielen → alter Stand zurück, ein Zwischenstand „vor dem Einspielen“ existiert; alte JSON-Sicherung aus Teil 1 einspielen funktioniert.
- [ ] **Step 3:** `npm run check` → PASS. Commit „Rechnung: verschlüsselte Sicherung, Prüfung und Zwischenstände in der Oberfläche“.

### Task 17: Offline und Installation

**Files:**
- Create: `rechnung/sw.js`, `rechnung/manifest.webmanifest`, `rechnung/icons/icon-192.png`, `icon-512.png`, `icon-192-maskable.png`, `icon-512-maskable.png`, `rechnung/tests/sw.test.mjs`, `rechnung/js/ui/install-hint.js`
- Modify: `rechnung/index.html` (Manifest, Icons, SW-Registrierung), `rechnung/js/main.js`

**Interfaces:**
- `sw.js` nach dem Muster `bodennivel/sw.js`: `CACHE_PREFIX = 'pp-rechnung-'`, `CACHE = CACHE_PREFIX + 'v1'`, `ASSETS` mit allen `js`, `css`, `svg`, `png`, Schriften (`./vendor/fonts/*.ttf`), `./vendor/jspdf/jspdf.umd.min.js`, `../shared/css/ui.css`, `../shared/js/theme.js`; nur eigene Pfade beantworten, nur eigene Caches löschen.
- `sw.test.mjs` nach dem Muster `bodennivel/tests/sw.test.mjs`, zusätzlich: jede Datei unter `vendor/fonts/` mit `.ttf` steht in `ASSETS` *(Review Focus 4)*.
- Manifest: `name` „Rechnung – Baustelle und Büro“, `short_name` „Rechnung“, `display: standalone`, `start_url: ./index.html`, `scope: ./`, Farben wie Design B dunkel (`#000000`).
- Installationshinweis: auf iOS (`/iPhone|iPad/` und nicht `standalone`) wegklickbares Band „Auf dem iPhone bitte zum Home-Bildschirm hinzufügen (Teilen → Zum Home-Bildschirm). Sonst löscht Safari deine Daten nach 7 Tagen ohne Nutzung.“; gemerkt in `settings.app.installHintDismissedAt`, nach 30 Tagen erneut. Pill „offline bereit“ erst, wenn `navigator.serviceWorker.controller` gesetzt und `persisted()` wahr, sonst „nicht offline“ (grau).

- [ ] **Step 1: Failing test** `sw.test.mjs`. **Step 2:** FAIL. **Step 3:** umsetzen. **Step 4:** PASS.
- [ ] **Step 5: Browser-Probe:** laden, warten bis SW aktiv, `context.setOffline(true)`, neu laden → App startet; Rechnung erstellen → PDF mit Schrift entsteht *(Review Focus 4)*.
- [ ] **Step 6:** `npm run check` → PASS. Commit „Rechnung: offline nutzbar und installierbar“.

### Task 18: Abschluss Teil 2

**Files:**
- Modify: `rechnung/README.md`, `README.md` (Projekttabelle), `index.html` im Hauptordner (Kartentext, Schlagworte „19 % USt“, „offline“, „Führungsmodus“), `CLAUDE.md` (Abschnitt Rechnung: „Nur Kleinunternehmer“ ersetzen durch Steuerlogik, Unveränderbarkeit, Repo/Protokoll, SW-Regel „Bei jeder Dateiänderung die CACHE-Version in `rechnung/sw.js` hochzählen“, Legacy-Dateien nur für Altdaten)

- [ ] **Step 1:** Doku anpassen.
- [ ] **Step 2: Gesamtprobe** bei 390 und 320 px, hell/dunkel: echter Altbestand → Übernahme → kompletter Tag im Führungsmodus (2 Kunden offen, Helfer, Rückgängig, Neuladen mittendrin) → Tag 2 fortsetzen → erstellen → teilen → Zahlung → Storno → Statistik → Sicherung erstellen/prüfen/einspielen → offline erneut öffnen. Konsole ohne Fehler, keine Überbreite.
- [ ] **Step 3:** `npm run check` → PASS. Commit „Rechnung: Doku und Übersicht für Führungsmodus und Umsatzsteuer“.
- [ ] **Step 4:** PR „Rechnung: Führungsmodus, Umsatzsteuer, Büro, Sicherung und Offline“ gegen `main`; nach Merge prüfen, dass `/rechnung/` online die neue Version lädt (Pages-Lauf ggf. frisch starten, siehe frühere Erfahrung mit „Found 0 artifact(s)“).
