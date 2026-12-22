import { expect, test, type Page } from '@playwright/test'
import { execFileSync, type ChildProcess } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { runPythonFixture } from './python-fixture'
import { binaryDirectory, core, start, stop, suffix } from './rust-fixture'

test.use({ trace: 'off', screenshot: 'off', video: 'off' })

test('account-bound survey survives lost confirmation and leader loss and fences a revoked device', async ({ page, browser }) => {
  test.setTimeout(180000)
  const temporary = mkdtempSync(join(tmpdir(), 'wrp-browser-account-'))
  const processes: ChildProcess[] = []
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const other = await context.newPage()
  const origin = new URL(String(test.info().project.use.baseURL)).origin
  const fixture = (...args: string[]) =>
    runPythonFixture(join(core, 'tools/fixtures/create_browser_replica_fixture.py'), [temporary, ...args])
  const native = (name: string, command: unknown) =>
    JSON.parse(execFileSync(join(binaryDirectory, 'wrp-account-client' + suffix), [join(temporary, name + '.json')], {
      input: JSON.stringify(command), windowsHide: true, stdio: 'pipe', timeout: 18000,
    }).toString())
  const control = (actor: number, key: number, command: unknown) => ({
    Control: { account: Array(32).fill(actor), intent: {
      operation: Array(16).fill(key), expected_epoch: 0, command,
    } },
  })
  const hosts = new Map<number, ChildProcess>()
  const leader = () => {
    for (const id of hosts.keys()) {
      try { if (native('two-direct-' + id, 'Probe').Leader) return id } catch { /* election */ }
    }
    return 0
  }
  const connect = async (client: Page, ready: { address: string, capability?: string }) => {
    await client.getByLabel('环礁本机客户端地址').fill('http://' + ready.address)
    await client.getByLabel('环礁私密会话口令').fill(ready.capability!)
    await client.getByRole('button', { name: '连接账户区域' }).click()
    await expect(client.getByRole('heading', { name: '共同恢复沧海环礁' })).toBeVisible({ timeout: 20000 })
  }
  try {
    fixture('--account')
    const endpoints = []
    for (const id of [2, 3, 1]) {
      const host = await start('wrp-account-replica', [
        join(temporary, 'voter-' + id + '.json'), ...(id === 1 ? ['--initialize'] : []),
      ])
      processes.push(host.process)
      hosts.set(id, host.process)
      endpoints.push({ id, address: host.ready.client_address!, policy: host.ready.enrollment_policy! })
    }
    fixture(endpoints[0].address, '2')
    fixture('--account-group', JSON.stringify(endpoints))
    await expect.poll(leader, { timeout: 35000 }).toBeGreaterThan(0)
    const bridges = []
    for (const [actor, name, client] of [[1, 'one', page], [2, 'two', other]] as const) {
      const key = Array.from(createHash('sha256').update(readFileSync(join(temporary, name + '.cert.der'))).digest())
      const add = control(actor, 1, { AddDevice: {
        device: Array(32).fill(actor), key, capabilities: ['pelagos.submit'], expires_at_unix: 4000000000,
      } })
      expect(native(name + '-controller', add).Decision.Controlled.outcome).toBe('DeviceAdded')
      const bridge = await start('wrp-account-companion', [join(temporary, name + '.json'), origin])
      bridges.push(bridge)
      processes.push(bridge.process)
      await client.goto('/account')
      await client.getByRole('link', { name: '进入账户共同调查 →' }).click()
      await connect(client, bridge.ready)
    }
    const requests: string[] = []
    await page.route('http://' + bridges[0].ready.address + '/request', async route => {
      if (route.request().method() !== 'POST') return route.continue()
      requests.push(route.request().postData()!)
      const response = await route.fetch()
      expect(response.ok()).toBeTruthy()
      await route.abort('failed')
    })
    await page.getByRole('button', { name: '西岸潮池采样' }).click()
    await expect(page.getByRole('button', { name: '查询原操作' })).toBeVisible({ timeout: 20000 })
    const stored = await page.evaluate(() => JSON.stringify(sessionStorage))
    expect(stored.includes(bridges[0].ready.capability!)).toBe(false)
    expect(stored.includes('wrp.pelagos.pending.v1')).toBe(true)
    const original = leader()
    expect(original).toBeGreaterThan(0)
    await stop(hosts.get(original)!)
    hosts.delete(original)
    await expect.poll(leader, { timeout: 35000 }).toBeGreaterThan(0)
    await page.reload()
    await connect(page, bridges[0].ready)
    await expect(page.getByText('共同调查进度 1 / 6')).toBeVisible()
    await expect(page.getByText('已在副本组历史中确认原操作。')).toBeVisible()
    expect(requests).toHaveLength(1)
    expect(await page.evaluate(() => sessionStorage.length)).toBe(0)
    await other.getByRole('button', { name: '同步调查' }).click()
    await other.getByRole('button', { name: '西岸潮池恢复' }).click()
    await expect(other.getByText('共同调查进度 2 / 6')).toBeVisible({ timeout: 20000 })
    const download = other.waitForEvent('download')
    await other.getByRole('button', { name: '导出已确认的调查记录' }).click()
    const exported = readFileSync(await (await download).path())
    expect(await other.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    const revoked = control(1, 3, { RevokeDevice: { device: Array(32).fill(1) } })
    expect(native('one-controller', revoked).Decision.Controlled.outcome).toBe('DeviceRevoked')
    await page.getByRole('button', { name: '同步调查' }).click()
    await expect(page.getByText(/无法同步账户区域/)).toBeVisible({ timeout: 20000 })
    await expect(page.getByRole('button', { name: '东岸浅滩采样' })).toBeDisabled()
    await page.close()
    await other.close()
    for (const bridge of bridges) await stop(bridge.process)
    const state = native('two', 'Snapshot').Snapshot
    expect(state.history.map((x: { actor: number[] }) => x.actor[0])).toEqual([1, 2])
    expect(JSON.parse(exported.toString()).history).toEqual(state.history)
    const replay = execFileSync(join(binaryDirectory, 'wrp-pelagos' + suffix), ['replay', '42'], {
      input: exported, windowsHide: true, stdio: 'pipe', timeout: 10000,
    })
    expect(JSON.parse(replay.toString()).revision).toBe(2)
    expect(native('one', 'Snapshot')).toEqual({ Decision: 'Denied' })
  } finally {
    await context.close()
    for (const child of processes.reverse()) await stop(child)
    if (dirname(temporary) !== tmpdir() || !temporary.startsWith(join(tmpdir(), 'wrp-browser-account-'))) {
      throw new Error('Unexpected fixture directory')
    }
    rmSync(temporary, { recursive: true, force: true })
  }
})
