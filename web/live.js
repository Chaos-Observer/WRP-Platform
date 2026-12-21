'use strict'
const $ = id => document.getElementById(id)
const names = ['岚','凛','澈','管理者']
const resources = ['潮汐晶','紫星核','日耀石']
const labels = {ACQUIRED:'获得', TAKEN:'已被领取', EXHAUSTED:'配额不足', REVOKED:'撤销凛的权限', DENIED:'无权限'}
const worlds = ['曙光轨道站','暮海环城']
const errors = {occupied:'此角色已登记或由代理控制。',pending:'请先结算或取消已登记的申请。',denied:'凛已经登记或权限已撤销。',empty:'还没有可执行的申请。',reopen:'存档已由其他服务更新，请重启本服务。',stale:'其他窗口已操作，已刷新，请重新选择。',quorum:'见证不足，写入已暂停。',sources:'请先恢复两个同步节点。',halted:'校验或存储异常，本局已停写。',limit:'本局已结束，请重新开局。',invalid:'请检查所选角色和资源。'}
const nodeName = i => '见证 ' + 'ABC'[i]
let state, item = 0, selected = [0,1,2], busy = false, loading = false, connected = false

function log(e) {
  if (e.op === 'toggle') return nodeName(e.node) + (e.online ? ' 已重连' : ' 已断开')
  if (e.op === 'sync') return nodeName(e.node) + ' 已追赶　' + e.start + ' → ' + e.end
  const results = e.results.map(([a,,r]) => names[a] + (e.intents?' '+resources[e.intents.find(x=>x[0]===a)[1]]:'') + ' · ' + labels[r])
  return '<b>第 ' + e.tick + ' 帧　' + (e.intents?'协作采集':resources[e.item]) + '</b><p>' + results.join('　') +
    '</p><small title="' + e.digest + '">' + e.peers.map(i=>'ABC'[i]).join('+') +
    ' 确认　' + e.ms + ' ms　' + e.digest.slice(0,12) + '…</small>'
}

function options() {
  for (const [i,btn] of [...$('items').children].entries()) btn.setAttribute('aria-pressed',i===item)
  for (const [i,btn] of [...$('actors').children].entries()) {
    const on = selected.includes(i)
    btn.setAttribute('aria-pressed',on)
    btn.textContent = (on?'✓　':'') + names[i]
  }
  window.liveView = {state,item}
  window.dispatchEvent(new CustomEvent('wrp-scene',{detail:{item,state}}))
  $('queue').textContent = '登记'+resources[item]
  const blocked = Object.keys(state.pending).length || state.failed || state.peers.length < 2 || state.tick >= 20
  $('send').disabled = busy || !connected || blocked || !selected.length
  $('send').textContent = busy ? '正在处理…' : !connected ? '服务已断开' :
    state.failed ? '本局已停写' : state.tick >= 20 ? '本局已结束' :
    Object.keys(state.pending).length ? '请在下方结算协作帧' : blocked ? '等待两个同步节点' : !selected.length ? '请选择申请者' :
    '提交第 ' + (state.tick+1) + ' 帧　·　' + selected.length + ' 人申请' + resources[item] + '　→'
}

