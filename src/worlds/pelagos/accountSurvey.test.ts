import { describe, expect, it } from 'vitest'
import { AccountSurvey, type AccountView } from './accountSurvey'
import type { SurveyIntent } from './pelagos'

const base = 'http://127.0.0.1:19381'
const address = (n: number) => Array(32).fill(n)
const token = 'd'.repeat(64)
const initial = (): AccountView => ({
  profile: 'account-pelagos-raft-host/1', world: address(7), account: address(1), device: address(2),
  epoch: 3, enrollment: Array(16).fill(4), seed: 0xffffffff, history: [],
})
const event = (): SurveyIntent => ({
  seed: initial().seed, site: 1, action: 'Sample', expected_revision: 0,
  operation: Array(16).fill(9), actor: address(8),
})
const json = (record: unknown) => new Response(JSON.stringify(record))

function fixture() {
  const data = new Map<string, string>()
  const store = {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => { data.set(k, v) },
    removeItem: (k: string) => { data.delete(k) },
  }
  const submitted: string[] = []
  const view = initial()
  const hooks = {
    read: () => json({ Snapshot: view }),
    send: (_text: string): Response => { throw new Error('confirmation lost') },
  }
  const fetcher: typeof fetch = async (url, init) => {
    expect(init?.redirect).toBe('error')
    expect(init?.credentials).toBe('omit')
    if (String(url).endsWith('/session')) return hooks.read()
    const bytes = String(init?.body)
    submitted.push(bytes)
    return hooks.send(bytes)
  }
  const client = () => new AccountSurvey(base, token, store, fetcher)
  return { view, hooks, client, submitted, store, data }
}

describe('account-authorized joint Pelagos survey', () => {
  it('persists before sending and only retries the exact operation after a new grant check', async () => {
    const { client, hooks, data, view, submitted } = fixture()
    const a = client()
    await a.refresh()
    await expect(a.submit(0, 'Sample', 0)).rejects.toThrow()
    expect([...data.values()]).toEqual(submitted)
    expect(submitted[0]).not.toContain(token)
    expect(submitted[0]).not.toContain('actor')
    expect(a.synchronized).toBe(false)
    await expect(a.submit(1, 'Sample', 0)).rejects.toThrow()
    const b = client()
    expect(await b.refresh()).toBe('unknown')
    expect(b.pending).toEqual(a.pending)
    hooks.send = raw => {
      const change = JSON.parse(raw).Submit
      view.history = [{ ...event(), site: 0, actor: view.account, operation: change.operation }]
      return json({ Decision: { Applied: { revision: 1, replayed: false } } })
    }
    expect(await b.retry()).toBe('confirmed')
    expect(submitted).toEqual([submitted[0], submitted[0]])
    expect(data.size).toBe(0)
    expect(b.pending).toBeNull()
  })

  it('recognizes a lost response from the append-only history without a second debit', async () => {
    const { client, view, submitted } = fixture()
    const a = client()
    await a.refresh()
    await expect(a.submit(1, 'Sample', 0)).rejects.toThrow()
    view.history = [{ ...event(), actor: view.account, operation: a.pending!.operation }]
    expect(await a.retry()).toBe('confirmed')
    expect(submitted).toHaveLength(1)
    view.history = []
    await expect(a.refresh()).rejects.toThrow()
    expect(a.view?.history).toHaveLength(1)
  })

  it('does not attribute another account’s winning write to the pending request', async () => {
    const { client, view, data, submitted } = fixture()
    const a = client()
    await a.refresh()
    await expect(a.submit(1, 'Sample', 0)).rejects.toThrow()
    view.history = [event()]
    expect(await client().refresh()).toBe('displaced')
    expect(data.size).toBe(0)
    expect(submitted).toHaveLength(1)
  })

  it('fences changed world, account, device, epoch, enrollment and seed before a retry', async () => {
    for (const change of [
      { world: address(20) }, { account: address(21) }, { device: address(22) },
      { epoch: 4 }, { enrollment: Array(16).fill(8) }, { seed: 42 },
    ]) {
      const { client, view, data, submitted } = fixture()
      const a = client()
      await a.refresh()
      await expect(a.submit(1, 'Sample', 0)).rejects.toThrow()
      Object.assign(view, change)
      await expect(a.retry()).rejects.toThrow()
      expect(data.size).toBe(1)
      expect(await client().refresh()).toBe('current')
      expect(submitted).toHaveLength(1)
    }
  })

  it('rejects unexpected, non-integer, duplicate and divergent state', async () => {
    const { client, hooks, view } = fixture()
    const a = client()
    view.history = [event()]
    await a.refresh()
    const raw = JSON.stringify({ Snapshot: view })
    for (const bytes of [
      raw.replace('"epoch":3', '"epoch":3,"epoch":3'),
      raw.replace('"epoch":3', '"epoch":3.0'),
      raw.replace('"epoch":3', '"epoch":9007199254740992'),
      raw.replace('"site":1', '"site":0'),
      raw.replace('"site":1', '"site":1,"text":"extra"'),
      raw.replace('"Sample"', '"Restore"'),
      JSON.stringify({ Decision: 'Denied' }),
    ]) {
      hooks.read = () => new Response(bytes)
      await expect(a.refresh()).rejects.toThrow()
      expect(a.synchronized).toBe(false)
      expect(a.view).toEqual(view)
    }
  })

  it('watches storage failure and stale UI versions before sending any write', async () => {
    const { client, store, submitted } = fixture()
    const a = client()
    await a.refresh()
    await expect(a.submit(0, 'Sample', 1)).rejects.toThrow()
    await a.refresh()
    store.setItem = () => { throw new Error('storage unavailable') }
    await expect(a.submit(0, 'Sample', 0)).rejects.toThrow()
    expect(a.pending).toBeNull()
    expect(submitted).toHaveLength(0)
  })

  it('keeps the original bytes on malformed replies and refuses edited records on restore', async () => {
    const { client, data, hooks, submitted } = fixture()
    const a = client()
    await a.refresh()
    hooks.send = () => json({ Decision: { Applied: { revision: 2, replayed: false } } })
    await expect(a.submit(0, 'Sample', 0)).rejects.toThrow()
    expect(a.pending).not.toBeNull()
    const [key, bytes] = [...data.entries()][0]
    for (const altered of [
      bytes.replace('"epoch":3', '"epoch":4'), bytes.replace('"epoch":3', '"epoch":3,"epoch":3'),
      bytes.replace('"Sample"', '"Restore"'), bytes.replace('"expected_revision":0', '"expected_revision":2'),
      'x'.repeat(4097),
    ]) {
      data.set(key, altered)
      await expect(client().refresh()).rejects.toThrow()
    }
    expect(submitted).toHaveLength(1)
  })
})
