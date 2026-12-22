const $=id=>document.getElementById(id)
const items=['潮汐晶','紫星核','日耀石'], worlds=['曙光轨道站','暮海环城']
const message={login:'请核对账户名与口令，或重新登录。',full:'三个账户名额已满。',exists:'账户已存在，请登录。',invalid:'请核对输入内容。',stale:'状态已更新，请重新选择。',occupied:'本帧已有你的申请。',limit:'本世界已达 20 帧。',empty:'请先登记。',retry:'服务暂时不可用，稍后会重新同步。'}
let token=sessionStorage.getItem('session'),world=0,current,chosen=0,busy=false
function select(i){
  chosen=i
  Array.from($('items').children).forEach((b,j)=>b.setAttribute('aria-pressed',i===j))
  window.liveView={state:current||{world:0,items:[-1,-1,-1]},item:i}
  dispatchEvent(new CustomEvent('wrp-scene',{detail:window.liveView}))
}
function display(s){
  current=s
  for(const id of ['profile','logout','history','play']) $(id).hidden=!s
  for(const id of ['login','intro']) $(id).hidden=!!s
  if(!s){
    $('tick').textContent=$('budget').textContent='—'
    $('title').textContent=worlds[0]
    $('mode').textContent='双世界'
    select(0)
    return
  }
  world=s.world
  $('mode').textContent=s.remote?'三机见证':'本机见证'
  $('title').textContent=worlds[world]
  $('sector').textContent=world?'PELAGIC CITY　/　02':'ORBITAL STATION　/　01'
  $('switch').textContent='前往'+worlds[1-world]
  $('identity').textContent='探索者 '+(s.actor+1)
  $('key').textContent=s.account
  $('tick').textContent=s.tick
  $('budget').textContent=s.budget+' / 2'
  $('items').innerHTML=items.map((name,i)=>'<button><span class="gem"></span>'+name+
    '<span>'+(s.items[i]<0?'未领取':'已采集')+'</span></button>').join('')
  const queued=s.actor in s.pending
  $('pending').textContent=Object.entries(s.pending).map(([a,i])=>'探索者 '+(+a+1)+' · '+items[i]).join('　')||'等待申请'
  $('queue').textContent=queued?'撤回申请':'登记申请'
  $('settle').disabled=!queued
  $('queue').disabled=s.tick>=20
  $('grant').textContent=s.agent?'撤销授权':'授权 1 帧'
  $('grant').disabled=!s.agent && (!s.budget || s.tick>=20)
  $('policy').textContent=s.agent?'已授权。服务每 12 秒检查一次空闲目标，执行一次后停止。':'代理可在本世界自动选择资源并触发结算，届时也会处理其他人的申请。'
  $('inventory').replaceChildren()
  if(!s.inventory.length)$('inventory').textContent='当前世界没有持有物品'
  for(const a of s.inventory){
    const b=document.createElement('button')
    b.disabled=a.status!=='active'
    b.textContent=items[+a.asset.slice(-1)]+' · '+(b.disabled?'转移中':'移至'+worlds[1-world])
    b.onclick=()=>action('move',{asset:a.asset,generation:a.generation})
    $('inventory').append(b)
  }
  $('export').disabled=!s.tick
  $('story').replaceChildren()
  for(const line of s.story){
    const p=document.createElement('p')
    p.textContent=line
    $('story').append(p)
  }
  if(!s.story.length)$('story').textContent='尚无已结算帧'
  select(chosen)
}
async function action(op,options={}){
  if(busy)return
  busy=true
  try{
    if(op!=='state')$('notice').textContent='处理中…'
    const response=await fetch('/api',{method:'POST',headers:{'Content-Type':'application/json','X-WRP-Session':token||''},
      body:JSON.stringify({op,world,tick:current?.tick,...options}),signal:AbortSignal.timeout(90000)})
    if(op==='export' && response.ok){
      const a=document.createElement('a')
      a.href=URL.createObjectURL(await response.blob())
      a.download='world-'+world+'.cbor'
      a.click()
      setTimeout(()=>URL.revokeObjectURL(a.href),1000)
      $('notice').textContent=''
      return
    }
    const result=await response.json()
    if(response.status===401 || op==='logout'){
      sessionStorage.removeItem('session')
      token=null
      world=0
      display(null)
    }
    if(!response.ok)throw Error(message[result.error]||'操作未完成')
    if(result.token){
      token=result.token
      sessionStorage.setItem('session',token)
      $('password').value=''
      busy=false
      return await action('state')
    }
    if(op!=='logout')display(result)
    if(op!=='state'||$('login').hidden)$('notice').textContent=op==='move'?'已转移，切换世界可查看。':''
  }catch(e){$('notice').textContent=e.message}
  finally{busy=false}
}
document.querySelector('form').onsubmit=e=>{
  e.preventDefault()
  action(e.submitter.value,{name:$('name').value,pass:$('password').value})
}
$('items').onclick=e=>{
  const i=Array.from($('items').children).indexOf(e.target.closest('button'))
  if(i>=0)select(i)
}
$('queue').onclick=()=>action(current.actor in current.pending?'cancel':'queue',{item:chosen})
$('switch').onclick=()=>action('state',{world:1-world})
$('grant').onclick=()=>action('grant',{remaining:current.agent?0:1})
for(const op of ['settle','logout','export'])$(op).onclick=()=>action(op)
display(null)
if(token)action('state')
setInterval(()=>{if(token&&!document.hidden)action('state')},3000)