function render(s) {
  state = s
  $('title').textContent = worlds[s.world]
  document.querySelector('.hero small').textContent = s.world?'PELAGIC CITY　/　02':'ORBITAL STATION　/　01'
  $('world').textContent = '前往'+worlds[1-s.world]
  $('storage').textContent = s.durable?'已启用本机存档':'临时会话'
  $('wallet').innerHTML = s.accounts.map((k,i)=>'<div>'+names[i]+'<code title="'+k+'">'+k.slice(0,8)+'</code><span>'+
    (s.assets.filter(x=>x[2]===i).map(([w,j])=>(w?'暮海':'曙光')+' · '+resources[j]).join('<br>')||'暂无资产')+'</span></div>').join('')
  $('pending').innerHTML = Object.entries(s.pending).map(([a,i])=>'<button data-actor="'+a+'">'+names[a]+' · '+resources[i]+' ×</button>').join('')
  $('agent').setAttribute('aria-pressed',s.agent)
  $('agent').disabled = s.revoked || '1' in s.pending
  $('agent').textContent = s.agent?'停止凛的代理':'授权凛自动采集'
  $('policyNote').textContent = s.agent?(s.suggestion===null?'配额已用完，代理暂停。':'凛预计选择'+resources[s.suggestion]+'。代理会依据登记申请与本世界的历史竞争情况调整选择。'):'代理只会在授权后参加协作帧。点击已登记申请可撤回。'
  $('settle').disabled = s.failed || s.peers.length<2 || s.tick>=20 || !(Object.keys(s.pending).length || (s.agent && s.budget))
  $('queue').disabled = s.tick>=20 || s.failed
  const ready = s.peers.length
  const active = ready >= 2 && !s.failed && s.tick < 20
  $('tick').textContent = String(s.tick).padStart(2,'0')
  $('budget').textContent = s.budget + ' / 2'
  $('items').innerHTML = resources.map((name,i)=>'<button><span class="gem"></span>' + name +
    '<span>' + (s.items[i]<0?'未领取':names[s.items[i]]+' 持有') + '</span></button>').join('')
  $('actors').innerHTML = '<button></button>'.repeat(3)
  $('revoke').disabled = s.revoked
  $('policy').textContent = s.revoked?'凛的采集权限已撤销':'本帧优先撤销凛的采集权限'
  if(s.revoked) $('revoke').checked = false
  $('status').textContent = ready + '/3　' + (active?'可写':'停写')
  $('status').className = active?'':'warn'
  $('nodes').innerHTML = s.online.map((on,i)=>{
    const lag = (s.head-s.positions[i])/2
    const text = !on?'离线':lag?'落后 '+lag+' 帧':'已同步'
    const sync = on && lag ? '<button data-op="sync" '+(ready<2?'disabled':'')+'>追赶一帧</button>' : ''
    return '<div data-node="'+i+'" class="row '+(!on?'off':lag?'lag':'')+'"><div>'+nodeName(i)+
      '<span>'+text+' · 位置 '+s.positions[i]+'</span></div>'+sync+
      '<button data-op="toggle">'+(on?'断开':'重连')+'</button></div>'
  }).join('')
  $('guide').textContent = s.failed ? errors.halted : ready<2 ? '请重连最新位置为 '+s.head+' 的节点。落后的节点需要两个同步来源。' :
    s.online.some((on,i)=>on && !s.peers.includes(i))?'点击「追赶一帧」，从两个来源校验并安装缺失记录。':
    ready===2?'仍可提交。重连离线节点后，逐帧追赶到最新位置。':'试试断开 C，提交一帧，再重连 C 查看差距。'
  $('hint').textContent = errors[s.error] || (s.tick>=20?errors.limit:!s.budget?'配额已用完，可继续提交查看拒绝原因。':
    '同帧按角色轮换优先级，下一帧从「'+names[s.tick%3]+'」开始。')
  $('events').innerHTML = s.events.map(e=>'<article>'+log(e)+'</article>').join('') ||
    '<p>暂无操作。提交第一帧后，这里会显示每位申请者的结果和见证节点。</p>'
  $('export').hidden = !s.tick
  options()
}

function offline() {
  connected = false
  $('status').textContent = '已断开'
  $('hint').textContent = '无法连接本机服务，正在重试。'
  if(state) options()
}

async function refresh() {
  if (loading || busy) return
  const before = state?.revision
  loading = true
  try {
    const reply = await fetch('/state',{signal:AbortSignal.timeout(5000)})
    if(!reply.ok) throw Error()
    const s = await reply.json()
    if(!busy && before === state?.revision && (!connected || s.revision !== state?.revision)){
      connected = true
      render(s)
    }
  } catch { if(!busy) offline() }
  finally { loading = false }
}

async function act(data) {
  if(busy || !connected) return
  busy = true
  const revision = state.revision
  $('nodes').inert = $('items').inert = $('actors').inert = true
  $('revoke').disabled = true
  options()
  try {
    const reply = await fetch('/action',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({...data,revision}),signal:AbortSignal.timeout(20000)})
    const s = await reply.json()
    if(!s.revision) throw Error()
    if(reply.ok && data.op==='reset'){
      item = 0
      selected = [0,1,2]
      $('revoke').checked = false
    }
    render(s)
  } catch { offline() }
  finally {
    busy = false
    $('nodes').inert = $('items').inert = $('actors').inert = false
    options()
  }
}

for (const id of ['items','actors']) $(id).onclick = e=>{
  const i = [...$(id).children].indexOf(e.target.closest('button'))
  if(i<0) return
  if(id==='items') item = i
  else selected = selected.includes(i)?selected.filter(a=>a!==i):[...selected,i]
  options()
}
$('nodes').onclick = e=>{
  const b = e.target.closest('button')
  if(b) act({op:b.dataset.op,node:Number(b.parentNode.dataset.node)})
}
$('reset').onclick = ()=>{
  if(connected && !busy && confirm('重置当前世界的资源和操作记录？需要保留签名记录请先导出。')) act({op:'reset'})
}
$('send').onclick = ()=>act({op:'claim',actors:selected,item,revoke:$('revoke').checked})
$('world').onclick = ()=>act({op:'world'})
$('queue').onclick = ()=>act({op:'queue',actor:$('writer').selectedIndex,item,world:state.world,frame:state.frame})
$('agent').onclick = ()=>act({op:'agent'})
$('settle').onclick = ()=>act({op:'settle'})
$('pending').onclick = e=>{
  if(e.target.dataset.actor) act({op:'cancel',actor:Number(e.target.dataset.actor)})
}
refresh()
setInterval(refresh,1500)
