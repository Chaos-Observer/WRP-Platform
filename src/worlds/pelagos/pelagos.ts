import { checkJsonStructure } from '../../protocol/jsonStructure'
import { z } from 'zod'
import { canonicalContentManifest, contentDigest, decodeContentManifest } from '../../content/manifest'
import type { ContentManifest } from '../../content/manifest'

export const PELAGOS_PROFILE = 'pelagos-atoll/1'
export const PELAGOS_SIDE = 33
const byte = z.number().int().min(0).max(255)
const actor = z.array(byte).length(32).refine(bytes => bytes.some(value => value !== 0))
const operation = z.array(byte).length(16).refine(bytes => bytes.some(value => value !== 0))
export const surveyIntent = z.strictObject({
  seed: z.number().int().min(0).max(0xffffffff),
  actor,
  operation,
  site: z.number().int().min(0).max(2),
  action: z.enum(['Sample', 'Restore']),
  expected_revision: z.number().int().min(0).max(255),
})
export type SurveyIntent = z.infer<typeof surveyIntent>
export interface PelagosScene {
  profile: typeof PELAGOS_PROFILE
  seed: number
  side: number
  spawn: [number, number]
  sites: [number, number][]
  height_cm: number[]
}
function validSeed(seed: number) {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) throw new Error('种子需要 0 至 4294967295 的整数')
}
export function parsePelagosSeed(seed: string): number {
  if (!/^(0|[1-9][0-9]{0,9})$/.test(seed)) throw new Error('种子需要规范十进制整数')
  validSeed(Number(seed))
  return Number(seed)
}
function field(seed: number, x: number, z: number, step: number): number {
  const sample = (i: number, j: number) => {
    let v = (seed ^ Math.imul(i, 0x9e3779b1) ^ Math.imul(j, 0x85ebca77)) >>> 0
    v = Math.imul(v ^ (v >>> 16), 0x7feb352d) >>> 0
    v = Math.imul(v ^ (v >>> 15), 0x846ca68b) >>> 0
    return (v >>> 24) - 128
  }
  const i = Math.trunc(x / step), j = Math.trunc(z / step), a = x % step, b = z % step
  const row = (k: number) => sample(i, k) * (step - a) + sample(i + 1, k) * a
  return Math.trunc((row(j) * (step - b) + row(j + 1) * b) / (step * step))
}
export function generatePelagos(seed: number): PelagosScene {
  validSeed(seed)
  const offset = (shift: number) => 6 + ((seed >>> shift) % 4)
  const sites: [number, number][] = [[16 - offset(0), 16], [16, 16 - offset(8)], [16 + offset(16), 16]]
  const height_cm: number[] = []
  for (let z = 0; z < PELAGOS_SIDE; z++) for (let x = 0; x < PELAGOS_SIDE; x++) {
    const radius = (x - 16) ** 2 + (z - 16) ** 2
    const height = 360 - 2 * radius + field(seed, x, z, 8) * 2 + field(~seed, x, z, 4) + Math.trunc(field(seed, x, z, 2) / 3)
    height_cm.push(radius <= 81 && (x === 16 || z === 16) ? Math.max(height, 65) : height)
  }
  return { profile: PELAGOS_PROFILE, seed, side: PELAGOS_SIDE, spawn: [16, 16], sites, height_cm }
}
export function applySurvey(seed: number, history: readonly SurveyIntent[], input: unknown): SurveyIntent[] {
  const intent = surveyIntent.parse(input)
  if (intent.seed !== seed) throw new Error('操作属于其他区域')
  const previous = history.findIndex(event => event.operation.every((value, index) => value === intent.operation[index]))
  if (previous >= 0) {
    // Compare canonical field order so JSON property order does not create conflicts.
    if (JSON.stringify(surveyIntent.parse(history[previous])) === JSON.stringify(intent)) return [...history]
    throw new Error('操作键已绑定其他请求')
  }
  if (intent.expected_revision !== history.length) throw new Error('版本已变化')
  const phase = history.filter(event => event.site === intent.site).length
  if (phase === 0 && intent.action === 'Restore') throw new Error('需要先采样')
  if (!((phase === 0 && intent.action === 'Sample') || (phase === 1 && intent.action === 'Restore'))) throw new Error('该阶段已完成')
  return [...history, intent]
}
export function restoreSurvey(seed: number, raw: unknown): SurveyIntent[] {
  validSeed(seed)
  const history = z.array(surveyIntent).max(6).parse(raw)
  let restored: SurveyIntent[] = []
  for (const intent of history) {
    const next = applySurvey(seed, restored, intent)
    if (next.length !== restored.length + 1) throw new Error('恢复历史包含重复操作')
    restored = next
  }
  return restored
}
export function decodeSurveyRecord(raw: string): { seed: number; history: SurveyIntent[] } {
  if (new TextEncoder().encode(raw).length > 8192) throw new Error('记录超出 8192 字节预算')
  const parsed:unknown=JSON.parse(raw)
  checkJsonStructure(raw)
  const record = z.strictObject({ profile: z.literal(PELAGOS_PROFILE), seed: surveyIntent.shape.seed, history: z.unknown() }).parse(parsed)
  return { seed: record.seed, history: restoreSurvey(record.seed, record.history) }
}
export const CHECKPOINT_LIMIT = 16 * 1024
const checkpointHeader = z.object({
  profile: z.literal('wrp-pelagos-checkpoint/1'),
  actor,
  job: z.strictObject({
    seed: surveyIntent.shape.seed, site: surveyIntent.shape.site,
    sample: operation, restore: operation,
  }),
})

