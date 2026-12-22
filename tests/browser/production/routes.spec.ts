import { expect, test } from '@playwright/test'
import { origin, pages, pageTitle } from '../../../src/shell/routes'

test('every release route can open directly with the right metadata', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  for (const route of pages) {
    const response = await page.goto(route.path)
    expect(response?.status()).toBe(200)
    await expect(page).toHaveTitle(pageTitle(route))
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', origin + route.path)
    await expect(page.locator('meta[name=robots]')).toHaveAttribute('content', (route.index ? 'index' : 'noindex') + ',follow')
    await expect(page.locator('#main-content').getByRole('heading', { level: 1 }).first()).toBeVisible()
    await expect(page.getByRole('heading', { name: '找不到这个页面' })).toHaveCount(0)
    await expect(page.getByText(/此路径仅用于已确认的页面/)).toHaveCount(0)
  }
  const missing = await page.goto('/unknown-route')
  expect(missing?.status()).toBe(404)
  const missingScript = await page.request.get('/static/not-in-the-build.js')
  expect(missingScript.status()).toBe(404)
  expect(missingScript.headers()['cache-control']).not.toContain('immutable')
  await expect(page).toHaveTitle('找不到这个页面 · WRP')
  await expect(page.getByRole('heading', { name: '找不到这个页面' })).toBeVisible()
  expect(errors).toEqual([])
})

test('the mobile directory is keyboard accessible and does not download the 3D engine', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 })
  const downloads: string[] = []
  page.on('request', request => downloads.push(request.url()))
  await page.goto('/')
  const skip = page.getByRole('link', { name: '跳到主要内容' })
  await expect(skip).toHaveCSS('clip-path', 'inset(50%)')
  await page.keyboard.press('Tab')
  await expect(skip).toBeFocused()
  await expect(skip).toHaveCSS('clip-path', 'none')
  await page.keyboard.press('Enter')
  await expect(page.locator('#main-content')).toBeFocused()
  await expect(skip).toHaveCSS('clip-path', 'inset(50%)')
  const nav = page.getByRole('navigation', { name: '移动导航' })
  await nav.getByRole('button').click()
  await nav.getByRole('link', { name: '世界' }).click()
  await expect(page).toHaveTitle('发现世界 · WRP')
  await expect(nav.getByRole('button')).toHaveAttribute('aria-expanded', 'false')
  await expect(page.locator('#main-content')).toBeFocused()
  await expect(page.getByRole('searchbox')).toBeVisible()
  expect(downloads.filter(url => /three-(core|renderer)|groundScene|PlayableWorld|PelagosExplorer/.test(url))).toEqual([])
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
})
