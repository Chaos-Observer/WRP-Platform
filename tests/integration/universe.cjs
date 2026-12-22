const {chromium} = require('@playwright/test')
const assert = require('node:assert/strict')
const {spawn} = require('node:child_process')
const {once} = require('node:events')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const python = process.argv[2] || 'python'
process.chdir(path.resolve(__dirname,'../../labs'))
const profile = fs.mkdtempSync(path.join(os.tmpdir(),'wrp-test-'))
let child, browser, url
async function boot(){
  child=spawn(process.env.WRP_TEST_INTERPRETER||python,['-B','tools/live.py','--profile',profile],{stdio:['ignore','pipe','inherit']})
  url=(await Promise.race([once(child.stdout,'data'),once(child,'exit').then(()=>{throw Error('startup')})]))[0].toString().trim()
}
async function stop(){
  if(child && child.exitCode===null && !child.killed){
    const done=once(child,'close')
    child.kill()
    await done
  }
}
async function main(){
  await boot()
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader']})
  const page=await browser.newPage({viewport:{width:1280,height:1060}})
  page.setDefaultTimeout(10000)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.goto(url)
  await page.waitForSelector('.hero.live')
  await page.waitForSelector('#wallet code')
  const api=async data=>{
    const r=await page.request.post(url+'action',{headers:{Origin:url.slice(0,-1)},data})
    return [r.status(),await r.json()]
  }
  const state=async()=>await (await page.request.get(url+'state')).json()
  const initial=await state()
  const queue=(actor,item)=>api({op:'queue',actor,item,world:0,frame:initial.frame,revision:initial.revision})
  const replies=await Promise.all([queue(0,0),queue(2,0)])
  assert.deepEqual(replies.map(r=>r[0]),[200,200])
  assert.equal((await queue(0,1))[0],409)
  await page.waitForFunction(()=>document.querySelectorAll('#pending button').length===2)
  await page.click('#agent')
  await page.waitForSelector('#agent[aria-pressed=true]')
  await page.click('#settle')
  await page.waitForFunction(()=>window.liveView.state.tick===1)
  const a=await state()
  assert.deepEqual(a.items,[0,1,-1])
  assert.equal((await queue(2,2))[0],409)
  await page.click('#world')
  await page.waitForFunction(()=>window.liveView.state.world===1)
  const b=await state()
  assert.deepEqual(b.accounts,a.accounts)
  assert.deepEqual(b.assets,a.assets)
  assert.equal(b.agent,false)
  await page.click('#items button:nth-child(3)')
  await page.click('#send')
  await page.waitForFunction(()=>window.liveView.state.tick===1)
  const final=await state()
  assert.equal(final.assets.length,3)
  const box=await page.locator('#space').boundingBox()
  await page.mouse.move(box.x+box.width*.7,box.y+70)
  await page.mouse.down()
  await page.mouse.move(box.x+box.width*.75,box.y+70)
  await page.mouse.up()
  for(const width of [1280,360]){
    await page.setViewportSize({width,height:1030})
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
    if(process.env.WRP_SCREENSHOTS) await page.screenshot({path:path.join(process.env.WRP_SCREENSHOTS,'worlds-'+width+'.png'),fullPage:true})
  }
  await stop()
  await boot()
  await page.goto(url)
  await page.waitForSelector('#wallet code')
  const recovered=await state()
  for(const field of ['assets','accounts','digest','positions','world','tick','items'])
    assert.deepEqual(recovered[field],final[field])
  await page.click('#world')
  await page.waitForFunction(()=>window.liveView.state.world===0)
  assert.equal((await state()).digest,a.digest)
  assert.deepEqual(errors,[])
  console.log('PASS WebGL, concurrent writers, agent, 2 worlds, shared inventory, abrupt restart + signed replay')
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{
  if(browser)await browser.close()
  await stop()
  if(path.dirname(profile)!==path.resolve(os.tmpdir()) || !path.basename(profile).startsWith('wrp-test-')) throw Error('unexpected test folder')
  fs.rmSync(profile,{recursive:true,force:true,maxRetries:10,retryDelay:200})
})
