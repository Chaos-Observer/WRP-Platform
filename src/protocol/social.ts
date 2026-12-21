import { z } from 'zod'
import { LoopbackTransport } from './loopback'

const byte = z.number().int().min(0).max(255)
export const socialIdentitySchema = z.array(byte).length(32)
export const socialRoomSchema = z.array(byte).length(16)
// The alpha profiles accept this test prefix with optional zero padding. An MLS envelope requires
// a separately versioned profile with reviewed cryptographic implementations.
export const SYNTHETIC_ENVELOPE = btoa('WRP synthetic mailbox test / 1')
const cursorNumber = z.string().regex(/^(0|[1-9][0-9]{0,19})$/).refine(value => BigInt(value) <= 18446744073709551615n)
const singleDescription = z.strictObject({ domain: socialIdentitySchema, actor: socialIdentitySchema,
  host_profile: z.literal('social-single-host/1'), end_to_end_encryption: z.literal(false), replicated: z.literal(false), delivery_receipts: z.literal(false) })
const replicaDescription = z.strictObject({ domain: socialIdentitySchema, actor: socialIdentitySchema,
  host_profile: z.literal('social-raft-host/1'), end_to_end_encryption: z.literal(false), replicated: z.literal(true),
  delivery_receipts: z.literal(false), enrollment_policy: socialIdentitySchema, read_policy: z.literal('quorum-read-index'),
  maximum_encoded_state_bytes: z.literal(520192) })
export const socialDescriptionSchema = z.discriminatedUnion('host_profile', [singleDescription, replicaDescription])
export const relationshipSchema = z.strictObject({ target: socialIdentitySchema, following: z.boolean(), blocked: z.boolean() })
export const socialRoleSchema = z.enum(['Owner', 'Member', 'Invited'])
export const socialCursorSchema = z.strictObject({ actor: socialIdentitySchema, scope: z.union([z.literal('Direct'), z.strictObject({ Room: socialRoomSchema })]), generation: cursorNumber, position: cursorNumber })
const envelopeSchema = z.string().min(4).max(87384).refine(value => {
  try {
    const bytes = atob(value)
    const marker = atob(SYNTHETIC_ENVELOPE)
    return bytes.length <= 65536 && btoa(bytes) === value && bytes.startsWith(marker) &&
      [...bytes.slice(marker.length)].every(byte => byte === '\0')
  } catch { return false }
})
export const socialMessageSchema = z.strictObject({ position: cursorNumber, sender: socialIdentitySchema,
  audience: z.union([z.strictObject({ Direct: socialIdentitySchema }), z.strictObject({ Room: socialRoomSchema })]), envelope_base64: envelopeSchema })
