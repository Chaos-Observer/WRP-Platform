import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, it, expect } from 'vitest'
import { decodeTrialReport, MAX_TRIAL_BYTES, trialSteps } from './trialReport'

const spec = JSON.parse(readFileSync(resolve('../WRP/specs/validation/trial-report-v1.json'), 'utf8'))
const valid = {
  schema: 'wrp-trial/1', passed: true, runtime_version: '0.1.0-alpha.11',
  source_revision: 'a'.repeat(40), stopped_at: null, profile: 'helios-raft-host/2',
  replication: 'wrp-raft-quic-alpha/2', scope: 'loopback', transport: 'QUIC',
  family: 'IPv6', physical_hosts: 1, voters: 3, operators: 1, failure_model: 'crash',
  os: 'windows', arch: 'x86_64', duration_ms: 6543, checks: trialSteps, cleaned: true,
  portal_required: false, public_reachability_tested: false,
}
const bytes = (text: string) => new TextEncoder().encode(text)
const read = (patch: object = {}) => decodeTrialReport(bytes(JSON.stringify({ ...valid, ...patch })))

describe('offline trial observations', () => {
  it('agrees with the pinned Rust report schema and reads IPv4, IPv6 and unsupported hosts', () => {
    expect(Object.keys(valid).sort()).toEqual([...spec.required].sort())
    expect(trialSteps).toEqual(spec.properties.checks.prefixItems.map((s: { const: string }) => s.const))
    for (const [key, value] of Object.entries(valid)) {
      if ('const' in spec.properties[key]) expect(value).toEqual(spec.properties[key].const)
    }
    expect(read()).toEqual(valid)
    expect(read({ family: 'IPv4', source_revision: null }).passed).toBe(true)
    expect(read({ family: 'unavailable', checks: [], cleaned: false,
      passed: false, stopped_at: 'loopback_unavailable' }).checks).toEqual([])
  })

  it('allows failure exactly at the first unfinished check or during cleanup', () => {
    trialSteps.forEach((step, i) => {
      const patch = { passed: false, checks: trialSteps.slice(0, i), stopped_at: step }
      expect(read(patch).checks).toHaveLength(i)
      expect(() => read({ ...patch, stopped_at: trialSteps[(i + 1) % trialSteps.length] })).toThrow()
    })
    expect(read({ passed: false, stopped_at: 'shutdown', cleaned: false }).passed).toBe(false)
    expect(() => read({ passed: false, stopped_at: 'shutdown' })).toThrow()
  })

  it('refuses unexpected metadata, claims of wider coverage and inconsistent outcomes', () => {
    for (const patch of [
      { comment: 'user data' }, { family: 'unavailable' }, { cleaned: false }, { checks: [] },
      { runtime_version: '1.0.0\n' }, { source_revision: 'f'.repeat(39) }, { scope: 'public' },
      { profile: 'helios-raft-host/1' }, { public_reachability_tested: true }, { physical_hosts: 3 },
      { voters: true }, { checks: [...trialSteps].reverse() }, { duration_ms: 86400001 },
      { stopped_at: 'shutdown' }, { passed: false }, { portal_required: true },
    ]) expect(() => read(patch)).toThrow()
  })

  it('refuses duplicate fields, fractional or exponent counters, oversized and non UTF-8 input', () => {
    const text = JSON.stringify(valid)
    for (const data of [
      bytes(text.replace('{', '{"pa\\u0073sed":false,')),
      bytes(text.replace('6543', '6543.0')), bytes(text.replace('6543', '6543e0')),
      bytes(text.padEnd(MAX_TRIAL_BYTES + 1)), bytes('\uFEFF' + text), Uint8Array.of(255),
    ]) expect(() => decodeTrialReport(data)).toThrow()
    expect(decodeTrialReport(bytes(text.padEnd(MAX_TRIAL_BYTES)))).toEqual(valid)
  })
})
