import { checkJsonStructure } from './jsonStructure'

export class CompanionStatusError extends Error {
  constructor(readonly status: number) {
    super(`Companion request failed (${status})`)
  }
}

// One user-selected local companion. The capability never leaves this object.
export class LoopbackTransport {
  readonly base: string
  private readonly capability: string
  private readonly fetcher: typeof fetch
  constructor(base: string, capability: string, fetcher: typeof fetch = fetch) {
    const url = new URL(base)
    if (url.protocol !== 'http:' || !['127.0.0.1', '[::1]'].includes(url.hostname) || Number(url.port) <= 0 || url.pathname !== '/' || url.search || url.hash || url.username || url.password) throw new Error('Companion must use a numeric loopback HTTP origin')
    if (!/^[0-9a-f]{64}$/.test(capability)) throw new Error('Invalid companion session capability')
    this.base = url.origin
    this.capability = capability
    this.fetcher = fetcher.bind(globalThis)
  }
  async read(path: '/session' | '/request', body?: string, integerJson = false, maximumBytes = 262144): Promise<unknown> {
    const response = await this.fetcher(this.base + path, { method: body === undefined ? 'GET' : 'POST',
      headers: { Authorization: `Bearer ${this.capability}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      body, credentials: 'omit', cache: 'no-store', redirect: 'error', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(15000) })
    if (!response.ok) throw new CompanionStatusError(response.status)
    return readBoundedJson(response, Math.min(maximumBytes, 262144), integerJson)
  }
}

export async function readBoundedJson(response: Response, limit: number, integerJson: boolean) {
  const reader = response.body?.getReader()
  if (!reader) throw new Error('Missing companion response')
  const chunks: Uint8Array[] = []
  let length = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      length += value.byteLength
      if (length > limit) { await reader.cancel(); throw new Error('Companion response exceeds budget') }
      chunks.push(value)
    }
  } finally { reader.releaseLock() }
  const bytes = new Uint8Array(length)
  let offset = 0
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength }
  const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
  const data: unknown = JSON.parse(text)
  if (integerJson) checkJsonStructure(text, true)
  return data
}
