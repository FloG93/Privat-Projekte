/**
 * Vertragstests der Datenablage. Ohne Node-Module, damit dieselben Fälle in
 * Node gegen `createMemoryRepo` (repo.test.mjs) und im Browser gegen
 * `openIndexedDbRepo` laufen (Browser-Probe, nicht im Repo).
 */

import { ImmutableError, NumberTakenError } from '../js/repo.js'

/** @typedef {import('../js/repo.js').Repo} Repo */
/** @typedef {(opts: { deviceId: string, now: () => Date }) => Promise<Repo>} MakeRepo */

/**
 * @param {unknown} condition
 * @param {string} message
 * @returns {asserts condition}
 */
function expect(condition, message) {
  if (!condition) throw new Error(message)
}

const clock = () => {
  let t = Date.parse('2026-12-01T08:00:00Z')
  return () => new Date((t += 1000))
}

/** @type {{ name: string, run: (make: MakeRepo) => Promise<void> }[]} */
export const repoCases = [
  {
    name: 'stempelt createdAt, updatedAt, rev und deviceId',
    run: async (make) => {
      const repo = await make({ deviceId: 'handy', now: clock() })
      await repo.apply([{ store: 'customers', op: 'put', record: { id: 'k1', name: 'A' } }])
      await repo.apply([{ store: 'customers', op: 'put', record: { id: 'k1', name: 'B' } }])
      /** @type {any} */
      const k = await repo.get('customers', 'k1')
      expect(k.name === 'B' && k.rev === 2 && k.deviceId === 'handy', 'rev/Gerät falsch')
      expect(k.createdAt === '2026-12-01T08:00:01.000Z' && k.updatedAt === '2026-12-01T08:00:02.000Z', 'Zeitstempel falsch')
      expect((await repo.all('customers')).length === 1, 'all falsch')
      expect((await repo.get('customers', 'nix')) === undefined, 'get unbekannt')
    },
  },
  {
    name: 'Protokoll: lückenlose seq über mehrere apply',
    run: async (make) => {
      const repo = await make({ deviceId: 'handy', now: clock() })
      await repo.apply([{ store: 'customers', op: 'put', record: { id: 'a' } }, { store: 'catalog', op: 'put', record: { id: 'b' } }])
      await repo.apply([{ store: 'customers', op: 'delete', id: 'a' }])
      const log = await repo.logSince(0)
      expect(log.map((e) => e.seq).join(',') === '1,2,3', `seq ${log.map((e) => e.seq)}`)
      expect(log[2]?.op === 'delete' && log[2]?.data === null && log[2]?.id === 'a', 'delete-Eintrag falsch')
      expect((await repo.logSince(1)).length === 2, 'logSince falsch')
    },
  },
  {
    name: 'atomar: scheitert eine Änderung, wird nichts gespeichert',
    run: async (make) => {
      const repo = await make({ deviceId: 'handy', now: clock() })
      await repo.apply([{ store: 'invoices', op: 'put', record: { id: 'r1', status: 'issued' } }])
      let thrown = null
      try {
        await repo.apply([
          { store: 'customers', op: 'put', record: { id: 'k9' } },
          { store: 'invoices', op: 'put', record: { id: 'r1', status: 'issued', number: 'x' } },
        ])
      } catch (error) {
        thrown = error
      }
      expect(thrown instanceof ImmutableError, 'ImmutableError erwartet')
      expect((await repo.get('customers', 'k9')) === undefined, 'nicht atomar')
      expect((await repo.logSince(0)).length === 1, 'Protokoll trotz Fehler')
    },
  },
  {
    name: 'erstellte Rechnungen sind unveränderbar, außer beim Löschen nach Fristablauf',
    run: async (make) => {
      const repo = await make({ deviceId: 'handy', now: clock() })
      await repo.apply([{ store: 'invoices', op: 'put', record: { id: 'o1', status: 'open' } }])
      await repo.apply([{ store: 'invoices', op: 'put', record: { id: 'o1', status: 'issued' } }]) // offen → erstellt erlaubt
      for (const change of [{ store: 'invoices', op: 'put', record: { id: 'o1', status: 'open' } }, { store: 'invoices', op: 'delete', id: 'o1' }]) {
        let thrown = null
        try {
          await repo.apply([/** @type {any} */ (change)])
        } catch (error) {
          thrown = error
        }
        expect(thrown instanceof ImmutableError, `${change.op} nicht abgewiesen`)
      }
      await repo.apply([{ store: 'invoices', op: 'delete', id: 'o1' }], { purge: true })
      expect((await repo.get('invoices', 'o1')) === undefined, 'purge löscht nicht')
    },
  },
  {
    // Zwei Tabs erstellen gleichzeitig je eine Rechnung aus veralteten Daten:
    // Die zweite darf die Nummer nicht noch einmal vergeben (§ 14 UStG).
    name: 'eine Rechnungsnummer wird nur einmal vergeben',
    run: async (make) => {
      const repo = await make({ deviceId: 'handy', now: clock() })
      await repo.apply([{ store: 'invoices', op: 'put', record: { id: 'a', status: 'issued', number: '2026-001' } }])
      await repo.apply([{ store: 'invoices', op: 'put', record: { id: 'b', status: 'open', number: null } }])
      let thrown = null
      try {
        await repo.apply([
          { store: 'invoices', op: 'put', record: { id: 'b', status: 'issued', number: '2026-001' } },
          { store: 'pdfs', op: 'put', record: { id: 'pdf-b' } },
        ])
      } catch (error) {
        thrown = error
      }
      expect(thrown instanceof NumberTakenError, 'NumberTakenError erwartet')
      expect(/** @type {any} */ (await repo.get('invoices', 'b'))?.status === 'open', 'trotzdem erstellt')
      expect((await repo.get('pdfs', 'pdf-b')) === undefined, 'nicht atomar')
      await repo.apply([{ store: 'invoices', op: 'put', record: { id: 'b', status: 'issued', number: '2026-002' } }])
    },
  },
  {
    name: 'log: false schreibt keinen Protokolleintrag',
    run: async (make) => {
      const repo = await make({ deviceId: 'handy', now: clock() })
      await repo.apply([{ store: 'snapshots', op: 'put', record: { id: 's1' } }], { log: false })
      expect((await repo.logSince(0)).length === 0, 'Protokoll geschrieben')
      expect((await repo.all('snapshots')).length === 1, 'nicht gespeichert')
    },
  },
  {
    name: 'replaceAll ersetzt alles roh, auch das Protokoll',
    run: async (make) => {
      const repo = await make({ deviceId: 'handy', now: clock() })
      await repo.apply([{ store: 'customers', op: 'put', record: { id: 'alt' } }])
      const record = { id: 'neu', createdAt: 'x', updatedAt: 'y', rev: 7, deviceId: 'pc' }
      const log = [{ seq: 5, at: 'y', deviceId: 'pc', store: 'customers', id: 'neu', op: 'put', rev: 7, data: record }]
      await repo.replaceAll({ customers: [record], log })
      const all = await repo.all('customers')
      expect(all.length === 1 && JSON.stringify(all[0]) === JSON.stringify(record), 'nicht roh ersetzt')
      await repo.apply([{ store: 'catalog', op: 'put', record: { id: 'c' } }])
      expect((await repo.logSince(0)).map((e) => e.seq).join(',') === '5,6', 'seq setzt nicht fort')
    },
  },
  {
    name: 'unbekannter Speicher und fehlende id werden abgewiesen',
    run: async (make) => {
      const repo = await make({ deviceId: 'handy', now: clock() })
      for (const change of [{ store: 'gibtsnicht', op: 'put', record: { id: 'a' } }, { store: 'customers', op: 'put', record: {} }, { store: 'log', op: 'put', record: { id: 'a' } }]) {
        let thrown = null
        try {
          await repo.apply([/** @type {any} */ (change)])
        } catch (error) {
          thrown = error
        }
        expect(thrown instanceof Error, `nicht abgewiesen: ${JSON.stringify(change)}`)
      }
    },
  },
]