// Reproduce wrp-link --survey-verify byte for byte. Never render an
// unverified height map or accept supplied operations on their own.
export async function verifyCheckpoint(bytes: Uint8Array, expected: string) {
  if (bytes.length > CHECKPOINT_LIMIT || !/^[a-f0-9]{64}$/i.test(expected)) throw Error('检查点大小或摘要格式无效')
  const digest = await contentDigest(bytes)
  if (digest !== expected.toLowerCase()) throw Error('检查点摘要不一致')
  const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
  const raw: unknown = JSON.parse(text)
  checkJsonStructure(text)
  const { profile, actor, job } = checkpointHeader.parse(raw)
  const { seed, site } = job
  const history = restoreSurvey(seed, [
    { seed, actor, operation: job.sample, site, action: 'Sample', expected_revision: 0 },
    { seed, actor, operation: job.restore, site, action: 'Restore', expected_revision: 1 },
  ])
  if (text !== JSON.stringify({ profile, actor, job, history, scene: generatePelagos(seed) })) {
    throw Error('检查点与任务重放结果不一致')
  }
  return { seed, history, digest }
}

export async function pelagosPackage(seed: number): Promise<{ manifest: ContentManifest; scene: string; digest: string }> {
  const scene = JSON.stringify(generatePelagos(seed))
  const data = new TextEncoder().encode(scene)
  const manifest: ContentManifest = {
    profile: 'wrp-content-manifest/1',
    package: `pelagos-v1-${seed}`,
    entry: 'scene.json',
    license: 'Apache-2.0',
    files: [{ path: 'scene.json', kind: 'scene-json', bytes: String(data.length), sha256: await contentDigest(data) }],
  }
  return { manifest, scene, digest: await contentDigest(canonicalContentManifest(manifest)) }
}
export async function validatePelagosPackage(manifestBytes: Uint8Array, sceneBytes: Uint8Array): Promise<PelagosScene> {
  const manifest = decodeContentManifest(manifestBytes)
  if (manifest.files.length !== 1 || manifest.entry !== 'scene.json' || manifest.files[0].path !== 'scene.json' ||
    manifest.files[0].kind !== 'scene-json' || BigInt(manifest.files[0].bytes) !== BigInt(sceneBytes.length)) throw new Error('需要单场景环礁包')
  if (sceneBytes.length > 16 * 1024) throw new Error('场景字节超出预算')
  const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(sceneBytes)
  const raw: unknown = JSON.parse(text)
  const seed = z.object({ seed: surveyIntent.shape.seed }).parse(raw).seed
  const expected = await pelagosPackage(seed)
  if (await contentDigest(sceneBytes) !== manifest.files[0].sha256 ||
    text !== expected.scene || manifest.package !== expected.manifest.package || manifest.license !== expected.manifest.license) throw new Error('场景必须匹配固定版本的整数生成器')
  return generatePelagos(seed)
}
