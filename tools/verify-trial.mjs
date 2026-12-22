// Run the packaged trial through its actual launcher and two clean browser contexts.
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, readdir, rm, rmdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { chromium, expect } from '@playwright/test'

const bin = resolve(process.env.WRP_NODE_BIN_DIR || '../WRP/target/debug')
async function prepareSite() {
  if (process.env.WRP_TRIAL_SITE) return { site: resolve(process.env.WRP_TRIAL_SITE) }
  const scratch = await mkdtemp(join(tmpdir(), 'wrp-web-roundtrip-'))
  try {
    execFileSync(process.env.WRP_PYTHON || 'python', ['-B', 'tools/site_archive.py', '--trial', '--output', scratch], {
      stdio: ['ignore', 'inherit', 'inherit'], timeout: 30_000, windowsHide: true,
    })
    return { site: join(scratch, 'site'), scratch }
  } catch (error) {
    await rm(scratch, { recursive: true, force: true })
    throw error
  }
}
const { site, scratch } = await prepareSite()
const temporary = await mkdtemp(join(tmpdir(), 'wrp-play-accept-'))
const child = spawn(join(bin, process.platform === 'win32' ? 'wrp-trial.exe' : 'wrp-trial'), ['play', site], {
  env: { ...process.env, TEMP: temporary, TMP: temporary, TMPDIR: temporary },
  stdio: ['pipe', 'pipe', 'inherit'], windowsHide: true,
})
const exit = once(child, 'exit')
let browser
try {
  const lines = createInterface({ input: child.stdout })
  const [url] = await Promise.race([
    once(lines, 'line', { signal: AbortSignal.timeout(60_000) }),
    exit.then(() => { throw Error('Native trial exited before readiness') }),
  ])
  assert.match(url, /^http:\/\/127\.0\.0\.1:\d{1,5}\/world\/helios\?trial=1$/)
  lines.close()
  browser = await chromium.launch({
    channel: process.env.WRP_BROWSER || 'chrome', headless: true, args: ['--enable-unsafe-swiftshader'],
  })
  const errors = []
  const tabs = []
  for (const [name, width] of [['探索者一', 1366], ['探索者二', 390]]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } })
    tabs.push(page)
    page.on('pageerror', error => errors.push(error.name))
    page.on('request', request => {
      const path = new URL(request.url())
      if (!['data:', 'blob:'].includes(path.protocol) && path.hostname !== '127.0.0.1') errors.push('non-local request')
      if (/[a-f0-9]{64}/i.test(request.url())) errors.push('sensitive URL')
    })
    const response = await page.goto(url)
    assert.equal(response.status(), 200)
    const headers = response.headers()
    assert.equal(headers['cache-control'], 'no-store')
    assert.equal(headers['x-frame-options'], 'DENY')
    assert.ok(headers['content-security-policy'].includes("frame-ancestors 'none'"))
    await expect(page.getByRole('heading', { name: '一起建造海岸信标' })).toBeVisible()
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
    await page.getByRole('button', { name }).click()
    await expect(page.locator('.world-proof')).toContainText('可信副本组与多数派确认', { timeout: 25_000 })
    await page.getByRole('button', { name: '加入此共同世界' }).click()
    await expect(page.getByTestId('node-revision')).toHaveText(String(tabs.length), { timeout: 15_000 })
    assert.equal(await page.evaluate(() => !/[a-f0-9]{64}/i.test(JSON.stringify([localStorage, sessionStorage]))), true)
  }
  for (const page of tabs) {
    await expect(page.getByText('2 名已加入个体', { exact: true })).toBeVisible({ timeout: 15_000 })
    await expect(page.getByTestId('node-revision')).toHaveText('2')
  }
  const [first, second] = tabs
  await first.close()
  await second.reload()
  await second.getByRole('button', { name: '探索者二' }).click()
  await expect(second.getByTestId('node-revision')).toHaveText('2', { timeout: 15_000 })
  await expect(second.getByText('2 名已加入个体', { exact: true })).toBeVisible()
  assert.equal((await second.request.get(new URL('/static/missing.js', url).href)).status(), 404)
  assert.equal((await second.request.post(new URL('/__wrp_trial/session', url).href, { data: '1' })).status(), 403)
  assert.deepEqual(errors, [])
  console.log('PASS synthetic users, shared state, tab exit, reload, safe session storage and policy')
} finally {
  await browser?.close()
  if (child.exitCode === null && child.signalCode === null) child.stdin.end()
  const deadline = setTimeout(() => child.kill(), 15000)
  const [code] = await exit.finally(() => clearTimeout(deadline))
  if (scratch) await rm(scratch, { recursive: true, force: true })
  assert.equal(code, 0, 'Launcher must shut down cleanly')
  assert.deepEqual(await readdir(temporary), [], 'Launcher did not clean its temporary directory')
  await rmdir(temporary)
}
console.log('PASS clean launcher shutdown and disposable identities')
