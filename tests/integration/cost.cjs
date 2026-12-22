const {chromium}=require('@playwright/test')
const assert=require('node:assert/strict')
const { openLab } = require('./local-files.cjs')
;(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true})
 try {
  for(const width of [360,1280]){
   const page=await browser.newPage({viewport:{width,height:900}})
   const errors=[]
   page.on('pageerror',e=>errors.push(e.message))
   const unexpected = await openLab(page, 'cost.html', ['cost.html','cost.css','cost-data.js','cost.js'])
   await page.locator('summary').click()
   for(const btn of await page.locator('button').all()){
    await btn.click()
    assert.equal(await page.locator('[aria-pressed=true]').count(),1)
    assert.equal(await page.locator('tbody tr').count(),7)
    const values=await page.locator('tbody tr').evaluateAll(rs=>rs.map(r=>[...r.cells].map(c=>Number(c.textContent))))
    for(const [i,id] of [[1,'old'],[2,'now']]){
      const median=values.map(row=>row[i]).sort((a,b)=>a-b)[3]
      assert.equal(await page.locator('#'+id).textContent(),median.toFixed(3)+' ms')
    }
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
   }
   assert.equal(await page.locator('button').count(),6)
   assert.deepEqual(unexpected,[])
  assert.deepEqual(errors,[])
   console.log('PASS: six samples groups, median values, layout',width)
   await page.close()
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})