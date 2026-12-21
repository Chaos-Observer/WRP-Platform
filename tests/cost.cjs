const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const {pathToFileURL}=require('node:url')
const path=require('node:path')
;(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true})
 try {
  for(const width of [360,1280]){
   const page=await browser.newPage({viewport:{width,height:900}})
   const errors=[]
   page.on('pageerror',e=>errors.push(e.message))
   await page.goto(pathToFileURL(path.resolve(__dirname,'../web/cost.html')).href)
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
   assert.deepEqual(errors,[])
   console.log('PASS: six samples groups, median values, layout',width)
   await page.close()
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})