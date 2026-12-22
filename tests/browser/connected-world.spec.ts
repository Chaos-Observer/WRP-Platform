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
async function connectPage(page: Page, address: string, capability: string) {
  await page.goto('/world/helios', { waitUntil: 'domcontentloaded', timeout: 30000 })
  await page.getByText('连接自己的 Rust 节点客户端', { exact: true }).click()
  await page.getByLabel('本机客户端地址').fill('http://' + address)
  await page.getByLabel('私密会话口令').fill(capability)
  await page.getByRole('button', { name: '验证并连接节点' }).click()
  await expect(page.locator('.connected-world')).toBeVisible()
  await expect(page.getByText('NODE CONNECTED', { exact: true })).toBeVisible()
}

for (const runtime of ['single-host', 'replicated'] as const) {
test(`two actual browser clients complete gather-return-build in Rust QUIC ${runtime} world`, async ({ browser, page }) => {
  test.setTimeout(120000)
  const allowedOrigin = new URL(String(test.info().project.use.baseURL)).origin
  const temporary = mkdtempSync(join(tmpdir(), 'wrp-browser-quic-'))
  const processes: ChildProcess[] = []
  const replicaProcesses = new Map<number, ChildProcess>()
  let initialLeader: number | null = null
  let replicaLeaderStopped = false
  const context = await browser.newContext()
  const other = await context.newPage()
  try {
    if (runtime === 'single-host') {
      runPythonFixture(join(core, 'tools/fixtures/create_browser_node_fixture.py'), [temporary])
      const host = await start('wrp-world-host', [join(temporary, 'host.json')]); processes.push(host.process)
      runPythonFixture(join(core, 'tools/fixtures/create_browser_node_fixture.py'), [temporary, host.ready.address])
    } else {
      runPythonFixture(join(core, 'tools/fixtures/create_browser_replica_fixture.py'), [temporary])
      const endpoints = []
      for (const id of [2, 3, 1]) {
        const host = await start('wrp-world-replica', [join(temporary, `voter-${id}.json`), ...(id === 1 ? ['--initialize'] : [])])
        processes.push(host.process)
        replicaProcesses.set(id, host.process)
        endpoints.push({ id, address: host.ready.client_address!, policy: host.ready.enrollment_policy! })
      }
      // Use an ordinary independent client and fresh quorum Snapshot for
      // readiness. Listener binding alone cannot identify an active leader.
      let selected = false
      for (let attempt = 0; attempt < 12 && !selected; attempt++) {
        for (const endpoint of endpoints) {
          runPythonFixture(join(core, 'tools/fixtures/create_browser_replica_fixture.py'), [temporary, endpoint.address, String(endpoint.id)])
          const input = JSON.stringify({ operation: Array(16).fill(200), request: 'Snapshot' })
          const raw = execFileSync(join(binaryDirectory, 'wrp-world-client' + suffix), [join(temporary, 'one.json')], { input, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'], timeout: 15000 })
          if ('Snapshot' in Object(JSON.parse(String(raw)))) { selected = true; initialLeader = endpoint.id; break }
        }
      }
      expect(selected).toBe(true)
      const primary = endpoints.find(endpoint => endpoint.id === initialLeader)!
      for (const endpoint of endpoints) expect(endpoint.policy).toEqual(primary.policy)
      runPythonFixture(join(core, 'tools/fixtures/create_browser_replica_fixture.py'), [temporary, '--replica-group', JSON.stringify(endpoints)])
    }
    const companions = []
    for (const name of ['one', 'two']) {
      const path = join(temporary, name + '.json')
      const companion = await start('wrp-browser-companion', [path, allowedOrigin])
      processes.push(companion.process); companions.push(companion.ready)
    }
    await connectPage(page, companions[0].address, companions[0].capability!)
    await expect(page.locator('.world-proof')).toContainText(runtime === 'replicated' ? '可信副本组与多数派确认' : '单宿主权威')
    await page.getByRole('button', { name: '切换到地图' }).click()
    await expect(page.getByTestId('ground-map')).toBeVisible()
    await expect(page.getByTestId('map-self')).toHaveCount(0)
    await page.getByRole('button', { name: '加入此共同世界' }).click()
    await expect(page.getByTestId('map-self')).toBeVisible()
    await expect(page.getByTestId('node-revision')).toHaveText('1')
    await connectPage(other, companions[1].address, companions[1].capability!)
    await other.getByRole('button', { name: '加入此共同世界' }).click()
    await expect(other.getByTestId('node-revision')).toHaveText('2')
    await expect(page.getByTestId('node-revision')).toHaveText('2')
    await expect(page.getByText('2 名已加入个体', { exact: true })).toBeVisible()
    await expect(page.locator('.map-peer')).toHaveCount(1)
    await page.getByRole('button', { name: '返回三维视图' }).click()
    await expect(page.locator('.play-stage canvas')).toHaveCount(1)
    await expect(page.getByTestId('node-revision')).toHaveText('2')
    let acknowledgementLost = false
    await page.route('http://' + companions[0].address + '/request', async route => {
      const request = route.request().postDataJSON()?.request
      const gather = request?.Submit?.intent?.command?.Gather
      if (!acknowledgementLost && gather?.resource === 0) {
        acknowledgementLost = true
        await route.fetch()
        await route.abort('failed')
      } else await route.continue()
    })
    const stage = page.getByRole('group', { name: /节点海岸探索/ })
    // Drive only actual UI input and observe host-confirmed integer coordinates.
    // No browser clock changes, direct state edits or test-only host mutations.
    const moveAxis = async (axis: 'x' | 'z', target: number) => {
      const coordinate = page.getByTestId('node-position')
      const start = Number(await coordinate.getAttribute(`data-${axis}`))
      if (Math.abs(start - target) <= 500) return
      const positive = target > start
      const key = axis === 'x' ? (positive ? 'd' : 'a') : (positive ? 's' : 'w')
      await stage.focus()
      await page.keyboard.down(key)
      try {
        await expect.poll(async () => {
          const value = Number(await coordinate.getAttribute(`data-${axis}`))
          return positive ? value >= target - 500 : value <= target + 500
        }, { timeout: 20000, intervals: [100] }).toBe(true)
      } finally { await page.keyboard.up(key) }
      await expect(page.locator('.pending-operation')).toHaveCount(0)
    }
    const targets = [{ x: 3000, z: 0 }, { x: 0, z: -4000 }, { x: -3500, z: 1000 }]
    for (let index = 0; index < targets.length; index++) {
      await moveAxis('x', targets[index].x)
      await moveAxis('z', targets[index].z)
      const gather = page.getByRole('button', { name: `节点采集样本 ${index + 1}` })
      await expect(gather).toBeEnabled()
      await gather.click()
      if (index === 0) {
        await expect(page.locator('.pending-operation')).toBeVisible()
        if (runtime === 'replicated') {
          // Keep both companions and their original enrolled endpoint lists running.
          // The acknowledged gather must remain queryable after its leader exits.
          await stop(replicaProcesses.get(initialLeader!)!)
          replicaLeaderStopped = true
          await expect.poll(() => {
            try {
              const raw = execFileSync(join(binaryDirectory, 'wrp-world-client' + suffix), [join(temporary, 'one.json')], {
                input: JSON.stringify({ operation: Array(16).fill(201), request: 'Snapshot' }),
                windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'], timeout: 15000,
              })
              return 'Snapshot' in Object(JSON.parse(String(raw)))
            } catch { return false }
          }, { timeout: 20000, intervals: [100] }).toBe(true)
        }
        // Simulate a tab reload after the host committed but before the client
        // received its acknowledgement. Re-enter capability only in memory.
        await page.reload()
        await connectPage(page, companions[0].address, companions[0].capability!)
        await expect(page.locator('.pending-operation')).toBeVisible()
        await page.getByRole('button', { name: '查询原操作' }).click()
        await expect(page.locator('.pending-operation')).toHaveCount(0, { timeout: 5000 })
      }
      await expect(page.getByTestId('node-resources')).toHaveText(`${index + 1} / 3`)
      await expect(other.getByTestId('node-resources')).toHaveText(`${index + 1} / 3`)
      await expect(page.getByTestId('node-materials')).toHaveText(String(index + 1))
      await expect(other.getByTestId('node-materials')).toHaveText('0')
    }
    await moveAxis('x', 0)
    await moveAxis('z', 0)
    await page.getByRole('button', { name: '节点建造信标' }).click()
    for (const client of [page, other]) {
      await expect(client.getByRole('button', { name: '节点信标已建成' })).toBeVisible()
      await expect(client.getByTestId('node-materials')).toHaveText('0')
      await expect(client.getByTestId('node-resources')).toHaveText('3 / 3')
      await expect(client.locator('.pending-operation')).toHaveCount(0)
    }
    await expect.poll(async () => (await page.getByTestId('node-revision').textContent()) === (await other.getByTestId('node-revision').textContent())).toBe(true)
    expect(acknowledgementLost).toBe(true)
    expect(replicaLeaderStopped).toBe(runtime === 'replicated')
    await page.screenshot({ path: `reports/web-alpha/helios-connected-${runtime}-1280.png`, fullPage: true })
  } finally {
    await page.evaluate(() => document.querySelectorAll<HTMLInputElement>('input[type="password"]').forEach(input => { input.value = '' })).catch(() => {})
    // Cleanup errors must not suppress the failing assertion or leave native
    // processes and temporary private keys behind after a browser failure.
    try {
      await Promise.race([
        context.close().catch(() => {}),
        new Promise<void>(done => { const timer = setTimeout(done, 3000); timer.unref() }),
      ])
    } finally {
      try { for (const child of processes.reverse()) await stop(child) }
      finally {
        if (dirname(temporary) !== tmpdir() || !temporary.startsWith(join(tmpdir(), 'wrp-browser-quic-'))) throw new Error('Unexpected temporary fixture path')
        rmSync(temporary, { recursive: true, force: true })
      }
    }
  }
})

}
