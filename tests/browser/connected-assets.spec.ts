import { runPythonFixture } from './python-fixture'
import { expect, test } from '@playwright/test'
import { spawn, execFileSync, type ChildProcess } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve, join, dirname } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'

test.use({ trace: 'off', screenshot: 'off', video: 'off' })
const portal = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const core = resolve(portal, '../WRP')
const suffix = process.platform === 'win32' ? '.exe' : ''
const binaryDirectory =
  process.env.WRP_NODE_BIN_DIR || resolve(core, process.env.WRP_TARGET_DIR || 'target/debug')
async function start(
  binary: string,
  args: string[],
): Promise<{
  process: ChildProcess
  ready: {
    address: string
    capability?: string
    client_address?: string
    member?: number
    enrollment_policy?: number[]
  }
}> {
  const child = spawn(join(binaryDirectory, binary + suffix), args, {
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  })
  return await new Promise((resolveReady, reject) => {
    const timer = setTimeout(() => {
      child.kill()
      reject(new Error('Rust fixture readiness deadline'))
    }, 15000)
    child.once('error', (error) => {
      clearTimeout(timer)
      reject(error)
    })
    let diagnostics = ''
    child.stderr!.on('data', (bytes) => {
      if (diagnostics.length < 4096) diagnostics += String(bytes)
    })
    child.once('exit', (code) => {
      clearTimeout(timer)
      reject(
        new Error(
          `${binary} exited before readiness (${code}) ${diagnostics.replace(/[0-9a-f]{64}/g, '[redacted]')}`,
        ),
      )
    })
    const lines = createInterface({ input: child.stdout! })
    lines.once('line', (line) => {
      clearTimeout(timer)
      // Readiness may contain a secret capability. Never attach this line to
      // errors, tracing, screenshots, console output or persistent reports.
      try {
        const ready = JSON.parse(line)
        resolveReady({ process: child, ready })
      } catch {
        child.kill()
        reject(new Error('Invalid Rust fixture readiness'))
      }
      lines.close()
    })
  })
}
async function stop(child: ChildProcess) {
  if (child.exitCode !== null || child.signalCode !== null) return
  const exited = new Promise<void>((done) => child.once('exit', () => done()))
  child.kill()
  await exited
}

