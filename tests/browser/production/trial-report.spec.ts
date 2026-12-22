import { expect, test } from '@playwright/test'
import { trialSteps } from '../../../src/protocol/trialReport'

test('reviews a report offline without network, storage, or untrusted content in error messages', async ({ page, context }) => {
  await page.setViewportSize({ width: 360, height: 760 })
  await page.goto('/account')
  const input = page.getByLabel('选择验证报告')
  await expect(input).toBeAttached()
  await context.setOffline(true)
  const requests: string[] = []
  page.on('request', request => requests.push(request.url()))
  const report = {
    schema: 'wrp-trial/1', passed: true, runtime_version: '0.1.0-alpha.11',
    source_revision: 'a'.repeat(40), stopped_at: null, profile: 'helios-raft-host/2',
    replication: 'wrp-raft-quic-alpha/2', scope: 'loopback', transport: 'QUIC',
    family: 'IPv4', physical_hosts: 1, voters: 3, operators: 1, failure_model: 'crash',
    os: 'linux', arch: 'aarch64', duration_ms: 2931, checks: trialSteps, cleaned: true,
    portal_required: false, public_reachability_tested: false,
  }
  const upload = (value: object) => input.setInputFiles({
    name: 'personal-path.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(value)),
  })
  await upload(report)
  await expect(page.getByText('本机验证通过')).toBeVisible()
  await expect(page.getByText('linux · aarch64 · IPv4')).toBeVisible()
  await page.getByText('查看逐项结果').click()
  await expect(page.locator('.trial-result li')).toHaveCount(12)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await upload({ ...report, passed: false, stopped_at: 'leader_replaced', checks: trialSteps.slice(0, 4) })
  await expect(page.getByText('未完成 · 主节点退出后重新选举')).toBeVisible()
  await upload({ ...report, personal: 'secret-placeholder' })
  await expect(page.getByRole('alert')).toContainText('无法读取报告')
  await expect(page.getByText(/secret-placeholder|personal-path|主节点退出后重新选举/)).toHaveCount(0)
  await upload(report)
  await page.getByRole('button', { name: '清除报告' }).click()
  await expect(page.locator('.trial-result')).toHaveCount(0)
  expect(await input.inputValue()).toBe('')
  expect(await page.evaluate(() => [localStorage.length, sessionStorage.length])).toEqual([0, 0])
  expect(requests).toEqual([])
})
