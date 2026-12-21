import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import PelagosTerrain from './PelagosTerrain'
import {
  generatePelagos, parsePelagosSeed, applySurvey, decodeSurveyRecord,
  pelagosPackage, PELAGOS_PROFILE, type SurveyIntent,
} from './pelagos'

function download(name:string, data:string) {
  const url=URL.createObjectURL(new Blob([data],{type:'application/json'}))
  const link=document.createElement('a')
  link.href=url
  link.download=name
  link.click()
  window.setTimeout(()=>URL.revokeObjectURL(url),10000)
}

const places=['西岸潮池','北部泻湖','东岸浅滩']
export default function PelagosExplorer() {
  const [params]=useSearchParams()
  const requested=params.get('seed') ?? '42'
  try { return <Region key={requested} initialSeed={parsePelagosSeed(requested)}/> }
  catch {return <p role="alert">区域种子无效。<Link to="/world/pelagos">返回默认环礁</Link></p>}
}
function Region({initialSeed}:{initialSeed:number}){
  const [input,setInput]=useState(String(initialSeed))
  const [seed,setSeed]=useState(initialSeed)
  const [history,setHistory]=useState<SurveyIntent[]>([])
  const [notice,setNotice]=useState('选择一处调查点，采集水样后恢复栖息地。')
  const [busy,setBusy]=useState(false)
  const [content,setContent]=useState<Awaited<ReturnType<typeof pelagosPackage>>>()
  const scene=useMemo(()=>generatePelagos(seed),[seed])
  const phases=scene.sites.map((_,i)=>history.filter(event=>event.site===i).length)
  const actor=useMemo(()=>Array.from(crypto.getRandomValues(new Uint8Array(32))),[])
  useEffect(()=>{
    let active=true
    setContent(undefined)
    pelagosPackage(seed).then(value=>{if(active)setContent(value)})
      .catch(()=>{if(active)setNotice('当前环境缺少 Web Crypto，无法核验导出摘要。')})
    return ()=>{active=false}
  },[seed])
  function changeSeed(){
    try {
      const next=parsePelagosSeed(input)
      if(next===seed){setNotice('种子相同，保留本地调查进度。');return}
      if(history.length && !window.confirm('切换区域将替换本页进度。已保存调查记录吗？'))return
      setSeed(next);setHistory([]);setNotice('已生成新区域。')
    } catch {setNotice('请输入 0 至 4294967295 的十进制整数，不含前导零。')}
  }
  function interact(site:number){
    const action=phases[site]===0?'Sample':'Restore'
    try {
      const next=applySurvey(seed,history,{seed,site,actor,operation:Array.from(crypto.getRandomValues(new Uint8Array(16))),action,expected_revision:history.length})
      setHistory(next)
      setNotice(next.length===6?'三处栖息地已恢复。可导出调查记录，交给独立客户端重放。':
        places[site]+(action==='Sample'?'已采样，可以恢复栖息地。':'已恢复。'))
    } catch {setNotice('操作未生效，已保留原记录。')}
  }
  async function resume(file:File) {
    setBusy(true)
    try {
      if(file.size>8192)throw Error()
      const record=decodeSurveyRecord(new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(await file.arrayBuffer()))
      if(history.length && !window.confirm('用所选记录替换本页进度？'))return
      setInput(String(record.seed));setSeed(record.seed);setHistory(record.history)
      setNotice('已从种子重建地形并重放 '+record.history.length+' 条本地操作。')
    } catch {setNotice('记录无效，原区域与调查进度已保留。')}
    finally {setBusy(false)}
  }
  return <section className="playable-world reef">
    <div className="world-toolbar"><Link to="/worlds">← 世界目录</Link><span>本地生态调查 · 进度仅保存在本页</span></div>
    <div className="play-layout">
      <PelagosTerrain scene={scene} phases={phases}/>
      <aside className="quest-panel">
        <span className="eyebrow">PELAGOS / FIELD NOTES</span>
        <h1>恢复沧海环礁</h1>
        <p className="quest-description">拖动旋转，滚轮缩放。橙色标记等待采样，白色等待修复，绿色表示已恢复。</p>
        <div className="quest-divider"/>
        <b>调查进度 {history.length} / 6</b>
        {places.map((place,i)=><div key={place} className="reef-site">
          <div>{place}<small>坐标 {scene.sites[i].join(' · ')}</small></div>
          <button className="quiet-button" disabled={busy||phases[i]===2} onClick={()=>interact(i)}
            aria-label={place+['采样','恢复','已恢复'][phases[i]]}>{['采样','恢复','已恢复'][phases[i]]}</button>
        </div>)}
        <p role="status" className="quest-notice">{notice}</p>
        <button className="primary-button" disabled={busy} onClick={()=>download('survey.json',JSON.stringify({profile:PELAGOS_PROFILE,seed,history}))}>保存调查记录</button>
        <label>恢复调查记录<input type="file" disabled={busy} accept=".json" onChange={event=>{
          const file=event.target.files?.[0];event.target.value='';if(file) void resume(file)
        }}/></label>
      </aside>
    </div>
    <section className="content-result">
      <h2>带走这片环礁</h2>
      <div className="reef-tools">
        <label>区域种子<input value={input} inputMode="numeric" maxLength={10} onChange={e=>setInput(e.target.value)}/></label>
        <button disabled={busy} className="quiet-button" onClick={changeSeed}>生成区域</button>
        {content && content.manifest.package==='pelagos-v1-'+seed && <>
          <button className="quiet-button" onClick={()=>download('manifest.json',JSON.stringify(content.manifest))}>下载清单</button>
          <button className="quiet-button" onClick={()=>download('scene.json',content.scene)}>下载场景</button>
        </>}
        <Link className="text-link" to="/studio">前往创作校验 →</Link>
      </div>
      <p>将 manifest.json 与 scene.json 放在同一目录。survey.json 单独保存，记录本地变化。离开页面前请先保存进度。</p>
      <code data-testid="region-digest">{content?.digest}</code>
    </section>
    <div className="world-proof">本地模拟使用临时身份，未连接投票组。调查记录可重放，不授予账户权限或资产。</div>
  </section>
}
