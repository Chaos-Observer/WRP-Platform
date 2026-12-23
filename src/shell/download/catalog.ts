/** All filenames and URLs are derived from a reviewed release, never from a query or a local file. */
export const repository = 'https://github.com/Chaos-Observer/WRP'
export const devices = [
  { id: 'win-x64', os: 'Windows', architecture: 'x64', label: 'Intel / AMD' },
  { id: 'linux-x64', os: 'Linux', architecture: 'x64', label: 'Intel / AMD' },
  { id: 'linux-arm64', os: 'Linux', architecture: 'ARM64', label: 'aarch64' },
] as const
export type Target = typeof devices[number]['id']
export type Archive = Readonly<{ sha256: string, bytes: number }>
export type Release = Readonly<{
  version: string
  core: string
  portal: string
  archives: Record<Target, Archive>
}>

// SHA-256 via Web Crypto uses the entire buffer. Apply a hard limit before any file read.
export const maxBytes = 128 * 1024 * 1024

export function releaseInfo(value: Release, target: Target) {
  const versions = /^0\.[0-9]{1,5}\.[0-9]{1,5}-alpha\.[0-9]{1,5}$/
  const hash = /^[a-f0-9]{64}$/
  const revision = /^[a-f0-9]{40}$/
  if (!versions.test(value.version) || !revision.test(value.core) || !revision.test(value.portal)
    || !devices.some(device => device.id === target) || Object.keys(value.archives).length !== devices.length
    || devices.some(({ id }) => {
      const row = value.archives[id]
      return !row || !hash.test(row.sha256) || !Number.isSafeInteger(row.bytes)
        || row.bytes <= 0 || row.bytes > maxBytes
    })
    || new Set(devices.map(({ id }) => value.archives[id].sha256)).size !== devices.length)
    throw new Error('Invalid release inventory')
  const tag = 'wrp-preview-v' + value.version
  const name = 'WRP-' + value.version + '-controlled-preview-unsigned-' + target + '.zip'
  return {
    ...value.archives[target],
    name,
    url: repository + '/releases/download/' + tag + '/' + name,
    release: repository + '/releases/tag/' + tag,
    proof: 'gh attestation verify ' + name + ' --repo Chaos-Observer/WRP --source-digest ' +
      value.core + ' --source-ref refs/tags/' + tag +
      ' --signer-workflow Chaos-Observer/WRP/.github/workflows/preview.yml --deny-self-hosted-runners',
  }
}

export type Outcome = 'wrong-size' | 'different' | 'match' | 'unavailable' | 'unreadable'

export async function inspectZip(file: Pick<File, 'size' | 'arrayBuffer'>, expected: Archive,
  crypto: Pick<Crypto, 'subtle'> | undefined = globalThis.crypto): Promise<Outcome> {
  if (!Number.isSafeInteger(file.size) || file.size !== expected.bytes || file.size < 1 || file.size > maxBytes)
    return 'wrong-size'
  if (!crypto?.subtle?.digest) return 'unavailable'
  try {
    const bytes = await file.arrayBuffer()
    if (bytes.byteLength !== expected.bytes) return 'wrong-size'
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
    const result = Array.from(digest, n => n.toString(16).padStart(2, '0')).join('')
    return result === expected.sha256 ? 'match' : 'different'
  } catch {
    return 'unreadable'
  }
}
