// Run with Node.js and Playwright installed. No network or running server needed.
const { chromium } = require('@playwright/test')
const assert = require('node:assert/strict')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const fs = require('node:fs/promises')
const { openLab } = require('./local-files.cjs')
async function exercise(browser,width,height){
  const page = await browser.newPage({viewport:{width,height}})
  const errors = []
  page.on('pageerror', e=>errors.push(e.message))
  let unexpected = []
  if (process.env.WRP_REPLAY_HTML) {
    page.on('request', req => { if (!req.url().startsWith('file:')) unexpected.push(req.url()) })
    await page.goto(pathToFileURL(process.env.WRP_REPLAY_HTML).href)
  } else {
    unexpected = await openLab(page, 'index.html', ['index.html','replay.css','replay.js'])
  }
  await page.waitForSelector('#app:visible',{timeout:5000})
  const read = id=>page.locator('#'+id).innerText({timeout:2000})
  const step = n=>page.locator('.steps button').nth(n-1).click({timeout:2500})
  assert.equal(await read('count'),'03 / 10')
  assert.equal(await read('pending'),'3')
  assert.equal(await read('budget'),'2 / 2')
  if(process.argv[2]) await page.screenshot({path:path.join(process.argv[2],width+'.png'),fullPage:true})
  for(let n=1;n<=10;n++){
    await step(n)
    assert.equal(await page.locator('.steps [aria-current]').innerText(),String(n).padStart(2,'0'))
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
    assert.equal(await read('permission'),n>=7?'已撤销':'有效')
    assert.equal(await page.locator('.on').count(),n>=8?3:2)
  }
  assert.equal(await page.isDisabled('#next'),true)
  assert.equal(await page.locator('.row').count(),8)
  await page.selectOption('#actor','1')
  assert.equal(await page.locator('.row').count(),2)
  assert.match(await read('rows'),/已拒绝/)
  await step(7)
  const first=await read('root')
  await page.click('#next')
  await page.click('#proof')
  assert.equal(await read('root'),first)
  assert.match(await read('signers'),/任期 3/)
  await page.keyboard.press('Escape')
  await page.click('#previous')
  assert.equal(await read('count'),'07 / 10')
  await step(10)
  await page.click('#play')
  assert.equal(await read('count'),'01 / 10')
  assert.equal(await page.isDisabled('#previous'),true)
  await page.click('#play')
  assert.equal(await read('play'),'播放')
  assert.deepEqual(unexpected,[])
  assert.deepEqual(errors,[])
  await page.close()
  console.log('PASS',width,'all certificates, receipts, controls, dialog, no horizontal overflow or network')
}
async function run(){
  const browser = await chromium.launch({channel:process.env.WRP_BROWSER || 'chrome',headless:true})
  try{
    await exercise(browser,1440,940)
    await exercise(browser,390,844)
    for(const mode of ['missing','modified']){
      const page=await browser.newPage()
      // Synthetic origin, all requests served by the test without touching the network.
      await page.route('**/*',async route=>{
        const file=new URL(route.request().url()).pathname.slice(1)
        if(!['index.html','replay.js','replay.css'].includes(file)) return route.abort()
        const contentType={'index.html':'text/html','replay.js':'text/javascript','replay.css':'text/css'}[file]
        let body=await fs.readFile(path.resolve(__dirname,'../../labs/web',file),'utf8')
        if(file==='index.html'){
          const [prefix,tail]=body.split('id="trace">')
          const end=tail.indexOf('</script>')
          const raw=tail.slice(0,end)
          const replacement=mode==='missing'?'':raw.replace('"budget":2','"budget":9')
          assert.notEqual(raw,replacement)
          body=prefix+'id="trace">'+replacement+tail.slice(end)
        }
        return route.fulfill({contentType:contentType+';charset=utf-8',body})
      })
      await page.goto('https://wrp.invalid/index.html')
      await page.waitForSelector('body[data-replay=unavailable]',{timeout:5000})
      assert.match(await page.title(), /WRP/)
      assert.ok(await page.isVisible('#error'))
      assert.ok(await page.isHidden('#app'))
      assert.ok(await page.isDisabled('#proof'))
      console.log('PASS',mode,'evidence leaves replay unavailable')
      await page.close()
    }
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
