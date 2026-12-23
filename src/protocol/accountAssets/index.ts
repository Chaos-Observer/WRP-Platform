import { AssetClient, assetItem, type AssetAction, type AssetBalance } from '../assets'
import { CompanionStatusError, LoopbackTransport } from '../loopback'
import {
  balanceReply, bounded, browserInput, cursor, description, inventoryReply, loadRecovery, original, profile,
  result, same, serializeRecovery, verifyConfirmation, verifyCursor, verifyPage,
  type AccountSession, type Cursor, type Inventory, type Original,
} from './wire'

export type { Inventory } from './wire'

export class InventorySessionEnded extends Error {
  constructor() {
    super('设备授权已变化或会话已过期。请保留待确认原件，并用获准设备重新连接。')
  }
}

export class StaleInventory extends Error {
  constructor() {
    super('持仓在翻页期间已更新，请从第一页重新读取。')
  }
}

export async function connectAssets(address: string, token: string, fetcher: typeof fetch = fetch) {
  const transport = new LoopbackTransport(address, token, fetcher)
  const session = await transport.read('/session', undefined, true, 16384)
  if (session && typeof session === 'object' && 'host_profile' in session && session.host_profile === profile)
    return AccountAssetClient.fromSession(transport, session)
  return AssetClient.fromSession(transport, session)
}

const key = (bytes: number[]) => bytes.join('.')

