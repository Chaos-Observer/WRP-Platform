import { TrialPicker } from '../../shell/suite/TrialPicker'
import { inSuite } from '../../protocol/suiteRoute'
import { checkActor } from '../../protocol/trial'
import { useEffect, useMemo, useRef, useState } from 'react'
import { AccountSurvey, type Resolution } from './accountSurvey'
import { generatePelagos, PELAGOS_PROFILE } from './pelagos'
import PelagosTerrain from './PelagosTerrain'

export const places = ['西岸潮池', '北部泻湖', '东岸浅滩']

export function SurveyConnection({ connected, disabled, startOpen }: {
  connected: (client: AccountSurvey, resolution: Resolution) => void
  disabled: boolean
  startOpen: boolean
}) {
  const [address, setAddress] = useState('http://127.0.0.1:')
  const [capability, setCapability] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  if (inSuite('pelagos')) return (
    <TrialPicker service="pelagos" disabled={disabled} connect={async session => {
      const client = new AccountSurvey(session.address, session.capability, sessionStorage)
      const result = await client.refresh()
      checkActor(client.view?.account, session.player)
      checkActor(client.view?.device, session.player)
      connected(client, result)
    }} />
  )
  return (
    <details className="reef-connection" open={startOpen || undefined}>
      <summary>使用已登记的账户参与共同调查</summary>
      <p>先在本机运行 wrp-account-companion。连接后读取节点上的环礁，保留本页的本地进度。只使用合成身份。</p>
      <form className="reef-tools" onSubmit={async event => {
        event.preventDefault()
        if (busy || disabled) return
        setBusy(true)
        setError(false)
        const token = capability
        setCapability('')
        try {
          const client = new AccountSurvey(address, token, sessionStorage)
          const result = await client.refresh()
          connected(client, result)
        } catch {
          setError(true)
        } finally {
          setBusy(false)
        }
      }}>
        <label>环礁本机客户端地址
          <input type="url" required autoComplete="off" value={address} disabled={busy}
            onChange={e => setAddress(e.target.value)} />
        </label>
        <label>环礁私密会话口令
          <input type="password" required autoComplete="off" value={capability} disabled={busy}
            onChange={e => setCapability(e.target.value)} />
        </label>
        <button className="primary-button" disabled={disabled || busy}>
          {busy ? '正在确认设备…' : '连接账户区域'}
        </button>
      </form>
      {error && <p role="alert">无法确认账户区域。请检查伴随程序、设备授权、浏览器会话存储和副本组状态。</p>}
    </details>
  )
}

const messages: Record<Resolution, string> = {
  current: '已同步账户区域。可以与其他已登记用户分工调查。',
  confirmed: '已在副本组历史中确认原操作。',
  displaced: '另一项操作已占用该版本。已同步进度，请重新选择调查点。',
  rejected: '节点拒绝了本次操作。请同步调查并检查设备授权。',
  unknown: '原操作尚未出现在历史中。请查询进度，或按原字节重试。',
}

function short(id: number[]) {
  return id.slice(0, 6).map(byte => byte.toString(16).padStart(2, '0')).join('')
}

