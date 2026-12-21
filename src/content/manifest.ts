import { z } from 'zod'

export const CONTENT_PROFILE = 'wrp-content-manifest/1'
export const MAX_MANIFEST_BYTES = 128 * 1024
export const MAX_CONTENT_FILES = 512
export const MAX_CONTENT_FILE_BYTES = 64 * 1024 * 1024
export const MAX_CONTENT_PACKAGE_BYTES = 256 * 1024 * 1024

const extensions = { 'scene-json': '.json', 'mesh-glb': '.glb', 'texture-png': '.png', 'texture-webp': '.webp' } as const
const digestPattern = /^[0-9a-f]{64}$/
const reserved = /^(con|prn|aux|nul|clock\$|com[1-9]|lpt[1-9])$/
export function validContentPath(path: string): boolean {
  return path.length > 0 && path.length <= 192 && path.split('/').every(part =>
    /^[a-z0-9_.-]+$/.test(part) && !part.startsWith('.') && !part.endsWith('.') && !reserved.test(part.split('.')[0]))
}
const pathSchema = z.string().refine(validContentPath, '资源路径无效')
const decimal = z.string().regex(/^(0|[1-9][0-9]{0,19})$/).refine(value =>
  /^(0|[1-9][0-9]{0,19})$/.test(value) && BigInt(value) <= 0xffffffffffffffffn)
const fileSchema = z.strictObject({
  path: pathSchema,
  kind: z.enum(['scene-json', 'mesh-glb', 'texture-png', 'texture-webp']),
  bytes: decimal,
  sha256: z.string().regex(digestPattern),
})
const schema = z.strictObject({
  profile: z.literal(CONTENT_PROFILE),
  package: z.string().regex(/^[a-z0-9_-]{1,96}$/),
  entry: pathSchema,
  license: z.string().min(1).max(128).regex(/^[\x20-\x7e]+$/),
  files: z.array(fileSchema).min(1).max(MAX_CONTENT_FILES),
}).superRefine((manifest, context) => {
  const invalid = (message: string) => context.addIssue({ code: 'custom', message })
  const paths = new Set(manifest.files.map(file => file.path))
  let total = 0n
  for (const [index, file] of manifest.files.entries()) {
    if (index > 0 && manifest.files[index - 1].path >= file.path) invalid('资源必须按路径严格升序排列')
    if (!file.path.endsWith(extensions[file.kind])) invalid('资源类型与扩展名不一致')
    for (let i = file.path.indexOf('/'); i >= 0; i = file.path.indexOf('/', i + 1)) {
      if (paths.has(file.path.slice(0, i))) invalid('文件路径不能同时用作目录')
    }
    // Refinements may receive a failed decimal field, so convert only canonical values.
    if (/^(0|[1-9][0-9]{0,19})$/.test(file.bytes)) {
      const size = BigInt(file.bytes)
      if (size > BigInt(MAX_CONTENT_FILE_BYTES)) invalid('单项资源超出预算')
      total += size
    }
  }
  if (total > BigInt(MAX_CONTENT_PACKAGE_BYTES)) invalid('资源总量超出预算')
  if (!manifest.files.some(file => file.path === manifest.entry && file.kind === 'scene-json')) invalid('入口必须引用场景 JSON')
})
export type ContentManifest = z.infer<typeof schema>

// JSON.parse validates grammar first. This bounded structural scan rejects duplicate
// keys, including equivalent escaped spellings, before schema interpretation.
export function rejectDuplicateKeys(text: string): void {
  const tokens = text.match(/"(?:[^"\\]|\\.)*"|[{}[\],:]|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null/g) ?? []
  let index = 0
  function value(depth: number): void {
    if (depth > 8) throw new Error('清单嵌套层数超出预算')
    const token = tokens[index++]
    if (token === '{') {
      const seen = new Set<string>()
      if (tokens[index] !== '}') {
        do {
          const key = JSON.parse(tokens[index++]) as string
          if (seen.has(key)) throw new Error('清单包含重复 JSON 字段')
          seen.add(key)
          index++ // colon, already checked by JSON.parse
          value(depth + 1)
        } while (tokens[index++] === ',')
      } else index++
    } else if (token === '[') {
      if (tokens[index] !== ']') {
        do { value(depth + 1) } while (tokens[index++] === ',')
      } else index++
    }
  }
  value(0)
  if (index !== tokens.length) throw new Error('清单 JSON 结构无效')
}

export function decodeContentManifest(bytes: Uint8Array): ContentManifest {
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_MANIFEST_BYTES) throw new Error('清单大小超出预算')
  // Rust rejects a UTF-8 BOM. Preserve it during decoding so JSON.parse also rejects it.
  const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
  const value: unknown = JSON.parse(text)
  rejectDuplicateKeys(text)
  return schema.parse(value)
}

