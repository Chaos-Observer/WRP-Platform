const {chromium} = require('@playwright/test')
const assert = require('node:assert/strict')
const {spawn,execFileSync} = require('node:child_process')
const {once} = require('node:events')
const path = require('node:path')
const fs = require('node:fs')
const python = process.argv[2] || 'python'
const dest = process.argv[3]
process.chdir(path.resolve(__dirname,'../../labs'))

async function run() {
  const child = spawn(python,['-B','tools/live.py','--port','0'],{stdio:['ignore','pipe','inherit']})
  let browser
  try {
    const url = (await Promise.race([once(child.stdout,'data'),once(child,'exit').then(()=>{throw Error('startup')})]))[0].toString().trim()
    browser = await chromium.launch({channel:'chrome',headless:true})
    for(const width of [1280,360]){
      const page = await browser.newPage({viewport:{width,height:900}})
      page.setDefaultTimeout(8000)
      const errors = []
      page.on('pageerror',e=>errors.push(e.message))
      page.on('dialog',d=>d.accept())
      await page.goto(url)
      const expectText = async (id,part)=> page.locator(id).filter({hasText:part}).first().waitFor()
      const click = async id=> page.locator(id).click()
      const toggle = i=>click('[data-node="'+i+'"] [data-op=toggle]')
      const submit = async n=>{
        await click('#send')
        await expectText('#tick','0'+n)
      }
      await expectText('#status','3/3')
      await toggle(2)
      await expectText('#status','2/3')
      await submit(1)
      await expectText('#items','岚 持有')
      await click('#items button:nth-child(2)')
      await click('#revoke')
      await submit(2)
      await expectText('#events','凛 · 无权限')
      await expectText('#items','澈 持有')
      await toggle(1)
      await expectText('#status','停写')
      assert(await page.locator('#send').isDisabled())
      await toggle(2)
      await expectText('#nodes','落后 2 帧')
      assert(await page.locator('[data-op=sync]').isDisabled())
      await toggle(1)
      await expectText('#status','2/3')
      await click('[data-op=sync]')
      await expectText('#nodes','落后 1 帧')
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
      if(dest){
        fs.mkdirSync(dest,{recursive:true})
        await page.screenshot({path:path.join(dest,'room-'+width+'.png'),fullPage:true})
      }
      await click('[data-op=sync]')
      await expectText('#status','3/3')
      await click('#items button:nth-child(3)')
      await click('#actors button:nth-child(2)')
      await submit(3)
      await expectText('#events','配额不足')
      const download = page.waitForEvent('download')
      await click('#export')
      const file = await (await download).path()
      const report = execFileSync(python,['-B','tools/verify_room.py',file],{encoding:'utf8'})
      assert.match(report,/PASS 3 frames, owners \(0, 2, -1\) budget 0/)
      console.log(report.trim())
      await click('#reset')
      await expectText('#tick','00')
      assert.deepEqual(errors,[])
      await page.close()
      console.log('PASS Chrome',width)
    }
  } finally {
    if(browser) await browser.close()
    child.kill()
  }
}
run().catch(e=>{console.error(e);process.exitCode=1})
