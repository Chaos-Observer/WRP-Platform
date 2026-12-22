import { describe, expect, it } from 'vitest'
import { CompanionClient } from './companion'
import { worldViewSchema } from './world'
const actor = Array(32).fill(1)
const session = { profile: 'wrp-browser-companion/1', host_profile: 'helios-single-host/1', actor, world: Array(32).fill(5), expires_in_seconds: 1800 }
const snapshot = { profile: 'helios-local/1', revision: '1', tick: '1', players: [{ actor, position: { x: 0, z: 0 }, materials: 0 }], harvested: [], beacon: false }
const response = (value: unknown) => new Response(JSON.stringify(value), { status: 200 })
describe('Rust world companion contract', () => {
  it('rejects duplicate actors, invalid counters and invented material', () => {
    expect(worldViewSchema.safeParse(snapshot).success).toBe(true)
    expect(worldViewSchema.safeParse({ ...snapshot, players: [...snapshot.players, ...snapshot.players] }).success).toBe(false)
    expect(worldViewSchema.safeParse({ ...snapshot, revision: '01' }).success).toBe(false)
    expect(worldViewSchema.safeParse({ ...snapshot, tick: '18446744073709551616' }).success).toBe(false)
    expect(worldViewSchema.safeParse({ ...snapshot, harvested: [0] }).success).toBe(false)
    expect(worldViewSchema.safeParse({ ...snapshot, extra: true }).success).toBe(false)
  })
  it('keeps a lost-acknowledgement intent byte-identical and blocks another mutation', async () => {
    const bodies: string[] = []
    let attempt = 0
    const fetcher: typeof fetch = async (input, init) => {
      if (String(input).endsWith('/session')) return response(session)
      bodies.push(String(init?.body))
      if (attempt++ === 0) throw new Error('reply lost')
      return response({ Applied: { revision: '2', tick: '1', replayed: true } })
    }
    const client = new CompanionClient('http://127.0.0.1:9180', 'a'.repeat(64), fetcher)
    await client.connect()
    await expect(client.submit('Join', '1')).rejects.toThrow('reply lost')
    expect(client.pending).not.toBeNull()
    await expect(client.submit('BuildBeacon', '1')).rejects.toThrow('Resolve the original')
    expect(await client.retryPending()).toHaveProperty('Applied.replayed', true)
    expect(bodies[0]).toBe(bodies[1])
    expect(client.pending).toBeNull()
  })
  it('never treats missing lookup or invalid response as a final rejection', async () => {
    let count = 0
    const fetcher: typeof fetch = async input => {
      if (String(input).endsWith('/session')) return response(session)
      return count++ === 0 ? response({ Applied: { revision: 1 } }) : response({ Found: null })
    }
    const client = new CompanionClient('http://127.0.0.1:9180', 'b'.repeat(64), fetcher)
    await client.connect()
    await expect(client.submit('Join', '0')).rejects.toThrow()
    expect(await client.lookupPending()).toEqual({ Found: null })
    expect(client.pending).not.toBeNull()
  })
  it('rejects regressed snapshots and remote companion destinations', async () => {
    let count = 0
    const fetcher: typeof fetch = async input => String(input).endsWith('/session')
      ? response(session) : response({ Snapshot: { ...snapshot, tick: count++ === 0 ? '2' : '1' } })
    const client = new CompanionClient('http://127.0.0.1:9180', 'c'.repeat(64), fetcher)
    await client.snapshot()
    await expect(client.snapshot()).rejects.toThrow('regressed')
    for (const url of ['http://example.com:9180', 'http://127.0.0.1:9180/path', 'http://127.0.0.1:9180/?token=x', 'http://localhost:9180']) expect(() => new CompanionClient(url, 'c'.repeat(64))).toThrow()
  })
  it('persists scoped pending bytes before sending and restores them after reload', async () => {
    let persisted: string | null = null
    let observed = ''
    const first = new CompanionClient('http://127.0.0.1:9180', 'd'.repeat(64), async input => {
      if (String(input).endsWith('/session')) return response(session)
      expect(persisted).not.toBeNull()
      throw new Error('lost acknowledgement')
    })
    await first.connect()
    first.setPendingStorage(bytes => { persisted = bytes })
    await expect(first.submit('Join', '1')).rejects.toThrow('lost acknowledgement')
    const original = first.pending!.bytes
    const restored = new CompanionClient('http://127.0.0.1:9181', 'e'.repeat(64), async (input, init) => {
      if (String(input).endsWith('/session')) return response(session)
      observed = String(init?.body)
      return response({ Applied: { revision: '2', tick: '3', replayed: true } })
    })
    await restored.connect()
    restored.setPendingStorage(bytes => { persisted = bytes })
    restored.restorePending(persisted!)
    await restored.retryPending()
    expect(observed).toBe(original)
    expect(persisted).toBeNull()
    expect(restored.pending).toBeNull()
  })
  it('refuses pending records from another world or actor and mismatched operation keys', async () => {
    let persisted = ''
    const client = new CompanionClient('http://127.0.0.1:9180', 'd'.repeat(64), async input => {
      if (String(input).endsWith('/session')) return response(session)
      throw new Error('offline')
    })
    await client.connect()
    client.setPendingStorage(bytes => { persisted = bytes ?? '' })
    await expect(client.submit('Join', '0')).rejects.toThrow('offline')
    const record = JSON.parse(persisted)
    const restored = new CompanionClient('http://127.0.0.1:9180', 'd'.repeat(64), async () => response(session))
    await restored.connect()
    for (const changed of [{ ...record, world: Array(32).fill(9) }, { ...record, actor: Array(32).fill(9) }, { ...record, extra: true }]) {
      expect(() => restored.restorePending(JSON.stringify(changed))).toThrow()
      expect(restored.pending).toBeNull()
    }
    const request = JSON.parse(record.bytes)
    request.operation = Array(16).fill(0)
    request.request.Submit.intent.operation = Array(16).fill(1)
    expect(() => restored.restorePending(JSON.stringify({ ...record, bytes: JSON.stringify(request) }))).toThrow('mismatch')
    expect(() => restored.restorePending(' '.repeat(16385))).toThrow('budget')
  })
  it('retains pending state when lookup has the wrong revision', async () => {
    let calls = 0
    const client = new CompanionClient('http://127.0.0.1:9180', 'd'.repeat(64), async input => {
      if (String(input).endsWith('/session')) return response(session)
      if (calls++ === 0) throw new Error('offline')
      return response({ Found: { revision: '3', tick: '1', replayed: true } })
    })
    await client.connect()
    await expect(client.submit('Join', '0')).rejects.toThrow('offline')
    const original = client.pending
    await expect(client.lookupPending()).rejects.toThrow('revision')
    expect(client.pending).toEqual(original)
  })
  it('serializes original-operation resolution while a response is outstanding', async () => {
    let release!: (value: Response) => void
    const delayed = new Promise<Response>(done => { release = done })
    const client = new CompanionClient('http://127.0.0.1:9180', 'd'.repeat(64), async input => String(input).endsWith('/session') ? response(session) : delayed)
    await client.connect()
    const write = client.submit('Join', '0')
    await expect(client.lookupPending()).rejects.toThrow('already in progress')
    await expect(client.retryPending()).rejects.toThrow('already in progress')
    release(response({ Applied: { revision: '1', tick: '2', replayed: false } }))
    await write
    expect(client.pending).toBeNull()
  })
  it('rejects a snapshot older than an acknowledged decision', async () => {
    const client = new CompanionClient('http://127.0.0.1:9180', 'd'.repeat(64), async (input, init) => {
      if (String(input).endsWith('/session')) return response(session)
      const request = JSON.parse(String(init?.body)).request
      return response(request === 'Snapshot' ? { Snapshot: snapshot } : { Applied: { revision: '2', tick: '3', replayed: false } })
    })
    await client.connect()
    await client.submit('Join', '1')
    await expect(client.snapshot()).rejects.toThrow('regressed')
  })
  it('does not send when durable pending storage fails', async () => {
    let writes = 0
    const client = new CompanionClient('http://127.0.0.1:9180', 'd'.repeat(64), async input => {
      if (String(input).endsWith('/session')) return response(session)
      writes++
      throw new Error('unexpected network call')
    })
    await client.connect()
    client.setPendingStorage(() => { throw new Error('storage unavailable') })
    await expect(client.submit('Join', '0')).rejects.toThrow('storage unavailable')
    expect(writes).toBe(0)
    expect(client.pending).toBeNull()
  })
  it('keeps the original operation if clearing durable storage fails', async () => {
    const client = new CompanionClient('http://127.0.0.1:9180', 'd'.repeat(64), async input => String(input).endsWith('/session') ? response(session) : response({ Applied: { revision: '1', tick: '2', replayed: false } }))
    await client.connect()
    client.setPendingStorage(bytes => { if (bytes === null) throw new Error('storage clear failed') })
    await expect(client.submit('Join', '0')).rejects.toThrow('storage clear failed')
    expect(client.pending).not.toBeNull()
  })
  it('bounds response bytes and refuses session identity changes', async () => {
    let calls = 0
    const client = new CompanionClient('http://127.0.0.1:9180', 'd'.repeat(64), async () => response(calls++ === 0 ? session : { ...session, actor: Array(32).fill(9) }))
    const copy = await client.connect()
    copy.actor[0] = 8
    expect(client.session!.actor[0]).toBe(1)
    await expect(client.connect()).rejects.toThrow('identity changed')
    const oversized = new CompanionClient('http://127.0.0.1:9180', 'd'.repeat(64), async () => new Response('x'.repeat(262145)))
    await expect(oversized.connect()).rejects.toThrow('budget')
  })

  it('accepts an authenticated replica service declaration without implying quorum availability', async () => {
    const client = new CompanionClient('http://127.0.0.1:9180', 'a'.repeat(64), async input => response(String(input).endsWith('/session')
      ? { ...session, host_profile: 'helios-raft-host/1' } : 'Unavailable'))
    expect((await client.connect()).host_profile).toBe('helios-raft-host/1')
    await expect(client.snapshot()).rejects.toThrow('unknown')
    await expect(client.submit('Join', '0')).rejects.toThrow('unknown')
    expect(client.pending).not.toBeNull()
    const unsupported = new CompanionClient('http://127.0.0.1:9180', 'a'.repeat(64), async () => response({ ...session, host_profile: 'invented-consensus/1' }))
    await expect(unsupported.connect()).rejects.toThrow()
  })

})
