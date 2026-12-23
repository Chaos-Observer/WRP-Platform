import { expect, test, type Page } from '@playwright/test'
import { execFileSync, type ChildProcess } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { runPythonFixture } from './python-fixture'
import { binaryDirectory, core, start, stop, suffix } from './rust-fixture'

test.use({ trace: 'off', screenshot: 'off', video: 'off' })
const id = (n: number) => Array(32).fill(n)
const operation = (n: number) => Array(16).fill(n)
const btn = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

test('account inventory survives a lost receipt, leader loss, revocation and same-key re-enrollment', async ({
  page, browser,
}) => {
  test.setTimeout(180000)
  const root = mkdtempSync(join(tmpdir(), 'wrp-browser-inventory-'))
  const processes: ChildProcess[] = []
  const hosts = new Map<number, ChildProcess>()
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const other = await context.newPage()
  const origin = new URL(String(test.info().project.use.baseURL)).origin
  const fixture = (...args: string[]) =>
    runPythonFixture(join(core, 'tools/fixtures/create_browser_replica_fixture.py'), [root, ...args])
  const native = (name: string, body: unknown, args: string[] = []) =>
    JSON.parse(execFileSync(join(binaryDirectory, 'wrp-account-assets-client' + suffix),
      [join(root, name + '.json'), ...args], {
        input: JSON.stringify(body), windowsHide: true, stdio: 'pipe', timeout: 16000,
      }).toString())
  const leader = () => {
    for (const i of hosts.keys()) {
      try { if (native('two-direct-' + i, 'Probe').Leader) return i } catch { /* election */ }
    }
    return 0
  }
  const control = (key: number, command: unknown) => ({
    Control: { account: id(1), intent: { operation: operation(key), expected_epoch: 0, command } },
  })
  const grant = (name: string, device: number, key: number, capabilities: string[]) => {
    const pin = Array.from(createHash('sha256').update(readFileSync(join(root, name + '.cert.der'))).digest())
    const body = control(key, { AddDevice: { device: id(device), key: pin, capabilities, expires_at_unix: 4000000000 } })
    expect(native('one-controller', body).Controlled.outcome).toBe('DeviceAdded')
  }
  const connect = async (client: Page, name: string) => {
    const bridge = await start('wrp-asset-companion', ['--account-assets', join(root, name + '.json'), origin])
    processes.push(bridge.process)
    await client.goto('/assets')
    await client.getByLabel('资产客户端地址').fill('http://' + bridge.ready.address)
    await client.getByLabel('资产会话口令').fill(bridge.ready.capability!)
    await btn(client, '连接本人资产节点').click()
    await expect(client.getByTestId('asset-access')).toBeVisible({ timeout: 20000 })
    return bridge
  }
  try {
    fixture('--account-assets')
    const endpoints = []
    for (const i of [2, 3, 1]) {
      const host = await start('wrp-account-assets-replica', [
        join(root, 'voter-' + i + '.json'), ...(i === 1 ? ['--initialize'] : []),
      ])
      hosts.set(i, host.process)
      processes.push(host.process)
      endpoints.push({ id: i, address: host.ready.client_address!, policy: host.ready.enrollment_policy! })
    }
    fixture(endpoints[0].address, '2')
    fixture('--account-assets-group', JSON.stringify(endpoints))
    await expect.poll(leader, { timeout: 35000 }).toBeGreaterThan(0)
    grant('one', 1, 1, ['assets.read', 'assets.spend', 'assets.issue'])
    grant('one-reader', 3, 2, ['assets.read'])
    const writer = await connect(page, 'one')
    const reader = await connect(other, 'one-reader')
    await expect(other.getByTestId('asset-access')).toContainText('只读设备')
    await expect(page.getByTestId('asset-access')).toContainText('可发行')
    const reads = { Balance: { item: 'survey-alloy' } }
    const send = async (bridge: typeof reader, command: unknown, policy = endpoints[0].policy) => {
      const response = await page.request.post('http://' + bridge.ready.address + '/request', {
        headers: { Origin: origin, Authorization: 'Bearer ' + bridge.ready.capability },
        data: { profile: 'account-assets-raft-host/1', enrollment_policy: policy, command },
      })
      return response.status()
    }
    const revoke = control(3, { RevokeDevice: { device: id(1) } })
    expect(await send(writer, revoke)).toBe(403)
    expect(await send(writer, reads, id(7))).toBe(403)
    await btn(page, '读取本人资产余额').click()
    await expect(page.getByTestId('asset-available')).toHaveText('0')
    await page.getByLabel('数量', { exact: true }).fill('9007199254740993')
    await page.getByLabel('目标主体').fill('01'.repeat(32))
    let submits = 0
    await page.route('http://' + writer.ready.address + '/request', async route => {
      if (route.request().method() !== 'POST' || !route.request().postDataJSON().command.Submit)
        return route.continue()
      submits++
      const response = await route.fetch()
      expect(response.ok()).toBe(true)
      await route.abort('failed')
    })
    await btn(page, '发行测试物品').click()
    await expect(btn(page, '导出原操作复核文件')).toBeEnabled({ timeout: 20000 })
    const download = page.waitForEvent('download')
    await btn(page, '导出原操作复核文件').click()
    const file = readFileSync(await (await download).path())
    const parsed = JSON.parse(file.toString())
    expect(Object.keys(parsed).sort()).toEqual(['enrollment_policy', 'original', 'profile'])
    expect(parsed.profile).toBe('wrp-account-asset-recovery/1')
    expect(file.includes(writer.ready.capability!)).toBe(false)
    expect(parsed.original.action.Issue.quantity).toBe('9007199254740993')
    expect(await send(reader, { Submit: parsed.original })).toBe(403)
    expect(await send(reader, { Lookup: { ...parsed.original, account: id(2) } })).toBe(403)
    expect(await send(writer, { Submit: { ...parsed.original, grant: native('one-reader', 'Access').Access.grant } })).toBe(403)
    // A second authorized view opens page one, then a writer changes the ledger
    // before page two. Never append a new revision to stale page one.
    const addHolding = (revision: number) => native('one', { Submit: {
      ...parsed.original, operation: operation(30 + revision), expected_revision: String(revision),
      action: { Issue: { to: id(1), item: '材料-' + revision, quantity: String(revision) } },
    } })
    for (let revision = 1; revision <= 6; revision++)
      expect(addHolding(revision).Confirmed.decision.revision).toBe(String(revision + 1))
    await btn(other, '刷新持仓').click()
    await expect(other.getByTestId('asset-inventory')).toContainText('本页 6 种')
    await expect(btn(other, '下一页持仓')).toBeEnabled()
    expect(addHolding(7).Confirmed.decision.revision).toBe('8')
    await btn(other, '下一页持仓').click()
    await expect(other.getByRole('alert')).toContainText('持仓在翻页期间已更新')
    await expect(other.getByTestId('asset-inventory')).toHaveCount(0)
    await btn(other, '刷新持仓').click()
    await expect(other.getByTestId('asset-inventory')).toContainText('版本 8')
    await btn(other, '下一页持仓').click()
    await expect(other.getByTestId('asset-inventory')).toContainText('本页 2 种')
    await expect(btn(other, '读取 材料-7 余额')).toBeVisible()
    await expect(btn(other, '下一页持仓')).toHaveCount(0)
    const lost = leader()
    expect(lost).toBeGreaterThan(0)
    await stop(hosts.get(lost)!)
    hosts.delete(lost)
    await expect.poll(leader, { timeout: 35000 }).toBeGreaterThan(0)
    expect(native('one-controller', revoke).Controlled.outcome).toBe('DeviceRevoked')
    expect(await send(writer, reads)).toBe(403)
    await btn(page, '刷新持仓').click()
    await expect(page.getByRole('heading', { name: '资产会话已失效' })).toBeVisible()
    await expect(btn(page, '读取本人资产余额')).toBeDisabled()
    await expect(btn(page, '按原字节重试资产操作')).toBeDisabled()
    await expect(btn(page, '导出原操作复核文件')).toBeEnabled()
    await expect(page.getByTestId('asset-access')).toHaveCount(0)
    grant('one', 1, 4, ['assets.read'])
    expect(await send(writer, reads)).toBe(403)
    await btn(page, '断开资产连接').click()
    const replacement = await connect(page, 'one')
    await expect(btn(page, '按原字节重试资产操作')).toBeDisabled()
    await btn(page, '查询原资产操作').click()
    await expect(page.getByTestId('asset-status')).toContainText('只读复核通过')
    await expect(page.getByTestId('asset-inventory')).toContainText('9007199254740993')
    await other.getByText('只读复核其他设备的操作').click()
    await other.getByLabel('选择账户资产复核文件').setInputFiles({
      name: 'original.json', mimeType: 'application/json', buffer: file,
    })
    await expect(other.getByTestId('asset-status')).toContainText('只读复核通过')
    await btn(other, '读取 survey-alloy 余额').click()
    await expect(other.getByTestId('asset-available')).toHaveText('9007199254740993')
    await expect(btn(other, '发行测试物品')).toHaveCount(0)
    await expect(btn(other, '预留物品')).toBeDisabled()
    expect(await other.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    expect(await other.evaluate(() => sessionStorage.length)).toBe(0)
    expect(submits).toBe(1)
    await other.close()
    await page.close()
    for (const bridge of [writer, reader, replacement]) await stop(bridge.process)
    const journal = ['--journal', join(root, 'reader.sqlite')]
    const confirmed = native('one-reader', parsed, [...journal, '--recover-file']).Confirmed
    expect(confirmed.original).toEqual(parsed.original)
    expect(confirmed.decision).toMatchObject({ outcome: 'Issued', replayed: true, revision: '1' })
    expect(native('one-reader', parsed.original.operation, [...journal, '--export'])).toEqual(parsed)
    expect(native('one-reader', reads).Balance).toMatchObject({ available: '9007199254740993', revision: '8' })
    const ledger = native('one-reader', { Inventory: { limit: 16, cursor: null } }).Inventory
    expect(ledger.items).toHaveLength(8)
    expect(ledger.next).toBeNull()
  } finally {
    await context.close()
    for (const child of processes.reverse()) await stop(child)
    if (dirname(root) !== tmpdir() || !root.startsWith(join(tmpdir(), 'wrp-browser-inventory-')))
      throw new Error('Unexpected fixture directory')
    rmSync(root, { recursive: true, force: true })
  }
})