export const socialPageSchema = z.strictObject({ cursor: socialCursorSchema, messages: z.array(socialMessageSchema).max(2) })
export const socialReplySchema = z.union([
  z.strictObject({ Description: singleDescription }), z.strictObject({ ReplicaDescription: replicaDescription }), z.strictObject({ Relationship: relationshipSchema }),
  z.strictObject({ RoomRole: z.strictObject({ room: socialRoomSchema, role: socialRoleSchema }) }),
  z.strictObject({ Accepted: z.strictObject({ replayed: z.boolean() }) }), z.strictObject({ Found: z.boolean() }),
  z.strictObject({ Page: socialPageSchema }), z.strictObject({ Rejected: z.enum(['WrongDomain', 'WrongKind', 'InvalidProfile', 'InvalidRequest', 'Conflict', 'StaleRevision', 'Capacity', 'Forbidden', 'MissingRoom', 'DuplicateRoom', 'InvalidAction', 'InvalidCursor', 'Internal']) }), z.literal('Unavailable'),
])
export const socialCommandSchema = z.union([
  z.strictObject({ Follow: socialIdentitySchema }), z.strictObject({ Unfollow: socialIdentitySchema }),
  z.strictObject({ Block: socialIdentitySchema }), z.strictObject({ Unblock: socialIdentitySchema }),
  z.strictObject({ CreateRoom: socialRoomSchema }), z.strictObject({ AcceptInvite: socialRoomSchema }), z.strictObject({ LeaveRoom: socialRoomSchema }),
  z.strictObject({ Invite: z.strictObject({ room: socialRoomSchema, member: socialIdentitySchema }) }),
  z.strictObject({ RemoveMember: z.strictObject({ room: socialRoomSchema, member: socialIdentitySchema }) }),
  z.strictObject({ Direct: z.strictObject({ to: socialIdentitySchema, envelope_base64: envelopeSchema }) }),
  z.strictObject({ Post: z.strictObject({ room: socialRoomSchema, envelope_base64: envelopeSchema }) }),
])
const operationSchema = z.array(byte).length(16)
const profileSchema = z.enum(['social-single-host/1', 'social-raft-host/1'])
const scopeSchema = z.union([z.literal('Direct'), z.strictObject({ Room: socialRoomSchema })])
const submitSchema = z.strictObject({ Submit: z.strictObject({ profile: profileSchema, operation: operationSchema, command: socialCommandSchema }) })
export const socialRequestSchema = z.union([
  z.strictObject({ Describe: z.strictObject({ profile: profileSchema }) }),
  z.strictObject({ Relationship: z.strictObject({ profile: profileSchema, target: socialIdentitySchema }) }),
  z.strictObject({ RoomRole: z.strictObject({ profile: profileSchema, room: socialRoomSchema }) }), submitSchema,
  z.strictObject({ Lookup: z.strictObject({ profile: profileSchema, operation: operationSchema }) }),
  z.strictObject({ ReadMailbox: z.strictObject({ profile: profileSchema, scope: scopeSchema, cursor: socialCursorSchema.nullable() }) }),
])
const inputSchema = z.strictObject({ operation: operationSchema, request: submitSchema })
const pendingSchema = z.strictObject({ profile: z.literal('wrp-social-pending/1'), domain: socialIdentitySchema, actor: socialIdentitySchema, enrollment_policy: socialIdentitySchema.optional(), bytes: z.string().max(98304) })
const sessionSchema = z.strictObject({ profile: z.literal('wrp-social-companion/1'), description: socialDescriptionSchema, expires_in_seconds: z.number().int().min(0).max(1800) })
export type SocialReply = z.infer<typeof socialReplySchema>
export type SocialRequest = z.infer<typeof socialRequestSchema>
export type SocialDescription = z.infer<typeof socialDescriptionSchema>
export type SocialCommand = z.infer<typeof socialCommandSchema>
export type SocialCursor = z.infer<typeof socialCursorSchema>
export type SocialScope = SocialCursor['scope']
export type SocialPage = z.infer<typeof socialPageSchema>
export type SocialPending = { input: z.infer<typeof inputSchema>; bytes: string }
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
const operation = () => Array.from(crypto.getRandomValues(new Uint8Array(16)))
export class SocialRejectedError extends Error {
  constructor(readonly reason: string) { super(`Social request rejected (${reason})`) }
}
export class SocialCompanionClient {
  private readonly transport: LoopbackTransport
  private description: SocialDescription | null = null
  private pendingValue: SocialPending | null = null
  private resolving = false
  private persist: (record: string | null) => void = () => {}
  constructor(base: string, capability: string, fetcher: typeof fetch = fetch) { this.transport = new LoopbackTransport(base, capability, fetcher) }
  get session() { return this.description ? structuredClone(this.description) : null }
  get pending() { return this.pendingValue ? structuredClone(this.pendingValue) : null }
  setPendingStorage(persist: (record: string | null) => void) { this.persist = persist }
  restorePending(record: string) {
    if (!this.description || this.pendingValue || record.length > 131072) throw new Error('Cannot restore social pending operation')
    const parsed = pendingSchema.parse(JSON.parse(record))
    if (!same(parsed.domain, this.description.domain) || !same(parsed.actor, this.description.actor)) throw new Error('Pending social operation belongs to another domain or actor')
    const input = inputSchema.parse(JSON.parse(parsed.bytes))
    if (input.request.Submit.profile !== this.description.host_profile ||
        !same(parsed.enrollment_policy, this.description.replicated ? this.description.enrollment_policy : undefined)) throw new Error('Pending social operation belongs to a different enrollment')
    if (!same(input.operation, input.request.Submit.operation) || new TextEncoder().encode(parsed.bytes).byteLength > 98304) throw new Error('Pending social operation key or size is invalid')
    this.pendingValue = { input, bytes: parsed.bytes }
  }
  private retain(value: SocialPending | null) {
    this.persist(value ? JSON.stringify({ profile: 'wrp-social-pending/1', domain: this.description!.domain, actor: this.description!.actor, enrollment_policy: this.description!.replicated ? this.description!.enrollment_policy : undefined, bytes: value.bytes }) : null)
    this.pendingValue = value
  }
  async connect(): Promise<SocialDescription> {
    const next = sessionSchema.parse(await this.transport.read('/session')).description
    if (this.description && !same(next, this.description)) throw new Error('Social companion identity changed')
    this.description = next
    return structuredClone(next)
  }
  private activeProfile() {
    if (!this.description) throw new Error('Connect to a social companion first')
    return this.description.host_profile
  }
  private async call(request: SocialRequest, key = operation(), originalBytes?: string): Promise<Exclude<SocialReply, 'Unavailable'>> {
    if (!this.description) throw new Error('Connect to a social companion first')
    const bytes = originalBytes ?? JSON.stringify({ operation: key, request: socialRequestSchema.parse(request) })
    if (new TextEncoder().encode(bytes).byteLength > 98304) throw new Error('Social request exceeds budget')
    const result = socialReplySchema.parse(await this.transport.read('/request', bytes))
    if (result === 'Unavailable' || ('Rejected' in result && result.Rejected === 'Internal')) throw new Error('Social operation outcome is unknown')
    return result
  }
  private reject(reply: Exclude<SocialReply, 'Unavailable'>) { if ('Rejected' in reply) throw new SocialRejectedError(reply.Rejected) }
  async relationship(target: number[]) {
    const reply = await this.call({ Relationship: { profile: this.activeProfile(), target } })
    this.reject(reply)
    if (!('Relationship' in reply) || !same(reply.Relationship.target, target)) throw new Error('Unexpected relationship response')
    return reply.Relationship
  }
  async roomRole(room: number[]) {
    const reply = await this.call({ RoomRole: { profile: this.activeProfile(), room } })
    this.reject(reply)
    if (!('RoomRole' in reply) || !same(reply.RoomRole.room, room)) throw new Error('Unexpected room response')
    return reply.RoomRole.role
  }
  async readMailbox(scope: SocialScope, cursor: SocialCursor | null = null): Promise<SocialPage> {
    if (cursor && (!same(cursor.actor, this.description?.actor) || !same(cursor.scope, scope))) throw new Error('Mailbox cursor binding mismatch')
    const reply = await this.call({ ReadMailbox: { profile: this.activeProfile(), scope, cursor } })
    this.reject(reply)
    if (!('Page' in reply)) throw new Error('Expected a private mailbox page')
    const page = reply.Page
    if (!same(page.cursor.actor, this.description!.actor) || !same(page.cursor.scope, scope) ||
      (scope === 'Direct' ? page.cursor.generation !== '0' : BigInt(page.cursor.generation) === 0n) ||
      (cursor && page.cursor.generation !== cursor.generation) || BigInt(page.cursor.position) < BigInt(cursor?.position ?? '0')) throw new Error('Mailbox cursor binding or position mismatch')
    let previous = BigInt(cursor?.position ?? '0')
    for (const message of page.messages) {
      const position = BigInt(message.position)
      if (position <= previous || position > BigInt(page.cursor.position)) throw new Error('Mailbox message positions are inconsistent')
      const visible = scope === 'Direct'
        ? 'Direct' in message.audience && (same(message.audience.Direct, this.description!.actor) || same(message.sender, this.description!.actor))
        : 'Room' in message.audience && same(message.audience.Room, scope.Room)
      if (!visible) throw new Error('Mailbox audience mismatch')
      previous = position
    }
    return page
  }
  async submit(command: SocialCommand): Promise<SocialReply> {
    if (!this.description || this.pendingValue) throw new Error('Connect and resolve the original social operation first')
    const key = operation()
    const input = inputSchema.parse({ operation: key, request: { Submit: { profile: this.activeProfile(), operation: key, command } } })
    const bytes = JSON.stringify(input)
    if (new TextEncoder().encode(bytes).byteLength > 98304) throw new Error('Social request exceeds budget')
    this.retain({ input, bytes })
    return this.retryPending()
  }
  private async resolve(lookup: boolean): Promise<SocialReply> {
    if (this.resolving || !this.pendingValue) throw new Error('No available pending social operation')
    this.resolving = true
    const pending = this.pendingValue
    try {
      const reply = lookup
        ? await this.call({ Lookup: { profile: this.activeProfile(), operation: pending.input.operation } })
        : await this.call(pending.input.request, pending.input.operation, pending.bytes)
      if (lookup ? !('Found' in reply) : !('Accepted' in reply || 'Rejected' in reply)) throw new Error('Unexpected social operation response, original retained')
      if ('Accepted' in reply || ('Found' in reply && reply.Found) || (!lookup && 'Rejected' in reply)) this.retain(null)
      return reply
    } finally { this.resolving = false }
  }
  retryPending() { return this.resolve(false) }
  lookupPending() { return this.resolve(true) }
}