export function ConnectedSurvey({ client, initial, disconnect, download }: {
  client: AccountSurvey
  initial: Resolution
  disconnect: () => void
  download: (name: string, data: string) => void
}) {
  const [view, setView] = useState(() => client.view!)
  const [notice, setNotice] = useState(messages[initial])
  const [busy, setBusy] = useState(false)
  const active = useRef(false)
  const scene = useMemo(() => generatePelagos(view.seed), [view.seed])
  const phases = places.map((_, site) => view.history.filter(event => event.site === site).length)
  const pending = client.pending
  const locked = busy || !!pending || !client.synchronized

  async function run(action: () => Promise<Resolution>, silent = false) {
    if (active.current) return
    active.current = true
    setBusy(true)
    try {
      const result = await action()
      if (!silent || result !== 'current') setNotice(messages[result])
    } catch {
      setNotice(client.pending
        ? '结果待确认。已保留原操作，请检查连接与设备授权后查询。'
        : '无法同步账户区域。已暂停写入，请检查设备授权或副本组状态。')
    } finally {
      setView(client.view!)
      active.current = false
      setBusy(false)
    }
  }

  useEffect(() => {
    const sync = () => {
      if (!document.hidden && !client.pending && client.synchronized) void run(() => client.refresh(), true)
    }
    const timer = window.setInterval(sync, 5000)
    document.addEventListener('visibilitychange', sync)
    const leaving = (event: BeforeUnloadEvent) => {
      if (client.pending) {
        event.preventDefault()
        event.returnValue = ''
      }
    }
    window.addEventListener('beforeunload', leaving)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', sync)
      window.removeEventListener('beforeunload', leaving)
    }
  }, [client])

  return (
    <section className="playable-world reef">
      <div className="world-toolbar">
        <button type="button" className="text-link" disabled={busy} onClick={disconnect}>← 返回本地调查</button>
        <span>{client.synchronized ? '账户区域 · 多数派确认' : '上次确认的状态 · 写入暂停'}</span>
      </div>
      <div className="play-layout">
        <PelagosTerrain scene={scene} phases={phases} />
        <aside className="quest-panel">
          <span className="eyebrow">PELAGOS · QUORUM</span>
          <h1>共同恢复沧海环礁</h1>
          <p className="quest-description">
            账户 <code>{short(view.account)}</code> · 设备 <code>{short(view.device)}</code><br />
            授权代次 {view.epoch} · 区域种子 {view.seed}
          </p>
          <b>共同调查进度 {view.history.length} / 6</b>
          {places.map((place, i) => (
            <div key={place} className="reef-site">
              <div>{place}<small>坐标 {scene.sites[i].join(' · ')}</small></div>
              <button className="quiet-button" disabled={locked || phases[i] === 2}
                onClick={() => void run(() => client.submit(i, phases[i] ? 'Restore' : 'Sample', view.history.length))}
                aria-label={place + ['采样', '恢复', '已恢复'][phases[i]]}>
                {['采样', '恢复', '已恢复'][phases[i]]}
              </button>
            </div>
          ))}
          <p role="status" className="quest-notice">{notice}</p>
          <button className="primary-button" disabled={busy} onClick={() => void run(() => client.refresh())}>
            {pending ? '查询原操作' : '同步调查'}
          </button>
          {pending && (
            <>
              <p className="quest-description">待确认 · {places[pending.site]}{pending.action === 'Sample' ? '采样' : '恢复'}。本标签页保留原始请求。关闭前请确认结果。</p>
              <button className="quiet-button" disabled={busy} onClick={() => void run(() => client.retry())}>按原字节重试</button>
            </>
          )}
          <button className="quiet-button" disabled={locked}
            onClick={() => download('account-survey.json', JSON.stringify({
              profile: PELAGOS_PROFILE, seed: view.seed, history: view.history,
            }))}>导出已确认的调查记录</button>
        </aside>
      </div>
      <section className="content-result">
        <h2>共同调查记录</h2>
        {view.history.length === 0 && <p>还没有已确认的采样。选择一个调查点开始。</p>}
        <ol className="reef-history">
          {view.history.map((event, index) => (
            <li key={index}>
              <span>{places[event.site]} · {event.action === 'Sample' ? '采样' : '恢复'}</span>
              <code>{short(event.actor)}</code>
            </li>
          ))}
        </ol>
        <p>此处仅显示标识前缀。导出记录含完整合成账户标识，可通过 wrp-pelagos replay 离线重放。记录本身不授予账户权限。</p>
      </section>
      <div className="world-proof">设备授权和调查由同一固定成员组顺序确认。会话口令只留在内存，设备管理和撤销由独立客户端执行。</div>
    </section>
  )
}
