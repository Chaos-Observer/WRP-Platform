import { describe, expect, it, vi, afterAll } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { webcrypto } from 'node:crypto'
import { applySurvey, decodeSurveyRecord, generatePelagos, parsePelagosSeed, pelagosPackage, restoreSurvey, validatePelagosPackage } from './pelagos'
import type { SurveyIntent } from './pelagos'
vi.stubGlobal('crypto', webcrypto)
afterAll(() => vi.unstubAllGlobals())
const rows = JSON.parse(readFileSync(resolve(process.cwd(), '../WRP/specs/content/pelagos-v1.json'), 'utf8')) as { seed: number; digest: string; scene_sha256: string }[]
const first: SurveyIntent = { seed: 42, actor: Array(32).fill(1), operation: Array(16).fill(1), site: 0, action: 'Sample', expected_revision: 0 }
describe('Pelagos deterministic region and deltas', () => {
  for (const row of rows) it(`reproduces Rust content for seed ${row.seed}`, async () => {
    const p = await pelagosPackage(row.seed)
    expect(p.digest).toBe(row.digest)
    expect(p.manifest.files[0].sha256).toBe(row.scene_sha256)
    expect(await validatePelagosPackage(new TextEncoder().encode(JSON.stringify(p.manifest)), new TextEncoder().encode(p.scene))).toEqual(generatePelagos(row.seed))
  })
  it('bounds input and guarantees connected dry routes for generated sites', () => {
    for (const input of ['01', '-1', '1.0', '4294967296', '']) expect(() => parsePelagosSeed(input)).toThrow()
    for (const input of [NaN, -1, 1.5, 4294967296]) expect(() => generatePelagos(input)).toThrow()
    for (let seed = 0; seed < 256; seed++) {
      const scene = generatePelagos(seed)
      expect(scene.height_cm).toHaveLength(1089)
      for (const site of scene.sites) {
        let [x, z] = site
        while (true) {
          expect(scene.height_cm[z * 33 + x]).toBeGreaterThanOrEqual(65)
          if (x === 16 && z === 16) break
          if (x < 16) x++
          else if (x > 16) x--
          else z++
        }
      }
    }
  })
  it('orders contention, binds replay actor and preserves user history after regeneration', () => {
    let history = applySurvey(42, [], first)
    expect(applySurvey(42, history, first)).toEqual(history)
    for (const changed of [
      { ...first, actor: Array(32).fill(2) },
      { ...first, operation: Array(16).fill(2) },
      { ...first, operation: Array(16).fill(2), expected_revision: 1 },
      { ...first, seed: 43 }, { ...first, site: 3 },
    ]) expect(() => applySurvey(42, history, changed)).toThrow()
    for (let i = 1; i < 6; i++) history = applySurvey(42, history, {
      ...first, operation: Array(16).fill(i + 1), site: Math.floor(i / 2),
      action: i % 2 ? 'Restore' : 'Sample', expected_revision: i,
    })
    expect(restoreSurvey(42, history)).toEqual(history)
    expect(decodeSurveyRecord(JSON.stringify({ profile: 'pelagos-atoll/1', seed: 42, history })).history).toEqual(history)
    expect(generatePelagos(42)).toEqual(generatePelagos(42))
    for (const changed of [[first, first], history.slice().reverse(), Array(7).fill(first)]) expect(() => restoreSurvey(42, changed)).toThrow()
    expect(() => applySurvey(42, [], { ...first, action: 'Restore' })).toThrow()
    expect(() => decodeSurveyRecord(' '.repeat(8193))).toThrow()
    const record = JSON.stringify({profile:'pelagos-atoll/1',seed:42,history})
    expect(()=>decodeSurveyRecord(record.replace('{','{"seed":42,'))).toThrow()
    expect(()=>decodeSurveyRecord(record.replace('"site":0','"site":0,"site":0'))).toThrow()
  })
  it('rejects altered scenes and unsupported formats without trusting self-declared hashes', async () => {
    const p = await pelagosPackage(42)
    const bytes = new TextEncoder().encode(JSON.stringify(p.manifest))
    const tamper = JSON.parse(p.scene)
    tamper.height_cm[0]++
    await expect(validatePelagosPackage(bytes, new TextEncoder().encode(JSON.stringify(tamper)))).rejects.toThrow()
    await expect(validatePelagosPackage(bytes, new Uint8Array(16385))).rejects.toThrow()
  })
})