test('two asset clients transfer reserve recover after leader loss and retain balances outside portal', async ({
  browser,
  page,
}) => {
  test.setTimeout(180000)
  const temporary = mkdtempSync(join(tmpdir(), 'wrp-browser-assets-'))
  const processes: ChildProcess[] = []
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const other = await context.newPage()
  const origin = new URL(String(test.info().project.use.baseURL)).origin
  const fixture = (...args: string[]) =>
    runPythonFixture(join(core, 'tools/fixtures/create_browser_replica_fixture.py'), [temporary, ...args])
  const native = (name: string, request: unknown) =>
    JSON.parse(
      String(
        execFileSync(join(binaryDirectory, 'wrp-asset-client' + suffix), [join(temporary, name + '.json')], {
          input: JSON.stringify({ operation: Array(16).fill(200), request }),
          windowsHide: true,
          stdio: 'pipe',
          timeout: 16000,
        }),
      ),
    )
  try {
    fixture('--assets')
    const endpoints = []
    const hosts = new Map<number, ChildProcess>()
    for (const id of [2, 3, 1]) {
      const host = await start('wrp-asset-replica', [
        join(temporary, 'voter-' + id + '.json'),
        ...(id === 1 ? ['--initialize'] : []),
      ])
      processes.push(host.process)
      hosts.set(id, host.process)
      endpoints.push({ id, address: host.ready.client_address!, policy: host.ready.enrollment_policy! })
    }
    fixture(endpoints[0].address, '2')
    fixture('--asset-group', JSON.stringify(endpoints))
    await expect
      .poll(
        () => {
          try {
            return native('one', { Balance: { item: 'survey-alloy' } }).Balance.available
          } catch {
            return null
          }
        },
        { timeout: 30000 },
      )
      .toBe('0')
    const bridges = []
    for (const [client, name] of [
      [page, 'one'],
      [other, 'two'],
    ] as const) {
      const bridge = await start('wrp-asset-companion', [join(temporary, name + '.json'), origin])
      processes.push(bridge.process)
      bridges.push(bridge)
      await client.goto('/assets')
      await client.getByLabel('资产客户端地址').fill('http://' + bridge.ready.address)
      await client.getByLabel('资产会话口令').fill(bridge.ready.capability!)
      await client.getByRole('button', { name: '连接本人资产节点' }).click()
      await expect(client.getByTestId('asset-actor')).toBeVisible()
      await client.getByRole('button', { name: '读取本人资产余额' }).click()
      await expect(client.getByTestId('asset-available')).toHaveText('0')
    }
    await page.getByLabel('目标主体').fill('02'.repeat(32))
    await page.getByLabel('数量', { exact: true }).fill('10')
    await page.getByRole('button', { name: '发行测试物品' }).click()
    await expect(page.getByTestId('asset-status')).toContainText('多数派已确认')
    await other.getByRole('button', { name: '读取本人资产余额' }).click()
    await expect(other.getByTestId('asset-available')).toHaveText('10')
    await other.getByLabel('数量', { exact: true }).fill('4')
    await other.getByRole('button', { name: '预留物品', exact: true }).click()
    await expect(other.getByTestId('asset-available')).toHaveText('6')
    await expect(other.getByTestId('asset-reserved')).toHaveText('4')
    let original: number[] = []
    let selectedAddress = ''
    let confirmationDropped = false
    const probeDiagnostics: string[] = []
    const bridge = bridges[1]
    await other.route('http://' + bridge.ready.address + '/request', async (route) => {
      const input = route.request().postDataJSON()
      if (input.request?.Submit?.action?.Transfer && !original.length) {
        original = input.operation
        // Identify the current writable endpoint through a direct native quorum read.
        for (const endpoint of endpoints) {
          try {
            const result = execFileSync(
              join(binaryDirectory, 'wrp-asset-client' + suffix),
              [join(temporary, 'two-direct-' + endpoint.id + '.json')],
              {
                input: JSON.stringify({
                  operation: Array(16).fill(201),
                  request: { Lookup: { operation: original } },
                }),
                windowsHide: true,
                stdio: 'pipe',
                timeout: 16000,
              },
            )
            if (JSON.parse(String(result)).Found !== undefined) {
              selectedAddress = endpoint.address
              break
            }
          } catch (error) {
            const failure = error as { stderr?: Buffer; status?: number }
            try {
              const info = JSON.parse(String(failure.stderr))
              probeDiagnostics.push(endpoint.id + ':' + String(info.error))
            } catch {
              probeDiagnostics.push(endpoint.id + ':client exit ' + String(failure.status))
            }
          }
        }
        await route.fetch()
        await route.abort('failed')
        confirmationDropped = true
      } else await route.continue()
    })
    await other.getByLabel('目标主体').fill('01'.repeat(32))
    await other.getByLabel('数量', { exact: true }).fill('6')
    await other.getByRole('button', { name: '转移可用物品' }).click()
    await expect(other.getByRole('button', { name: '查询原资产操作' })).toBeVisible()
    await expect.poll(() => confirmationDropped, { timeout: 60000 }).toBe(true)
    const download = other.waitForEvent('download')
    await other.getByRole('button', { name: '导出原操作复核文件' }).click()
    const recovery = await download
    expect(recovery.suggestedFilename()).toBe('wrp-asset-recovery.json')
    const file = join(temporary, 'wrp-asset-recovery.json')
    await recovery.saveAs(file)
    const bytes = readFileSync(file, 'utf8')
    expect(bytes).not.toContain(bridge.ready.capability!)
    expect(bytes).not.toContain(bridge.ready.address)
    const exported = JSON.parse(bytes)
    expect(exported.request.Submit.operation).toEqual(original)
    expect(exported.request.Submit.action.Transfer.quantity).toBe('6')
    expect(selectedAddress, probeDiagnostics.join(' | ')).not.toBe('')
    const member = endpoints.find((endpoint) => endpoint.address === selectedAddress)!.id
    await stop(hosts.get(member)!)
    await other.reload()
    await other.getByLabel('资产客户端地址').fill('http://' + bridge.ready.address)
    await other.getByLabel('资产会话口令').fill(bridge.ready.capability!)
    await expect
      .poll(
        async () => {
          if (await other.getByTestId('asset-actor').count()) return true
          await other.getByRole('button', { name: '连接本人资产节点' }).click()
          return (await other.getByTestId('asset-actor').count()) > 0
        },
        { timeout: 30000 },
      )
      .toBe(true)
    await expect(other.getByRole('button', { name: '查询原资产操作' })).toBeVisible()
    await other.getByRole('button', { name: '查询原资产操作' }).click()
    await expect(other.getByTestId('asset-status')).toContainText('多数派已确认资产操作', { timeout: 20000 })
    await expect(other.getByRole('button', { name: '查询原资产操作' })).toHaveCount(0)
    await other.getByRole('button', { name: '读取本人资产余额' }).click()
    await expect(other.getByTestId('asset-available')).toHaveText('0')
    await expect(other.getByTestId('asset-reserved')).toHaveText('4')
    await other.getByLabel('数量', { exact: true }).fill('4')
    await other.getByRole('button', { name: '释放预留' }).click()
    await expect(other.getByTestId('asset-available')).toHaveText('4')
    await expect(other.getByTestId('asset-reserved')).toHaveText('0')
    await page.getByRole('button', { name: '读取本人资产余额' }).click()
    await expect(page.getByTestId('asset-available')).toHaveText('6')
    const overflow = await other.evaluate(() => ({
      width: document.documentElement.scrollWidth,
      viewport: window.innerWidth,
      elements: [...document.querySelectorAll('*')]
        .map((element) => ({
          tag: element.tagName,
          className: typeof element.className === 'string' ? element.className : '',
          width: element.getBoundingClientRect().width,
          right: element.getBoundingClientRect().right,
          text: (element.textContent || '').slice(0, 50),
        }))
        .filter((element) => element.right > window.innerWidth + 1)
        .slice(0, 8),
    }))
    expect(overflow.width, JSON.stringify(overflow)).toBeLessThanOrEqual(overflow.viewport)
    const storage = await other.evaluate(() => JSON.stringify({ ...sessionStorage, ...localStorage }))
    expect(storage).not.toContain(bridge.ready.capability!)
    await other.screenshot({ path: 'reports/web-alpha/assets-shared.png', fullPage: true })
    await page.goto('about:blank')
    await other.goto('about:blank')
    await stop(processes.pop()!)
    await stop(processes.pop()!)
    expect(native('one', { Balance: { item: 'survey-alloy' } }).Balance.available).toBe('6')
    expect(native('two', { Balance: { item: 'survey-alloy' } }).Balance.available).toBe('4')
    expect(native('two', { Lookup: { operation: original } }).Found.replayed).toBe(false)
    expect(native('one', { Lookup: { operation: original } }).Found).toBe(null)
    // Neither portal nor companion is running. Use the downloaded file across
    // a leader change with a native client, then reopen its private journal.
    const fromDisk = (body: string, file = false) =>
      JSON.parse(
        String(
          execFileSync(
            join(binaryDirectory, 'wrp-asset-client' + suffix),
            [
              join(temporary, 'two.json'),
              '--journal',
              join(temporary, 'asset-private.sqlite'),
              ...(file ? ['--recover-file'] : []),
            ],
            { input: body, windowsHide: true, stdio: 'pipe', timeout: 16000 },
          ),
        ),
      )
    const confirmed = fromDisk(bytes, true)
    expect(confirmed.Found).toEqual({
      operation: original,
      revision: '3',
      outcome: 'Transferred',
      replayed: true,
    })
    expect(fromDisk(JSON.stringify({ Recover: { operation: original } }))).toEqual(confirmed)
    expect(fromDisk(JSON.stringify({ Resend: { operation: original } }))).toEqual(confirmed)
    expect(native('two', { Balance: { item: 'survey-alloy' } }).Balance.revision).toBe('4')
  } finally {
    await context.close()
    for (const child of processes.reverse()) await stop(child)
    if (dirname(temporary) !== tmpdir() || !temporary.startsWith(join(tmpdir(), 'wrp-browser-assets-')))
      throw new Error('Unexpected fixture directory')
    rmSync(temporary, { recursive: true, force: true })
  }
})