// One tab keeps its exact original across reloads, including a device rotation.
// Imported files are only read by lookupFile and never become pending writes.
export class AccountAssetClient {
  private readonly storage: string
  private pendingFile: string | null
  private resolving = false
  private minimum = 0n
  private ended = false
  private observed = new Map<string, AssetBalance>()
  private constructor(
    private readonly transport: LoopbackTransport,
    readonly session: AccountSession,
  ) {
    this.storage = ['wrp-account-assets-pending/1', key(session.world), key(session.actor),
      key(session.enrollment_policy)].join('/')
    this.pendingFile = sessionStorage.getItem(this.storage)
    if (this.pendingFile !== null) {
      const restored = loadRecovery(this.pendingFile, session)
      if (serializeRecovery(restored, session) !== this.pendingFile) throw new Error('资产原件格式不匹配')
    }
  }
  static fromSession(transport: LoopbackTransport, raw: unknown) {
    return new AccountAssetClient(transport, description.parse(raw))
  }
  static async connect(address: string, token: string, fetcher: typeof fetch = fetch) {
    const transport = new LoopbackTransport(address, token, fetcher)
    return AccountAssetClient.fromSession(transport, await transport.read('/session', undefined, true, 16384))
  }
  get pending() {
    return this.pendingFile !== null
  }
  get canRetry() {
    if (this.ended || !this.pendingFile) return false
    const request = loadRecovery(this.pendingFile, this.session)
    return same(request.grant, this.session.grant) && this.authorized(request.action)
  }
  private authorized(action: AssetAction) {
    return 'Issue' in action ? this.session.issue : this.session.spend
  }
  recoveryFile() {
    if (!this.pendingFile || sessionStorage.getItem(this.storage) !== this.pendingFile)
      throw new Error('本页待确认资产原件已变化，请重新连接')
    return this.pendingFile
  }
  private async request(command: unknown) {
    const input = browserInput(this.session, { profile, enrollment_policy: this.session.enrollment_policy, command })
    const bytes = bounded(JSON.stringify(input))
    if (this.ended) throw new InventorySessionEnded()
    try {
      return await this.transport.read('/request', bytes, true, 16384)
    } catch (error) {
      if (error instanceof CompanionStatusError && error.status === 403) {
        this.ended = true
        throw new InventorySessionEnded()
      }
      throw error
    }
  }
  private observe(revision: string, balances: AssetBalance[]) {
    if (BigInt(revision) < this.minimum) throw new Error('资产版本倒退，请重新读取')
    for (const balance of balances) {
      const seen = this.observed.get(balance.item)
      if (seen && seen.revision === revision && !same(seen, balance))
        throw new Error('节点返回同版本冲突余额')
    }
    this.minimum = BigInt(revision)
    for (const balance of balances) this.observed.set(balance.item, structuredClone(balance))
  }
  async balance(name: string): Promise<AssetBalance> {
    const reply = balanceReply.parse(await this.request({ Balance: { item: assetItem.parse(name) } })).Balance
    if (reply.item !== name || !same(reply.actor, this.session.actor) || reply.may_issue !== this.session.issue ||
        BigInt(reply.available) + BigInt(reply.reserved) > 18446744073709551615n)
      throw new Error('资产账户、数量、物品或发行权限不匹配')
    this.observe(reply.revision, [reply])
    return reply
  }
  async inventory(from: Cursor | null = null, limit = 6): Promise<Inventory> {
    if (!Number.isInteger(limit) || limit < 1 || limit > this.session.maximum_page)
      throw new Error('持仓每页限 1 至 16 种物品')
    const after = cursor.nullable().parse(from)
    if (after) verifyCursor(after, this.session)
    const reply = inventoryReply.parse(await this.request({ Inventory: { limit, cursor: after } }))
    if ('Rejected' in reply) {
      if (after && typeof reply.Rejected === 'object') {
        const { expected, actual } = reply.Rejected.Stale
        if (expected === after.revision && BigInt(actual) > BigInt(expected) && BigInt(actual) <= 256n) {
          if (BigInt(actual) > this.minimum) this.minimum = BigInt(actual)
          throw new StaleInventory()
        }
      }
      throw new Error('节点拒绝读取本页持仓，请核对设备授权')
    }
    const page = reply.Inventory
    verifyPage(page, this.session, limit, after)
    this.observe(page.revision, page.items.map(row => ({
      item: row.item, actor: this.session.actor, revision: page.revision,
      available: row.available, reserved: row.reserved, may_issue: this.session.issue,
    })))
    return page
  }
  async submit(revision: string, action: AssetAction) {
    if (this.ended) throw new InventorySessionEnded()
    if (this.pending || this.resolving || sessionStorage.getItem(this.storage) !== null)
      throw new Error('请先恢复原资产操作')
    const { actor, world, grant } = this.session
    const request = original.parse({
      world, account: actor, grant, operation: Array.from(crypto.getRandomValues(new Uint8Array(16))),
      expected_revision: revision, action,
    })
    if (!this.authorized(request.action)) throw new Error('设备未获得本次资产操作权限')
    if (BigInt(revision) < this.minimum || BigInt(revision) > 256n) throw new Error('请重新读取当前余额')
    const file = serializeRecovery(request, this.session)
    sessionStorage.setItem(this.storage, file)
    this.pendingFile = file
    return this.resolve(false)
  }
  private async verdict(request: Original, lookup: boolean) {
    const reply = result.parse(await this.request(lookup ? { Lookup: request } : { Submit: request }))
    if (reply === 'Unconfirmed' && lookup)
      return { final: false, message: '尚未查到原资产操作，请保留原件，稍后复核' }
    if (typeof reply === 'string') throw new Error('资产结果仍未确认，请保留原件')
    if ('Rejected' in reply) {
      const reason = reply.Rejected
      if (reason === 'KeyConflict') throw new Error('操作号与另一笔请求冲突，请保留并核对原件')
      if (lookup) throw new Error('复核未能确认操作，请保留原件并核对设备授权')
      if (typeof reason === 'object') {
        const { expected, actual } = reason.Stale
        if (expected !== request.expected_revision || actual === expected || BigInt(actual) > 256n)
          throw new Error('版本冲突回复与原操作不匹配')
        if (BigInt(actual) > this.minimum) this.minimum = BigInt(actual)
      }
      return { final: true, message: '资产操作被拒绝 · ' + JSON.stringify(reason) }
    }
    const at = verifyConfirmation(reply.Confirmed, request, lookup)
    if (at > this.minimum) this.minimum = at
    return { final: true, message: (lookup ? '只读复核通过' : '多数派已确认资产操作') + ' · 版本 ' + at }
  }
  async lookupFile(text: string) {
    const request = loadRecovery(text, this.session)
    const verdict = await this.verdict(request, true)
    return verdict.message
  }
  async resolve(lookup: boolean) {
    if (this.resolving || !this.pending) throw new Error('无可恢复的资产操作')
    if (!lookup && !this.canRetry) throw new Error('设备授权已变化，只能查询原件')
    this.resolving = true
    try {
      const request = loadRecovery(this.recoveryFile(), this.session)
      const verdict = await this.verdict(request, lookup)
      if (verdict.final) {
        this.recoveryFile()
        sessionStorage.removeItem(this.storage)
        this.pendingFile = null
      }
      return verdict.message
    } finally {
      this.resolving = false
    }
  }
}
