import { z } from 'zod'
import { checkJsonStructure } from './jsonStructure'

export const MAX_TRIAL_BYTES = 8192
export const trialSteps = [
  'empty_quorum_read', 'first_commit', 'one_winner', 'one_stale', 'leader_replaced',
  'recover_original', 'idempotent_retry', 'minority_read_fenced', 'minority_write_fenced',
  'state_after_restart', 'lookup_after_restart', 'dedup_after_restart',
] as const

const schema = z.strictObject({
  schema: z.literal('wrp-trial/1'),
  passed: z.boolean(),
  runtime_version: z.string().max(48).regex(/^[0-9]+\.[0-9]+\.[0-9]+(?:-[0-9a-z.-]+)?$/),
  source_revision: z.string().length(40).regex(/^[0-9a-f]{40}$/).nullable(),
  stopped_at: z.enum([...trialSteps, 'loopback_unavailable', 'shutdown']).nullable(),
  profile: z.literal('helios-raft-host/2'),
  replication: z.literal('wrp-raft-quic-alpha/2'),
  scope: z.literal('loopback'),
  transport: z.literal('QUIC'),
  family: z.enum(['IPv4', 'IPv6', 'unavailable']),
  physical_hosts: z.literal(1),
  voters: z.literal(3),
  operators: z.literal(1),
  failure_model: z.literal('crash'),
  os: z.enum(['windows', 'macos', 'linux', 'freebsd', 'openbsd', 'netbsd', 'android']),
  arch: z.enum(['x86_64', 'aarch64', 'x86', 'arm', 'riscv64']),
  duration_ms: z.number().int().min(0).max(86_400_000),
  checks: z.array(z.enum(trialSteps)).max(trialSteps.length),
  cleaned: z.boolean(),
  portal_required: z.literal(false),
  public_reachability_tested: z.literal(false),
}).refine(row => {
  const n = row.checks.length
  if (row.checks.some((step, i) => step !== trialSteps[i])) return false
  if (row.family === 'unavailable') {
    return !row.passed && !n && !row.cleaned && row.stopped_at === 'loopback_unavailable'
  }
  if (row.passed) return row.cleaned && n === trialSteps.length && row.stopped_at === null
  return n === trialSteps.length
    ? !row.cleaned && row.stopped_at === 'shutdown'
    : row.stopped_at === trialSteps[n]
})

export type TrialReport = z.infer<typeof schema>

export function decodeTrialReport(bytes: Uint8Array): TrialReport {
  if (!bytes.length || bytes.length > MAX_TRIAL_BYTES) throw new Error('报告大小无效')
  const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
  const raw: unknown = JSON.parse(text)
  checkJsonStructure(text, true)
  return schema.parse(raw)
}
