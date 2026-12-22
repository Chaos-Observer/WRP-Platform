import { LoopbackTransport } from './loopback'
import { browserRequestSchema, pendingRecordSchema, sessionSchema, worldReplySchema, type BrowserRequest, type NodeSession, type WorldCommand, type WorldReply, type WorldView } from './world'

export interface PendingIntent { input: BrowserRequest; bytes: string }
const operation = () => Array.from(crypto.getRandomValues(new Uint8Array(16)))
export class CompanionClient {
  private readonly transport: LoopbackTransport
  get base() { return this.transport.base }
  private sessionValue: NodeSession | null = null
  private pendingValue: PendingIntent | null = null
  private lastRevision = 0n
  private lastTick = 0n
  private resolving = false
  private persistPending: (bytes: string | null) => void = () => {}
  setPendingStorage(persist: (bytes: string | null) => void) { this.persistPending = persist }
  restorePending(bytes: string) {
    if (!this.sessionValue || this.pendingValue) throw new Error('Cannot restore pending intent in current session')
    if (bytes.length > 16384) throw new Error('Pending record exceeds budget')
    const record = pendingRecordSchema.parse(JSON.parse(bytes))
    if (JSON.stringify(record.world) !== JSON.stringify(this.sessionValue.world) || JSON.stringify(record.actor) !== JSON.stringify(this.sessionValue.actor)) throw new Error('Pending record belongs to another world or actor')
    const input = browserRequestSchema.parse(JSON.parse(record.bytes))
    if (typeof input.request !== 'object' || !('Submit' in input.request) || JSON.stringify(input.request.Submit.intent.actor) !== JSON.stringify(this.sessionValue.actor) || JSON.stringify(input.operation) !== JSON.stringify(input.request.Submit.intent.operation)) throw new Error('Pending intent identity or operation mismatch')
    if (record.host_profile ? record.host_profile !== this.sessionValue.host_profile : !this.sessionValue.host_profile.endsWith('/1')) {
      throw new Error('Pending intent belongs to a different host profile')
    }
    this.requireSupported(input.request.Submit.intent.command)
    this.pendingValue = { input, bytes: record.bytes }
  }
  private requireSupported(command: WorldCommand) {
    if (typeof command === 'object' && 'TransferSamples' in command && !this.sessionValue?.host_profile.endsWith('/2')) {
      throw new Error('Sample handoff requires Helios version 2')
    }
  }
  private retainPending(value: PendingIntent | null) {
    this.persistPending(value ? JSON.stringify({ profile: 'wrp-browser-pending/1', world: this.sessionValue!.world, actor: this.sessionValue!.actor, host_profile: this.sessionValue!.host_profile, bytes: value.bytes }) : null)
    this.pendingValue = value
  }
  constructor(base: string, capability: string, fetcher: typeof fetch = fetch) {
    this.transport = new LoopbackTransport(base, capability, fetcher)
  }
  get session() { return this.sessionValue ? structuredClone(this.sessionValue) : null }
  get pending() { return this.pendingValue ? structuredClone(this.pendingValue) : null }
  async connect(): Promise<NodeSession> {
    const next = sessionSchema.parse(await this.transport.read('/session'))
    if (this.sessionValue && (next.host_profile !== this.sessionValue.host_profile || JSON.stringify(next.world) !== JSON.stringify(this.sessionValue.world) || JSON.stringify(next.actor) !== JSON.stringify(this.sessionValue.actor))) throw new Error('Companion session identity changed')
    this.sessionValue = next
    return structuredClone(next)
  }
  private async call(input: BrowserRequest, bytes = JSON.stringify(browserRequestSchema.parse(input))): Promise<Exclude<WorldReply, 'Unavailable'>> {
    const reply = worldReplySchema.parse(await this.transport.read('/request', bytes))
    if (reply === 'Unavailable' || ('Rejected' in reply && reply.Rejected === 'Internal')) throw new Error('Node outcome is unknown, retain original operation')
    return reply
  }
  async snapshot(): Promise<WorldView> {
    if (!this.sessionValue) await this.connect()
    const reply = await this.call({ operation: operation(), request: 'Snapshot' })
    if (!('Snapshot' in reply)) throw new Error('Expected an authoritative world snapshot')
    const state = reply.Snapshot
    if (!this.sessionValue || state.profile.split('/')[1] !== this.sessionValue.host_profile.split('/')[1]) throw new Error('Unexpected simulation profile')
    if (BigInt(state.revision) < this.lastRevision || BigInt(state.tick) < this.lastTick) throw new Error('Node projection regressed')
    this.lastRevision = BigInt(state.revision)
    this.lastTick = BigInt(state.tick)
    return state
  }
  async submit(command: WorldCommand, revision: string): Promise<WorldReply> {
    if (!this.sessionValue) throw new Error('Connect to a companion first')
    if (this.pendingValue) throw new Error('Resolve the original pending intent first')
    if (!/^(0|[1-9][0-9]*)$/.test(revision) || BigInt(revision) > 4096n) throw new Error('Invalid alpha revision')
    this.requireSupported(command)
    const key = operation()
    const input = browserRequestSchema.parse({ operation: key, request: { Submit: { intent: { actor: this.sessionValue.actor, operation: key, expected_revision: Number(revision), command } } } })
    this.retainPending({ input, bytes: JSON.stringify(input) })
    return this.retryPending()
  }
  private async resolvePending(lookup: boolean): Promise<WorldReply> {
    if (this.resolving) throw new Error('Original operation resolution is already in progress')
    const pending = this.pendingValue
    if (!pending) throw new Error('No pending intent')
    this.resolving = true
    try {
      const reply = lookup
        ? await this.call({ operation: operation(), request: { Lookup: { operation: pending.input.operation } } })
        : await this.call(pending.input, pending.bytes)
      if (lookup ? !('Found' in reply) : !('Applied' in reply || 'Rejected' in reply)) throw new Error('Unexpected operation response, original intent retained')
      const decision = 'Applied' in reply ? reply.Applied : 'Found' in reply ? reply.Found : null
      if (decision) {
        if (typeof pending.input.request !== 'object' || !('Submit' in pending.input.request) || BigInt(decision.revision) !== BigInt(pending.input.request.Submit.intent.expected_revision) + 1n) throw new Error('Decision revision does not match the original intent')
        this.lastRevision = this.lastRevision > BigInt(decision.revision) ? this.lastRevision : BigInt(decision.revision)
        this.lastTick = this.lastTick > BigInt(decision.tick) ? this.lastTick : BigInt(decision.tick)
      }
      if (decision || 'Rejected' in reply) this.retainPending(null)
      return reply
    } finally { this.resolving = false }
  }
  async retryPending(): Promise<WorldReply> { return this.resolvePending(false) }
  async lookupPending(): Promise<WorldReply> { return this.resolvePending(true) }
}
