import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AccountAssetClient, connectAssets, StaleInventory } from './index'
import { browserInput, description, loadRecovery, original, profile, result, verifyConfirmation } from './wire'

const vectors = (name: string) => JSON.parse(readFileSync(
  resolve('../WRP/specs/assets/account/vectors', name + '.json'), 'utf8',
))
const suite = vectors('browser')
const replies = vectors('replies').vectors
const source = (name: string) => structuredClone(replies.find((row: { name: string }) => row.name === name))
const session = description.parse(suite.session)
const id = (n: number) => Array(32).fill(n)
const address = 'http://127.0.0.1:48765'
const token = 'b'.repeat(64)
const action = { Transfer: { item: '精炼铁', quantity: '9007199254740993', to: id(2) } }
const receipt = (body: { operation: number[] }, replayed: boolean) => ({
  Confirmed: { original: body, decision: { operation: body.operation, revision: '8', outcome: 'Transferred', replayed } },
})

function fixture() {
  const sent: string[] = []
  let answer: unknown = 'Unavailable'
  let current = structuredClone(session)
  const transport = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    if (String(url).endsWith('/session')) return Response.json(current)
    sent.push(String(init?.body))
    if (answer instanceof Response) return answer
    return Response.json(answer)
  })
  return {
    sent,
    setSession: (next: typeof current) => { current = next },
    set: (value: unknown) => { answer = value },
    connect: () => AccountAssetClient.connect(address, token, transport),
    transport,
  }
}

beforeEach(() => sessionStorage.clear())

describe('browser contract shared with Rust and Python', () => {
  it('limits the HTTP surface to in-scope inventory operations on a pinned reader', () => {
    expect(suite.profile).toBe('wrp-account-asset-browser-conformance/1')
    expect(suite.vectors).toHaveLength(16)
    for (const row of suite.vectors) {
      const view = structuredClone(suite.session)
      for (const field of Object.keys(view)) if (field in row) view[field] = row[field]
      if (row.rotate) view.grant.enrollment = Array(16).fill(99)
      const input = source(row.source).input
      if (row.action === 'Issue') input.command.Submit.action = { Issue: input.command.Submit.action.Transfer }
      const check = () => browserInput(description.parse(view), input)
      if (row.allow) expect(check, row.name).not.toThrow()
      else expect(check, row.name).toThrow()
    }
  })
  it('accepts only the native recovery format and exact receipt, including prior grants', () => {
    const recovery = vectors('recovery').vectors
    expect(recovery).toHaveLength(11)
    for (const row of recovery) {
      const check = () => loadRecovery(JSON.stringify(row.file), session)
      if (row.expect === 'recovery') expect(check, row.name).not.toThrow()
      else expect(check, row.name).toThrow()
    }
    for (const row of replies.filter((v: {reply: {Confirmed?: unknown}}) => v.reply.Confirmed)) {
      const request = row.input.command.Submit ?? row.input.command.Lookup
      if (!request || row.name === 'wrong-kind') continue
      const check = () => {
        const reply = result.parse(row.reply)
        if (typeof reply === 'string' || !('Confirmed' in reply)) throw new Error('Expected a receipt')
        return verifyConfirmation(reply.Confirmed, original.parse(request), 'Lookup' in row.input.command)
      }
      if (row.expect === 'reply') expect(check, row.name).not.toThrow()
      else expect(check, row.name).toThrow()
    }
  })
  it('requires explicit account mode in the trial and rejects mixed session fields', async () => {
    const f = fixture()
    expect(await connectAssets(address, token, f.transport)).toBeInstanceOf(AccountAssetClient)
    for (const patch of [{ host_profile: 'assets-raft-host/1' }, { actor: id(0) },
      { read: false }, { maximum_events: 4096 }, { controller: id(1) }]) {
      const fetcher = async () => Response.json({ ...session, ...patch })
      await expect(connectAssets(address, token, fetcher)).rejects.toThrow()
      await expect(AccountAssetClient.connect(address, token, fetcher)).rejects.toThrow()
    }
  })
})

describe('account inventory and cursor semantics', () => {
  it('checks all native page vectors and the exact limit and cursor', async () => {
    for (const row of replies) {
      const body = row.input.command.Inventory
      if (!body || !row.reply.Inventory) continue
      const f = fixture()
      const client = await f.connect()
      f.set(row.reply)
      const page = client.inventory(body.cursor, body.limit)
      if (row.expect === 'reply') await expect(page, row.name).resolves.toEqual(row.reply.Inventory)
      else await expect(page, row.name).rejects.toThrow()
      expect(JSON.parse(f.sent[0])).toEqual(row.input)
    }
  })
  it('preserves UTF-8 order and detects a conflict between holdings and single-item reads', async () => {
    const f = fixture()
    const client = await f.connect()
    const row = source('inventory-page').reply
    const [a, b] = row.Inventory.items
    a.item = '\ue000'
    b.item = '𐀀'
    row.Inventory.next.after = b.item
    f.set(row)
    const page = await client.inventory(null, 2)
    expect(page.items[1].item).toBe(b.item)
    const balance = source('balance-match').reply
    balance.Balance.item = b.item
    f.set(balance)
    await expect(client.balance(b.item)).rejects.toThrow(/同版本/)
    balance.Balance.revision = '6'
    await expect(client.balance(b.item)).rejects.toThrow(/版本/)
    balance.Balance.revision = '8'
    balance.Balance.may_issue = true
    await expect(client.balance(b.item)).rejects.toThrow(/发行权限/)
  })
  it('rejects foreign cursors before I/O and distinguishes stale pages from other errors', async () => {
    const f = fixture()
    const client = await f.connect()
    const next = source('inventory-page').reply.Inventory.next
    for (const field of ['account', 'world', 'policy']) {
      await expect(client.inventory({ ...next, [field]: id(99) })).rejects.toThrow()
    }
    for (const limit of [0, 17, 1.5]) await expect(client.inventory(null, limit)).rejects.toThrow()
    expect(f.sent).toHaveLength(0)
    f.set({ Rejected: { Stale: { expected: next.revision, actual: '8' } } })
    await expect(client.inventory(next)).rejects.toBeInstanceOf(StaleInventory)
    f.set({ Rejected: { Stale: { expected: '9', actual: '8' } } })
    await expect(client.inventory(next)).rejects.toThrow(/拒绝/)
  })
})

