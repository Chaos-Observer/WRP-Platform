import { z } from 'zod'
import { LoopbackTransport } from '../../protocol/loopback'
import { applySurvey, restoreSurvey, surveyIntent, type SurveyIntent } from './pelagos'

const fields = surveyIntent.shape
const grant = {
  account: fields.actor, device: fields.actor,
  epoch: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  enrollment: fields.operation, seed: fields.seed,
}
const viewSchema = z.strictObject({
  profile: z.literal('account-pelagos-raft-host/1'),
  world: fields.actor, ...grant, history: z.array(surveyIntent).max(6),
})
const snapshot = z.strictObject({ Snapshot: viewSchema })
const submit = z.strictObject({
  Submit: z.strictObject({
    ...grant, operation: fields.operation, site: fields.site,
    action: fields.action, expected_revision: z.number().int().min(0).max(5),
  }),
})
const answer = z.strictObject({
  Decision: z.union([
    z.enum(['Denied', 'Capacity']),
    z.strictObject({ Rejected: z.enum(['Invalid', 'WrongRegion', 'Conflict', 'Stale', 'Occupied', 'NeedsSample']) }),
    z.strictObject({ Applied: z.strictObject({ revision: z.number().int().min(1).max(6), replayed: z.boolean() }) }),
  ]),
})
export type AccountView = z.infer<typeof viewSchema>
type Change = z.infer<typeof submit>['Submit']
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
export type Resolution = 'current' | 'confirmed' | 'displaced' | 'unknown' | 'rejected'
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
const access = ({ account, device, epoch, enrollment, seed }: AccountView | Change) =>
  ({ account, device, epoch, enrollment, seed })
function binding(view: AccountView) {
  return 'wrp.pelagos.pending.v1.' + JSON.stringify([view.profile, view.world, access(view)])
}
function eventFor(change: Change): SurveyIntent {
  const { account, operation, seed, site, action, expected_revision } = change
  return surveyIntent.parse({ actor: account, operation, seed, site, action, expected_revision })
}

export class AccountSurvey {
  private readonly transport: LoopbackTransport
  private readonly store: Store
  private current: AccountView | null = null
  private outstanding: { change: Change; bytes: string } | null = null
  private busy = false
  private fresh = false

  constructor(address: string, capability: string, store: Store, fetcher: typeof fetch = fetch) {
    this.transport = new LoopbackTransport(address, capability, fetcher)
    this.store = store
  }
  get view() { return this.current && structuredClone(this.current) }
  get pending() { return this.outstanding && structuredClone(this.outstanding.change) }
  get synchronized() { return this.fresh }

  private async exclusive(work: () => Promise<Resolution>) {
    if (this.busy) throw new Error('正在同步调查')
    this.busy = true
    try { return await work() }
    catch (error) {
      this.fresh = false
      throw error
    } finally { this.busy = false }
  }

  // The snapshot is an append-only, bounded history. A later entry in the
  // requested slot rules out the old conditional write. An empty slot cannot.
  private async inspect(): Promise<Resolution> {
    const { Snapshot: next } = snapshot.parse(await this.transport.read('/session', undefined, true))
    next.history = restoreSurvey(next.seed, next.history)
    const key = binding(next)
    if (this.current) {
      const previous = this.current.history
      if (binding(this.current) !== key || !same(previous, next.history.slice(0, previous.length))) {
        throw new Error('设备登记或调查历史已改变')
      }
    } else {
      const bytes = this.store.getItem(key)
      if (bytes !== null) {
        if (bytes.length > 4096) throw new Error('待确认记录超出预算')
        const request = submit.parse(JSON.parse(bytes))
        const change = request.Submit
        if (JSON.stringify(request) !== bytes || !same(access(next), access(change))
          || change.expected_revision > next.history.length) throw new Error('原操作与授权不符')
        // Validate against the prefix seen at submission, before considering later writes.
        applySurvey(next.seed, next.history.slice(0, change.expected_revision), eventFor(change))
        this.outstanding = { change, bytes }
      }
    }
    this.current = next
    this.fresh = true
    if (!this.outstanding) return 'current'
    const change = this.outstanding.change
    const recorded = next.history[change.expected_revision]
    if (!recorded) return 'unknown'
    this.clear()
    return same(recorded, eventFor(change)) ? 'confirmed' : 'displaced'
  }

  private clear() {
    this.store.removeItem(binding(this.current!))
    this.outstanding = null
  }

  refresh() { return this.exclusive(() => this.inspect()) }

  submit(site: number, action: SurveyIntent['action'], revision: number) {
    return this.exclusive(async () => {
      const view = this.current
      if (!view || !this.fresh || this.outstanding) throw new Error('请先同步原操作')
      const request = submit.parse({ Submit: {
        ...access(view), operation: Array.from(crypto.getRandomValues(new Uint8Array(16))),
        site, action, expected_revision: revision,
      } })
      const change = request.Submit
      applySurvey(view.seed, view.history, eventFor(change))
      const bytes = JSON.stringify(request)
      const key = binding(view)
      if (this.store.getItem(key) !== null) throw new Error('该设备有未决操作')
      this.store.setItem(key, bytes)
      this.outstanding = { bytes, change }
      return this.send(false)
    })
  }

  retry() {
    return this.exclusive(async () => {
      if (!this.outstanding) throw new Error('没有待确认操作')
      // A fresh grant is mandatory even for a byte-identical retry.
      const resolution = await this.inspect()
      return resolution === 'unknown' ? this.send(true) : resolution
    })
  }

  private async send(retrying: boolean): Promise<Resolution> {
    const { bytes, change } = this.outstanding!
    const { Decision: result } = answer.parse(await this.transport.read('/request', bytes, true))
    if (typeof result === 'object' && 'Applied' in result) {
      if (result.Applied.revision !== change.expected_revision + 1) throw new Error('回执版本不符')
      // Do not display success or release the original bytes on an acknowledgment alone.
      return this.inspect()
    }
    if (!retrying) {
      this.clear()
      this.fresh = false
      return 'rejected'
    }
    // An earlier attempt might have succeeded before revocation or a lost response.
    return this.inspect()
  }
}
