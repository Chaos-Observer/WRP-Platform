import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { execFileSync } from 'node:child_process'

const core = resolve(process.cwd(), '../WRP')
const dir = process.env.WRP_NODE_BIN_DIR || resolve(core, process.env.WRP_TARGET_DIR || 'target/debug')
const cli = resolve(dir, process.platform === 'win32' ? 'wrp-pelagos.exe' : 'wrp-pelagos')
const native = (mode:string, seed:string, input?:Buffer) => JSON.parse(execFileSync(cli,[mode,seed],{input,windowsHide:true,timeout:10000}).toString())
test('Link checkpoint replays offline, protects edits and exports a native continuation',async({page,context})=>{
  const file=resolve('tests/browser/fixtures/pelagos-alpha2.json')
  const sha='758d54294670cde7517461cd022c3debfb7b52c55bb272142fa6a083e709949c'
  await page.goto('/account')
  await page.getByRole('link',{name:/在沧海环礁载入检查点/}).click()
  await expect(page.locator('.reef-mount canvas')).toBeVisible()
  await context.setOffline(true)
  const requests:string[]=[]
  page.on('request', req=>requests.push(req.url()))
  // Read reviewed fixture bytes in the test process so browser and native inputs
  // stay identical on transparent file encryption filesystems.
  await page.getByLabel('检查点文件').setInputFiles({
    name: 'pelagos-alpha2.json', mimeType: 'application/json', buffer: readFileSync(file),
  })
  const hash=page.getByLabel('预期检查点 SHA-256')
  const load=page.getByRole('button',{name:'核验并载入'})
  await hash.fill(sha)
  await load.click()
  await expect(page.getByText(/已核验并载入原始检查点/)).toContainText(sha)
  await expect(page.getByLabel('区域种子')).toHaveValue('906112438')
  await expect(page.getByRole('button',{name:'北部泻湖已恢复'})).toBeDisabled()
  await page.getByRole('button',{name:'东岸浅滩采样'}).click()
  await hash.fill('0'.repeat(64))
  await load.click()
  await expect(page.getByText(/核验失败/)).toBeVisible()
  await hash.fill(sha)
  page.once('dialog', dialog=>dialog.dismiss())
  await load.click()
  await expect(page.getByText(/已取消/)).toBeVisible()
  await expect(page.getByText('调查进度 3 / 6')).toBeVisible()
  expect(requests).toEqual([])
  const record=await download(page,'保存调查记录')
  await page.close()
  expect(native('replay','906112438',record.buffer).revision).toBe(3)
})

async function download(page:Page,button:string) {
  const pending=page.waitForEvent('download')
  await page.getByRole('button',{name:button}).click()
  const saved=await pending
  return {name:saved.suggestedFilename(),mimeType:'application/json',buffer:readFileSync(await saved.path())}
}

test('Pelagos generated package and local deltas survive portal exit and offline inspection',async({page,context})=>{
  test.setTimeout(90000)
  const seed='4294967295'
  const original=native('generate',seed)
  await page.goto('/worlds')
  await page.getByRole('link',{name:'试玩沧海环礁'}).click()
  await page.getByLabel('区域种子').fill(seed)
  await page.getByRole('button',{name:'生成区域'}).click()
  await expect(page.getByTestId('region-digest')).toHaveText(original.digest)
  await expect(page.locator('.reef-mount canvas')).toBeVisible()
  await page.getByRole('button',{name:'切换到地图'}).click()
  await expect(page.getByRole('img',{name:/环礁地形图/})).toBeVisible()
  await page.getByRole('button',{name:'西岸潮池采样'}).click()
  await page.getByRole('button',{name:'西岸潮池恢复'}).click()
  const record=await download(page,'保存调查记录')
  const manifest=await download(page,'下载清单')
  const scene=await download(page,'下载场景')
  expect(JSON.parse(manifest.buffer.toString())).toEqual(original.manifest)
  expect(scene.buffer.toString()).toBe(original.scene_json)
  await page.close()
  const replay=native('replay',seed,record.buffer)
  expect(replay.revision).toBe(2)
  expect(replay.digest).toBe(original.digest)
  const next=await context.newPage()
  await next.goto('/studio')
  const picker=next.getByLabel('选择同级内容文件')
  await picker.setInputFiles([scene,manifest])
  await next.getByLabel('预期清单摘要').fill(original.digest)
  await next.getByRole('button',{name:'校验内容包'}).click()
  await expect(next.getByText(/内容字节校验通过/)).toBeVisible()
  const altered=Buffer.from(scene.buffer)
  altered[0]^=1
  await picker.setInputFiles([manifest,{...scene,buffer:altered}])
  await next.getByRole('button',{name:'校验内容包'}).click()
  await expect(next.getByText(/资源摘要不一致/)).toBeVisible()
  await expect(next.getByRole('link',{name:'从种子重建环礁'})).toHaveCount(0)
  await picker.setInputFiles([manifest,scene])
  await next.getByRole('button',{name:'校验内容包'}).click()
  await next.getByRole('link',{name:'从种子重建环礁'}).click()
  await expect(next.getByTestId('region-digest')).toHaveText(original.digest)
  await context.setOffline(true)
  await next.getByLabel('恢复调查记录').setInputFiles(record)
  await expect(next.getByText('调查进度 2 / 6')).toBeVisible()
  await next.getByLabel('恢复调查记录').setInputFiles({...record,buffer:Buffer.from('{}')})
  await expect(next.getByText(/记录无效/)).toBeVisible()
  await expect(next.getByText('调查进度 2 / 6')).toBeVisible()
  for(const place of ['北部泻湖','东岸浅滩'])for(const op of ['采样','恢复']) await next.getByRole('button',{name:place+op}).click()
  await expect(next.getByText('调查进度 6 / 6')).toBeVisible()
  const complete=await download(next,'保存调查记录')
  await next.close()
  expect(native('replay',seed,complete.buffer).revision).toBe(6)
})
test('Pelagos mobile fallback works without WebGL',async({page})=>{
  await page.setViewportSize({width:390,height:844})
  await page.addInitScript(()=>{HTMLCanvasElement.prototype.getContext=()=>null})
  await page.goto('/world/pelagos')
  await expect(page.getByText(/三维视图不可用/)).toBeVisible()
  await page.getByRole('button',{name:'北部泻湖采样'}).click()
  await expect(page.getByText('调查进度 1 / 6')).toBeVisible()
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
})
