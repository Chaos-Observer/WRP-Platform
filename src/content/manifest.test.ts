import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { webcrypto } from 'node:crypto'
import { afterAll, describe, expect, it, vi } from 'vitest'
import {
  canonicalContentManifest, contentDigest, decodeContentManifest, validContentPath,
  verifyLocalContentPackage, MAX_MANIFEST_BYTES,
} from './manifest'
import type { ContentManifest, LocalContentFile } from './manifest'

vi.stubGlobal('crypto', webcrypto)
afterAll(() => vi.unstubAllGlobals())
const encode = (value: unknown) => new TextEncoder().encode(JSON.stringify(value))
const fixture = JSON.parse(readFileSync(resolve(process.cwd(), '../WRP/specs/content/manifest-v1-vectors.json'), 'utf8')) as {
  vectors: Array<{ manifest: ContentManifest; resources: Record<string, string>; canonical_bytes_hex: string; digest_hex: string }>
}
const hex = (bytes: Uint8Array) => Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
function file(path: string, bytes: Uint8Array): LocalContentFile {
  return { path, size: bytes.byteLength, arrayBuffer: vi.fn(async () => new Uint8Array(bytes).buffer) }
}
function packageFiles() {
  const row = fixture.vectors[0]
  return [file('manifest.json', encode(row.manifest)), ...Object.entries(row.resources).map(([path, value]) =>
    file(path, Uint8Array.from(value.match(/../g)!.map(byte => Number.parseInt(byte, 16)))))]
}

describe('content manifest cross-language contract', () => {
  for (const row of fixture.vectors) it(`reconstructs Rust vector ${row.manifest.package}`, async () => {
    const manifest = decodeContentManifest(encode(row.manifest))
    expect(hex(canonicalContentManifest(manifest))).toBe(row.canonical_bytes_hex)
    expect(await contentDigest(canonicalContentManifest(manifest))).toBe(row.digest_hex)
    const result = await verifyLocalContentPackage(packageFiles(), row.digest_hex)
    expect(result.digest).toBe(row.digest_hex)
    expect(result.matchedExpectedDigest).toBe(true)
    expect(result.totalBytes).toBe(29)
  })
  it('rejects traversal, URL aliases, devices, case aliases and file-directory aliases', () => {
    for (const path of ['../scene.json', '/scene.json', 'a//b.json', 'a/./b.json', 'C:/a.json', 'a\\b.json',
      'a%2fb.json', '.hidden/a.json', 'con.json', 'nul/a.json', 'com1.glb', 'lpt9.png', 'a./b.json', 'Scene.json', 'a?b.json']) {
      expect(validContentPath(path), path).toBe(false)
    }
    expect(validContentPath('terrain/zone-2/mesh_1.glb')).toBe(true)
    const m = structuredClone(fixture.vectors[0].manifest)
    m.files.push({ ...m.files[1], path: 'scene.json/child.json' })
    expect(() => decodeContentManifest(encode(m))).toThrow()
  })
  it('rejects duplicate fields including escaped aliases, nested duplicates and trailing data', () => {
    const json = JSON.stringify(fixture.vectors[0].manifest)
    for (const text of [
      json.replace('{', '{"package":"other",'),
      json.replace('{', '{"packa\\u0067e":"other",'),
      json.replace('"bytes":"14"', '"bytes":"14","bytes":"14"'),
      `${json} {}`, `${json} true`, '\ufeff' + json,
    ]) expect(() => decodeContentManifest(new TextEncoder().encode(text)), text).toThrow()
  })
  it('rejects unknown fields, types, unsafe decimals, missing entry and ordering', () => {
    const mutations = [
      (m: ContentManifest) => Object.assign(m, { script: 'run.js' }),
      (m: ContentManifest) => Object.assign(m.files[0], { source: 'https://invalid.example/asset' }),
      (m: ContentManifest) => { m.files[0].bytes = '01' },
      (m: ContentManifest) => { m.files[0].bytes = '-1' },
      (m: ContentManifest) => { m.files[0].bytes = '18446744073709551616' },
      (m: ContentManifest) => { m.files[0].bytes = '67108865' },
      (m: ContentManifest) => { m.files[0].kind = 'script-js' as ContentManifest['files'][number]['kind'] },
      (m: ContentManifest) => { m.files[0].sha256 = m.files[0].sha256.toUpperCase() },
      (m: ContentManifest) => { m.files[0].bytes = 14 as unknown as string },
      (m: ContentManifest) => { m.entry = 'missing.json' },
      (m: ContentManifest) => { m.files.reverse() },
      (m: ContentManifest) => { m.files.push(m.files[1]) },
    ]
    for (const mutate of mutations) {
      const m = structuredClone(fixture.vectors[0].manifest)
      mutate(m)
      expect(() => decodeContentManifest(encode(m))).toThrow()
    }
    expect(() => decodeContentManifest(new Uint8Array(MAX_MANIFEST_BYTES + 1))).toThrow()
    expect(() => decodeContentManifest(Uint8Array.of(0xff))).toThrow()
  })
  it('checks aggregate resource budget and exact boundary sizes without allocating resources', () => {
    const m = structuredClone(fixture.vectors[0].manifest)
    m.files = Array.from({ length: 4 }, (_, i) => ({ ...m.files[1], path: `scene-${i}.json`, bytes: '67108864' }))
    m.entry = 'scene-0.json'
    expect(decodeContentManifest(encode(m))).toEqual(m)
    m.files.push({ ...m.files[0], path: 'z.json', bytes: '1' })
    expect(() => decodeContentManifest(encode(m))).toThrow()
  })
})

