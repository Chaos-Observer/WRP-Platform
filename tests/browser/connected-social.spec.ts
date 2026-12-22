import { runPythonFixture } from './python-fixture'
import { expect, test, type Page } from '@playwright/test'
import { spawn, execFileSync, type ChildProcess } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve, join, dirname } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'

test.use({ trace: 'off', screenshot: 'off', video: 'off' })
const portal = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const core = resolve(portal, '../WRP')
const suffix = process.platform === 'win32' ? '.exe' : ''
const binaryDirectory = process.env.WRP_NODE_BIN_DIR || resolve(core, process.env.WRP_TARGET_DIR || 'target/debug')
async function start(binary: string, args: string[]): Promise<{ process: ChildProcess; ready: { address: string; capability?: string; client_address?: string; member?: number; enrollment_policy?: number[] } }> {
  const child = spawn(join(binaryDirectory, binary + suffix), args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })
  return await new Promise((resolveReady, reject) => {
    const timer = setTimeout(() => { child.kill(); reject(new Error('Rust fixture readiness deadline')) }, 15000)
    child.once('error', error => { clearTimeout(timer); reject(error) })
    let diagnostics = ''
    child.stderr!.on('data', bytes => { if (diagnostics.length < 4096) diagnostics += String(bytes) })
    child.once('exit', code => { clearTimeout(timer); reject(new Error(`${binary} exited before readiness (${code}) ${diagnostics.replace(/[0-9a-f]{64}/g, '[redacted]')}`)) })
    const lines = createInterface({ input: child.stdout! })
    lines.once('line', line => {
      clearTimeout(timer)
      // Readiness may contain a secret capability. Never attach this line to
      // errors, tracing, screenshots, console output or persistent reports.
      try { const ready = JSON.parse(line); resolveReady({ process: child, ready }) }
      catch { child.kill(); reject(new Error('Invalid Rust fixture readiness')) }
      lines.close()
    })
  })
}
async function stop(child: ChildProcess) {
  if (child.exitCode !== null || child.signalCode !== null) return
  const exited = new Promise<void>(done => child.once('exit', () => done()))
  child.kill()
  await exited
}

