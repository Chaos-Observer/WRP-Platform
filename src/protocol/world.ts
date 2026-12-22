import { z } from 'zod'

const byte = z.number().int().min(0).max(255)
export const identitySchema = z.array(byte).length(32)
export const operationSchema = z.array(byte).length(16)
const counter = z.string().regex(/^(0|[1-9][0-9]{0,19})$/).refine(value => BigInt(value) <= 18446744073709551615n)
const point = z.strictObject({ x: z.number().int().min(-24000).max(24000), z: z.number().int().min(-24000).max(24000) })
const player = z.strictObject({ actor: identitySchema, position: point, materials: z.number().int().min(0).max(3) })
export const worldViewSchema = z.strictObject({
  profile: z.enum(['helios-local/1', 'helios-local/2']), revision: counter, tick: counter,
  players: z.array(player).max(64), harvested: z.array(z.number().int().min(0).max(2)).max(3), beacon: z.boolean(),
}).superRefine((state, context) => {
  if (new Set(state.players.map(player => JSON.stringify(player.actor))).size !== state.players.length) context.addIssue({ code: 'custom', message: 'Duplicate actor' })
  if (new Set(state.harvested).size !== state.harvested.length) context.addIssue({ code: 'custom', message: 'Duplicate resource' })
  if (state.players.reduce((sum, player) => sum + player.materials, state.beacon ? 3 : 0) !== state.harvested.length) context.addIssue({ code: 'custom', message: 'Material conservation mismatch' })
  if (BigInt(state.revision) > 4096n) context.addIssue({ code: 'custom', message: 'Alpha operation budget exceeded' })
})
const decision = z.strictObject({ revision: counter.refine(value => BigInt(value) > 0n), tick: counter, replayed: z.boolean() })
export const rejectionSchema = z.enum(['WrongWorld', 'WrongKind', 'InvalidPayload', 'ActorMismatch', 'OperationMismatch', 'Stale', 'Conflict', 'Capacity', 'InvalidMove', 'MissingPlayer', 'AlreadyJoined', 'AlreadyMoved', 'OutOfRange', 'ResourceGone', 'InvalidResource', 'MaterialsRequired', 'AlreadyBuilt', 'InvalidTransfer', 'Internal'])
export const worldReplySchema = z.union([
  z.strictObject({ Snapshot: worldViewSchema }), z.strictObject({ Applied: decision }),
  z.strictObject({ Found: decision.nullable() }), z.strictObject({ Rejected: rejectionSchema }), z.literal('Unavailable'),
])
const hostProfile = z.enum(['helios-single-host/1', 'helios-raft-host/1', 'helios-single-host/2', 'helios-raft-host/2'])
export const sessionSchema = z.strictObject({
  profile: z.literal('wrp-browser-companion/1'), host_profile: hostProfile,
  actor: identitySchema, world: identitySchema, expires_in_seconds: z.number().int().min(0).max(1800),
})
export const commandSchema = z.union([
  z.literal('Join'), z.literal('BuildBeacon'),
  z.strictObject({ TransferSamples: z.strictObject({ recipient: identitySchema, amount: z.number().int().min(1).max(3) }) }),
  z.strictObject({ Move: z.strictObject({ x: z.number().int().min(-1).max(1), z: z.number().int().min(-1).max(1) }).refine(value => value.x !== 0 || value.z !== 0) }),
  z.strictObject({ Gather: z.strictObject({ resource: z.number().int().min(0).max(2) }) }),
])
export const intentSchema = z.strictObject({ actor: identitySchema, operation: operationSchema, expected_revision: z.number().int().min(0).max(4096), command: commandSchema }).refine(
  intent => typeof intent.command !== 'object' || !('TransferSamples' in intent.command)
    || JSON.stringify(intent.command.TransferSamples.recipient) !== JSON.stringify(intent.actor),
  'A sample recipient must be a different actor',
)
export const browserRequestSchema = z.strictObject({ operation: operationSchema, request: z.union([
  z.literal('Snapshot'), z.strictObject({ Submit: z.strictObject({ intent: intentSchema }) }),
  z.strictObject({ Lookup: z.strictObject({ operation: operationSchema }) }),
]) })
export type WorldView = z.infer<typeof worldViewSchema>
export type WorldReply = z.infer<typeof worldReplySchema>
export type NodeSession = z.infer<typeof sessionSchema>
export type WorldCommand = z.infer<typeof commandSchema>
export type BrowserRequest = z.infer<typeof browserRequestSchema>

export const pendingRecordSchema = z.strictObject({
  profile: z.literal('wrp-browser-pending/1'), world: identitySchema, actor: identitySchema,
  host_profile: hostProfile.optional(), bytes: z.string().max(8192),
})
