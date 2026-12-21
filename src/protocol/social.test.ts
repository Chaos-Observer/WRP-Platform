import { describe, expect, it } from 'vitest'
import { SocialCompanionClient, SYNTHETIC_ENVELOPE, socialCommandSchema, socialCursorSchema, socialDescriptionSchema, socialPageSchema } from './social'
const actor = Array(32).fill(1)
const room = Array(16).fill(2)
const description = { domain: Array(32).fill(5), actor, host_profile: 'social-single-host/1', end_to_end_encryption: false, replicated: false, delivery_receipts: false }
const response = (value: unknown) => new Response(JSON.stringify(value), { status: 200 })
describe('private social projection schemas', () => {
  it('binds service description to honest capabilities and exact actor shape', () => {
    expect(socialDescriptionSchema.safeParse(description).success).toBe(true)
    expect(socialDescriptionSchema.safeParse({ ...description, end_to_end_encryption: true }).success).toBe(false)
    expect(socialDescriptionSchema.safeParse({ ...description, actor: Array(31).fill(1) }).success).toBe(false)
  })
  it('preserves complete cursor positions while rejecting noncanonical or overflowing values', () => {
    const cursor = { actor, scope: { Room: room }, generation: '18446744073709551615', position: '0' }
    expect(socialCursorSchema.safeParse(cursor).success).toBe(true)
    for (const position of ['01', '+1', '18446744073709551616']) expect(socialCursorSchema.safeParse({ ...cursor, position }).success).toBe(false)
  })
  it('rejects extra page fields, oversized pages and malformed opaque envelopes', () => {
    const page = { cursor: { actor, scope: 'Direct', generation: '0', position: '1' }, messages: [{ position: '1', sender: actor, audience: { Direct: actor }, envelope_base64: SYNTHETIC_ENVELOPE }] }
    expect(socialPageSchema.safeParse(page).success).toBe(true)
    expect(socialPageSchema.safeParse({ ...page, private_count: 3 }).success).toBe(false)
    expect(socialPageSchema.safeParse({ ...page, messages: Array(3).fill(page.messages[0]) }).success).toBe(false)
    expect(socialPageSchema.safeParse({ ...page, messages: [{ ...page.messages[0], envelope_base64: '***' }] }).success).toBe(false)
    expect(socialPageSchema.safeParse({ ...page, messages: [{ ...page.messages[0], envelope_base64: 'AQID' }] }).success).toBe(false)
  })
  it('accepts only the synthetic marker with optional zero padding for direct and room commands', () => {
    const marker = atob(SYNTHETIC_ENVELOPE)
    for (const value of [SYNTHETIC_ENVELOPE, btoa(marker + '\0'.repeat(65536 - marker.length))]) for (const command of [
      { Direct: { to: actor, envelope_base64: value } },
      { Post: { room, envelope_base64: value } },
    ]) expect(socialCommandSchema.safeParse(command).success).toBe(true)
    for (const value of ['AQID', 'AQI=', '', btoa(marker + '\0\u0001'), btoa(marker + '\0'.repeat(65537 - marker.length))]) for (const command of [
      { Direct: { to: actor, envelope_base64: value } },
      { Post: { room, envelope_base64: value } },
    ]) expect(socialCommandSchema.safeParse(command).success).toBe(false)
  })
  it('keeps unavailable and malformed responses from becoming accepted decisions', async () => {
    const replies: unknown[] = [{ profile: 'wrp-social-companion/1', description, expires_in_seconds: 1800 }, 'Unavailable', { Accepted: { replayed: false } }]
    const client = new SocialCompanionClient('http://127.0.0.1:9180', 'a'.repeat(64), async () => response(replies.shift()))
    await client.connect()
    await expect(client.relationship(actor)).rejects.toThrow('outcome is unknown')
    await expect(client.relationship(actor)).rejects.toThrow('Unexpected relationship response')
  })
})