function uint(major: number, n: bigint): Uint8Array {
  if (n < 24n) return Uint8Array.of((major << 5) | Number(n))
  const size = n <= 255n ? 1 : n <= 65535n ? 2 : n <= 0xffffffffn ? 4 : 8
  const bytes = new Uint8Array(size + 1)
  bytes[0] = (major << 5) | ({ 1: 24, 2: 25, 4: 26, 8: 27 })[size]!
  for (let i = size; i > 0; i--) { bytes[i] = Number(n & 255n); n >>= 8n }
  return bytes
}
function join(values: Uint8Array[]): Uint8Array {
  const bytes = new Uint8Array(values.reduce((total, value) => total + value.byteLength, 0))
  let offset = 0
  for (const value of values) { bytes.set(value, offset); offset += value.byteLength }
  return bytes
}
const textBytes = (value: string) => { const b = new TextEncoder().encode(value); return join([uint(3, BigInt(b.length)), b]) }
const arrayBytes = (values: Uint8Array[]) => join([uint(4, BigInt(values.length)), ...values])
const hexBytes = (value: string) => Uint8Array.from(value.match(/../g)!.map(pair => Number.parseInt(pair, 16)))
export function canonicalContentManifest(value: ContentManifest): Uint8Array {
  const manifest = schema.parse(value)
  return arrayBytes([
    textBytes(manifest.profile), textBytes(manifest.package), textBytes(manifest.entry), textBytes(manifest.license),
    arrayBytes(manifest.files.map(file => arrayBytes([
      textBytes(file.path), textBytes(file.kind), uint(0, BigInt(file.bytes)), join([uint(2, 32n), hexBytes(file.sha256)]),
    ]))),
  ])
}
export async function contentDigest(bytes: Uint8Array): Promise<string> {
  // Copy to an owned ArrayBuffer for Web Crypto and isolate caller-owned views.
  const buffer = new Uint8Array(bytes).buffer
  const digest = await globalThis.crypto.subtle.digest('SHA-256', buffer)
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
}

export interface LocalContentFile {
  path: string
  size: number
  arrayBuffer(): Promise<ArrayBuffer>
}
export interface VerifiedLocalContent {
  manifest: ContentManifest
  digest: string
  totalBytes: number
  matchedExpectedDigest: boolean
}
// The caller supplies explicitly selected files. No URL fetch, filesystem path
// opening, renderer, script, decompression, upload or persistent storage is used.
export async function verifyLocalContentPackage(files: readonly LocalContentFile[], expectedDigest = ''): Promise<VerifiedLocalContent> {
  if (files.length < 2 || files.length > MAX_CONTENT_FILES + 1) throw new Error('包文件数量超出预算')
  if (expectedDigest && !digestPattern.test(expectedDigest)) throw new Error('预期摘要需要 64 位小写十六进制')
  const byPath = new Map<string, LocalContentFile>()
  for (const file of files) {
    if (!validContentPath(file.path) || byPath.has(file.path)) throw new Error('资源路径无效或重复')
    if (!Number.isSafeInteger(file.size) || file.size < 0 || file.size > MAX_CONTENT_FILE_BYTES) throw new Error('资源大小超出预算')
    byPath.set(file.path, file)
  }
  const manifestFile = byPath.get('manifest.json')
  if (!manifestFile || manifestFile.size > MAX_MANIFEST_BYTES) throw new Error('根目录需要有界的 manifest.json')
  const raw = await manifestFile.arrayBuffer()
  if (raw.byteLength !== manifestFile.size) throw new Error('清单读取长度变化')
  const manifest = decodeContentManifest(new Uint8Array(raw))
  if (manifest.files.some(file => file.path === 'manifest.json')) throw new Error('manifest.json 为包清单保留名称')
  if (manifest.files.length + 1 !== files.length) throw new Error('资源缺失或包含额外文件')
  let totalBytes = 0
  for (const entry of manifest.files) {
    const file = byPath.get(entry.path)
    if (!file || BigInt(file.size) !== BigInt(entry.bytes)) throw new Error('资源缺失或长度不一致')
    totalBytes += file.size
  }
  const digest = await contentDigest(canonicalContentManifest(manifest))
  if (expectedDigest && digest !== expectedDigest) throw new Error('清单与预期摘要不一致')
  // Sequential reads bound temporary resource memory to one file at a time.
  for (const entry of manifest.files) {
    const buffer = await byPath.get(entry.path)!.arrayBuffer()
    if (BigInt(buffer.byteLength) !== BigInt(entry.bytes)) throw new Error('资源读取长度变化')
    if (await contentDigest(new Uint8Array(buffer)) !== entry.sha256) throw new Error(`资源摘要不一致 ${entry.path}`)
  }
  return { manifest, digest, totalBytes, matchedExpectedDigest: expectedDigest !== '' }
}
