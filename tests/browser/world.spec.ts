import { expect, test } from '@playwright/test'

// The virtual clock advances many simulation ticks in one call. Keep the
// camera still between inputs so a screenshot comparison measures the drag,
// not the changing sea. Directory tests also run with ordinary animation.
test.use({ reducedMotion: 'reduce' })
test.beforeEach(() => { test.setTimeout(100_000) })

for (const width of [1280, 390]) {
  test(`local world task and rendering at ${width}px`, async ({ page }) => {
    const errors: string[] = []
    await page.clock.install()
    page.on('pageerror', error => errors.push(error.message))
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/worlds')
    await expect(page.getByText('目录预览模式')).toBeVisible()
    await page.getByRole('link', { name: '试玩赫利俄斯前哨' }).click()
    await expect(page.locator('.play-stage canvas')).toBeVisible()
    const stage = page.getByRole('group', { name: /海岸探索/ })
    const move = async (key: string, ticks: number) => {
      await stage.focus()
      await page.keyboard.down(key)
      await page.clock.runFor(ticks * 100)
      await page.keyboard.up(key)
    }
    await expect(page.getByRole('button', { name: /请接近青色/ })).toBeDisabled()
    await move('d', 12)
    await page.getByRole('button', { name: /采集样本 1/ }).click()
    await expect(page.getByTestId('item-sample-01')).toHaveAttribute('data-state', '本页背包')
    await expect(page.getByText(/未持久化 · 未连接账户或共享节点/)).toBeVisible()
    await move('a', 12)
    await move('w', 16)
    await page.getByRole('button', { name: /采集样本 2/ }).click()
    await move('s', 20)
    await move('a', 14)
    await page.getByRole('button', { name: /采集样本 3/ }).click()
    await expect(page.locator('.goal-count')).toHaveText('3 / 3')
    await move('d', 14)
    await move('w', 4)
    await page.getByRole('button', { name: /消耗 3 份材料/ }).click()
    await expect(page.getByRole('button', { name: /海岸信标已建成/ })).toBeDisabled()
    await expect(page.getByText('临时物品 0 / 3')).toBeVisible()
    await expect(page.getByText('信标已建 · 样本已消耗')).toBeVisible()
    for (const id of ['sample-01', 'sample-02', 'sample-03']) await expect(page.getByTestId(`item-${id}`)).toHaveAttribute('data-state', '已投入信标')
    await expect(page.locator('.quest-notice')).toContainText('没有写入任何节点')
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({ path: `reports/web-alpha/helios-${width}.png`, fullPage: true })
    expect(errors).toEqual([])
  })
}

test('world task remains usable when WebGL initialization fails', async ({ page }) => {
  await page.clock.install()
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (...args: unknown[]) {
      if (String(args[0]).startsWith('webgl')) return null
      return Reflect.apply(original, this, args)
    } as typeof original
  })
  await page.goto('/world/helios')
  await expect(page.getByText(/WebGL 无法启动/)).toBeVisible()
  await expect(page.getByRole('img', { name: '海岸采集地图' })).toBeVisible()
  await expect(page.getByRole('button', { name: '重试三维视图' })).toBeEnabled()
  await page.getByRole('group', { name: /海岸探索/ }).focus()
  await page.keyboard.down('d')
  await page.clock.runFor(1200)
  await page.keyboard.up('d')
  await page.getByRole('button', { name: /采集样本 1/ }).click()
  await expect(page.locator('.goal-count')).toHaveText('1 / 3')
  await expect(page.locator('.quest-notice')).toContainText('没有写入任何节点')
})


test('camera controls preserve simulation coordinates and scene re-entry cleans its canvas', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto('/world/helios')
  const canvas = page.locator('canvas[data-scene-profile="helios-coast/2"]')
  await expect(canvas).toBeVisible()
  const beforePosition = await page.getByTestId('position').textContent()
  const bounds = await canvas.boundingBox()
  if (!bounds) throw new Error('Missing scene geometry')
  const before = await canvas.screenshot()
  await page.mouse.move(bounds.x + bounds.width * 0.55, bounds.y + bounds.height * 0.5)
  await page.mouse.down()
  await page.mouse.move(bounds.x + bounds.width * 0.8, bounds.y + bounds.height * 0.6, { steps: 12 })
  await page.mouse.up()
  await page.mouse.wheel(0, -180)
  await expect.poll(async () => (await canvas.screenshot()).equals(before), { timeout: 15_000 }).toBe(false)
  await expect(page.getByTestId('position')).toHaveText(beforePosition!)
  await page.screenshot({ path: 'reports/web-alpha/helios-coast-camera.png', fullPage: true })
  await page.getByRole('link', { name: '← 世界目录' }).click()
  await expect(page.locator('.play-stage canvas')).toHaveCount(0)
  await page.getByRole('link', { name: '试玩赫利俄斯前哨' }).click()
  await expect(page.locator('.play-stage canvas')).toHaveCount(1)
  expect(errors).toEqual([])
})

test('alpine station calibrates in order and returns to base', async ({ page }) => {
  await page.clock.install()
  await page.goto('/worlds')
  await page.getByRole('link', { name: '试玩北岭气象站' }).click()
  await expect(page.locator('canvas[data-scene-profile="alpine-station/1"]')).toBeVisible()
  const stage = page.getByRole('group', { name: /雪山观测/ })
  const move = async (key: string, ticks: number) => {
    await stage.focus()
    await page.keyboard.down(key)
    await page.clock.runFor(ticks * 100)
    await page.keyboard.up(key)
  }
  await stage.press('e')
  await expect(page.getByText('请先到达下一台指定仪器')).toBeVisible()
  await page.screenshot({ path: 'reports/web-alpha/alpine-start.png', fullPage: true })
  await move('a', 16)
  await page.getByRole('button', { name: /校准风速仪/ }).click()
  await move('w', 18)
  await stage.press('e')
  await move('d', 30)
  await page.getByRole('button', { name: /校准积雪仪/ }).click()
  await expect(page.locator('.goal-count')).toHaveText('3 / 3')
  await expect(page.getByRole('button', { name: /汇总观测记录/ })).toBeDisabled()
  await move('a', 14)
  await move('s', 18)
  await stage.press('e')
  await expect(page.getByRole('button', { name: /观测记录已汇总/ })).toBeDisabled()
  await page.setViewportSize({ width: 390, height: 844 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.getByRole('button', { name: '重新开始本地探索' }).click()
  await expect(page.locator('.goal-count')).toHaveText('0 / 3')
})