describe('explicit local package import boundary', () => {
  it('allows integrity inspection without treating a self-declared digest as trusted', async () => {
    expect((await verifyLocalContentPackage(packageFiles())).matchedExpectedDigest).toBe(false)
  })
  it('rejects wrong expected digest before reading any resource', async () => {
    const files = packageFiles()
    await expect(verifyLocalContentPackage(files, '0'.repeat(64))).rejects.toThrow('预期摘要')
    expect(files[1].arrayBuffer).not.toHaveBeenCalled()
    await expect(verifyLocalContentPackage(files, 'ABC')).rejects.toThrow()
  })
  it('rejects tampered, missing, extra and duplicate resources', async () => {
    const files = packageFiles()
    files[1] = file('assets/mesh.glb', new TextEncoder().encode('glb-fixture-v2'))
    await expect(verifyLocalContentPackage(files)).rejects.toThrow('资源摘要')
    await expect(verifyLocalContentPackage(packageFiles().slice(0, 2))).rejects.toThrow()
    await expect(verifyLocalContentPackage([...packageFiles(), file('extra.json', encode({}))])).rejects.toThrow()
    await expect(verifyLocalContentPackage([...packageFiles(), packageFiles()[1]])).rejects.toThrow()
  })
  it('rejects oversize and changed-length reads', async () => {
    const files = packageFiles()
    files[1].size = 64 * 1024 * 1024 + 1
    await expect(verifyLocalContentPackage(files)).rejects.toThrow()
    expect(files[1].arrayBuffer).not.toHaveBeenCalled()
    const changed = packageFiles()
    changed[1].arrayBuffer = async () => new ArrayBuffer(3)
    await expect(verifyLocalContentPackage(changed)).rejects.toThrow('资源读取长度')
    const manifestChanged = packageFiles()
    manifestChanged[0].arrayBuffer = async () => new ArrayBuffer(1)
    await expect(verifyLocalContentPackage(manifestChanged)).rejects.toThrow('清单读取长度')
  })
  it('reserves the manifest envelope and performs no implicit network operations', async () => {
    const fetch = vi.fn(() => { throw new Error('unexpected network request') })
    vi.stubGlobal('fetch', fetch)
    const files = packageFiles()
    const m = structuredClone(fixture.vectors[0].manifest)
    m.files.push({ ...m.files[1], path: 'manifest.json' })
    m.files.sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0)
    files[0] = file('manifest.json', encode(m))
    await expect(verifyLocalContentPackage(files)).rejects.toThrow('保留名称')
    await verifyLocalContentPackage(packageFiles())
    expect(fetch).not.toHaveBeenCalled()
  })
})
