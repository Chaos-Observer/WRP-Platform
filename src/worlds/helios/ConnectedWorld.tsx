import { TrialPicker } from '../../shell/suite/TrialPicker'
import { inSuite } from '../../protocol/suiteRoute'
import { checkActor } from '../../protocol/trial'
import { useCallback, useEffect, useRef, useState } from 'react'
import { CompanionClient } from '../../protocol/companion'
import { chooseTrialPlayer, isLocalTrial } from '../../protocol/trial'
import type { WorldCommand, WorldView } from '../../protocol/world'
import { GroundViewport } from '../shared/GroundViewport'
import { initialSimulation, within } from '../shared/movement'
import { RESOURCES } from './simulation'
import { SampleHandoff } from './SampleHandoff'

export function ConnectedWorld({ client, disconnect }: { client: CompanionClient; disconnect: () => void }) {
  const replicated = client.session!.host_profile.startsWith('helios-raft-host/')
  const actor = client.session!.actor
  const actorKey = JSON.stringify(actor)
  const stage = useRef<HTMLDivElement>(null)
  const state = useRef(initialSimulation())
  const projection = useRef<WorldView | null>(null)
  const keys = useRef(new Set<string>())
  const busy = useRef(false)
  const queuedAction = useRef<{ command: WorldCommand, revision: string } | null>(null)
  const queuedResolution = useRef<boolean | null>(null)
  const lastMoveTick = useRef('')
  const moving = useRef(false)
  const mounted = useRef(true)
  const [view, setView] = useState<WorldView | null>(null)
  const [notice, setNotice] = useState('正在读取所选节点的已确认世界。')
  const [pending, setPending] = useState(Boolean(client.pending))
  const [connected, setConnected] = useState(false)
  const [resolving, setResolving] = useState(false)
  const currentPlayer = view?.players.find((player) => JSON.stringify(player.actor) === actorKey)
  const fresh = useRef(false)
  const failures = useRef(0)
  const wake = useRef<() => void>(() => {})
  const [writing, setWriting] = useState(false)
  const locked = !connected || pending || writing
  const suspendWrites = useCallback(() => {
    keys.current.clear()
    queuedAction.current = null
    fresh.current = false
    if (mounted.current) setConnected(false)
  }, [])

  const update = useCallback(
    async (outcome?: string) => {
      try {
        const next = await client.snapshot()
        if (!mounted.current) return
        const player = next.players.find((player) => JSON.stringify(player.actor) === actorKey)
        projection.current = next
        state.current = {
          ...state.current,
          position: player?.position ?? { x: 0, z: 0 },
          materials: player?.materials ?? 0,
          harvested: next.harvested,
          beacon: next.beacon,
        }
        setView(next)
        const recovering = failures.current > 0
        failures.current = 0
        if (document.hidden) return
        fresh.current = true
        setConnected(true)
        if (outcome) setNotice(outcome)
        else if (recovering)
          setNotice(client.pending ? '世界状态已恢复。请查询原操作。' : '已重新同步节点世界。')
      } catch {
        if (!mounted.current) return
        suspendWrites()
        failures.current = Math.min(failures.current + 1, 6)
        const prefix = outcome ? outcome + ' ' : ''
        setNotice(
          prefix +
            (client.pending
              ? '世界投影暂不可用。保留原操作键，恢复后查询。'
              : '世界投影暂不可用，等待恢复。'),
        )
      }
    },
    [client, actorKey, suspendWrites],
  )

  // An operation decision is final even when the following snapshot is unavailable.
  const submit = useCallback(
    async (command: WorldCommand, observedRevision?: string) => {
      if (!fresh.current || client.pending || !projection.current) return
      setWriting(true)
      queuedAction.current = null
      try {
        const reply = await client.submit(command, observedRevision ?? projection.current.revision)
        if (!mounted.current) return
        const outcome =
          typeof reply === 'object' && 'Applied' in reply
            ? '节点已确认 revision ' + reply.Applied.revision + '。'
            : '节点拒绝 · ' +
              (typeof reply === 'object' && 'Rejected' in reply ? reply.Rejected : 'UnexpectedResponse')
        await update(outcome)
      } catch (error) {
        if (mounted.current) {
          keys.current.clear()
          queuedAction.current = null
          setNotice(
            (client.pending ? '结果待确认' : '操作未发送') +
              ' · ' +
              (error instanceof Error ? error.message : 'Unknown'),
          )
        }
      } finally {
        if (mounted.current) {
          setWriting(false)
          setPending(Boolean(client.pending))
        }
      }
    },
    [client, update],
  )

  const resolve = useCallback(
    async (retry: boolean) => {
      try {
        const reply = retry ? await client.retryPending() : await client.lookupPending()
        if (!mounted.current) return
        const outcome =
          typeof reply === 'object' && 'Found' in reply && !reply.Found
            ? '尚未查到原操作。它仍可能在途，不能据此判定拒绝。'
            : typeof reply === 'object' && 'Rejected' in reply
              ? '原操作已拒绝 · ' + reply.Rejected
              : '原操作结果已解析。'
        await update(outcome)
      } catch (error) {
        if (mounted.current)
          setNotice('原操作仍待确认 · ' + (error instanceof Error ? error.message : 'Unknown'))
      } finally {
        if (mounted.current) {
          setPending(Boolean(client.pending))
          setResolving(false)
        }
      }
    },
    [client, update],
  )

  const requestResolution = (retry: boolean) => {
    if (!client.pending || resolving || queuedResolution.current !== null) return
    queuedResolution.current = retry
    setResolving(true)
    setNotice('原操作恢复请求已排队，等待当前读取结束。')
    wake.current()
  }

  useEffect(() => {
    mounted.current = true
    let active = true
    let timer: number | undefined
    let requested = false
    const schedule = (wait: number) => {
      if (!active || document.hidden) return
      window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        void step()
      }, wait)
    }
    const step = async () => {
      if (!active || document.hidden || busy.current) return
      requested = false
      busy.current = true
      try {
        if (queuedResolution.current !== null) {
          const retry = queuedResolution.current
          queuedResolution.current = null
          await resolve(retry)
          return
        }
        if (fresh.current && !client.pending) {
          if (queuedAction.current) {
            const { command, revision } = queuedAction.current
            await submit(command, revision)
            return
          }
          const axis = (plus: string[], minus: string[]) =>
            Number(plus.some((key) => keys.current.has(key))) -
            Number(minus.some((key) => keys.current.has(key)))
          const x = axis(['d', 'arrowright'], ['a', 'arrowleft'])
          const z = axis(['s', 'arrowdown'], ['w', 'arrowup'])
          const player = projection.current?.players.find(
            (player) => JSON.stringify(player.actor) === actorKey,
          )
          if (player && (x || z) && projection.current!.tick !== lastMoveTick.current) {
            lastMoveTick.current = projection.current!.tick
            moving.current = true
            try {
              await submit({ Move: { x, z } })
            } finally {
              moving.current = false
            }
            return
          }
        }
        await update()
      } finally {
        busy.current = false
        const delay = failures.current
          ? Math.min(30000, 500 * 2 ** (failures.current - 1))
          : keys.current.size
            ? 150
            : client.pending
              ? 1000
              : 500
        schedule(requested || queuedResolution.current !== null ? 0 : delay)
      }
    }
    wake.current = () => {
      if (busy.current) requested = true
      else schedule(0)
    }
    const release = () => keys.current.clear()
    const visibility = () => {
      window.clearTimeout(timer)
      suspendWrites()
      if (!document.hidden) wake.current()
    }
    const leaving = (event: BeforeUnloadEvent) => {
      if (client.pending) {
        event.preventDefault()
        event.returnValue = ''
      }
    }
    document.addEventListener('visibilitychange', visibility)
    window.addEventListener('blur', release)
    window.addEventListener('beforeunload', leaving)
    schedule(0)
    return () => {
      active = false
      mounted.current = false
      window.clearTimeout(timer)
      release()
      document.removeEventListener('visibilitychange', visibility)
      window.removeEventListener('blur', release)
      window.removeEventListener('beforeunload', leaving)
    }
  }, [actorKey, client, resolve, submit, update, suspendWrites])

  const queue = (command: WorldCommand) => {
    if (locked || client.pending || !fresh.current || queuedAction.current || !view) return
    queuedAction.current = { command, revision: view.revision }
    wake.current()
  }
  const hold = (key: string) => {
    // Keep physical key state while the previous step is in flight. Only step()
    // may dispatch a move, after the acknowledgement and a fresh projection.
    if (!fresh.current || keys.current.has(key) || (client.pending && !moving.current)) return
    keys.current.add(key)
    wake.current()
  }
  const resource = currentPlayer
    ? RESOURCES.findIndex(
        (point, index) => !view!.harvested.includes(index) && within(currentPlayer.position, point),
      )
    : -1
  const buildable =
    currentPlayer &&
    currentPlayer.materials >= 3 &&
    within(currentPlayer.position, { x: 0, z: 0 }) &&
    !view?.beacon
  const interact = () => {
    if (resource >= 0) queue({ Gather: { resource } })
    else if (buildable) queue('BuildBeacon')
  }
  const movement = (label: string, key: string, x: number, z: number) => (
    <button
      type="button"
      aria-label={label}
      disabled={pending || !currentPlayer || !connected}
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId)
        hold(key)
      }}
      onPointerUp={() => keys.current.delete(key)}
      onPointerCancel={() => keys.current.delete(key)}
      onLostPointerCapture={() => keys.current.delete(key)}
      onClick={(event) => {
        if (event.detail === 0) queue({ Move: { x, z } })
      }}
    >
      {label}
    </button>
  )
  return (
    <section className="playable-world connected-world">
      <div className="world-toolbar">
        <b>赫利俄斯 · 节点共同世界</b>
        <span className="preview-chip">{connected ? 'NODE CONNECTED' : 'STATE UNAVAILABLE'}</span>
      </div>
      <div className="play-layout">
        <div
          className="play-stage"
          ref={stage}
          tabIndex={0}
          role="group"
          aria-label="节点海岸探索，方向键移动，E 交互"
          onKeyDown={(event) => {
            const key = event.key.toLowerCase()
            if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'e'].includes(key)) {
              event.preventDefault()
              if (key === 'e') {
                if (!event.repeat) interact()
              } else hold(key)
            }
          }}
          onKeyUp={(event) => keys.current.delete(event.key.toLowerCase())}
          onBlur={() => keys.current.clear()}
        >
          <div className="stage-overlay stage-location">
            <span>AUTHORITATIVE · HELIOS</span>
            <strong>共同前哨</strong>
            <output
              data-testid="node-position"
              data-x={state.current.position.x}
              data-z={state.current.position.z}
            >
              X {(state.current.position.x / 1000).toFixed(2)} · Z{' '}
              {(state.current.position.z / 1000).toFixed(2)} m
            </output>
          </div>
          <div className="stage-overlay stage-presence">{view?.players.length ?? 0} 名已加入个体</div>
          <GroundViewport
            stage={stage}
            state={state.current}
            joined={!!currentPlayer}
            nearby={(view?.players ?? [])
              .filter((p) => JSON.stringify(p.actor) !== actorKey)
              .map((p) => ({ id: JSON.stringify(p.actor), position: p.position }))}
            hint="动作由所选宿主确认 · 拖动环视 · Home 重置视角"
          />
        </div>
        <aside className="quest-panel">
          <span className="eyebrow">QUIC · MUTUAL TLS</span>
          <h1>共同点亮信标</h1>
          <p>
            {client.session!.host_profile.endsWith('/2')
              ? '采集三份样本并带回信标。若分头行动，可以在信标旁将材料交给一人建造。'
              : '当前节点使用旧版规则，暂不支持交接。请由同一位探索者采集三份样本并带回信标。'}
          </p>
          <dl className="node-state">
            <dt>世界 revision</dt>
            <dd data-testid="node-revision">{view?.revision ?? '—'}</dd>
            <dt>宿主 tick</dt>
            <dd>{view?.tick ?? '—'}</dd>
            <dt>已采集资源</dt>
            <dd data-testid="node-resources">{view?.harvested.length ?? 0} / 3</dd>
            <dt>背包材料</dt>
            <dd data-testid="node-materials">{currentPlayer?.materials ?? 0}</dd>
          </dl>
          {!currentPlayer && (
            <button
              className="collect-button"
              disabled={locked}
              onClick={() => {
                queue('Join')
              }}
            >
              加入此共同世界
            </button>
          )}
          <div className="movement-pad" aria-label="节点移动控制">
            {movement('节点向前', 'w', 0, -1)}
            {movement('节点向左', 'a', -1, 0)}
            {movement('节点向后', 's', 0, 1)}
            {movement('节点向右', 'd', 1, 0)}
          </div>
          <button
            className="collect-button"
            disabled={locked || (resource < 0 && !buildable)}
            onClick={interact}
          >
            {view?.beacon
              ? '节点信标已建成'
              : buildable
                ? '节点建造信标'
                : resource >= 0
                  ? `节点采集样本 ${resource + 1}`
                  : '接近样本后交互'}
          </button>
          {currentPlayer && view?.profile === 'helios-local/2' && view.players.length > 1 && !view.beacon && (
            <SampleHandoff view={view} actor={actor} locked={locked} queue={queue} />
          )}
          <p className="quest-notice" role="status">
            {notice}
          </p>
          {pending && (
            <div className="pending-operation">
              <strong>保留了原始待确认操作</strong>
              <p>操作内容保存在此标签页的 sessionStorage，能力口令仅在内存。关闭标签页前请先解析结果。</p>
              <button disabled={resolving} onClick={() => requestResolution(false)}>
                查询原操作
              </button>
              <button disabled={resolving} onClick={() => requestResolution(true)}>
                按原字节重试
              </button>
            </div>
          )}
          <button className="quiet-button" disabled={pending || writing} onClick={disconnect}>
            断开本机客户端
          </button>
        </aside>
      </div>
      <div className="world-proof">
        <b>真实连接范围</b>
        <span>
          已认证 QUIC、共享节点状态、持久原键与条件写入。
          {replicated ? '当前采用静态登记、可信副本组与多数派确认。' : '当前采用静态登记和单宿主权威。'}
        </span>
        <span>
          {replicated ? '该副本组采用崩溃故障模型，不抵抗恶意投票成员。' : '该宿主未提供多副本共识。'}
          统一账户恢复、可携带资产、IM E2EE 与在线 AI-NPC 尚未提供。
        </span>
      </div>
    </section>
  )
}

