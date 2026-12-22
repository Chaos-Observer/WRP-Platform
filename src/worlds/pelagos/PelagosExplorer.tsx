import './pelagos.css'
import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import PelagosTerrain from './PelagosTerrain'
import { inSuite } from '../../protocol/suiteRoute'
import { ConnectedSurvey, SurveyConnection, places } from './ConnectedSurvey'
import type { AccountSurvey, Resolution } from './accountSurvey'
import {
  generatePelagos, parsePelagosSeed, applySurvey, decodeSurveyRecord,
  pelagosPackage, PELAGOS_PROFILE, CHECKPOINT_LIMIT, verifyCheckpoint, type SurveyIntent,
} from './pelagos'

function download(name:string, data:string) {
  const url=URL.createObjectURL(new Blob([data],{type:'application/json'}))
  const link=document.createElement('a')
  link.href=url
  link.download=name
  link.click()
  window.setTimeout(()=>URL.revokeObjectURL(url),10000)
}

export default function PelagosExplorer() {
  const [params]=useSearchParams()
  const requested=params.get('seed') ?? '42'
  try { return <Region key={requested} initialSeed={parsePelagosSeed(requested)}/> }
  catch {return <p role="alert">区域种子无效。<Link to="/world/pelagos">返回默认环礁</Link></p>}
}
function Region({initialSeed}:{initialSeed:number}){
  const [params] = useSearchParams()
  const [connection, setConnection] = useState<{ client: AccountSurvey; initial: Resolution } | null>(null)
  const [input,setInput]=useState(String(initialSeed))
  const [seed,setSeed]=useState(initialSeed)
  const [history,setHistory]=useState<SurveyIntent[]>([])
  const [notice,setNotice]=useState('选择一处调查点，采集水样后恢复栖息地。')
  const [expected,setExpected]=useState('')
  const [checkpoint,setCheckpoint]=useState<File>()
  const [report,setReport]=useState('')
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
      setSeed(next);setHistory([]);setReport('');setNotice('已生成新区域。')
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
      setInput(String(record.seed));setSeed(record.seed);setHistory(record.history);setReport('')
      setNotice('已从种子重建地形并重放 '+record.history.length+' 条本地操作。')
    } catch {setNotice('记录无效，原区域与调查进度已保留。')}
    finally {setBusy(false)}
  }
  async function importCheckpoint() {
    if (!checkpoint || busy) return
    setBusy(true)
    try {
      if (checkpoint.size > CHECKPOINT_LIMIT) {
        setReport('检查点超过 16 KiB，已保留当前进度。')
        return
      }
      const result = await verifyCheckpoint(new Uint8Array(await checkpoint.arrayBuffer()), expected.trim())
      if (history.length && !window.confirm('用核验后的检查点替换本页进度？')) {
        setReport('已取消，保留当前进度。')
        return
      }
      setSeed(result.seed)
      setInput(String(result.seed))
      setHistory(result.history)
      setReport('已核验并载入原始检查点 · SHA-256 ' + result.digest)
      setNotice('已重放采样与恢复。可以继续调查，新增操作只保存在本页。')
    } catch {
      setReport('核验失败，已保留当前进度。请检查文件、摘要和浏览器的 Web Crypto 支持。')
    } finally { setBusy(false) }
  }
  if (connection) return <ConnectedSurvey {...connection} download={download} disconnect={() => setConnection(null)} />
  if (inSuite('pelagos')) return <SurveyConnection disabled={busy} startOpen
    connected={(client, initial) => setConnection({ client, initial })} />
  return <section className="playable-world reef">
    <div className="world-toolbar"><Link to="/worlds">← 世界目录</Link><span>本地生态调查 · 进度仅保存在本页</span></div>
    <SurveyConnection startOpen={params.get('connect') === 'account'} disabled={busy}
      connected={(client, initial) => setConnection({ client, initial })} />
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
      <h2>载入 WRP Link 三机调查</h2>
      <p>选择任一参与者保存的 checkpoint.json，从可信渠道取得发起者 WRP_RECOVERED 行中的 64 位十六进制摘要。核验在本机完成，只确认内容一致，无法证明节点身份或在线状态。</p>
      <div className="reef-tools">
        <label>检查点文件<input type="file" accept=".json" disabled={busy} onChange={e=>{
          setCheckpoint(e.target.files?.[0]);setReport('')
        }}/></label>
        <label className="checkpoint-hash">预期检查点 SHA-256<input value={expected} autoComplete="off" disabled={busy}
          spellCheck={false} onChange={e=>{setExpected(e.target.value);setReport('')}}/></label>
        <button className="primary-button" disabled={busy||!checkpoint||!expected.trim()} onClick={importCheckpoint}>核验并载入</button>
      </div>
      <p aria-live="polite" className="checkpoint-report">{report}</p>
    </section>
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
