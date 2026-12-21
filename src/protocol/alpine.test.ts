import { beforeEach, afterEach, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { SurveyClient, alpineResponseSchema, alpineSnapshotSchema, alpineSubmissionSchema } from './alpine'

const actor = Array(32).fill(1)
const other = Array(32).fill(2)
const session = { host_profile:'alpine-raft-host/1', world:Array(32).fill(7), actor, enrollment_policy:Array(32).fill(9) }
const view = { revision:1, tick:'8', players:[[actor,{x:0,z:0}]],calibrated:[],uploaded_by:null }
const ready = (body: unknown) => new Response(JSON.stringify(body), {status:200})
function serve(replies: unknown[]) {
  return vi.stubGlobal('fetch',vi.fn(async () => {
    const next = replies.shift()
    if (next instanceof Error) throw next
    return ready(next)
  }))
}
beforeEach(() => sessionStorage.clear())
afterEach(() => vi.unstubAllGlobals())

it('shares Submit wire examples with Rust and rejects invalid actions or operation bindings', () => {
  const vectors = JSON.parse(readFileSync(resolve('../WRP/specs/alpine-station/vectors.json'),'utf8'))
  for (const input of vectors.valid.filter((item: {request?: {Submit?: unknown}}) => item.request?.Submit)) expect(alpineSubmissionSchema.safeParse(input).success).toBe(true)
  for (const {name: _name,...input} of vectors.invalid) expect(alpineSubmissionSchema.safeParse(input).success).toBe(false)
})
it('rejects unregistered contributors, duplicate players, incomplete upload and invalid geometry', () => {
  expect(alpineSnapshotSchema.safeParse(view).success).toBe(true)
  for (const change of [
    {players:[...view.players,...view.players]},
    {calibrated:[other]},
    {uploaded_by:actor},
    {players:[[actor,{x:4200,z:-5000}]]},
    {tick:'01'},
    {revision:4097},
  ]) expect(alpineSnapshotSchema.safeParse({...view,...change}).success).toBe(false)
})
it('keeps original bytes across lost acknowledgements and missing lookup and prevents concurrent retries', async () => {
  serve([session,new Error('offline'),{Found:null},{Applied:{revision:'1',tick:'8',replayed:true}}])
  const client = await SurveyClient.connect('http://127.0.0.1:9000','a'.repeat(64))
  await expect(client.submit(0,'Join')).rejects.toThrow('offline')
  expect(client.pending).toBe(true)
  const stored = sessionStorage.getItem(sessionStorage.key(0)!)!
  const record = JSON.parse(stored)
  expect(record).toMatchObject({host_profile:session.host_profile,world:session.world,actor:session.actor,enrollment_policy:session.enrollment_policy})
  const originalBytes = record.bytes
  await client.resolve(true)
  expect(client.pending).toBe(true)
  expect(sessionStorage.getItem(sessionStorage.key(0)!)).toBe(stored)
  const retry = client.resolve(false)
  await expect(client.resolve(false)).rejects.toThrow('正在恢复')
  await retry
  expect(client.pending).toBe(false)
  const calls = vi.mocked(fetch).mock.calls
  expect(calls[1][1]?.body).toBe(originalBytes)
  expect(calls[3][1]?.body).toBe(originalBytes)
})
it('does not send until browser persistence succeeds and rejects a copied record under a different policy', async () => {
  serve([session])
  const client = await SurveyClient.connect('http://127.0.0.1:9000','a'.repeat(64))
  const setItem = vi.spyOn(Storage.prototype,'setItem').mockImplementation(() => {throw new Error('quota')})
  await expect(client.submit(0,'Join')).rejects.toThrow('quota')
  expect(client.pending).toBe(false)
  expect(fetch).toHaveBeenCalledTimes(1)
  setItem.mockRestore()
  serve([new Error('offline')])
  await expect(client.submit(0,'Join')).rejects.toThrow()
  const stored = sessionStorage.getItem(sessionStorage.key(0)!)!
  serve([{...session,enrollment_policy:Array(32).fill(8)}])
  const foreignPolicy = Array(32).fill(8)
  const foreignKey = ['wrp-alpine/1',session.world.join('.'),actor.join('.'),foreignPolicy.join('.')].join('/')
  sessionStorage.setItem(foreignKey,stored)
  await expect(SurveyClient.connect('http://127.0.0.1:9000','a'.repeat(64))).rejects.toThrow('不匹配')
})
it('rejects rollback, replacement of previous contributors and changes at the same business revision', async () => {
  const newer = {...view,revision:2,tick:'9',calibrated:[actor]}
  for (const invalid of [view,{...newer,calibrated:[other],players:[...view.players,[other,{x:0,z:0}]]},{...newer,players:[[actor,{x:250,z:0}]]}]) {
    serve([session,{Snapshot:newer},{Snapshot:invalid}])
    const client = await SurveyClient.connect('http://127.0.0.1:9000','a'.repeat(64))
    const observed = await client.snapshot()
    observed.revision=0
    await expect(client.snapshot()).rejects.toThrow()
  }
})
it('retains pending bytes on a malformed or mismatched confirmation', async () => {
  serve([session,{Applied:{revision:'7',tick:'8',replayed:false}}])
  const client = await SurveyClient.connect('http://127.0.0.1:9000','a'.repeat(64))
  await expect(client.submit(0,'Join')).rejects.toThrow('版本不匹配')
  expect(client.pending).toBe(true)
})

it('accepts only strict protocol response variants and preserves pending bytes on ambiguous replies', async () => {
  for (const invalid of [
    {Applied:{revision:'1',tick:'8',replayed:true},extra:true},
    {Rejected:'Stale',extra:true},
    {Found:null,extra:true},
    {Applied:{revision:'01',tick:'8',replayed:true}},
    {Rejected:'unknown'},
    {Unknown:true},
    null,
  ]) expect(alpineResponseSchema.safeParse(invalid).success).toBe(false)
  expect(alpineResponseSchema.safeParse('Invalid').success).toBe(true)
  expect(alpineResponseSchema.safeParse('Unavailable').success).toBe(true)
  expect(alpineResponseSchema.safeParse({Description:session}).success).toBe(true)
  expect(alpineResponseSchema.safeParse(session).success).toBe(false)

  for (const reply of ['Invalid','Unavailable',{Snapshot:view},{Description:session},{Found:null}]) {
    serve([session,reply])
    const client = await SurveyClient.connect('http://127.0.0.1:9000','a'.repeat(64))
    await expect(client.submit(0,'Join')).rejects.toThrow()
    expect(client.pending).toBe(true)
    expect(sessionStorage.getItem(sessionStorage.key(0)!)).not.toBeNull()
  }
})
