import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { CompanionClient } from './companion'
import { commandSchema, intentSchema } from './world'

const vectors = JSON.parse(readFileSync(resolve('../WRP/specs/helios/transfer-v1.json'), 'utf8'))
const actor = Array(32).fill(1)
const intent = { actor, operation: Array(16).fill(8), expected_revision: 7 }
const session = {
  profile: 'wrp-browser-companion/1', host_profile: 'helios-raft-host/2',
  world: Array(32).fill(5), actor, expires_in_seconds: 1800,
}
const response = (body: unknown) => new Response(JSON.stringify(body))
const base = 'http://127.0.0.1:8088'

describe('Helios v2 sample handoff', () => {
  it('agrees with the Rust vectors on amounts, distinct actors and closed command fields', () => {
    for (const { command, sender } of vectors.cases) {
      expect(intentSchema.parse({ ...intent, actor: Array(32).fill(sender), command }).command).toEqual(command)
    }
    for (const command of vectors.invalid_wire) expect(commandSchema.safeParse(command).success).toBe(false)
    for (const command of vectors.invalid_transfer) expect(intentSchema.safeParse({ ...intent, command }).success).toBe(false)
  })

  it('rejects unsupported hosts, profile substitution and mixed snapshots before mutating', async () => {
    let calls = 0
    const client = new CompanionClient(base, 'a'.repeat(64), async () => {
      if (++calls === 1) return response({ ...session, host_profile: 'helios-raft-host/1' })
      if (calls === 2) return response(session)
      return response({ Snapshot: {
        profile: 'helios-local/2', revision: '1', tick: '1', players: [], harvested: [], beacon: false,
      } })
    })
    await client.connect()
    await expect(client.submit(vectors.cases[0].command, '7')).rejects.toThrow('version 2')
    expect(client.pending).toBeNull()
    expect(calls).toBe(1)
    await expect(client.connect()).rejects.toThrow('identity changed')
    await expect(client.snapshot()).rejects.toThrow('simulation profile')
  })

  it('preserves exact recipient and debit across a lost response and a tab reload', async () => {
    let persisted = ''
    const sent: string[] = []
    const fetcher: typeof fetch = async (input, init) => {
      if (String(input).endsWith('/session')) return response(session)
      sent.push(String(init?.body))
      if (sent.length === 1) throw new Error('reply lost')
      return response({ Applied: { revision: '8', tick: '3', replayed: true } })
    }
    const client = new CompanionClient(base, 'a'.repeat(64), fetcher)
    await client.connect()
    client.setPendingStorage(record => { persisted = record ?? '' })
    await expect(client.submit(vectors.cases[0].command, '7')).rejects.toThrow('reply lost')
    const restored = new CompanionClient(base, 'b'.repeat(64), fetcher)
    await restored.connect()
    const row = JSON.parse(persisted)
    expect(() => restored.restorePending(JSON.stringify({ ...row, host_profile: 'helios-raft-host/1' }))).toThrow('profile')
    restored.restorePending(persisted)
    await restored.retryPending()
    expect(sent[1]).toBe(sent[0])
    expect(restored.pending).toBeNull()
    expect(JSON.parse(sent[0]).request.Submit.intent.command).toEqual(vectors.cases[0].command)
  })
})
