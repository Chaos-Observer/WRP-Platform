import { useCallback, useEffect, useRef, useState } from 'react'
import { CompanionClient } from '../protocol/companion'
import type { WorldCommand, WorldView } from '../protocol/world'
import { createGroundScene } from './groundScene'
import { initialSimulation, RESOURCES, within } from './simulation'

export function ConnectedWorld({ client, disconnect }: { client: CompanionClient; disconnect: () => void }) {
  const replicated = client.session!.host_profile === 'helios-raft-host/1'
  const actor = client.session!.actor
  const actorKey = JSON.stringify(actor)
  const stage = useRef<HTMLDivElement>(null)
  const state = useRef(initialSimulation())
  const projection = useRef<WorldView | null>(null)
  const keys = useRef(new Set<string>())
  const busy = useRef(false)
  const queuedAction = useRef<WorldCommand | null>(null)
  const queuedResolution = useRef<boolean | null>(null)
  const lastMoveTick = useRef('')
  const mounted = useRef(true)
  const [view, setView] = useState<WorldView | null>(null)
  const [notice, setNotice] = useState('正在读取所选节点的已确认世界。')
  const [pending, setPending] = useState(Boolean(client.pending))
  const [connected, setConnected] = useState(false)
  const [resolving, setResolving] = useState(false)
  const currentPlayer = view?.players.find(player => JSON.stringify(player.actor) === actorKey)
  const update = useCallback(async () => {
    const next = await client.snapshot()
    if (!mounted.current) return
    const player = next.players.find(player => JSON.stringify(player.actor) === actorKey)
    projection.current = next
    state.current = { ...state.current, position: player?.position ?? { x: 0, z: 0 }, materials: player?.materials ?? 0, harvested: next.harvested, beacon: next.beacon }
    setView(next)
    setConnected(true)
  }, [client, actorKey])
  const submit = useCallback(async (command: WorldCommand) => {
    if (busy.current || client.pending || !projection.current) return
    busy.current = true
    try {
      const reply = await client.submit(command, projection.current.revision)
      if (mounted.current) setNotice(typeof reply === 'object' && 'Applied' in reply ? `节点已确认 revision ${reply.Applied.revision}。` : `节点拒绝 · ${typeof reply === 'object' && 'Rejected' in reply ? reply.Rejected : 'UnexpectedResponse'}`)
      try { await update() }
      catch {
        if (mounted.current) {
          setConnected(false)
          setNotice(typeof reply === 'object' && 'Applied' in reply ? `操作已确认 revision ${reply.Applied.revision}。世界投影暂不可用，等待恢复。` : '操作已拒绝。世界投影暂不可用，等待恢复。')
        }
      }
    } catch (error) {
      if (mounted.current) setNotice(`${client.pending ? '结果待确认' : '操作未发送'} · ${error instanceof Error ? error.message : 'Unknown'}`)
    } finally { busy.current = false; if (mounted.current) setPending(Boolean(client.pending)) }
  }, [client, update])
  const resolve = useCallback(async (retry: boolean) => {
    busy.current = true
    try {
      const reply = retry ? await client.retryPending() : await client.lookupPending()
      setNotice(typeof reply === 'object' && 'Found' in reply && !reply.Found ? '尚未查到原操作。它仍可能在途，不能据此判定拒绝。' : '原操作结果已解析。')
      await update()
    } catch (error) { setNotice(`原操作仍待确认 · ${error instanceof Error ? error.message : 'Unknown'}`) }
    finally {
      busy.current = false
      if (mounted.current) { setPending(Boolean(client.pending)); setResolving(false) }
    }
  }, [client, update])
  const requestResolution = (retry: boolean) => {
    if (resolving || queuedResolution.current !== null) return
    queuedResolution.current = retry
    setResolving(true)
    setNotice('原操作恢复请求已排队，等待当前读取结束。')
  }

  useEffect(() => {
    mounted.current = true
    let active = true
    const step = async () => {
      if (!active || busy.current) return
      if (queuedResolution.current !== null) {
        const retry = queuedResolution.current
        queuedResolution.current = null
        await resolve(retry)
        return
      }
      if (queuedAction.current && !client.pending) {
        const command = queuedAction.current
        queuedAction.current = null
        await submit(command)
        return
      }
      const axis = (positive: string[], negative: string[]) => Number(positive.some(key => keys.current.has(key))) - Number(negative.some(key => keys.current.has(key)))
      const x = axis(['d', 'arrowright'], ['a', 'arrowleft']), z = axis(['s', 'arrowdown'], ['w', 'arrowup'])
      const player = projection.current?.players.find(player => JSON.stringify(player.actor) === actorKey)
      if (player && (x || z) && !client.pending && projection.current!.tick !== lastMoveTick.current) {
        lastMoveTick.current = projection.current!.tick
        await submit({ Move: { x, z } })
        return
      }
      busy.current = true
      try { await update() }
      catch { if (active) { setConnected(false); setNotice('节点状态暂不可用。保留原操作键，恢复后查询。') } }
      finally { busy.current = false }
    }
    void step()
    const timer = window.setInterval(() => { void step() }, 150)
    const release = () => keys.current.clear()
    const leaving = (event: BeforeUnloadEvent) => { if (client.pending) { event.preventDefault(); event.returnValue = '' } }
    window.addEventListener('blur', release)
    window.addEventListener('beforeunload', leaving)
    return () => { active = false; mounted.current = false; clearInterval(timer); keys.current.clear(); window.removeEventListener('blur', release); window.removeEventListener('beforeunload', leaving) }
  }, [actorKey, client, resolve, submit, update])
  useEffect(() => {
    if (!stage.current) return
    try { return createGroundScene(stage.current, () => state.current, () => (projection.current?.players ?? []).filter(player => JSON.stringify(player.actor) !== actorKey).map(player => ({ id: JSON.stringify(player.actor), position: player.position }))) }
    catch { setNotice('3D 渲染无法启动。节点状态与交互按钮仍然可用。') }
  }, [actorKey])
  const resource = currentPlayer ? RESOURCES.findIndex((point, index) => !view!.harvested.includes(index) && within(currentPlayer.position, point)) : -1
  const buildable = currentPlayer && currentPlayer.materials >= 3 && within(currentPlayer.position, { x: 0, z: 0 }) && !view?.beacon
  const interact = () => { if (resource >= 0) queuedAction.current = { Gather: { resource } }; else if (buildable) queuedAction.current = 'BuildBeacon' }
  const movement = (label: string, key: string, x: number, z: number) => <button type="button" aria-label={label} disabled={pending || !currentPlayer || !connected} onPointerDown={event => { event.currentTarget.setPointerCapture(event.pointerId); keys.current.add(key) }} onPointerUp={() => keys.current.delete(key)} onPointerCancel={() => keys.current.delete(key)} onLostPointerCapture={() => keys.current.delete(key)} onClick={event => { if (event.detail === 0) queuedAction.current = { Move: { x, z } } }}>{label}</button>
  return <section className="playable-world connected-world">
    <div className="world-toolbar"><b>赫利俄斯 · 节点共同世界</b><span className="preview-chip">{connected ? 'NODE CONNECTED' : 'STATE UNAVAILABLE'}</span></div>
    <div className="play-layout"><div className="play-stage" ref={stage} tabIndex={0} role="group" aria-label="节点海岸探索，方向键移动，E 交互" onKeyDown={event => { const key = event.key.toLowerCase(); if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'e'].includes(key)) { event.preventDefault(); if (key === 'e' && !event.repeat) interact(); else keys.current.add(key) } }} onKeyUp={event => keys.current.delete(event.key.toLowerCase())} onBlur={() => keys.current.clear()}>
      <div className="stage-overlay stage-location"><span>AUTHORITATIVE · HELIOS</span><strong>共同前哨</strong><output data-testid="node-position" data-x={state.current.position.x} data-z={state.current.position.z}>X {(state.current.position.x / 1000).toFixed(2)} · Z {(state.current.position.z / 1000).toFixed(2)} m</output></div>
      <div className="stage-overlay stage-presence">{view?.players.length ?? 0} 名已加入个体</div>
      <div className="stage-prompt">动作由所选宿主确认 · 拖动环视 · Home 重置视角</div>
    </div><aside className="quest-panel"><span className="eyebrow">QUIC · MUTUAL TLS</span><h1>共同点亮信标</h1><p>浏览器通过你的本机伴随客户端连接所选节点。私钥留在本机进程。</p>
      <dl className="node-state"><dt>世界 revision</dt><dd data-testid="node-revision">{view?.revision ?? '—'}</dd><dt>宿主 tick</dt><dd>{view?.tick ?? '—'}</dd><dt>已采集资源</dt><dd data-testid="node-resources">{view?.harvested.length ?? 0} / 3</dd><dt>背包材料</dt><dd data-testid="node-materials">{currentPlayer?.materials ?? 0}</dd></dl>
      {!currentPlayer && <button className="collect-button" disabled={!connected || pending} onClick={() => { queuedAction.current = 'Join' }}>加入此共同世界</button>}
      <div className="movement-pad" aria-label="节点移动控制">{movement('节点向前', 'w', 0, -1)}{movement('节点向左', 'a', -1, 0)}{movement('节点向后', 's', 0, 1)}{movement('节点向右', 'd', 1, 0)}</div>
      <button className="collect-button" disabled={pending || !connected || (resource < 0 && !buildable)} onClick={interact}>{view?.beacon ? '节点信标已建成' : buildable ? '节点建造信标' : resource >= 0 ? `节点采集样本 ${resource + 1}` : '接近样本后交互'}</button>
      <p className="quest-notice" role="status">{notice}</p>
      {pending && <div className="pending-operation"><strong>保留了原始待确认操作</strong><p>操作内容保存在此标签页的 sessionStorage，能力口令仅在内存。关闭标签页前请先解析结果。</p><button disabled={resolving} onClick={() => requestResolution(false)}>查询原操作</button><button disabled={resolving} onClick={() => requestResolution(true)}>按原字节重试</button></div>}
      <button className="quiet-button" disabled={pending} onClick={disconnect}>断开本机客户端</button>
    </aside></div>
    <div className="world-proof"><b>真实连接范围</b><span>已认证 QUIC、共享节点状态、持久原键与条件写入。{replicated ? '当前采用静态登记、可信副本组与多数派确认。' : '当前采用静态登记和单宿主权威。'}</span><span>{replicated ? '该副本组采用崩溃故障模型，不抵抗恶意投票成员。' : '该宿主未提供多副本共识。'}统一账户恢复、可携带资产、IM E2EE 与在线 AI-NPC 尚未提供。</span></div>
  </section>
}

