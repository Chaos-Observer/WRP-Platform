'use strict'
const $ = selector => document.querySelector(selector)
const names = ['玩家 0', 'AI 代理', '玩家 2', '授权者']
const result = {ADMITTED:'待裁决', ACQUIRED:'已获得', TAKEN:'已被领取', HIT:'命中', DENIED:'已拒绝', REVOKED:'已撤权'}
const chapters = [
  ['见证组就绪','两名见证确认了初始历史。三件物品均无主，公共额度只够领取两件。'],
  ['第一条请求已接纳','玩家 0 请求领取物品 0。请求已经得到多数确认，物品仍在原处，额度保持不变。'],
  ['换主后找回三条请求','实验中第二批请求落盘后，写入者未收到回复。新写入者从见证 1 和 2 恢复三条请求，三名参与者都在争夺物品 0。'],
  ['玩家 0 获得物品 0','第一帧从玩家 0 开始裁决。另两名参与者收到物品已被领取的回执，仅扣除一份额度。'],
  ['最后一份额度','AI 代理与玩家 2 同时申请物品 1。两条输入都已接纳，等待第二帧裁决。'],
  ['撤权请求进入同一帧','授权者要求撤销代理权限。撤权和领取请求都已接纳，当前物品归属尚未变化。'],
  ['撤权生效，玩家 2 获得物品','第二帧先处理撤权。AI 代理的领取请求被拒绝，玩家 2 获得物品 1。剩余物品 2 无主，公共额度已经用尽。'],
  ['三名见证确认同一段历史','第三任期开始。历史根与上一步相同，已分配的物品和已生效的撤权保持不变。'],
  ['两名玩家同时发起射击','两条指令都已进入第三帧。裁决将依据这一帧开始时的状态，两名玩家此时都能行动。'],
  ['双方命中，归属保留','第三帧结束，两名玩家都失去行动能力。已领取物品仍各自持有，三名见证的最终状态报告完全一致。']
]
function draw(signers) {
  const ctx = $('canvas').getContext('2d')
  const {width:w, height:h} = ctx.canvas
  let seed = 355
  const rand = () => (seed = seed * 16807 % 2147483647)/2147483647
  ctx.fillStyle = '#09172a'
  ctx.fillRect(0,0,w,h)
  const glow = ctx.createRadialGradient(620,345,140,620,345,570)
  glow.addColorStop(0,'#1c5e85')
  glow.addColorStop(1,'#0b193000')
  ctx.fillStyle = glow
  ctx.fillRect(0,0,w,h)
  for(let i=0;i<1450;i++){
    ctx.fillStyle='rgba(200,232,255,'+rand()*.83+')'
    const size = rand()**4*2.7+.6
    ctx.fillRect(rand()*w,rand()*h,size,size)
  }
  ctx.save()
  ctx.translate(w/2,h/2)
  ctx.strokeStyle='#b9daef50'
  ctx.lineWidth=1.5
  for(const [a,b,t] of [[504,195,-.25],[482,170,.36],[460,230,-.08]]){
    ctx.beginPath()
    ctx.ellipse(0,0,a,b,t,0,Math.PI*2)
    ctx.stroke()
  }
  const points=[[-.32*w,-.14*h],[.29*w,-.22*h],[.2*w,.28*h]]
  points.forEach(([x,y],i)=>{
    ctx.strokeStyle=signers.includes(i)?'#58e8c1':'#849eb955'
    ctx.lineWidth=2
    ctx.setLineDash(signers.includes(i)?[]:[7,10])
    ctx.beginPath()
    ctx.moveTo(x,y)
    ctx.lineTo(0,0)
    ctx.stroke()
  })
  ctx.setLineDash([])
  ctx.rotate(-.27)
  const planet=ctx.createRadialGradient(-105,-113,1,-35,-42,234)
  for(const [p,c] of [[0,'#baeff2'],[.27,'#46b2cd'],[.62,'#2464a4'],[.87,'#0d2552'],[1,'#06152a']]) planet.addColorStop(p,c)
  ctx.fillStyle=planet
  ctx.beginPath()
  ctx.arc(0,0,184,0,Math.PI*2)
  ctx.shadowColor='#65cfff'
  ctx.shadowBlur=32
  ctx.fill()
  ctx.shadowBlur=0
  ctx.clip()
  for(let i=0;i<3200;i++){
    const y=rand()*368-184
    const x=rand()*368-184
    const shade=(1-(x+y+280)/600)
    ctx.strokeStyle='rgba(191,249,242,'+Math.max(0,shade*rand()*.33)+')'
    ctx.lineWidth=rand()**3*6+.5
    ctx.beginPath()
    ctx.moveTo(x,y)
    for(let n=0;n<60;n++){
      const u=x+n
      ctx.lineTo(u,y+Math.sin(u/30+y/36)*2+Math.cos(u/20+y/23)*4-u*u/2400)
    }
    ctx.stroke()
  }
  ctx.restore()
}
async function loadTrace(){
  const raw=$('#trace').textContent
  const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(raw))
  const hex=Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('')
  if(hex!=='7be6114cc06e1876a6885691968c97a765ff1ee3ec7c29880ff718b4facfc47b') return
  const trace=JSON.parse(raw)
  if(trace.schema==='wrp.f2.projection/1' && trace.snapshots.length===chapters.length &&
     trace.snapshots.at(-1).root===trace.finalRoot) start(trace)
}
loadTrace().catch(()=>{ $('#error').hidden=false }).finally(()=>{
  document.body.dataset.replay=$('#app').hidden?'unavailable':'ready'
})
function start(trace){
  const steps=trace.snapshots
  let index=2, timer
  function stop(){
    clearInterval(timer)
    timer=null
    $('#play').textContent='播放'
  }
  function select(i){
    stop()
    show(i)
  }
  function label(tag, text, cls=''){
    const el=document.createElement(tag)
    el.textContent=text
    el.className=cls
    return el
  }
  chapters.forEach(([title],i)=>{
    const button=label('button',String(i+1).padStart(2,'0'))
    button.title=title
    button.setAttribute('aria-label','第 '+(i+1)+' 步，'+title)
    button.onclick=()=>select(i)
    $('.steps').append(button)
  })
  function renderRows(){
    const filter=$('#actor').value
    const rows=$('#rows')
    rows.replaceChildren()
    const actions=steps[index].operations.filter(r=>filter==='all'||String(r.actor)===filter)
    actions.sort((a,b)=>b.tick-a.tick)
    for(const r of actions){
      const row=label('div','','row')
      const detail={take:'领取物品 '+r.target,shoot:'射击玩家 '+r.target,revoke:'撤销代理权限'}[r.action]
      const style=r.status==='ADMITTED'?'pending':r.status==='DENIED'?'denied':''
      row.append(label('span',names[r.actor]),label('span',detail),label('b',result[r.status],style))
      row.title='第 '+r.tick+' 帧 · 操作 '+r.id
      rows.append(row)
    }
    if(!actions.length) rows.append(label('small','此时还没有相关操作。'))
  }
  function show(i){
    index=i
    const s=steps[i]
    $('#count').textContent=String(i+1).padStart(2,'0')+' / '+steps.length
    $('.steps').querySelectorAll('button').forEach((el,j)=>{
      el.classList.toggle('past',j<i)
      if(j===i) el.setAttribute('aria-current','step')
      else el.removeAttribute('aria-current')
    })
    $('#previous').disabled=i===0
    $('#next').disabled=i===steps.length-1
    $('#story').textContent=chapters[i][0]
    $('#detail').textContent=chapters[i][1]
    $('#quorum').textContent=s.signers.length+' / 3 签名'
    document.querySelectorAll('.node').forEach((el,j)=>{
      el.classList.toggle('on',s.signers.includes(j))
      el.setAttribute('aria-label',el.textContent+(s.signers.includes(j)?' 已签名':' 未签名'))
    })
    $('#term').textContent='任期 '+s.term
    $('#entries').textContent='日志 '+s.entries+' 条'
    $('#frame').textContent='已裁决 '+s.closed+' 帧'
    $('#budget').textContent=s.budget+' / 2'
    $('#pending').textContent=s.operations.filter(r=>r.status==='ADMITTED').length
    $('#permission').textContent=s.revoked?'已撤销':'有效'
    $('#permission').classList.toggle('revoked',s.revoked)
    $('#items').replaceChildren(...s.owners.map((owner,j)=>{
      const item=label('div','')
      item.append(label('span','物品 '+j),label('b',owner<0?'无主':names[owner]))
      return item
    }))
    $('#signers').textContent='第 '+(i+1)+' 步 · 任期 '+s.term+' · 见证 '+s.signers.join('、')+' 签名'
    $('#root').textContent=s.root
    $('#config').textContent=trace.config
    renderRows()
    draw(s.signers)
    if(i===steps.length-1) stop()
  }
  $('#previous').onclick=()=>select(index-1)
  $('#next').onclick=()=>select(index+1)
  $('#actor').onchange=renderRows
  $('#proof').onclick=()=>{stop();$('dialog').showModal()}
  $('#play').onclick=()=>{
    if(timer) return stop()
    if(index===steps.length-1) show(0)
    $('#play').textContent='暂停'
    timer=setInterval(()=>show(index+1),4000)
  }
  show(index)
  $('#proof').disabled=false
  $('#app').hidden=false
  $('#error').hidden=true
}