describe('lost replies and independent recovery', () => {
  it('journals before sending and never imports authority from another device', async () => {
    const f = fixture()
    const writer = await f.connect()
    await expect(writer.submit('7', action)).rejects.toThrow()
    const file = writer.recoveryFile()
    const request = JSON.parse(file).original
    expect(JSON.parse(f.sent[0])).toEqual({ profile, enrollment_policy: session.enrollment_policy, command: { Submit: request } })
    expect(JSON.stringify(sessionStorage)).not.toContain(token)
    f.setSession({ ...session, spend: false, grant: { ...session.grant, enrollment: Array(16).fill(99) } })
    const reader = await f.connect()
    expect(reader.pending).toBe(true)
    expect(reader.canRetry).toBe(false)
    await expect(reader.resolve(false)).rejects.toThrow()
    expect(f.sent).toHaveLength(1)
    f.set('Unconfirmed')
    await expect(reader.lookupFile(file)).resolves.toContain('尚未查到')
    f.set(receipt(request, false))
    await expect(reader.resolve(true)).rejects.toThrow()
    f.set(receipt(request, true))
    await expect(reader.lookupFile(file)).resolves.toContain('只读复核通过')
    expect(reader.pending).toBe(true)
    await expect(reader.resolve(true)).resolves.toContain('只读复核通过')
    expect(reader.pending).toBe(false)
    for (const bytes of f.sent.slice(1)) expect(JSON.parse(bytes).command).toEqual({ Lookup: request })
    await expect(reader.submit('8', action)).rejects.toThrow(/未获/)
    await expect(writer.resolve(false)).rejects.toThrow()
    expect(sessionStorage.length).toBe(0)
  })
  it('retries the identical request only by explicit action and retains ambiguous replies', async () => {
    const f = fixture()
    const writer = await f.connect()
    await expect(writer.submit('7', action)).rejects.toThrow()
    const restored = await f.connect()
    const request = JSON.parse(writer.recoveryFile()).original
    for (const reply of ['Invalid', 'Unconfirmed', { Rejected: 'KeyConflict' },
      { Rejected: { Stale: { expected: '6', actual: '8' } } },
      receipt({ ...request, expected_revision: '6' }, true)]) {
      f.set(reply)
      await expect(restored.resolve(false)).rejects.toThrow()
      expect(restored.pending).toBe(true)
    }
    f.set(receipt(request, true))
    await expect(restored.resolve(false)).resolves.toContain('已确认')
    expect(new Set(f.sent).size).toBe(1)
    expect(sessionStorage.length).toBe(0)
  })
  it('rejects a foreign, oversized or ambiguous recovery file before any query', async () => {
    const f = fixture()
    const reader = await f.connect()
    const file = JSON.stringify(vectors('recovery').vectors[0].file)
    for (const raw of [file + ' '.repeat(8193), file.replace('"profile"', '"profile":"other","profile"'),
      file.replace(/"epoch":\d+/, '"epoch":-0'), file.replace(/"epoch":\d+/, '"epoch":2.0'),
      JSON.stringify({ ...JSON.parse(file), enrollment_policy: id(4) })]) {
      await expect(reader.lookupFile(raw)).rejects.toThrow()
    }
    expect(f.sent).toHaveLength(0)
    expect(reader.pending).toBe(false)
  })
  it('fences a 403 session without discarding its pending original', async () => {
    const f = fixture()
    const client = await f.connect()
    f.set(new Response(null, { status: 403 }))
    await expect(client.submit('7', action)).rejects.toThrow(/会话已过期/)
    expect(client.canRetry).toBe(false)
    expect(JSON.parse(client.recoveryFile()).original.action).toEqual(action)
    await expect(client.balance('精炼铁')).rejects.toThrow(/会话已过期/)
    await expect(client.resolve(false)).rejects.toThrow()
    expect(f.sent).toHaveLength(1)
  })
  it('does not issue a write if the tab cannot store its original', async () => {
    const f = fixture()
    const client = await f.connect()
    const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw Error('full') })
    try {
      await expect(client.submit('7', action)).rejects.toThrow('full')
      expect(f.sent).toHaveLength(0)
      expect(client.pending).toBe(false)
    } finally { full.mockRestore() }
  })
  it('keeps the original if the server sends duplicate keys or a response beyond the wire budget', async () => {
    const f = fixture()
    const client = await f.connect()
    f.set(new Response('{"Rejected":"Forbidden","Rejected":"Forbidden"}'))
    await expect(client.submit('7', action)).rejects.toThrow()
    f.set(new Response(JSON.stringify({ Rejected: 'Forbidden' }) + ' '.repeat(16384)))
    await expect(client.resolve(false)).rejects.toThrow()
    expect(client.pending).toBe(true)
  })
})