export function WorldConnection({ connected }: { connected: (client: CompanionClient) => void }) {
  const [address, setAddress] = useState('http://127.0.0.1:')
  const [capability, setCapability] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  return <details className="world-connection"><summary>连接自己的 Rust 节点客户端</summary><p>先运行用户自有的 wrp-browser-companion。这里仅接受本机数字回环地址。会话口令不会写入浏览器存储。</p><form onSubmit={event => { event.preventDefault(); const token = capability; setCapability(''); setBusy(true); setError(''); void (async () => {
    try {
      const client = new CompanionClient(address, token)
      const session = await client.connect()
      const key = `wrp.alpha.pending.${JSON.stringify(session.world)}.${JSON.stringify(session.actor)}`
      client.setPendingStorage(bytes => { if (bytes === null) sessionStorage.removeItem(key); else sessionStorage.setItem(key, bytes) })
      const pending = sessionStorage.getItem(key)
      if (pending) client.restorePending(pending)
      setCapability('')
      connected(client)
    } catch (cause) { setError(cause instanceof Error ? cause.message : '连接未完成') }
    finally { setBusy(false) }
  })() }}><label>本机客户端地址<input type="url" value={address} onChange={event => setAddress(event.target.value)} required /></label><label>私密会话口令<input type="password" autoComplete="off" value={capability} onChange={event => setCapability(event.target.value)} required /></label><button type="submit" disabled={busy}>{busy ? '正在验证连接' : '验证并连接节点'}</button></form>{error && <p role="alert">{error}</p>}</details>
}
