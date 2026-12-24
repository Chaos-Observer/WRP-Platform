// Run the packaged trial through its actual launcher and two clean browser contexts.
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, readdir, rm, rmdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { chromium, expect } from '@playwright/test'
import { verifySuite } from './verify-suite.mjs'

const suite = process.argv[2] === '--suite'
assert.equal(process.argv.length, suite ? 3 : 2, 'Only --suite is supported')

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
const child = spawn(join(bin, process.platform === 'win32' ? 'wrp-trial.exe' : 'wrp-trial'), [suite ? 'suite' : 'play', site], {
  env: { ...process.env, TEMP: temporary, TMP: temporary, TMPDIR: temporary },
  stdio: ['pipe', 'pipe', 'inherit'], windowsHide: true,
})
const exit = once(child, 'exit')
let browser
const failures = []
async function cleanup(action) {
  try { await action() } catch (error) { failures.push(error) }
}
try {
  const lines = createInterface({ input: child.stdout })
  const [url] = await Promise.race([
    once(lines, 'line', { signal: AbortSignal.timeout(suite ? 150_000 : 60_000) }),
    exit.then(() => { throw Error('Native trial exited before readiness') }),
  ])
  if (suite) assert.match(url, /^http:\/\/127\.0\.0\.1:\d{1,5}\/\?suite=1$/)
  else assert.match(url, /^http:\/\/127\.0\.0\.1:\d{1,5}\/world\/helios\?trial=1$/)
  lines.close()
  browser = await chromium.launch({
    channel: process.env.WRP_BROWSER || 'chrome', headless: true, args: ['--enable-unsafe-swiftshader'],
  })
  if (suite) await verifySuite(browser, url)
  else await verifyHelios(browser, url)
} catch (error) {
  // Preserve the first readiness or interaction failure even if the failed
  // process also returns a nonzero status. Still run each cleanup check.
  failures.push(error)
} finally {
  await cleanup(() => browser?.close())
  await cleanup(async () => {
    if (child.exitCode === null && child.signalCode === null) child.stdin.end()
    const deadline = setTimeout(() => child.kill(), suite ? 45_000 : 15_000)
    const [code] = await exit.finally(() => clearTimeout(deadline))
    assert.equal(code, 0, 'Launcher must shut down cleanly')
  })
  if (scratch) await cleanup(() => rm(scratch, { recursive: true, force: true }))
  await cleanup(async () => {
    assert.equal((await readdir(temporary)).length, 0, 'Launcher did not clean its temporary directory')
    await rmdir(temporary)
  })
}
if (failures.length === 1) throw failures[0]
if (failures.length) throw new AggregateError(failures, 'Trial and cleanup failures')
console.log('PASS clean launcher shutdown and disposable identities')

async function verifyHelios(browser, url) {
  const errors = []
  const tabs = []
  for (const [name, width] of [['探索者一', 1366], ['探索者二', 390]]) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: 'reduce' })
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
  // Drive each legal movement through the accessible controls. Both players
  // gather independently. No fixture, storage edit or simulated clock is used.
  const move = async (page, axis, target) => {
    const pos = page.getByTestId('node-position')
    const start = Number(await pos.getAttribute('data-' + axis))
    const delta = Math.sign(target - start) * 250
    const label = axis === 'x' ? (delta > 0 ? '节点向右' : '节点向左') : (delta > 0 ? '节点向后' : '节点向前')
    const button = page.getByRole('button', { name: label })
    for (let value = start; value !== target; value += delta) {
      const tick = page.locator('.node-state dd').nth(1)
      const before = await tick.innerText()
      await button.press('Enter')
      await expect(pos).toHaveAttribute('data-' + axis, String(value + delta), { timeout: 15_000 })
      await expect(tick).not.toHaveText(before, { timeout: 10_000 })
    }
  }
  await move(first, 'x', 1500)
  await first.getByRole('button', { name: '节点采集样本 1' }).click()
  await expect(first.getByTestId('node-materials')).toHaveText('1', { timeout: 15_000 })
  await expect(second.getByTestId('node-resources')).toHaveText('1 / 3')
  await move(second, 'z', -2500)
  await second.getByRole('button', { name: '节点采集样本 2' }).click()
  await expect(second.getByTestId('node-materials')).toHaveText('1', { timeout: 15_000 })
  await expect(first.getByRole('button', { name: '交给探索者二 1 份' })).toHaveCount(0)
  await move(second, 'z', 0)
  await expect(first.getByTestId('node-revision')).toHaveText(await second.getByTestId('node-revision').innerText())
  let lost = false
  await first.route('**/request', async route => {
    const command = route.request().postDataJSON()?.request?.Submit?.intent?.command
    if (!lost && command?.TransferSamples) {
      lost = true
      await route.fetch()
      await route.abort('failed')
    } else await route.continue()
  })
  await first.getByRole('button', { name: '交给探索者二 1 份' }).click()
  await expect(first.locator('.pending-operation')).toBeVisible({ timeout: 15_000 })
  await expect(second.getByTestId('node-materials')).toHaveText('2', { timeout: 15_000 })
  const handedOff = await second.getByTestId('node-revision').innerText()
  await first.reload()
  await first.getByRole('button', { name: '探索者一' }).click()
  await first.getByRole('button', { name: '按原字节重试' }).click()
  await expect(first.locator('.pending-operation')).toHaveCount(0, { timeout: 15_000 })
  await expect(first.getByTestId('node-materials')).toHaveText('0')
  await expect(first.getByTestId('node-revision')).toHaveText(handedOff)
  await expect(second.getByTestId('node-materials')).toHaveText('2')
  assert.equal(lost, true)
  await first.close()
  await second.reload()
  await second.getByRole('button', { name: '探索者二' }).click()
  await expect(second.getByTestId('node-revision')).toHaveText(handedOff, { timeout: 15_000 })
  await expect(second.getByTestId('node-materials')).toHaveText('2')
  await move(second, 'x', -2500)
  await second.getByRole('button', { name: '节点采集样本 3' }).click()
  await expect(second.getByTestId('node-materials')).toHaveText('3')
  await move(second, 'x', -1250)
  await second.getByRole('button', { name: '节点建造信标' }).click()
  await expect(second.getByRole('button', { name: '节点信标已建成' })).toBeVisible()
  await expect(second.getByTestId('node-materials')).toHaveText('0')
  console.log('PASS independent gathering, lost transfer response, exact replay, conserved samples and beacon')
  await expect(second.getByText('2 名已加入个体', { exact: true })).toBeVisible()
  assert.equal((await second.request.get(new URL('/static/missing.js', url).href)).status(), 404)
  assert.equal((await second.request.post(new URL('/__wrp_trial/session', url).href, { data: '1' })).status(), 403)
  assert.deepEqual(errors, [])
  console.log('PASS synthetic users, shared state, tab exit, reload, safe session storage and policy')
}
