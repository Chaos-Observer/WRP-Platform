import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { published } from '../../../src/shell/download/release'
import { devices, releaseInfo } from '../../../src/shell/download/catalog'

test('download page keeps builds, operating systems and local ZIP checks separate', async ({ page }) => {
  const unexpected: string[] = []
  page.on('request', request => {
    if (new URL(request.url()).origin !== 'http://127.0.0.1:4181' || request.method() !== 'GET')
      unexpected.push(request.method())
  })
  for (const width of [320, 390, 720, 1050, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/download')
    await expect(page.getByRole('heading', { name: '下载客户端' })).toBeVisible()
    await page.getByRole('radio', { name: /Linux ARM64/ }).check()
    await expect(page.getByText('./bin/wrp-trial suite')).toBeVisible()
    if (published) {
      const expected = releaseInfo(published, 'linux-arm64')
      await expect(page.getByRole('link', { name: /下载 Linux ARM64/ })).toHaveAttribute('href', expected.url)
      await page.getByLabel('选择 ZIP 文件').setInputFiles({
        name: 'local-only.zip', mimeType:'application/zip', buffer: Buffer.from('not a package'),
      })
      await expect(page.getByRole('alert')).toContainText('大小不符')
      await page.getByText('查看参考摘要和文件大小').click()
      await expect(page.getByText(expected.sha256)).toBeVisible()
      await page.getByText('使用 GitHub CLI 验证构建来源').click()
      await expect(page.getByText(expected.proof)).toBeVisible()
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    await page.getByRole('radio', { name: /Windows x64/ }).check()
    await expect(page.getByText('Suite.cmd')).toBeVisible()
    await expect(page.getByRole('alert')).toHaveCount(0)
  }
  await page.getByRole('link', { name: /打开本机报告工具/ }).click()
  await expect(page).toHaveURL(/\/account#trial-report$/)
  const card = page.getByRole('region', { name: '查看本机验证报告' })
  await expect(card).toBeFocused()
  await expect(card).toBeInViewport()
  await page.reload()
  await expect(card).toBeFocused()
  await expect(card).toBeInViewport()
  expect(unexpected).toEqual([])
})

const checked = process.env.WRP_VERIFIED_DOWNLOADS
if (checked) {
  test('matches the verified GitHub kits locally without transferring any bytes to a server', async ({ page }) => {
    if (!published) throw new Error('No published preview is registered')
    await page.goto('/download')
    await expect(page.getByLabel('选择 ZIP 文件')).toBeVisible()
    const requests: string[] = []
    page.on('request', request => requests.push(request.method()))
    for (const { id, os, architecture } of devices) {
      const expected = releaseInfo(published, id)
      await page.getByRole('radio', { name: new RegExp(os + ' ' + architecture) }).check()
      await expect(page.getByRole('link', { name: new RegExp('下载 ' + os + ' ' + architecture) }))
        .toHaveAttribute('href', expected.url)
      await page.getByLabel('选择 ZIP 文件').setInputFiles(join(checked, 'assets', expected.name))
      await expect(page.getByRole('status')).toContainText('文件与本页记录的 SHA-256 一致', { timeout: 15_000 })
    }
    expect(requests).toEqual([])
  })
}
