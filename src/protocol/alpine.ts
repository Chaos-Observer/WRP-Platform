import { z } from 'zod'
import { LoopbackTransport } from './loopback'
import { identitySchema, operationSchema } from './world'

const description = z.strictObject({ host_profile: z.literal('alpine-raft-host/1'), world: identitySchema, actor: identitySchema, enrollment_policy: identitySchema })
const pendingRecord = z.strictObject({ host_profile: z.literal('alpine-raft-host/1'), world: identitySchema, actor: identitySchema,
  enrollment_policy: identitySchema, bytes: z.string().min(1).max(8192) })
const axis = z.number().int().min(-8000).max(8000)
const point = z.strictObject({ x: axis, z: axis }).refine(p => p.x < 4100 || p.z >= -4300)
const revision = z.number().int().min(0).max(4096)
const tick = z.string().regex(/^(0|[1-9][0-9]{0,19})$/).refine(value => BigInt(value) <= 18446744073709551615n)
const key = (id: number[]) => id.join('.')
export const alpineSnapshotSchema = z.strictObject({ revision, tick, players: z.array(z.tuple([identitySchema, point])).max(64),
  calibrated: z.array(identitySchema).max(3), uploaded_by: identitySchema.nullable() }).refine(view => {
    const players = new Set(view.players.map(([id]) => key(id)))
    return players.size === view.players.length && view.calibrated.every(id => players.has(key(id))) &&
      (!view.uploaded_by || (view.calibrated.length === 3 && players.has(key(view.uploaded_by))))
  })
const direction = z.number().int().min(-1).max(1)
export const alpineActionSchema = z.union([z.literal('Join'), z.literal('Upload'), z.strictObject({ Move: z.strictObject({ x: direction, z: direction }).refine(p => p.x !== 0 || p.z !== 0) }),
  z.strictObject({ Calibrate: z.strictObject({ station: z.number().int().min(0).max(2) }) })])
export const alpineSubmissionSchema = z.strictObject({ operation: operationSchema, request: z.strictObject({ Submit: z.strictObject({
  operation: operationSchema, expected_revision: revision, action: alpineActionSchema }) }) }).refine(v => key(v.operation) === key(v.request.Submit.operation))
const decision = z.strictObject({ revision: tick, tick, replayed: z.boolean() })
export const alpineResponseSchema = z.union([z.strictObject({ Description: description }),
  z.strictObject({ Snapshot: alpineSnapshotSchema }), z.strictObject({ Found: decision.nullable() }), z.strictObject({ Applied: decision }),
  z.strictObject({ Rejected: z.enum(['Stale','Conflict','Capacity','AlreadyJoined','MissingPlayer','AlreadyMoved','InvalidMove','Blocked','OutOfRange','Sequence','Complete','History']) }),
  z.literal('Invalid').transform(() => ({ Invalid: true })), z.literal('Unavailable').transform(() => ({ Unavailable: true }))])
export type SurveyView = z.infer<typeof alpineSnapshotSchema>
export type SurveyAction = z.infer<typeof alpineActionSchema>
const randomKey = () => Array.from(crypto.getRandomValues(new Uint8Array(16)))
export class SurveyClient {
  private resolving = false
  private lastView: SurveyView | null = null
  private pendingBytes: string | null = null
  private readonly storage: string
  private readonly transport: LoopbackTransport
  readonly session: z.infer<typeof description>
  private constructor(transport: LoopbackTransport, session: z.infer<typeof description>) {
    this.transport = transport
    this.session = session
    this.storage = ['wrp-alpine/1',key(session.world),key(session.actor),key(session.enrollment_policy)].join('/')
    const bytes = sessionStorage.getItem(this.storage)
    if (bytes !== null) {
      if (bytes.length > 16384) throw new Error('待办记录过长')
      const record = pendingRecord.parse(JSON.parse(bytes))
      if (record.host_profile !== session.host_profile || key(record.world) !== key(session.world) || key(record.actor) !== key(session.actor) ||
        key(record.enrollment_policy) !== key(session.enrollment_policy)) throw new Error('待办记录与当前授权会话不匹配')
      alpineSubmissionSchema.parse(JSON.parse(record.bytes))
      this.pendingBytes = record.bytes
    }
  }
  static async connect(address: string, token: string) {
    const transport = new LoopbackTransport(address,token)
    return new SurveyClient(transport,description.parse(await transport.read('/session')))
  }
  get pending() { return this.pendingBytes !== null }
  async snapshot() {
    const input = JSON.stringify({ operation: randomKey(), request: 'Snapshot' })
    const view = z.strictObject({ Snapshot: alpineSnapshotSchema }).parse(await this.transport.read('/request',input)).Snapshot
    const previous = this.lastView
    if (previous && (view.revision < previous.revision || BigInt(view.tick) < BigInt(previous.tick) ||
      view.players.length < previous.players.length || previous.players.some(([id]) => !view.players.some(([next]) => key(id) === key(next))) ||
      previous.calibrated.some((id,i) => !view.calibrated[i] || key(id) !== key(view.calibrated[i])) ||
      (previous.uploaded_by && key(previous.uploaded_by) !== key(view.uploaded_by ?? [])) ||
      (view.revision === previous.revision && JSON.stringify({ ...view, tick: '' }) !== JSON.stringify({ ...previous, tick: '' })))) {
      throw new Error('节点返回回退或冲突状态')
    }
    this.lastView = structuredClone(view)
    return structuredClone(view)
  }
  async submit(expected_revision: number, value: SurveyAction) {
    if (this.pending) throw new Error('请先恢复原操作')
    const operation = randomKey()
    const bytes = JSON.stringify(alpineSubmissionSchema.parse({ operation, request: { Submit: { operation, expected_revision, action: value } } }))
    const record = pendingRecord.parse({ ...this.session, bytes })
    sessionStorage.setItem(this.storage, JSON.stringify(record))
    this.pendingBytes = bytes
    return this.resolve(false)
  }
  async resolve(lookup: boolean) {
    if (this.resolving) throw new Error('原操作正在恢复')
    this.resolving = true
    try { return await this.resolveOnce(lookup) }
    finally { this.resolving = false }
  }
  private async resolveOnce(lookup: boolean) {
    const bytes = this.pendingBytes
    if (!bytes) throw new Error('无待确认操作')
    const original = alpineSubmissionSchema.parse(JSON.parse(bytes))
    const input = lookup ? JSON.stringify({ operation: randomKey(), request: { Lookup: { operation: original.operation } } }) : bytes
    const reply = alpineResponseSchema.parse(await this.transport.read('/request', input))
    if ('Invalid' in reply) throw new Error('节点拒绝了无效请求，原操作仍保留')
    if ('Unavailable' in reply) throw new Error('节点暂不可用，原操作仍保留')
    if ('Snapshot' in reply || 'Description' in reply) throw new Error('回复类型不符，原操作仍保留')
    if (lookup && !('Found' in reply)) throw new Error('回复类型不符，原操作仍保留')
    if (!lookup && 'Found' in reply) throw new Error('回复类型不符，原操作仍保留')
    if ('Found' in reply && !reply.Found) return '未找到原操作，仍保留原字节'
    const outcome = 'Applied' in reply ? reply.Applied : 'Found' in reply ? reply.Found : null
    if (outcome && BigInt(outcome.revision) !== BigInt(original.request.Submit.expected_revision + 1)) throw new Error('确认版本不匹配')
    sessionStorage.removeItem(this.storage)
    this.pendingBytes = null
    return 'Rejected' in reply ? '节点拒绝 · ' + reply.Rejected : '多数派已确认'
  }
}
