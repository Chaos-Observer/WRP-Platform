'use strict'
// A local, read-only consumer of a gateway-verified public F2 view.
const $ = selector => document.querySelector(selector)
const actors = ['玩家 0', 'AI 代理', '玩家 2', '授权者']
const results = {ADMITTED:'待裁决', ACQUIRED:'已获得', TAKEN:'已被领取',
  HIT:'命中', DENIED:'已拒绝', REVOKED:'已撤权', EXHAUSTED:'额度耗尽', LIMIT:'达到上限', INACTIVE:'无法行动'}
const states = {EMPTY:'等待首次确认', CACHED:'本地缓存', ADVANCED:'确认新位置', UNCHANGED:'位置未变',
  STALE:'核验已过期', UNAVAILABLE:'来源不可用', UNVERIFIED:'核验未通过',
  DISCONNECTED:'网关连接中断', PAUSED:'已暂停读取'}
const warnings = {
  STALE:'超过核验时限。下方保留最近一次已确认的状态。',
  UNAVAILABLE:'无法从来源取得确认，请勿根据缓存判断操作是否已生效。',
  UNVERIFIED:'未通过完整性检查。已停止更新，等待可验证的数据。',
  DISCONNECTED:'浏览器无法连接本地网关，正在自动重试。',
  PAUSED:'仅暂停浏览器读取。世界仍会继续运行。'
}
let latest=null, requested=0, pause=false, fault=null, timer, inflight, failures=0

function label(tag,text,cls=''){
  const el=document.createElement(tag)
  el.textContent=text
  el.className=cls
  return el
}

function rows(){
  const target=$('#rows')
  const filter=$('#actor').value
  const ops=latest.view.snapshot.operations.filter(op=>filter==='all'||String(op.actor)===filter)
  target.replaceChildren()
  for(const op of ops.sort((a,b)=>b.tick-a.tick)){
    const row=label('div','','row')
    const action={take:'领取物品 '+op.target, shoot:'射击玩家 '+op.target, revoke:'撤销代理权限'}[op.action]
    const style=op.status==='ADMITTED'?'pending':op.status==='DENIED'?'denied':''
    row.append(label('span',actors[op.actor]),label('span',action),label('b',results[op.status],style))
    row.title='第 '+op.tick+' 帧 · 操作 '+op.id
    target.append(row)
  }
  if(!ops.length) target.append(label('small','尚无相关操作。'))
}

function render(s){
  $('#signers').textContent=s.signers.length+' / 3 签名'
  $('.nodes').replaceChildren(...[0,1,2].map(n=>{
    const present=s.signers.includes(n)
    const b=label('b','见证 '+n,present?'signed':'')
    b.setAttribute('aria-label',b.textContent+(present?' 已签名':' 未签名'))
    return b
  }))
  $('#root').textContent=s.root
  $('#term').textContent='任期 '+s.term
  $('#metrics').replaceChildren(label('span','已裁决 '+s.closed+' 帧'),label('span','日志 '+s.entries+' 条'))
  $('#items').replaceChildren(...s.owners.map((owner,i)=>{
    const item=label('div','')
    item.append(label('span','物品 '+i),label('b',owner<0?'无主':actors[owner]))
    return item
  }))
  $('#players').replaceChildren(...s.alive.map((alive,i)=>{
    const p=label('div','')
    p.append(label('small',actors[i]),label('b',i===1 && s.revoked?'已撤权':alive?'可行动':'已失活'))
    return p
  }))
  $('#budget').textContent=s.budget+' / 2'
  $('#pending').textContent=s.operations.filter(op=>op.status==='ADMITTED').length
  $('#permission').textContent=s.revoked?'已撤销':'有效'
  $('#permission').classList.toggle('revoked',s.revoked)
  rows()
  $('#panels').hidden=false
}