export function WorldConnection({ connected }: { connected: (client: CompanionClient) => void }) {
  const [address, setAddress] = useState('http://127.0.0.1:')
  const [capability, setCapability] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const activate = async (client: CompanionClient, player?: 1 | 2) => {
    const session = await client.connect()
    if (player && session.host_profile !== 'helios-raft-host/2') {
      throw new Error('试用身份与节点登记不符。')
    }
    if (player) checkActor(session.actor, player)
    const key = `wrp.alpha.pending.${JSON.stringify(session.world)}.${JSON.stringify(session.actor)}`
    client.setPendingStorage((bytes) => {
      if (bytes === null) sessionStorage.removeItem(key)
      else sessionStorage.setItem(key, bytes)
    })
    const pending = sessionStorage.getItem(key)
    if (pending) client.restorePending(pending)
    connected(client)
  }
  const open = async (create: () => CompanionClient | Promise<CompanionClient>, player?: 1 | 2) => {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const client = await create()
      await activate(client, player)
    } catch (cause) {
      setError(player ? '试用节点暂时不可用。请确认启动窗口仍在运行，或重新启动本机体验包。'
        : cause instanceof Error ? cause.message : '连接未完成')
    } finally {
      setBusy(false)
    }
  }
  if (inSuite('helios')) return (
    <TrialPicker service="helios" connect={session =>
      activate(new CompanionClient(session.address, session.capability), session.player)} />
  )
  if (isLocalTrial(new URL(window.location.href))) return (
    <section className="trial-connection" aria-labelledby="trial-title">
      <div>
        <span className="eyebrow">本机协作体验 · 3 个副本</span>
        <h2 id="trial-title">一起建造海岸信标</h2>
        <p>选择一位探索者，再加入共同世界。可以在第二个标签页选择另一位探索者。</p>
        <p>临时身份仅用于这次体验。关闭启动窗口或 30 分钟后，世界和进度会清除。</p>
      </div>
      <div className="trial-actions">
        <button className="primary-button" disabled={busy} onClick={() => void open(() => chooseTrialPlayer(1), 1)}>探索者一</button>
        <button className="quiet-button" disabled={busy} onClick={() => void open(() => chooseTrialPlayer(2), 2)}>探索者二</button>
        <a className="text-link" href="/world/helios?trial=1" target="_blank" rel="noopener noreferrer">打开另一个标签页 ↗</a>
      </div>
      {busy && <p role="status">正在向副本组确认身份…</p>}
      {error && <p role="alert">{error}</p>}
    </section>
  )
  return (
    <details className="world-connection">
      <summary>连接自己的 Rust 节点客户端</summary>
      <p>先运行用户自有的 wrp-browser-companion。这里仅接受本机数字回环地址。会话口令不会写入浏览器存储。</p>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          const token = capability
          setCapability('')
          void open(() => new CompanionClient(address, token))
        }}
      >
        <label>
          本机客户端地址
          <input type="url" value={address} onChange={(event) => setAddress(event.target.value)} required />
        </label>
        <label>
          私密会话口令
          <input
            type="password"
            autoComplete="off"
            value={capability}
            onChange={(event) => setCapability(event.target.value)}
            required
          />
        </label>
        <button type="submit" disabled={busy}>
          {busy ? '正在验证连接' : '验证并连接节点'}
        </button>
      </form>
      {error && <p role="alert">{error}</p>}
    </details>
  )
}
