import { z } from 'zod'
import { LoopbackTransport } from './loopback'
const byte = z.number().int().min(0).max(255)
export const assetIdentity = z.array(byte).length(32)
const operation = z.array(byte).length(16)
export const assetDecimal = z
  .string()
  .regex(/^(0|[1-9][0-9]{0,19})$/)
  .refine((value) => /^(0|[1-9][0-9]{0,19})$/.test(value) && BigInt(value) <= 18446744073709551615n)
export const assetItem = z
  .string()
  .min(1)
  .refine(
    (value) =>
      !/^\p{White_Space}|\p{White_Space}$/u.test(value) &&
      new TextEncoder().encode(value).length <= 96 &&
      !/[\u0000-\u001f\u007f-\u009f\ud800-\udfff]/u.test(value),
  )
const item = assetItem
export const assetDescription = z.strictObject({
  host_profile: z.literal('assets-raft-host/1'),
  actor: assetIdentity,
  world: assetIdentity,
  enrollment_policy: assetIdentity,
  read_policy: z.literal('quorum-read-index'),
  maximum_encoded_state_bytes: z.literal(393216),
  maximum_accepted_operations: z.literal(4096),
})
export const assetAction = z.union([
  z.strictObject({ Issue: z.strictObject({ item, to: assetIdentity, quantity: assetDecimal }) }),
  z.strictObject({ Transfer: z.strictObject({ item, to: assetIdentity, quantity: assetDecimal }) }),
  z.strictObject({ Reserve: z.strictObject({ item, quantity: assetDecimal }) }),
  z.strictObject({ Release: z.strictObject({ item, quantity: assetDecimal }) }),
])
export const assetDecision = z.strictObject({
  operation,
  revision: assetDecimal,
  outcome: z.enum(['Issued', 'Transferred', 'Reserved', 'Released']),
  replayed: z.boolean(),
})
export const assetBalance = z.strictObject({
  item,
  actor: assetIdentity,
  revision: assetDecimal,
  available: assetDecimal,
  reserved: assetDecimal,
  may_issue: z.boolean(),
})
export const assetError = z.union([
  z.enum([
    'NotInitialized',
    'AlreadyInitialized',
    'InvalidIssuers',
    'Forbidden',
    'KeyConflict',
    'ZeroQuantity',
    'InvalidItemName',
    'InsufficientAvailable',
    'QuantityOverflow',
    'Capacity',
    'RevisionExhausted',
    'InvariantViolation',
  ]),
  z.strictObject({ Stale: z.strictObject({ expected: assetDecimal, actual: assetDecimal }) }),
])
export const assetReply = z.union([
  z.strictObject({ Description: assetDescription }),
  z.strictObject({ Balance: assetBalance }),
  z.strictObject({ Applied: assetDecision }),
  z.strictObject({ Found: assetDecision.nullable() }),
  z.strictObject({ Rejected: assetError }),
  z.literal('Invalid'),
  z.literal('Unavailable'),
])
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
const originalIntent = z.strictObject({ operation, expected_revision: assetDecimal, action: assetAction })
export const assetRequest = z.union([
  z.literal('Describe'),
  z.strictObject({ Balance: z.strictObject({ item }) }),
  z.strictObject({ Lookup: z.strictObject({ operation }) }),
  z.strictObject({ LookupIntent: originalIntent }),
  z.strictObject({ Submit: originalIntent }),
])
export const assetFramePayload = z
  .strictObject({ operation, request: assetRequest })
  .superRefine((value, context) => {
    if (
      typeof value.request === 'object' &&
      'Submit' in value.request &&
      !same(value.operation, value.request.Submit.operation)
    ) {
      context.addIssue({
        code: 'custom',
        path: ['request', 'Submit', 'operation'],
        message: 'Frame operation must equal Submit operation',
      })
    }
  })
// The native journal reserves the zero key. Keep general public reads compatible.
const request = z.strictObject({
  Submit: originalIntent.refine((intent) => intent.operation.some((byte) => byte !== 0)),
})
const submission = z
  .strictObject({ operation, request })
  .refine((value) => JSON.stringify(value.operation) === JSON.stringify(value.request.Submit.operation))
