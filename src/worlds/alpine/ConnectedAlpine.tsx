import { TrialPicker } from '../../shell/suite/TrialPicker'
import { inSuite } from '../../protocol/suiteRoute'
import { checkActor } from '../../protocol/trial'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { SurveyClient, type SurveyAction, type SurveyView } from '../../protocol/alpine'
import { GroundViewport } from '../shared/GroundViewport'
import { stations } from './alpine'
import { initialSimulation, within, type Point } from '../shared/movement'

export function AlpineSession({ children }: { children: ReactNode }) {
  const [address, setAddress] = useState('http://127.0.0.1:')
  const [secret, setSecret] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  const [client, setClient] = useState<SurveyClient | null>(null)
  async function connect() {
    if (busy) return
    setBusy(true)
    setError(false)
    try {
      setClient(await SurveyClient.connect(address, secret))
      setSecret('')
    } catch {
      setError(true)
    } finally {
      setBusy(false)
    }
  }
  if (client) return <Expedition client={client} leave={() => setClient(null)} />
  if (inSuite('alpine')) return (
    <TrialPicker service="alpine" connect={async session => {
      const next = await SurveyClient.connect(session.address, session.capability)
      checkActor(next.session.actor, session.player)
      setClient(next)
    }} />
  )
  return (
    <>
      <details className="scope-card">
        <summary>连接北岭多人节点</summary>
        <form
          className="connect-card"
          onSubmit={(e) => {
            e.preventDefault()
            void connect()
          }}
        >
          <p>启动 wrp-alpine-companion，连接已登记的气象站副本。下方为独立本地试玩。</p>
          <label>
            北岭客户端地址
            <input value={address} onChange={(e) => setAddress(e.target.value)} />
          </label>
          <label>
            北岭会话口令
            <input
              type="password"
              autoComplete="off"
              value={secret}
              onChange={(e) => setSecret(e.target.value)}
            />
          </label>
          <button className="primary-button" disabled={busy}>
            进入共同观测
          </button>
          {error && <p role="alert">连接失败，请核对北岭伴随程序和多数派状态。</p>}
        </form>
      </details>
      {children}
    </>
  )
}
function Expedition({ client, leave }: { client: SurveyClient; leave: () => void }) {
  const stage = useRef<HTMLDivElement>(null)
  const scene = useRef(initialSimulation())
  const others = useRef<{ id: string; position: Point }[]>([])
  const [view, setView] = useState<SurveyView | null>(null)
  const [notice, setNotice] = useState('正在读取多数派状态')
  const [busy, setBusy] = useState(false)
  const lock = useRef(false)
  const backgroundRead = useRef<Promise<void> | null>(null)
  const confirmedView = useRef<SurveyView | null>(null)
  const active = useRef(true)
  const actor = client.session.actor.join('.')
  const me = view?.players.find(([id]) => id.join('.') === actor)?.[1]
  const count = view?.calibrated.length ?? 0
  const next = stations[count]
  const done = !!view?.uploaded_by
  const locked = !view || busy || client.pending || done
  async function run(command?: SurveyAction | boolean) {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    try {
      if (backgroundRead.current) await backgroundRead.current
      if (!active.current) return
      const result =
        typeof command === 'boolean'
          ? await client.resolve(command)
          : command && confirmedView.current
            ? await client.submit(confirmedView.current.revision, command)
            : null
      const v = await client.snapshot()
      if (!active.current) return
      applySnapshot(v)
      setNotice(result ?? '已同步多数派状态')
    } catch {
      if (active.current) {
        setNotice('状态未确认，请刷新或查询原操作')
        setView(null)
      }
    } finally {
      lock.current = false
      if (active.current) setBusy(false)
    }
  }
  function applySnapshot(v: SurveyView) {
    confirmedView.current = v
    const position = v.players.find(([id]) => id.join('.') === actor)?.[1] ?? { x: 0, z: 0 }
    scene.current = {
      ...scene.current,
      position,
      harvested: v.calibrated.map((_, i) => i),
      beacon: !!v.uploaded_by,
    }
    others.current = v.players
      .filter(([id]) => id.join('.') !== actor)
      .map(([id, position]) => ({ id: id.join('.'), position }))
    setView(v)
  }
  useEffect(() => {
    active.current = true
    void run()
    return () => {
      active.current = false
    }
  }, [client])
  useEffect(() => {
    let stopped = false
    let timer: number | undefined
    let delay = 1000
    const schedule = (wait: number) => {
      if (stopped) return
      if (timer !== undefined) window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        void refresh()
      }, wait)
    }
    const refresh = async () => {
      timer = undefined
      if (stopped) return
      if (
        document.visibilityState !== 'visible' ||
        lock.current ||
        backgroundRead.current ||
        client.pending
      ) {
        schedule(1000)
        return
      }
      backgroundRead.current = (async () => {
        try {
          const next = await client.snapshot()
          if (!stopped && active.current) {
            applySnapshot(next)
            delay = 1000
          }
        } catch {
          delay = Math.min(delay * 2, 30000)
          if (!stopped && active.current)
            setNotice('自动同步暂时不可用，稍后重试。待确认操作仍会保留原操作键。')
        }
      })()
      await backgroundRead.current
      backgroundRead.current = null
      schedule(delay)
    }
    const visibilityChanged = () => {
      if (document.visibilityState === 'visible') schedule(0)
    }
    document.addEventListener('visibilitychange', visibilityChanged)
    schedule(1000)
    return () => {
      stopped = true
      if (timer !== undefined) window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', visibilityChanged)
    }
  }, [client])
  const move = (name: string, x: number, z: number) => (
    <button disabled={locked || !me} onClick={() => void run({ Move: { x, z } })}>
      {name}
    </button>
  )
  const interact = () => {
    if (!locked && me) void run(next ? { Calibrate: { station: count } } : 'Upload')
  }
  return (
    <section className="playable-world">
      <div className="world-toolbar">
        <b>北岭 · 共同观测</b>
        <button disabled={busy} onClick={leave}>
          断开连接
        </button>
      </div>
      <div className="play-layout">
        <div
          className="play-stage"
          ref={stage}
          tabIndex={0}
          role="group"
          aria-label="多人雪山观测"
          onKeyDown={(e) => {
            const direction = ({ w: [0, -1], s: [0, 1], a: [-1, 0], d: [1, 0] } as Record<string, number[]>)[
              e.key.toLowerCase()
            ]
            if (direction && !locked && me) void run({ Move: { x: direction[0], z: direction[1] } })
            if (e.key.toLowerCase() === 'e' && !e.repeat) interact()
          }}
        >
          <div className="stage-overlay stage-location">
            <strong>北岭气象站</strong>
            <output data-testid="survey-position">
              {me ? 'X ' + me.x + ' · Z ' + me.z + ' mm' : '等待加入'}
            </output>
          </div>
          <GroundViewport
            stage={stage}
            state={scene.current}
            alpine
            nearby={others.current}
            joined={!!me}
            hint="WASD 移动 · E 校准或汇总 · 拖动环视"
          />
        </div>
        <aside className="quest-panel">
          <span className="eyebrow">ALPINE · QUORUM</span>
          <h1>协作观测</h1>
          <p data-testid="survey-count">
            {view ? '参与者 ' + view.players.length + ' · 已校准 ' + count + ' / 3' : '状态待确认'}
          </p>
          <p className="quest-description">
            外勤依次校准三台仪器，基站队员可在原点汇总。页面可见时会自动读取多数派进度。
          </p>
          <ul className="resource-list">
            {stations.map((s, i) => (
              <li key={s.label}>
                <span>{s.label}</span>
                <span>{i < count ? s.reading : 'X ' + s.x / 1000 + ' · Z ' + s.z / 1000 + ' m'}</span>
              </li>
            ))}
          </ul>
          <div className="movement-pad">
            {move('向前', 0, -1)}
            {move('向左', -1, 0)}
            {move('向后', 0, 1)}
            {move('向右', 1, 0)}
          </div>
          {!me && !done ? (
            <button className="collect-button" disabled={locked} onClick={() => void run('Join')}>
              加入观测队
            </button>
          ) : (
            <button
              className="collect-button"
              disabled={locked || !me || !within(me, next ?? { x: 0, z: 0 })}
              onClick={interact}
            >
              {done ? '全队汇总完成' : next ? '共同校准' + next.label : '在基站汇总'}
            </button>
          )}
          <button className="quiet-button" disabled={busy} onClick={() => void run()}>
            刷新队伍进度
          </button>
          {client.pending && (
            <div>
              <button disabled={busy} onClick={() => void run(true)}>
                查询北岭原操作
              </button>
              <button disabled={busy} onClick={() => void run(false)}>
                重试北岭原操作
              </button>
            </div>
          )}
          <p role="status">{notice}</p>
        </aside>
      </div>
    </section>
  )
}