function check(ok){
  if(!ok) throw new TypeError('invalid observation')
}
const digest=v=>typeof v==='string' && /^[a-f0-9]{64}$/.test(v)
const integer=v=>Number.isSafeInteger(v) && v>=0
function validate(m){
  const v=m.view, s=v.snapshot
  check(m.schema==='wrp.observation/1' && v.schema==='wrp.f2.view/1' && digest(v.config) && v.region==='A')
  check(integer(m.sequence) && m.maxAgeMs===5000 && [m.checkedAgeMs,m.advancedAgeMs].every(n=>n===null||integer(n)))
  check(['EMPTY','CACHED','ADVANCED','UNCHANGED','UNAVAILABLE','UNVERIFIED'].includes(v.status))
  check(m.status===v.status || (m.status==='STALE' && ['ADVANCED','UNCHANGED'].includes(v.status)))
  if(['ADVANCED','UNCHANGED'].includes(v.status)) check(m.checkedAgeMs!==null && s)
  if(latest){
    check(latest.view.config===v.config && m.sequence>=latest.sequence)
    if(m.sequence===latest.sequence) check(JSON.stringify(v)===JSON.stringify(latest.view))
  }
  const old=latest?.view.snapshot
  if(s===null){check(!old);return}
  check(typeof s.term==='string' && /^[1-9][0-9]{0,18}$/.test(s.term) && BigInt(s.term)<2n**63n)
  check(integer(s.entries) && s.entries<=128 && digest(s.root) && integer(s.closed) && s.closed<=s.entries)
  check(Array.isArray(s.signers) && s.signers.length>=2 && new Set(s.signers).size===s.signers.length &&
        s.signers.every(a=>integer(a)&&a<3))
  check(Array.isArray(s.owners) && s.owners.length===3 && s.owners.every(o=>[-1,0,1,2].includes(o)))
  check(Array.isArray(s.alive) && s.alive.length===3 && s.alive.every(b=>typeof b==='boolean') &&
        typeof s.revoked==='boolean' && integer(s.budget) && s.budget+s.owners.filter(o=>o>=0).length===2)
  check(Array.isArray(s.operations) && s.operations.every(op=>integer(op.actor) && op.actor<4 &&
    integer(op.target) && op.target<3 && integer(op.tick) && typeof op.id==='string' &&
    ['take','shoot','revoke'].includes(op.action) && Object.hasOwn(results,op.status)))
  if(old){
    check(BigInt(s.term)>=BigInt(old.term) && s.entries>=old.entries)
    if(s.entries===old.entries){
      check(s.root===old.root)
      for(const field of ['owners','alive','operations','closed','budget','revoked'])
        check(JSON.stringify(s[field])===JSON.stringify(old[field]))
    }
  }
}

function tick(){
  const extra=performance.now()-requested
  let state=pause?'PAUSED':fault||latest?.status||'EMPTY'
  if((state==='ADVANCED'||state==='UNCHANGED') && latest.checkedAgeMs+extra>=latest.maxAgeMs) state='STALE'
  if(document.body.dataset.state!==state){
    document.body.dataset.state=state
    $('#status').textContent=states[state]
    $('#warning').hidden=!warnings[state]
    $('#warning').textContent=warnings[state]||''
  }
  const elapsed=t=>Math.floor((t+extra)/1000)+' 秒前'
  if(latest?.checkedAgeMs!=null) $('#checked').textContent='核验于 '+elapsed(latest.checkedAgeMs)
  if(latest?.advancedAgeMs!=null) $('#advanced').textContent='位置更新于 '+elapsed(latest.advancedAgeMs)
}

async function poll(){
  if(inflight || pause) return
  const controller=new AbortController()
  inflight=controller
  const start=performance.now()
  const abort=setTimeout(()=>controller.abort(),2500)
  try{
    const response=await fetch('/api/observation',{signal:controller.signal,cache:'no-store',
      credentials:'omit',redirect:'error',headers:{'X-WRP-View':'1'}})
    if(!response.ok) throw new Error('unavailable')
    const data=await response.json()
    if(controller.signal.aborted || pause) return
    try{validate(data)}catch{
      fault='UNVERIFIED'
      failures++
      return
    }
    const changed=!latest || latest.sequence!==data.sequence
    const update=!latest || JSON.stringify(data.view.snapshot)!==JSON.stringify(latest.view.snapshot)
    // Seeing the same cached observation again never restarts its expiry timer.
    if(!changed){
      for(const key of ['checkedAgeMs','advancedAgeMs']){
        if(latest[key]!=null) data[key]=Math.max(data[key],latest[key]+start-requested)
      }
    }
    requested=start
    latest=data
    failures=0
    fault=null
    if(update && data.view.snapshot) render(data.view.snapshot)
  }catch{
    if(!pause){fault='DISCONNECTED';failures++}
  }finally{
    clearTimeout(abort)
    inflight=null
    tick()
    if(!pause) timer=setTimeout(poll,Math.min(8000,500*2**Math.min(4,failures)))
  }
}

$('#actor').onchange=rows
$('#pause').onclick=()=>{
  pause=!pause
  clearTimeout(timer)
  $('#pause').textContent=pause?'继续读取':'暂停读取'
  if(pause) inflight?.abort()
  else poll()
  tick()
}
setInterval(tick,250)
poll()
