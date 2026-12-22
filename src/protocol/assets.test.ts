import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  AssetClient,
  assetAction,
  assetDecimal,
  assetFramePayload,
  assetRecoveryFile,
  assetReply,
} from './assets'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
const id = (n: number) => Array(32).fill(n)
const description = {
  host_profile: 'assets-raft-host/1',
  actor: id(1),
  world: id(5),
  enrollment_policy: id(7),
  read_policy: 'quorum-read-index',
  maximum_encoded_state_bytes: 393216,
  maximum_accepted_operations: 4096,
}
const json = (value: unknown) =>
  new Response(JSON.stringify(value), { status: 200, headers: { 'Content-Type': 'application/json' } })
const balance = (revision = '1', available = '9007199254740993') => ({
  Balance: { item: 'alloy', actor: id(1), revision, available, reserved: '0', may_issue: true },
})
function fixture() {
  let reply: unknown = 'Unavailable'
  const sent: string[] = []
  const transport = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    if (String(url).endsWith('/session')) return json(description)
    sent.push(String(init?.body))
    return json(reply)
  }) as unknown as typeof fetch
  return {
    transport,
    sent,
    setReply: (value: unknown) => {
      reply = value
    },
  }
}
beforeEach(() => {
  sessionStorage.clear()
})
describe('asset authenticated client', () => {
  it('keeps complete decimal precision and rejects governance and actor injection', () => {
    expect(assetDecimal.parse('18446744073709551615')).toBe('18446744073709551615')
    for (const value of ['00', '1.0', '-1', '18446744073709551616'])
      expect(assetDecimal.safeParse(value).success).toBe(false)
    expect(assetAction.safeParse({ Initialize: { issuers: [id(1)] } }).success).toBe(false)
    expect(
      assetAction.safeParse({ Transfer: { item: 'alloy', to: id(2), from: id(1), quantity: '1' } }).success,
    ).toBe(false)
    expect(
      assetReply.parse({ Rejected: { Stale: { expected: '18446744073709551615', actual: '1' } } }),
    ).toBeTruthy()
  })
  it('retains original bytes and restores the original operation after acknowledgement loss', async () => {
    const f = fixture()
    const client = await AssetClient.connect('http://127.0.0.1:9000', 'a'.repeat(64), f.transport)
    await expect(
      client.submit('0', { Issue: { item: 'alloy', to: id(2), quantity: '9007199254740993' } }),
    ).rejects.toThrow()
    const original = f.sent[0]
    expect(client.pending).toBe(true)
    const restored = await AssetClient.connect('http://127.0.0.1:9000', 'a'.repeat(64), f.transport)
    f.setReply({ Found: null })
    await expect(restored.resolve(true)).resolves.toContain('仍保留')
    expect(restored.pending).toBe(true)
    f.setReply({
      Applied: {
        operation: JSON.parse(original).operation,
        revision: '1',
        outcome: 'Issued',
        replayed: true,
      },
    })
    await restored.resolve(false)
    expect(f.sent[2]).toBe(original)
    expect(restored.pending).toBe(false)
    expect(sessionStorage.length).toBe(0)
  })
  it('exports only the original intent and verifies it without downgrading to a key-only lookup', async () => {
    const f = fixture()
    const token = 'c'.repeat(64)
    const client = await AssetClient.connect('http://127.0.0.1:9000', token, f.transport)
    await expect(
      client.submit('2', { Transfer: { item: 'alloy', to: id(2), quantity: '5' } }),
    ).rejects.toThrow()
    const original = JSON.parse(f.sent[0])
    const file = client.recoveryFile()
    expect(file).not.toContain(token)
    expect(file).not.toContain('127.0.0.1')
    const parsed = assetRecoveryFile.parse(JSON.parse(file))
    expect(parsed.request).toEqual(original.request)
    expect(parsed.actor).toEqual(description.actor)
    expect(assetRecoveryFile.safeParse({ ...parsed, address: 'localhost' }).success).toBe(false)
    expect(
      assetRecoveryFile.safeParse({ ...parsed, request: { LookupIntent: original.request.Submit } }).success,
    ).toBe(false)
    const found = { operation: original.operation, revision: '3', outcome: 'Transferred', replayed: true }
    for (const reply of [
      'Invalid',
      { Rejected: 'KeyConflict' },
      { Found: { ...found, replayed: false } },
      { Found: { ...found, revision: '4' } },
    ]) {
      f.setReply(reply)
      await expect(client.resolve(true)).rejects.toThrow()
      expect(JSON.parse(f.sent.at(-1)!).request).toEqual({ LookupIntent: original.request.Submit })
      expect(client.recoveryFile()).toBe(file)
    }
    f.setReply({ Found: found })
    await expect(client.resolve(true)).resolves.toContain('已确认')
    expect(client.pending).toBe(false)
    expect(() => client.recoveryFile()).toThrow()
  })
  it('does not replace the operation of an overlapping same-tab client', async () => {
    const f = fixture()
    const connect = () => AssetClient.connect('http://127.0.0.1:9000', 'a'.repeat(64), f.transport)
    const first = await connect(),
      second = await connect()
    await expect(first.submit('0', { Reserve: { item: 'alloy', quantity: '1' } })).rejects.toThrow()
    const file = first.recoveryFile()
    await expect(second.submit('0', { Reserve: { item: 'alloy', quantity: '2' } })).rejects.toThrow(
      '本页已有',
    )
    expect(f.sent).toHaveLength(1)
    expect(first.recoveryFile()).toBe(file)
    const key = sessionStorage.key(0)!
    sessionStorage.setItem(key, '{}')
    await expect(first.resolve(false)).rejects.toThrow('已发生变化')
    expect(f.sent).toHaveLength(1)
    expect(sessionStorage.getItem(key)).toBe('{}')
  })
  it('retains pending on mismatched confirmations and unexpected response types', async () => {
    const f = fixture()
    const client = await AssetClient.connect('http://127.0.0.1:9000', 'a'.repeat(64), f.transport)
    await expect(client.submit('0', { Reserve: { item: 'alloy', quantity: '1' } })).rejects.toThrow()
    const operation = JSON.parse(f.sent[0]).operation
    for (const reply of [
      { Applied: { operation, revision: '2', outcome: 'Reserved', replayed: false } },
      { Applied: { operation: Array(16).fill(0), revision: '1', outcome: 'Reserved', replayed: false } },
      { Applied: { operation, revision: '1', outcome: 'Issued', replayed: false } },
      { Description: description },
      { Rejected: { Stale: { expected: '0', actual: '0' } } },
      { Rejected: { Stale: { expected: '1', actual: '2' } } },
      'Invalid',
    ]) {
      f.setReply(reply)
      await expect(client.resolve(false)).rejects.toThrow()
      expect(client.pending).toBe(true)
    }
    f.setReply({ Rejected: 'InsufficientAvailable' })
    await client.resolve(false)
    expect(client.pending).toBe(false)
  })
  it('binds restored records to the same authority configuration', async () => {
    const f = fixture()
    const client = await AssetClient.connect('http://127.0.0.1:9000', 'a'.repeat(64), f.transport)
    await expect(client.submit('0', { Reserve: { item: 'alloy', quantity: '1' } })).rejects.toThrow()
    const key = sessionStorage.key(0)!
    const record = JSON.parse(sessionStorage.getItem(key)!)
    record.enrollment_policy = id(8)
    sessionStorage.setItem(key, JSON.stringify(record))
    await expect(AssetClient.connect('http://127.0.0.1:9000', 'a'.repeat(64), f.transport)).rejects.toThrow(
      '授权会话',
    )
  })
  it('rejects balance identity mismatch, same-revision conflicts and rollback', async () => {
    const f = fixture()
    const client = await AssetClient.connect('http://127.0.0.1:9000', 'a'.repeat(64), f.transport)
    f.setReply(balance())
    expect((await client.balance('alloy')).available).toBe('9007199254740993')
    for (const reply of [
      balance('1', '3'),
      { Balance: { ...balance('2', '18446744073709551615').Balance, reserved: '1' } },
      balance('0'),
      { Balance: { ...balance().Balance, actor: id(2) } },
      { Balance: { ...balance().Balance, item: 'water' } },
    ]) {
      f.setReply(reply)
      await expect(client.balance('alloy')).rejects.toThrow()
    }
    f.setReply(balance('2', '3'))
    await expect(client.balance('alloy')).resolves.toHaveProperty('available', '3')
  })
})