export const assetRecoveryFile = z.strictObject({
  profile: z.literal('wrp-asset-recovery/1'),
  actor: assetIdentity,
  world: assetIdentity,
  enrollment_policy: assetIdentity,
  request,
})
const pendingRecord = assetDescription.extend({ bytes: z.string().max(8192) })
const hex = (value: number[]) => value.map((n) => n.toString(16).padStart(2, '0')).join('')
const randomKey = () => Array.from(crypto.getRandomValues(new Uint8Array(16)))
export type AssetAction = z.infer<typeof assetAction>
export type AssetBalance = z.infer<typeof assetBalance>
export class AssetClient {
  private pendingBytes: string | null = null
  private resolving = false
  private readonly storage: string
  private readonly observed = new Map<string, AssetBalance>()
  private minimumRevision = 0n
  private constructor(
    private readonly transport: LoopbackTransport,
    readonly session: z.infer<typeof assetDescription>,
  ) {
    this.storage = [
      'wrp-assets-pending/1',
      hex(session.world),
      hex(session.actor),
      hex(session.enrollment_policy),
    ].join('/')
    const record = sessionStorage.getItem(this.storage)
    if (record !== null) {
      if (record.length > 20000) throw new Error('资产待确认记录过长')
      const restored = pendingRecord.parse(JSON.parse(record))
      const { bytes, ...binding } = restored
      if (!same(binding, session)) throw new Error('资产待确认记录与当前授权会话不匹配')
      if (JSON.stringify(submission.parse(JSON.parse(bytes))) !== bytes) throw new Error('资产原件格式不匹配')
      if (new TextEncoder().encode(bytes).length > 8192) throw new Error('资产待确认请求过长')
      this.pendingBytes = bytes
    }
  }
  static async connect(address: string, token: string, fetcher: typeof fetch = fetch) {
    const transport = new LoopbackTransport(address, token, fetcher)
    return AssetClient.fromSession(transport, await transport.read('/session', undefined, true))
  }
  static fromSession(transport: LoopbackTransport, description: unknown) {
    return new AssetClient(transport, assetDescription.parse(description))
  }
  get pending() {
    return this.pendingBytes !== null
  }
  private original() {
    if (!this.pendingBytes) throw new Error('无待确认的资产记录')
    const saved = sessionStorage.getItem(this.storage)
    if (!saved || saved !== this.record(this.pendingBytes))
      throw new Error('本页的待确认资产记录已发生变化，请重新连接')
    return submission.parse(JSON.parse(this.pendingBytes))
  }
  private record(bytes: string) {
    return JSON.stringify({ ...this.session, bytes })
  }
  recoveryFile() {
    const { actor, world, enrollment_policy } = this.session
    const file = assetRecoveryFile.parse({
      profile: 'wrp-asset-recovery/1',
      actor,
      world,
      enrollment_policy,
      request: this.original().request,
    })
    const text = JSON.stringify(file)
    if (new TextEncoder().encode(text).length > 8192) throw new Error('资产复核文件超过 8192 字节')
    return text
  }
  async balance(name: string): Promise<AssetBalance> {
    item.parse(name)
    const reply = z
      .strictObject({ Balance: assetBalance })
      .parse(
        await this.transport.read(
          '/request',
          JSON.stringify({ operation: randomKey(), request: { Balance: { item: name } } }),
        ),
      ).Balance
    if (
      !same(reply.actor, this.session.actor) ||
      reply.item !== name ||
      BigInt(reply.available) + BigInt(reply.reserved) > 18446744073709551615n ||
      BigInt(reply.revision) < this.minimumRevision
    )
      throw new Error('资产余额主体、物品或版本不匹配')
    const previous = this.observed.get(name)
    if (previous && previous.revision === reply.revision && !same(previous, reply))
      throw new Error('资产节点返回同版本冲突余额')
    this.minimumRevision = BigInt(reply.revision)
    this.observed.set(name, structuredClone(reply))
    return structuredClone(reply)
  }
  async submit(revision: string, action: AssetAction) {
    if (this.pending || this.resolving) throw new Error('请先恢复原资产操作')
    const key = randomKey()
    const input = submission.parse({
      operation: key,
      request: { Submit: { operation: key, expected_revision: revision, action } },
    })
    const bytes = JSON.stringify(input)
    if (new TextEncoder().encode(bytes).length > 8192) throw new Error('资产请求过长')
    if (sessionStorage.getItem(this.storage) !== null) throw new Error('本页已有待确认资产记录，请重新连接')
    sessionStorage.setItem(this.storage, this.record(bytes))
    this.pendingBytes = bytes
    return this.resolve(false)
  }
  async resolve(lookup: boolean) {
    if (this.resolving || !this.pendingBytes) throw new Error('无可恢复的资产操作')
    this.resolving = true
    try {
      const original = this.original()
      const bytes = lookup
        ? JSON.stringify({ operation: randomKey(), request: { LookupIntent: original.request.Submit } })
        : this.pendingBytes
      const reply = assetReply.parse(await this.transport.read('/request', bytes))
      if (lookup && reply === 'Invalid') throw new Error('节点未接受完整原件查询，请核对版本。原记录已保留')
      if (typeof reply === 'object' && 'Rejected' in reply && reply.Rejected === 'KeyConflict')
        throw new Error('操作号与另一笔请求冲突，已保留原件，请核对记录')
      if (reply === 'Invalid' || reply === 'Unavailable') throw new Error('资产结果仍未确认，保留原操作')
      if (lookup ? !('Found' in reply) : !('Applied' in reply || 'Rejected' in reply))
        throw new Error('资产回复类型不符，保留原操作')
      if ('Rejected' in reply && typeof reply.Rejected === 'object') {
        const { expected, actual } = reply.Rejected.Stale
        if (expected !== original.request.Submit.expected_revision || expected === actual)
          throw new Error('版本冲突回复与原操作不匹配，已保留原件')
      }
      if ('Found' in reply && reply.Found === null) return '未找到原资产操作，仍保留原字节'
      const confirmed = 'Applied' in reply ? reply.Applied : 'Found' in reply ? reply.Found : null
      if (confirmed) {
        if (lookup && !confirmed.replayed) throw new Error('节点未返回原操作的重放决定')
        const kind = Object.keys(original.request.Submit.action)[0]
        const expectedOutcome = (
          { Issue: 'Issued', Transfer: 'Transferred', Reserve: 'Reserved', Release: 'Released' } as Record<
            string,
            string
          >
        )[kind]
        if (
          !same(confirmed.operation, original.operation) ||
          BigInt(confirmed.revision) !== BigInt(original.request.Submit.expected_revision) + 1n ||
          confirmed.outcome !== expectedOutcome
        )
          throw new Error('资产确认与原操作不匹配')
        if (BigInt(confirmed.revision) > this.minimumRevision)
          this.minimumRevision = BigInt(confirmed.revision)
      }
      // An older async response must not clear a newer session's operation.
      this.original()
      sessionStorage.removeItem(this.storage)
      this.pendingBytes = null
      return 'Rejected' in reply
        ? '资产操作被拒绝 · ' + JSON.stringify(reply.Rejected)
        : '多数派已确认资产操作'
    } finally {
      this.resolving = false
    }
  }
}
