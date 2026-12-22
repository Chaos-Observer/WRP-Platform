// Capture native exit status and source hashes without loading a portal account.
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync, readdirSync, mkdirSync, mkdtempSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve, relative } from 'node:path'

const root=fileURLToPath(new URL('../',import.meta.url))
const core=resolve(root,'../WRP')
const bin=resolve(root, process.env.WRP_NODE_BIN_DIR || resolve(core,process.env.WRP_TARGET_DIR || 'target/debug'))
const artifacts=resolve(root,'artifacts')
mkdirSync(artifacts,{recursive:true})
const out=mkdtempSync(resolve(artifacts,'nonpublic-web-'+Date.now()+'-'))
console.log('Evidence',out)
function inventory(){
  const files=['package.json','pnpm-lock.yaml','index.html','vite.config.ts','tsconfig.json','tsconfig.node.json','tsconfig.app.json',
    'playwright.config.ts','playwright.production.config.ts','tools/verify_nonpublic_web.mjs','tools/static-site.ts','tools/check-site.mjs','tools/create-release-manifest.mjs','tools/release-sources.mjs','tools/web-inventory.ts','tools/verify-trial.mjs','tools/verify-suite.mjs','tools/site_archive.py','pnpm-workspace.yaml'].map(path=>resolve(root,path))
  for (const sub of ['src','tests/browser','public','deploy','../WRP/specs']) {
    for(const item of readdirSync(resolve(root,sub),{recursive:true,withFileTypes:true})){
      if(item.isFile())files.push(resolve(item.parentPath,item.name))
    }
  }
  for (const file of ['create_browser_replica_fixture.py','create_browser_node_fixture.py']) files.push(resolve(core,'tools/fixtures',file))
  for (const file of readdirSync(bin).filter(file=>/^wrp-[a-z-]+(?:\.exe)?$/.test(file))) files.push(resolve(bin,file))
  return Object.fromEntries(files.sort().map(path=>[relative(root,path),createHash('sha256').update(readFileSync(path)).digest('hex')]))
}
const before=inventory()
const checks=[]
const browser=['node_modules/@playwright/test/cli.js','test','--reporter=dot']
const steps = [
  ['typescript',['node_modules/typescript/bin/tsc','-b']],
  ['vitest',['node_modules/vitest/vitest.mjs','run']],
  ['build',['node_modules/vite/bin/vite.js','build']],
  ['release-manifest',['tools/create-release-manifest.mjs']],
  ['release-files',['tools/check-site.mjs']],
  ['development',browser],
  ['production',[...browser,'--config','playwright.production.config.ts']],
  ['two-player-trial',['tools/verify-trial.mjs']],
  ['five-service-trial',['tools/verify-trial.mjs','--suite']],
]
for(const [name,args] of steps){
  const start=Date.now()
  const result=spawnSync(process.execPath,args,{cwd:root,encoding:'utf8',windowsHide:true,maxBuffer:16*1024*1024,
    env:{...process.env,WRP_NODE_BIN_DIR:bin,NO_COLOR:'1'}})
  const log=[result.stdout,result.stderr,result.error?.message].filter(Boolean).join('\n')
    .replace(/(capability["']?\s*[:=]\s*["']?)[a-f0-9]{64}/gi,'$1[redacted]')
  writeFileSync(resolve(out,name+'.log'),log)
  checks.push({name,args,exit_code:result.status,seconds:(Date.now()-start)/1000})
  console.log(name,result.status,log.slice(-180))
  if(result.status!==0 && name==='build')break
}
const after=inventory()
const unchanged=JSON.stringify(before)===JSON.stringify(after)
const passed=checks.length===steps.length && checks.every(item=>item.exit_code===0) && unchanged
writeFileSync(resolve(out,'verification.json'),JSON.stringify({
  profile:'wrp-web-nonpublic/3',scope:'one host, Chromium and local Rust processes',passed,checks,source_unchanged:unchanged,before,after,
},null,2))
if(!passed)process.exitCode=1