type RecoveryVector = { name: string; file: unknown }
const recoveryVectors = JSON.parse(
  readFileSync(resolve(process.cwd(), '../WRP/specs/assets/recovery-vectors.json'), 'utf8'),
) as { valid: RecoveryVector[]; reject: RecoveryVector[] }
describe('portable asset recovery files', () => {
  for (const { name, file } of recoveryVectors.valid) {
    it(`accepts ${name} without changing the intent`, () => {
      expect(assetRecoveryFile.parse(file)).toEqual(file)
    })
  }
  for (const { name, file } of recoveryVectors.reject) {
    it(`rejects ${name}`, () => {
      expect(assetRecoveryFile.safeParse(file).success).toBe(false)
    })
  }
  it('rejects unpaired UTF-16 surrogates without rejecting valid supplementary characters', () => {
    const reserve = (item: string) => assetAction.safeParse({ Reserve: { item, quantity: '1' } })
    expect(reserve('\ud800').success).toBe(false)
    expect(reserve('🪨').success).toBe(true)
  })
})

type PublicAssetVectors = {
  valid: Array<{
    name: string
    actor: number[]
    frame_operation: number[]
    request: unknown
    reply: unknown
    semantic?: string
    lookup_owner?: number[]
  }>
  reject: Array<{
    name: string
    frame_operation?: number[]
    request: unknown
    reason: string
    expected_reply?: unknown
  }>
}
const publicVectors = JSON.parse(
  readFileSync(resolve(process.cwd(), '../WRP/specs/assets/public-vectors.json'), 'utf8'),
) as PublicAssetVectors
describe('shared public asset API conformance vectors', () => {
  for (const vector of publicVectors.valid) {
    it(`accepts request and reply vector ${vector.name}`, () => {
      const payload = { operation: vector.frame_operation, request: vector.request }
      expect(assetFramePayload.parse(payload), vector.name).toEqual(payload)
      expect(assetReply.parse(vector.reply), vector.name).toEqual(vector.reply)
      if (vector.semantic === 'lookup-owner-mismatch') {
        expect(vector.lookup_owner).toBeDefined()
        expect(vector.actor).not.toEqual(vector.lookup_owner)
        expect(vector.reply).toEqual({ Found: null })
      }
    })
  }
  for (const vector of publicVectors.reject) {
    it(`rejects request vector ${vector.name}`, () => {
      const frameOperation =
        vector.frame_operation ??
        (vector.request as { Submit?: { operation?: number[] } }).Submit?.operation ??
        id(0).slice(0, 16)
      expect(
        assetFramePayload.safeParse({ operation: frameOperation, request: vector.request }).success,
        `${vector.name} (${vector.reason})`,
      ).toBe(false)
      if (vector.expected_reply !== undefined)
        expect(assetReply.parse(vector.expected_reply), vector.name).toEqual(vector.expected_reply)
    })
  }
})