const capability = 'a'.repeat(64)
const session = { profile: 'wrp-social-companion/1', description, expires_in_seconds: 1800 }
const clientWith = (replies: unknown[]) => new SocialCompanionClient('http://127.0.0.1:9180', capability, async () => response(replies.shift()))
describe('social operations and mailbox bindings', () => {
  it('preserves exact original bytes and key through lost acknowledgements and missing lookup', async () => {
    const sent: string[] = []
    let attempt = 0
    const client = new SocialCompanionClient('http://127.0.0.1:9180', capability, async (url, init) => {
      if (String(url).endsWith('/session')) return response(session)
      sent.push(String(init?.body))
      if (attempt++ === 0) throw new Error('ack lost')
      if (attempt === 2) return response({ Found: false })
      return response({ Accepted: { replayed: true } })
    })
    let record: string | null = null
    client.setPendingStorage(value => { record = value })
    await client.connect()
    await expect(client.submit({ Follow: Array(32).fill(2) })).rejects.toThrow('ack lost')
    expect(record).not.toContain(capability)
    await expect(client.submit({ Block: actor })).rejects.toThrow('resolve the original')
    expect(await client.lookupPending()).toEqual({ Found: false })
    expect(client.pending).not.toBeNull()
    const restored = clientWith([session, { Accepted: { replayed: true } }])
    await restored.connect()
    restored.restorePending(record!)
    expect(restored.pending?.bytes).toEqual(sent[0])
    await client.retryPending()
    expect(sent[2]).toEqual(sent[0])
    expect(client.pending).toBeNull()
    expect(record).toBeNull()
  })
  it('retains original operation for unavailable, internal and wrong response types', async () => {
    for (const result of ['Unavailable', { Rejected: 'Internal' }, { Found: true }, { Accepted: { replayed: false, extra: 1 } }]) {
      const client = clientWith([session, result])
      await client.connect()
      await expect(client.submit({ Follow: Array(32).fill(2) })).rejects.toThrow()
      expect(client.pending).not.toBeNull()
    }
    const rejected = clientWith([session, { Rejected: 'Forbidden' }])
    await rejected.connect()
    expect(await rejected.submit({ Follow: Array(32).fill(2) })).toEqual({ Rejected: 'Forbidden' })
    expect(rejected.pending).toBeNull()
  })
  it('requires pending persistence before sending and rejects foreign restoration', async () => {
    const client = clientWith([session])
    await client.connect()
    client.setPendingStorage(() => { throw new Error('storage full') })
    await expect(client.submit({ Follow: Array(32).fill(2) })).rejects.toThrow('storage full')
    expect(client.pending).toBeNull()
    expect(() => client.restorePending(JSON.stringify({ profile: 'wrp-social-pending/1', domain: actor, actor, bytes: '{}' }))).toThrow('another domain')
  })
  it('rejects mailbox cursor identity, scope, generation, regression and unrelated audiences', async () => {
    const cursor = { actor, scope: 'Direct' as const, generation: '0', position: '2' }
    const valid = { cursor: { ...cursor, position: '3' }, messages: [{ position: '3', sender: Array(32).fill(2), audience: { Direct: actor }, envelope_base64: SYNTHETIC_ENVELOPE }] }
    for (const page of [
      { ...valid, cursor: { ...valid.cursor, actor: Array(32).fill(2) } },
      { ...valid, cursor: { ...valid.cursor, scope: { Room: room } } },
      { ...valid, cursor: { ...valid.cursor, generation: '1' } },
      { ...valid, cursor: { ...valid.cursor, position: '1' } },
      { ...valid, messages: [{ ...valid.messages[0], position: '2' }] },
      { ...valid, messages: [{ ...valid.messages[0], audience: { Direct: Array(32).fill(3) } }] },
    ]) {
      const client = clientWith([session, { Page: page }]); await client.connect()
      await expect(client.readMailbox('Direct', cursor)).rejects.toThrow()
    }
    const client = clientWith([session, { Page: valid }]); await client.connect()
    expect(await client.readMailbox('Direct', cursor)).toEqual(valid)
    await expect(client.readMailbox('Direct', { ...cursor, actor: Array(32).fill(2) })).rejects.toThrow('binding mismatch')
  })
  it('refuses oversized streams and noncanonical encoded envelopes', async () => {
    const client = new SocialCompanionClient('http://127.0.0.1:9180', capability, async () => new Response(' '.repeat(262145)))
    await expect(client.connect()).rejects.toThrow('exceeds budget')
    const invalid = { cursor: { actor, scope: 'Direct', generation: '0', position: '1' }, messages: [{ position: '1', sender: actor, audience: { Direct: actor }, envelope_base64: 'AR==' }] }
    expect(socialPageSchema.safeParse(invalid).success).toBe(false)
  })
})

describe('replica enrollment', () => {
  const group = { ...description, host_profile: 'social-raft-host/1', replicated: true, enrollment_policy: Array(32).fill(9),
    read_policy: 'quorum-read-index', maximum_encoded_state_bytes: 520192 }
  const replicaSession = { ...session, description: group }
  it('rejects mixed capabilities and invalid replication metadata', () => {
    expect(socialDescriptionSchema.safeParse(group).success).toBe(true)
    for (const delta of [{ replicated: false }, { read_policy: 'local' }, { enrollment_policy: [] }, { end_to_end_encryption: true }, { maximum_encoded_state_bytes: 0 }]) {
      expect(socialDescriptionSchema.safeParse({ ...group, ...delta }).success).toBe(false)
    }
  })
  it('binds pending bytes and original-key recovery to the same policy and host profile', async () => {
    const sender = clientWith([replicaSession, 'Unavailable'])
    let record = ''
    sender.setPendingStorage(value => { record = value ?? '' })
    await sender.connect()
    await expect(sender.submit({ Follow: Array(32).fill(2) })).rejects.toThrow('unknown')
    expect(sender.pending?.input.request.Submit.profile).toBe('social-raft-host/1')
    for (const foreign of [session, { ...session, description: { ...group, enrollment_policy: Array(32).fill(8) } }]) {
      const client = clientWith([foreign])
      await client.connect()
      expect(() => client.restorePending(record)).toThrow('different enrollment')
    }
    const resumed = clientWith([replicaSession, { Found: true }])
    await resumed.connect()
    resumed.restorePending(record)
    expect(resumed.pending?.bytes).toBe(sender.pending?.bytes)
    await resumed.lookupPending()
    expect(resumed.pending).toBeNull()
  })
})
