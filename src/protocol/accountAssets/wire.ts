import { z } from 'zod'
import {
  assetAction, assetBalance, assetDecimal, assetDecision, assetError, assetIdentity, assetItem,
} from '../assets'
import { checkJsonStructure } from '../jsonStructure'

export const profile = 'account-assets-raft-host/1'
const nonzero = (bytes: number[]) => bytes.some(b => b !== 0)
const identity = assetIdentity.refine(nonzero)
const operation = z.array(z.number().int().min(0).max(255)).length(16).refine(nonzero)
const revision = assetDecimal.pipe(z.string().refine(value => BigInt(value) <= 256n))
const grant = z.strictObject({ device: identity, epoch: z.number().int().min(0).max(256), enrollment: operation })
export const description = z.strictObject({
  host_profile: z.literal(profile),
  actor: identity, world: identity, enrollment_policy: assetIdentity,
  grant, read: z.literal(true), spend: z.boolean(), issue: z.boolean(),
  read_policy: z.literal('quorum-read-index'), maximum_encoded_state_bytes: z.literal(262144),
  maximum_events: z.literal(256), maximum_page: z.literal(16),
})
export const original = z.strictObject({
  world: identity, account: identity, grant, operation, expected_revision: assetDecimal, action: assetAction,
})
const recovery = z.strictObject({
  profile: z.literal('wrp-account-asset-recovery/1'),
  enrollment_policy: assetIdentity, original,
})
export const cursor = z.strictObject({
  world: identity, account: identity, policy: assetIdentity, revision, after: assetItem,
})
const allowed = z.union([
  z.strictObject({ Balance: z.strictObject({ item: assetItem }) }),
  z.strictObject({ Inventory: z.strictObject({ limit: z.number().int().min(1).max(16), cursor: cursor.nullable() }) }),
  z.strictObject({ Submit: original }), z.strictObject({ Lookup: original }),
])
const envelope = z.strictObject({
  profile: z.literal(profile), enrollment_policy: assetIdentity, command: allowed,
})
export function browserInput(session: AccountSession, value: unknown) {
  const input = envelope.parse(value)
  if (!session.read || !same(input.enrollment_policy, session.enrollment_policy))
    throw new Error('账户或授权策略已变化')
  const command = input.command
  if ('Inventory' in command && command.Inventory.cursor) verifyCursor(command.Inventory.cursor, session)
  if ('Lookup' in command || 'Submit' in command) {
    const request = 'Submit' in command ? command.Submit : command.Lookup
    if (!same(request.account, session.actor) || !same(request.world, session.world))
      throw new Error('账户或资产域与原件不符')
    if ('Submit' in command && (!same(request.grant, session.grant) ||
        !('Issue' in request.action ? session.issue : session.spend)))
      throw new Error('当前设备未获准执行此操作')
  }
  return input
}

const holding = z.strictObject({ item: assetItem, available: assetDecimal, reserved: assetDecimal })
export const inventory = z.strictObject({
  account: identity, revision, items: z.array(holding).max(16), next: cursor.nullable(),
})
export const rejected = z.strictObject({ Rejected: assetError })
export const balanceReply = z.strictObject({ Balance: assetBalance.extend({ revision }) })
export const inventoryReply = z.union([z.strictObject({ Inventory: inventory }), rejected])
export const result = z.union([
  z.strictObject({ Confirmed: z.strictObject({ original, decision: assetDecision.extend({ revision }) }) }),
  rejected, z.literal('Unconfirmed'), z.literal('Invalid'), z.literal('Unavailable'),
])
export type AccountSession = z.infer<typeof description>
export type Original = z.infer<typeof original>
export type Inventory = z.infer<typeof inventory>
export type Cursor = z.infer<typeof cursor>
export type Confirmation = Extract<z.infer<typeof result>, { Confirmed: unknown }>['Confirmed']

export const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
export function bounded(text: string) {
  if (text.length > 8192 || new TextEncoder().encode(text).length > 8192)
    throw new Error('资产原件超过 8192 字节')
  return text
}

export function loadRecovery(text: string, session: AccountSession) {
  const input: unknown = JSON.parse(bounded(text))
  checkJsonStructure(text, true)
  const file = recovery.parse(input)
  if (!same(file.enrollment_policy, session.enrollment_policy) ||
      !same(file.original.world, session.world) || !same(file.original.account, session.actor))
    throw new Error('复核文件的账户、资产域或登记策略与本次会话不符')
  return file.original
}

export function serializeRecovery(request: Original, session: AccountSession) {
  return bounded(JSON.stringify(recovery.parse({
    profile: 'wrp-account-asset-recovery/1', enrollment_policy: session.enrollment_policy, original: request,
  })))
}

export function verifyConfirmation(reply: Confirmation, submitted: Original, lookup: boolean) {
  const { decision } = reply
  const action = submitted.action
  const expected = 'Issue' in action ? 'Issued' : 'Transfer' in action ? 'Transferred'
    : 'Reserve' in action ? 'Reserved' : 'Released'
  const body = 'Issue' in action ? action.Issue : 'Transfer' in action ? action.Transfer
    : 'Reserve' in action ? action.Reserve : action.Release
  if (!same(reply.original, submitted) || !same(decision.operation, submitted.operation) ||
      decision.outcome !== expected || (lookup && !decision.replayed) || body.quantity === '0' ||
      ('to' in body && !nonzero(body.to as number[])) ||
      BigInt(decision.revision) !== BigInt(submitted.expected_revision) + 1n)
    throw new Error('资产回执与原件不符，请保留原操作')
  return BigInt(decision.revision)
}

// Rust String::cmp orders by UTF-8 bytes. JavaScript's UTF-16 ordering differs
// when one name begins with a supplementary character.
function precedes(a: string, b: string) {
  const encoder = new TextEncoder()
  const [left, right] = [encoder.encode(a), encoder.encode(b)]
  for (let i = 0; i < Math.min(left.length, right.length); ++i) {
    if (left[i] !== right[i]) return left[i] < right[i]
  }
  return left.length < right.length
}

export function verifyCursor(value: Cursor, session: AccountSession) {
  if (!same(value.world, session.world) || !same(value.account, session.actor) ||
      !same(value.policy, session.enrollment_policy))
    throw new Error('持仓游标超出当前账户或资产域')
}

export function verifyPage(page: Inventory, session: AccountSession, limit: number, from: Cursor | null) {
  if (!same(page.account, session.actor) || page.items.length > limit ||
      (from && page.revision !== from.revision))
    throw new Error('持仓账户、版本或分页大小不符')
  let previous = from?.after
  for (const row of page.items) {
    const total = BigInt(row.available) + BigInt(row.reserved)
    if (total === 0n || total > 18446744073709551615n || (previous && !precedes(previous, row.item)))
      throw new Error('持仓次序或数量无效')
    previous = row.item
  }
  if (page.next) {
    verifyCursor(page.next, session)
    if (page.next.revision !== page.revision || page.items.length !== limit || page.next.after !== previous)
      throw new Error('持仓游标位置不符')
  }
}
