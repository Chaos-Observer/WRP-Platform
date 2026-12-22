import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { inSuite } from '../protocol/suiteRoute'
import type { CompanionClient } from '../protocol/companion'
import { ConnectedWorld, WorldConnection } from './helios/ConnectedWorld'
import { AlpineSession } from './alpine/ConnectedAlpine'
import { calibrate, stations, walk } from './alpine/alpine'
import { GroundViewport } from './shared/GroundViewport'
import { initialSimulation, TICK_MS, within } from './shared/movement'
import { RESOURCES, RESOURCE_ITEMS, transition, type Action } from './helios/simulation'

export default function PlayableWorld({ alpine = false }: { alpine?: boolean }) {
  const [client, setClient] = useState<CompanionClient | null>(null)
  if (alpine)
    return (
      <AlpineSession>
        <LocalWorld key="alpine" alpine />
      </AlpineSession>
    )
  return client ? (
    <ConnectedWorld client={client} disconnect={() => setClient(null)} />
  ) : (
    <>
      <WorldConnection connected={setClient} />
      {!inSuite('helios') && <LocalWorld />}
    </>
  )
}

function LocalWorld({ alpine = false }: { alpine?: boolean }) {
  const stage = useRef<HTMLDivElement>(null)
  const state = useRef(initialSimulation())
  const keys = useRef(new Set<string>())
  const [view, setView] = useState(state.current)
  const [notice, setNotice] = useState('本地预览。行动不会写入共享节点。')
  const dispatch = useCallback(
    (action: Action) => {
      try {
        state.current =
          alpine && action.type === 'tick'
            ? walk(state.current, action.x, action.z)
            : transition(state.current, action)
        setView(state.current)
        if (action.type !== 'tick')
          setNotice(
            action.type === 'build'
              ? '海岸信标已在本地建成。材料已消耗。这不是共享节点确认。'
              : '本地样本已采集。这不是共享节点确认。',
          )
      } catch (error) {
        setNotice(`操作未执行 · ${error instanceof Error ? error.message : 'Unknown'}`)
      }
    },
    [alpine],
  )
  const interact = useCallback(() => {
    if (alpine) {
      try {
        state.current = calibrate(state.current)
        setView(state.current)
        const last = stations[state.current.harvested.length - 1]
        setNotice(
          state.current.beacon
            ? '三项观测已汇总，基站信号灯已点亮。'
            : last.label + '已校准 · ' + last.reading,
        )
      } catch (error) {
        setNotice(error instanceof Error ? error.message : '校准失败')
      }
      return
    }
    const current = state.current
    const resource = RESOURCES.findIndex(
      (target, index) => !current.harvested.includes(index) && within(current.position, target),
    )
    if (resource >= 0) {
      dispatch({ type: 'gather', resource })
      setNotice(`${RESOURCE_ITEMS[resource].name} 已收入本页临时背包。该物品没有写入任何节点。`)
    } else if (within(current.position, { x: 0, z: 0 }) && current.materials >= 3 && !current.beacon) {
      dispatch({ type: 'build' })
      setNotice('海岸信标已消耗三件临时样本并在本地建成。该事件没有写入任何节点。')
    }
  }, [dispatch, alpine])
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.hidden || !keys.current.size) return
      const axis = (positive: string[], negative: string[]) =>
        Number(positive.some((key) => keys.current.has(key))) -
        Number(negative.some((key) => keys.current.has(key)))
      dispatch({
        type: 'tick',
        x: axis(['arrowright', 'd'], ['arrowleft', 'a']),
        z: axis(['arrowdown', 's'], ['arrowup', 'w']),
      })
    }, TICK_MS)
    const release = () => keys.current.clear()
    window.addEventListener('blur', release)
    document.addEventListener('visibilitychange', release)
    return () => {
      clearInterval(timer)
      release()
      window.removeEventListener('blur', release)
      document.removeEventListener('visibilitychange', release)
    }
  }, [dispatch])
  const next = stations[view.harvested.length]
  const destination = next ?? { x: 0, z: 0 }
  const inRange = within(view.position, destination)
  const resource = RESOURCES.findIndex(
    (target, index) => !view.harvested.includes(index) && within(view.position, target),
  )
  const buildable = within(view.position, { x: 0, z: 0 }) && view.materials >= 3 && !view.beacon
  const moveButton = (label: string, key: string) => (
    <button
      type="button"
      aria-label={label}
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId)
        keys.current.add(key)
      }}
      onPointerUp={() => keys.current.delete(key)}
      onPointerCancel={() => keys.current.delete(key)}
      onLostPointerCapture={() => keys.current.delete(key)}
      onClick={(event) => {
        if (event.detail === 0)
          dispatch({
            type: 'tick',
            x: key === 'a' ? -1 : key === 'd' ? 1 : 0,
            z: key === 'w' ? -1 : key === 's' ? 1 : 0,
          })
      }}
    >
      {label}
    </button>
  )
  return (
    <section className="playable-world">
      <div className="world-toolbar">
        <div>
          <Link to="/worlds">← 世界目录</Link>
          <span> / </span>
          <b>{alpine ? '北岭气象站' : '赫利俄斯前哨'}</b>
        </div>
        <span className="preview-chip">LOCAL SIMULATION</span>
      </div>
      <div className="play-layout">
        <div
          className="play-stage"
          ref={stage}
          tabIndex={0}
          role="group"
          aria-label={alpine ? '雪山观测，WASD 或方向键移动，E 交互' : '海岸探索，WASD 或方向键移动，E 交互'}
          onKeyDown={(event) => {
            const key = event.key.toLowerCase()
            if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'e'].includes(key)) {
              event.preventDefault()
              if (key === 'e' && !event.repeat) interact()
              else keys.current.add(key)
            }
          }}
          onKeyUp={(event) => keys.current.delete(event.key.toLowerCase())}
          onBlur={() => keys.current.clear()}
        >
          <div className="stage-overlay stage-location">
            <span>{alpine ? 'BOREAL · RIDGE 02' : 'HELIOS · COAST 01'}</span>
            <strong>{alpine ? '北岭雪场' : '黎明海岸'}</strong>
            <output data-testid="position">
              X {(view.position.x / 1000).toFixed(2)} · Z {(view.position.z / 1000).toFixed(2)} m
            </output>
          </div>
          <div className="stage-overlay stage-presence">
            <i /> 你 · 本地预览
          </div>
          <GroundViewport
            stage={stage}
            state={view}
            alpine={alpine}
            hint="WASD 移动 · E 交互 · 拖动环视 · Home 重置视角"
          />
        </div>
        {alpine ? (
          <aside className="quest-panel">
            <span className="eyebrow">WEATHER LOG · 02</span>
            <h1>恢复雪场观测</h1>
            <p className="quest-description">
              按顺序校准三台仪器，再回到起点汇总读数。青色标记指向当前仪器，绿色灯表示校准完成。
            </p>
            <div className="quest-divider" />
            <div className="quest-goal">
              <span className="goal-icon">⌖</span>
              <div>
                <strong>{view.beacon ? '观测已完成' : next ? next.label + '仪' : '返回基站'}</strong>
                <small>
                  目标 X {destination.x / 1000} · Z {destination.z / 1000} m
                </small>
              </div>
              <span className="goal-count">{view.harvested.length} / 3</span>
            </div>
            <ul className="resource-list">
              {stations.map((station, index) => (
                <li key={station.label}>
                  <span>
                    {view.harvested.includes(index) ? '✓' : '◇'} {station.label}
                  </span>
                  <span>
                    {view.harvested.includes(index)
                      ? station.reading
                      : (Math.hypot(station.x - view.position.x, station.z - view.position.z) / 1000).toFixed(
                          1,
                        ) + ' m'}
                  </span>
                </li>
              ))}
            </ul>
            <div className="movement-pad" aria-label="移动控制">
              {moveButton('向前', 'w')}
              {moveButton('向左', 'a')}
              {moveButton('向后', 's')}
              {moveButton('向右', 'd')}
            </div>
            <button className="collect-button" disabled={view.beacon || !inRange} onClick={interact}>
              {view.beacon ? '观测记录已汇总' : next ? '校准' + next.label + '仪' : '汇总观测记录'}
              <span> E </span>
            </button>
            <div className="quest-progress">
              <span style={{ width: view.beacon ? '100%' : view.harvested.length * 25 + '%' }} />
            </div>
            <p className="quest-notice" role="status">
              {notice}
            </p>
            <button
              className="quiet-button reset-world"
              onClick={() => {
                state.current = initialSimulation()
                setView(state.current)
                keys.current.clear()
                setNotice('本地场景已重置。所有记录仅保留在本页。')
              }}
            >
              重新开始本地探索
            </button>
          </aside>
        ) : (
          <aside className="quest-panel">
            <span className="eyebrow">FRONTIER LOG · 01</span>
            <h1>点亮海岸信标</h1>
            <p className="quest-description">步行接近三个青色标记，采集地表材料，再返回原点前哨建造信标。</p>
            <div className="quest-divider" />
            <div className="quest-goal">
              <span className="goal-icon">⌖</span>
              <div>
                <strong>勘测与建造</strong>
                <small>交互距离 1.5 m · 每份材料只能采集一次</small>
              </div>
              <span className="goal-count">{view.harvested.length} / 3</span>
            </div>
            <h2>临时物品库</h2>
            <p className="quest-description">仅当前页面内存 · 未持久化 · 未连接账户或共享节点</p>
            <ul className="resource-list" aria-label="本页临时物品状态">
              {RESOURCES.map((target, index) => {
                const collected = view.harvested.includes(index)
                const status = !collected ? '场景中' : view.beacon ? '已投入信标' : '本页背包'
                return (
                  <li
                    key={RESOURCE_ITEMS[index].id}
                    data-testid={`item-${RESOURCE_ITEMS[index].id}`}
                    data-state={status}
                  >
                    <span>
                      {collected ? (view.beacon ? '−' : '✓') : '◇'} {RESOURCE_ITEMS[index].name}
                      <small>
                        {RESOURCE_ITEMS[index].id} · {RESOURCE_ITEMS[index].location}
                      </small>
                    </span>
                    <span>
                      {status === '场景中'
                        ? (Math.hypot(target.x - view.position.x, target.z - view.position.z) / 1000).toFixed(
                            1,
                          ) + ' m'
                        : status}
                    </span>
                  </li>
                )
              })}
            </ul>
            <div className="movement-pad" aria-label="移动控制">
              {moveButton('向前', 'w')}
              {moveButton('向左', 'a')}
              {moveButton('向后', 's')}
              {moveButton('向右', 'd')}
            </div>
            <button className="collect-button" disabled={resource < 0 && !buildable} onClick={interact}>
              {view.beacon
                ? '海岸信标已建成'
                : buildable
                  ? '消耗 3 份材料建造信标'
                  : resource >= 0
                    ? `采集样本 ${resource + 1}`
                    : view.materials >= 3
                      ? '返回原点前哨'
                      : '请接近青色样本标记'}
              <span> E </span>
            </button>
            <div className="quest-progress">
              <span style={{ width: `${(view.harvested.length / 3) * 100}%` }} />
            </div>
            <div className="quest-status">
              <b>临时物品 {view.beacon ? 0 : view.materials} / 3</b>
              <span>{view.beacon ? '信标已建 · 样本已消耗' : '未写入分布式节点'}</span>
            </div>
            <p className="quest-notice" role="status">
              ⓘ {notice}
            </p>
            <button
              className="quiet-button reset-world"
              onClick={() => {
                state.current = initialSimulation()
                setView(state.current)
                keys.current.clear()
                setNotice('本地场景已重置。所有记录仅保留在本页。')
              }}
            >
              重新开始本地探索
            </button>
          </aside>
        )}
      </div>
      <div className="world-proof">
        <b>当前验证范围</b>
        <span>
          {alpine
            ? '本地顺序校准、距离与边界检查。气象数据为合成示例。'
            : '地表行走、固定步长、距离校验、唯一采集、材料消耗、PBR 光照与阴影。Rust 与浏览器共享移动向量。'}
        </span>
        <span>未连接网络节点 · 无共享玩家 · 无持久化 · 无资产铸造 · 无在线 AI-NPC</span>
      </div>
    </section>
  )
}
