// Exercise five concurrently running three-voter domains from separate browser
// contexts. Inspect only the synthetic UI, never log private session replies.
import assert from 'node:assert/strict'
import { expect as playwrightExpect } from '@playwright/test'

const expect = playwrightExpect.configure({ timeout: 20_000 })
const button = (page, name) => page.getByRole('button', { name, exact: true })
const nav = (page, name) => page.getByRole('navigation', { name: '协作体验导航' })
  .getByRole('link', { name, exact: true })

async function inspect(page) {
  const observations = await page.evaluate(() => ({
    fits: document.documentElement.scrollWidth <= innerWidth,
    sessionFree: !/[a-f0-9]{64}/i.test(JSON.stringify([localStorage, sessionStorage])),
    manualPassword: Boolean(document.querySelector('input[type="password"]')),
  }))
  assert.deepEqual(observations, { fits: true, sessionFree: true, manualPassword: false })
}

export async function verifySuite(browser, url) {
  const problems = []
  const sessions = []
  const tabs = []
  for (const width of [1366, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 910 }, reducedMotion: 'reduce' })
    page.setDefaultTimeout(30_000)
    tabs.push(page)
    page.on('pageerror', error => problems.push(error.name))
    page.on('request', request => {
      const to = new URL(request.url())
      if (!['data:', 'blob:'].includes(to.protocol) && to.hostname !== '127.0.0.1') problems.push('off-device URL')
      if (/[a-f0-9]{64}/i.test(to.href)) problems.push('sensitive URL')
      if (to.pathname === '/__wrp_trial/suite') sessions.push(request.postData())
    })
    await page.goto(url)
    await expect(page.getByRole('heading', { name: '和队友一起探索' })).toBeVisible()
    await expect(page.locator('.suite-place')).toHaveCount(5)
    await inspect(page)
    if (process.env.WRP_CAPTURE_PREVIEW === '1') {
      await page.screenshot({ path: 'reports/web-alpha/suite-' + width + '.png', fullPage: true })
    }
  }
  assert.equal(sessions.length, 0)
  const [one, two] = tabs
  const unauthorized = await one.request.post(new URL('/__wrp_trial/suite', url).href, { data: 'assets:1' })
  assert.equal(unauthorized.status(), 403)
  const enter = async (page, title, service) => {
    const actor = page === one ? 1 : 2
    const before = sessions.length
    await nav(page, title).click()
    const pilot = button(page, actor === 1 ? '探索者一' : '探索者二')
    await expect(pilot).toBeEnabled()
    await inspect(page)
    assert.equal(sessions.length, before)
    await pilot.click()
    await expect(pilot).toHaveCount(0)
    assert.equal(sessions.length, before + 1)
    assert.equal(sessions.at(-1), service + ':' + actor)
    await inspect(page)
  }

  for (const page of tabs) {
    await enter(page, '海岸', 'helios')
    await button(page, '加入此共同世界').click()
    await expect(page.getByTestId('node-revision')).toHaveText(page === one ? '1' : '2')
  }
  await expect(one.getByText('2 名已加入个体', { exact: true })).toBeVisible()
  console.log('PASS two pilots joined the same Helios world')

  for (const page of tabs) {
    await enter(page, '雪山', 'alpine')
    await button(page, '加入观测队').click()
    await expect(page.getByTestId('survey-position')).toHaveText('X 0 · Z 0 mm')
  }
  await expect(one.getByTestId('survey-count')).toContainText('参与者 2')
  await button(two, '向左').click()
  await expect(two.getByTestId('survey-position')).toHaveText('X -250 · Z 0 mm')
  console.log('PASS Alpine has a separate group and authoritative movement')

  for (const page of tabs) await enter(page, '环礁', 'pelagos')
  await button(one, '西岸潮池采样').click()
  await expect(one.getByText('共同调查进度 1 / 6')).toBeVisible()
  await button(two, '同步调查').click()
  await button(two, '西岸潮池恢复').click()
  await expect(two.getByText('共同调查进度 2 / 6')).toBeVisible()
  console.log('PASS both synthetic devices acted on one Pelagos history')

  for (const page of tabs) await enter(page, '资产', 'assets')
  await expect(button(two, '发行测试物品')).toHaveCount(0)
  await expect(one.getByTestId('asset-access')).toContainText('可发行')
  await expect(two.getByTestId('asset-access')).toContainText('可支配')
  await expect(two.getByTestId('asset-access')).not.toContainText('可发行')
  await expect(two.getByTestId('asset-inventory')).toContainText('还没有持仓')
  await one.getByLabel('数量', { exact: true }).fill('10')
  await button(one, '发行测试物品').click()
  await expect(one.getByTestId('asset-available')).toHaveText('10')
  await one.getByLabel('目标主体').selectOption({ label: '探索者二' })
  await one.getByLabel('数量', { exact: true }).fill('4')
  let sends = 0, lookups = 0
  await one.route('**/request', async route => {
    const payload = route.request().postDataJSON()
    if (payload.profile === 'account-assets-raft-host/1') {
      if (payload.command.Lookup) lookups++
      if (payload.command.Submit?.action.Transfer) {
        sends++
        if (sends === 1) {
          const response = await route.fetch()
          assert.equal(response.ok(), true)
          await route.abort('failed')
          return
        }
      }
    }
    await route.continue()
  })
  await button(one, '转移可用物品').click()
  await expect(button(one, '查询原资产操作')).toBeEnabled()
  await inspect(one)
  await one.reload()
  await button(one, '探索者一').click()
  await expect(button(one, '查询原资产操作')).toBeEnabled()
  await button(one, '查询原资产操作').click()
  await expect(one.getByTestId('asset-status')).toContainText('只读复核通过')
  assert.deepEqual([sends, lookups], [1, 1])
  await button(one, '读取本人资产余额').click()
  await expect(one.getByTestId('asset-available')).toHaveText('6')
  await button(two, '读取本人资产余额').click()
  await expect(two.getByTestId('asset-available')).toHaveText('4')
  await two.getByLabel('数量', { exact: true }).fill('1')
  await button(two, '预留物品').click()
  await expect(two.getByTestId('asset-reserved')).toHaveText('1')
  await expect(two.getByTestId('asset-available')).toHaveText('3')
  await expect(two.getByTestId('asset-inventory').getByRole('row').nth(1).getByRole('cell')).toHaveText(['3', '1'])
  await expect(one.getByTestId('asset-inventory').getByRole('row').nth(1).getByRole('cell')).toHaveText(['6', '0'])
  await inspect(two)
  console.log('PASS account grants, one lost transfer reply, read-only recovery after reload and ten units conserved')

  for (const page of tabs) await enter(page, '消息', 'social')
  await button(one, '发送合成私信测试').click()
  await expect(one.getByTestId('social-status')).toContainText('Forbidden')
  await button(two, '关注目标').click()
  await button(two, '读取本人关系').click()
  await expect(two.getByTestId('social-relationship')).toHaveText('关注 是 · 屏蔽 否')
  await button(one, '发送合成私信测试').click()
  await expect(one.getByTestId('social-status')).toContainText('宿主已接受')
  await button(two, '从头读取邮箱').click()
  await expect(two.getByTestId('social-mailbox')).toContainText('本页 1 条')
  await button(one, '创建房间').click()
  await button(one, '邀请目标加入').click()
  await expect(button(one, '邀请目标加入')).toBeEnabled()
  await button(two, '接受房间邀请').click()
  await button(two, '读取本人群角色').click()
  await expect(two.getByTestId('social-room-role')).toHaveText('当前角色 Member')
  await inspect(two)
  console.log('PASS direct-message consent and invitation to the shared room')

  await one.close()
  await two.reload()
  await enter(two, '资产', 'assets')
  await expect(two.getByTestId('asset-reserved')).toHaveText('1')
  await button(two, '释放预留').click()
  await expect(two.getByTestId('asset-available')).toHaveText('4')
  await expect(two.getByTestId('asset-inventory').getByRole('row').nth(1).getByRole('cell')).toHaveText(['4', '0'])
  await enter(two, '环礁', 'pelagos')
  await expect(two.getByText('共同调查进度 2 / 6')).toBeVisible()
  await enter(two, '雪山', 'alpine')
  await expect(two.getByTestId('survey-position')).toHaveText('X -250 · Z 0 mm')
  await enter(two, '海岸', 'helios')
  await expect(two.getByTestId('node-revision')).toHaveText('2')
  await inspect(two)
  assert.equal(new Set(sessions).size, 10)
  assert.deepEqual(problems, [])
  console.log('PASS ten session bindings, tab exit, reload, distinct retained histories and local-only requests')
}
