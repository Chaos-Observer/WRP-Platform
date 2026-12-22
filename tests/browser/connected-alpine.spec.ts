import { runPythonFixture } from './python-fixture'
import { expect, test } from '@playwright/test'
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


test('two surveyors calibrate a shared mountain station and recover the upload after portal exit', async ({ browser, page }) => {
  test.setTimeout(240000)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const temporary = mkdtempSync(join(tmpdir(), 'wrp-browser-alpine-'))
  const processes: ChildProcess[] = []
  const context = await browser.newContext()
  const base = await context.newPage()
  await base.emulateMedia({ reducedMotion: 'reduce' })
  await base.setViewportSize({ width: 460, height: 720 })
  const origin = new URL(String(test.info().project.use.baseURL)).origin
  const fixture = (...args: string[]) => runPythonFixture(join(core, 'tools/fixtures/create_browser_replica_fixture.py'), [temporary, ...args])
  const native = (request: unknown) => {
    const input = JSON.stringify({ operation: Array(16).fill(200), request })
    return JSON.parse(String(execFileSync(join(binaryDirectory, 'wrp-alpine-client' + suffix), [join(temporary,'two.json')], { input, windowsHide: true, stdio: 'pipe', timeout: 16000 })))
  }
  try {
    fixture('--alpine')
    const endpoints = []
    for (const id of [2,3,1]) {
      const host = await start('wrp-alpine-replica',[join(temporary,'voter-' + id + '.json'), ...(id === 1 ? ['--initialize'] : [])])
      processes.push(host.process)
      endpoints.push({ id, address: host.ready.client_address!, policy: host.ready.enrollment_policy! })
    }
    fixture(endpoints[0].address,'2')
    fixture('--alpine-group',JSON.stringify(endpoints))
    await expect.poll(() => { try { return native('Snapshot').Snapshot.revision } catch { return -1 } }, { timeout: 30000 }).toBe(0)
    let upload: number[] = []
    for (const [client, name] of [[page,'one'],[base,'two']] as const) {
      const bridge = await start('wrp-alpine-companion',[join(temporary,name + '.json'),origin])
      processes.push(bridge.process)
      await client.goto('/world/alpine', { waitUntil: 'domcontentloaded', timeout: 30000 })
      await client.locator('summary').filter({hasText:'连接北岭多人节点'}).click()
      await client.getByLabel('北岭客户端地址').fill('http://' + bridge.ready.address)
      await client.getByLabel('北岭会话口令').fill(bridge.ready.capability!)
      await client.getByRole('button',{name:'进入共同观测'}).click()
      await client.getByRole('button',{name:'加入观测队'}).click()
      await expect(client.getByTestId('survey-position')).toHaveText('X 0 · Z 0 mm')
      if (name === 'two') {
        await client.route('http://' + bridge.ready.address + '/request', async route => {
          const input = route.request().postDataJSON()
          if (input.request?.Submit?.action === 'Upload' && !upload.length) {
            upload = input.operation
            await route.fetch()
            await route.abort('failed')
          } else await route.continue()
        })
      }
    }
    await expect(page.getByTestId('survey-count')).toContainText('参与者 2',{timeout:8000})
    for (const [direction,steps,name] of [['向左',16,'风速'],['向前',18,'气压'],['向右',30,'积雪']] as const) {
      const button = page.getByRole('button',{name:direction,exact:true})
      for (let i=0; i<steps; i++) {
        const previous = await page.getByTestId('survey-position').textContent()
        // Use keyboard input on the same scene, without waiting for a
        // full WebGL frame between each confirmed fixed-step move.
        await page.getByRole('group', {name:'多人雪山观测'}).press(direction === '向左' ? 'a' : direction === '向前' ? 'w' : 'd')
        await expect(button).toBeEnabled()
        if ((await page.getByTestId('survey-position').textContent()) === previous) {
          await expect(page.getByRole('status').last()).toContainText('AlreadyMoved')
          i--
        }
      }
      await page.getByRole('button',{name:'共同校准' + name}).click()
      await expect(page.getByRole('button',{name:'刷新队伍进度'})).toBeEnabled()
    }
    await expect(base.getByTestId('survey-count')).toContainText('3 / 3',{timeout:8000})
    await base.getByRole('button',{name:'在基站汇总'}).click()
    await base.getByRole('button',{name:'查询北岭原操作'}).click()
    await expect(base.getByRole('button',{name:'全队汇总完成'})).toBeVisible()
    await expect(page.getByRole('button',{name:'全队汇总完成'})).toBeVisible({timeout:8000})
    await page.screenshot({path:'reports/web-alpha/alpine-shared.png',fullPage:true})
    await page.goto('about:blank')
    await base.goto('about:blank')
    await stop(processes.pop()!)
    await stop(processes.pop()!)
    expect(native({Lookup:{operation:upload}}).Found.revision).toBe('70')
    const state=native('Snapshot').Snapshot
    expect(state.uploaded_by).toEqual(Array(32).fill(2))
    expect(state.calibrated).toEqual(Array(3).fill(Array(32).fill(1)))
  } finally {
    try { await context.close() }
    finally {
      try { for (const child of processes.reverse()) await stop(child) }
      finally {
        if (dirname(temporary)!==tmpdir() || !temporary.startsWith(join(tmpdir(),'wrp-browser-alpine-'))) throw new Error('Unexpected fixture directory')
        rmSync(temporary,{recursive:true,force:true})
      }
    }
  }
})
