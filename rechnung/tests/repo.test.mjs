import { describe, it } from 'node:test'
import { createMemoryRepo } from '../js/repo.js'
import { repoCases } from './repo-contract.mjs'

describe('Datenablage (Speicher-Variante)', () => {
  for (const testCase of repoCases) {
    it(testCase.name, () => testCase.run(async (opts) => createMemoryRepo(opts)))
  }
})