async function connectSocial(page: Page, address: string, capability: string) {
  await page.goto('/inbox')
  await page.getByLabel('社交本机客户端地址').fill('http://' + address)
  await page.getByLabel('社交私密会话口令').fill(capability)
  await page.getByRole('button', { name: '验证并连接社交节点' }).click()
  await expect(page.getByText('SOCIAL NODE CONNECTED', { exact: true })).toBeVisible()
}
for (const runtime of ['single-host', 'replicated'] as const) {
test(`two actual browsers enforce consent, recover lost acknowledgements and revoke room access through Rust QUIC ${runtime}`, async ({ browser, page }) => {
  test.setTimeout(120000)
  const temporary = mkdtempSync(join(tmpdir(), 'wrp-browser-social-'))
  const processes: ChildProcess[] = []
  const context = await browser.newContext()
  const other = await context.newPage()
  const origin = new URL(String(test.info().project.use.baseURL)).origin
  try {
    const profile = runtime === 'replicated' ? 'social-raft-host/1' : 'social-single-host/1'
    const replicaProcesses = new Map<number, ChildProcess>()
    let initialLeader: number | null = null
    if (runtime === 'single-host') {
      runPythonFixture(join(core, 'tools/fixtures/create_browser_node_fixture.py'), [temporary])
      const host = await start('wrp-social-host', [join(temporary, 'host.json')]); processes.push(host.process)
      runPythonFixture(join(core, 'tools/fixtures/create_browser_node_fixture.py'), [temporary, host.ready.address])
    } else {
      runPythonFixture(join(core, 'tools/fixtures/create_browser_replica_fixture.py'), [temporary, '--social'])
      const endpoints = []
      for (const id of [2, 3, 1]) {
        const host = await start('wrp-social-replica', [join(temporary, `voter-${id}.json`), ...(id === 1 ? ['--initialize'] : [])])
        processes.push(host.process)
        replicaProcesses.set(id, host.process)
        endpoints.push({ id, address: host.ready.client_address!, policy: host.ready.enrollment_policy! })
      }
      // Use an ordinary independent client and fresh quorum Lookup for
      // readiness. Listener binding alone cannot identify an active leader.
      let selected = false
      for (let attempt = 0; attempt < 12 && !selected; attempt++) {
        for (const endpoint of endpoints) {
          runPythonFixture(join(core, 'tools/fixtures/create_browser_replica_fixture.py'), [temporary, endpoint.address, String(endpoint.id)])
          const input = JSON.stringify({ operation: Array(16).fill(200), request: { Lookup: { profile, operation: Array(16).fill(1) } } })
          const raw = execFileSync(join(binaryDirectory, 'wrp-social-client' + suffix), [join(temporary, 'one.json')], { input, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'], timeout: 15000 })
          if ('Found' in Object(JSON.parse(String(raw)).reply)) { selected = true; initialLeader = endpoint.id; break }
        }
      }
      expect(selected).toBe(true)
      const primary = endpoints.find(endpoint => endpoint.id === initialLeader)!
      for (const endpoint of endpoints) expect(endpoint.policy).toEqual(primary.policy)
      runPythonFixture(join(core, 'tools/fixtures/create_browser_replica_fixture.py'), [temporary, '--social-group', JSON.stringify(endpoints)])
    }
    const companions = []
    for (const name of ['one', 'two']) {
      const companion = await start('wrp-social-companion', [join(temporary, name + '.json'), origin])
      processes.push(companion.process); companions.push(companion.ready)
    }
    await connectSocial(page, companions[0].address, companions[0].capability!)
    await connectSocial(other, companions[1].address, companions[1].capability!)
    await page.getByLabel('目标主体标识').fill('02'.repeat(32))
    await other.getByLabel('目标主体标识').fill('01'.repeat(32))
    const send = page.getByRole('button', { name: '发送合成私信测试' })
    await send.click()
    await expect(page.getByTestId('social-status')).toContainText('Forbidden')
    await expect(page.locator('.social-pending')).toHaveCount(0)
    await other.getByRole('button', { name: '关注目标', exact: true }).click()
    await other.getByRole('button', { name: '读取本人关系' }).click()
    await expect(other.getByTestId('social-relationship')).toHaveText('关注 是 · 屏蔽 否')
    let lost = false
    let lostKey: number[] = []
    await page.route('http://' + companions[0].address + '/request', async route => {
      const input = route.request().postDataJSON()
      if (!lost && input?.request?.Submit?.command?.Direct) {
        lost = true; lostKey = input.operation
        await route.fetch(); await route.abort('failed')
      } else await route.continue()
    })
    await send.click()
    await expect(page.locator('.social-pending')).toBeVisible()
    await expect(page.getByRole('button', { name: '查询原社交操作' })).toBeEnabled()
    if (runtime === 'replicated') {
      await expect(page.getByTestId('social-quorum')).toBeVisible()
      await stop(replicaProcesses.get(initialLeader!)!)
      // Probe only, without redirecting the already submitted business command.
      await expect.poll(() => {
        try {
          const input = JSON.stringify({ operation: Array(16).fill(201), request: { Describe: { profile } } })
          const raw = execFileSync(join(binaryDirectory, 'wrp-social-client' + suffix), [join(temporary, 'one.json')], { input, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'], timeout: 15000 })
          return JSON.parse(String(raw)).reply.ReplicaDescription.replicated
        } catch { return false }
      }, { timeout: 30000 }).toBe(true)
    }
    await page.reload()
    await connectSocial(page, companions[0].address, companions[0].capability!)
    await expect(page.locator('.social-pending')).toBeVisible()
    await page.getByRole('button', { name: '查询原社交操作' }).click()
    await expect(page.locator('.social-pending')).toHaveCount(0)
    await expect(page.getByTestId('social-status')).toContainText('已找到原操作')
    await other.getByRole('button', { name: '从头读取邮箱' }).click()
    await expect(other.getByTestId('social-mailbox')).toContainText('本页 1 条')
    await other.getByRole('button', { name: '屏蔽目标', exact: true }).click()
    await expect(other.getByTestId('social-mailbox')).toHaveCount(0)
    await other.getByRole('button', { name: '从头读取邮箱' }).click()
    await expect(other.getByTestId('social-mailbox')).toContainText('本页 0 条')
    await page.getByLabel('目标主体标识').fill('02'.repeat(32))
    await send.click()
    await expect(page.getByTestId('social-status')).toContainText('Forbidden')
    await other.getByRole('button', { name: '解除屏蔽目标' }).click()
    await other.getByRole('button', { name: '读取本人关系' }).click()
    await expect(other.getByTestId('social-relationship')).toHaveText('关注 否 · 屏蔽 否')
    const room = '07'.repeat(16)
    await page.getByLabel('房间标识').fill(room)
    await other.getByLabel('房间标识').fill(room)
    await page.getByRole('button', { name: '创建房间', exact: true }).click()
    await page.getByRole('button', { name: '读取本人群角色' }).click()
    await expect(page.getByTestId('social-room-role')).toHaveText('当前角色 Owner')
    await page.getByRole('button', { name: '发送合成群消息测试' }).click()
    await other.getByRole('button', { name: '读取本人群角色' }).click()
    await expect(other.getByRole('alert')).toContainText('Forbidden')
    await page.getByRole('button', { name: '邀请目标加入' }).click()
    await expect(page.getByRole('button', { name: '邀请目标加入' })).toBeEnabled()
    await other.getByRole('button', { name: '读取本人群角色' }).click()
    await expect(other.getByTestId('social-room-role')).toHaveText('当前角色 Invited')
    await other.getByRole('button', { name: '接受房间邀请' }).click()
    await other.getByRole('button', { name: '读取本人群角色' }).click()
    await expect(other.getByTestId('social-room-role')).toHaveText('当前角色 Member')
    await other.getByLabel('读取当前房间邮箱').check()
    await other.getByRole('button', { name: '从头读取邮箱' }).click()
    await expect(other.getByTestId('social-mailbox')).toContainText('本页 0 条')
    await page.getByRole('button', { name: '发送合成群消息测试' }).click()
    await expect(page.getByRole('button', { name: '发送合成群消息测试' })).toBeEnabled()
    await other.getByRole('button', { name: '从头读取邮箱' }).click()
    await expect(other.getByTestId('social-mailbox')).toContainText('本页 1 条')
    await page.getByRole('button', { name: '移除目标成员' }).click()
    await expect(page.getByRole('button', { name: '移除目标成员' })).toBeEnabled()
    await other.getByRole('button', { name: '从头读取邮箱' }).click()
    await expect(other.getByRole('alert')).toContainText('Forbidden')
    await expect(other.getByTestId('social-mailbox')).toHaveCount(0)
    await page.screenshot({ path: `reports/web-alpha/social-connected-${runtime}-1280.png`, fullPage: true })
    await page.setViewportSize({ width: 390, height: 844 })
    await expect(page.getByRole('heading', { name: '社区与消息', exact: true })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({ path: `reports/web-alpha/social-connected-${runtime}-390.png`, fullPage: true })
    for (const [client, companion] of [[page, companions[0]], [other, companions[1]]] as const) {
      const values = await client.evaluate(() => [...Object.values(sessionStorage), ...Object.values(localStorage)])
      expect(values.some(value => value.includes(companion.capability!))).toBe(false)
    }
    // Both browser pages leave the portal. The ordinary native client still
    // resolves the exact original operation through the user-selected host.
    await page.goto('about:blank'); await other.goto('about:blank')
    const input = { operation: Array(16).fill(200), request: { Lookup: { profile, operation: lostKey } } }
    const raw = execFileSync(join(binaryDirectory, 'wrp-social-client' + suffix), [join(temporary, 'one.json')], { input: JSON.stringify(input), windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'], timeout: 15000 })
    expect(JSON.parse(String(raw)).reply).toEqual({ Found: true })
    expect(lost).toBe(true)
  } finally {
    try { await context.close() }
    finally {
      try { for (const child of processes.reverse()) await stop(child) }
      finally {
        if (dirname(temporary) !== tmpdir() || !temporary.startsWith(join(tmpdir(), 'wrp-browser-social-'))) throw new Error('Unexpected temporary fixture path')
        rmSync(temporary, { recursive: true, force: true })
      }
    }
  }
})
}
