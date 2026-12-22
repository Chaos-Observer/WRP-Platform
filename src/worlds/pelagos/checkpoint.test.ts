import { afterAll, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { webcrypto } from 'node:crypto'
import { contentDigest } from '../../content/manifest'
import { CHECKPOINT_LIMIT, verifyCheckpoint } from './pelagos'

vi.stubGlobal('crypto', webcrypto)
afterAll(() => vi.unstubAllGlobals())

// Exact bytes recovered by the Windows alpha.2 coordinator and verified
// again with the standalone Rust CLI. Synthetic job and ephemeral public ID.
const bytes = new Uint8Array(readFileSync('tests/browser/fixtures/pelagos-alpha2.json'))
const sha = '758d54294670cde7517461cd022c3debfb7b52c55bb272142fa6a083e709949c'
const text = new TextDecoder().decode(bytes)

describe('WRP Link checkpoint import', () => {
  it('replays the exact alpha.2 fixture', async () => {
    const result = await verifyCheckpoint(bytes, sha.toUpperCase())
    expect(result.digest).toBe(sha)
    expect(result.seed).toBe(906112438)
    expect(result.history).toEqual(JSON.parse(text).history)
  })
  it('requires a matching independently supplied digest and enforces the byte budget', async () => {
    for (const invalid of ['', sha.slice(1), '0'.repeat(64), 'zz' + sha.slice(2)]) {
      await expect(verifyCheckpoint(bytes, invalid)).rejects.toThrow()
    }
    const huge = new Uint8Array(CHECKPOINT_LIMIT + 1)
    await expect(verifyCheckpoint(huge, await contentDigest(huge))).rejects.toThrow()
  })
  it('rejects inconsistent or noncanonical content even with a matching digest', async () => {
    const variants = [
      text.replace('{"profile"', '{"actor":[],"profile"'),
      text.replace('"site":1', '"site":0'),
      text.replace('"Sample"', '"Restore"'),
      text.replace('"actor":[228', '"actor":[227'),
      text.replace('"height_cm":[', '"height_cm":[1,'),
      text.replace('"expected_revision":1', '"expected_revision":0'),
      text.replace('"job":', '"extra":1,"job":'),
      text + '\n',
    ]
    for (const variant of variants) {
      expect(variant).not.toEqual(text)
      const data = new TextEncoder().encode(variant)
      await expect(verifyCheckpoint(data, await contentDigest(data))).rejects.toThrow()
    }
  })
})
