import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { stations } from '../alpine/alpine'
import { RESOURCES, RESOURCE_ITEMS } from '../helios/simulation'
import type { Point, Simulation } from './movement'
import './map.css'

interface GroundProps {
  stage: RefObject<HTMLDivElement | null>
  state: Simulation
  alpine?: boolean
  joined?: boolean
  nearby?: readonly { id: string; position: Point }[]
  hint: string
}

type Mode = 'scene' | 'map' | 'unavailable'

/** One projection for both renderers. Switching never submits actions or resets the scene. */
export function GroundViewport({
  stage,
  state,
  alpine = false,
  nearby = [],
  joined = true,
  hint,
}: GroundProps) {
  const [mode, setMode] = useState<Mode>('scene')
  const latest = useRef({ state, nearby, joined })
  useLayoutEffect(() => {
    latest.current = { state, nearby, joined }
  }, [state, nearby, joined])
  useEffect(() => {
    const host = stage.current
    if (!host || mode !== 'scene') return
    let disposed = false
    let dispose: (() => void) | undefined
    const lost = (event: Event) => {
      event.preventDefault()
      if (!disposed) setMode('unavailable')
    }
    host.addEventListener('webglcontextlost', lost, true)
    void import('./groundScene')
      .then(({ createGroundScene }) => {
        if (disposed) return
        dispose = createGroundScene(
          host,
          () => latest.current,
          alpine,
          () => {
            if (!disposed) setMode('unavailable')
          },
        )
      })
      .catch(() => {
        if (!disposed) setMode('unavailable')
      })
    return () => {
      disposed = true
      host.removeEventListener('webglcontextlost', lost, true)
      dispose?.()
    }
  }, [stage, mode, alpine])
  const flat = mode !== 'scene'
  return (
    <>
      {flat && <GroundMap state={state} alpine={alpine} joined={joined} nearby={nearby} />}
      <button
        className="ground-switch"
        type="button"
        aria-pressed={flat}
        onKeyDown={(event) => event.stopPropagation()}
        onClick={() => {
          setMode(flat ? 'scene' : 'map')
          stage.current?.focus({ preventScroll: true })
        }}
      >
        {mode === 'unavailable' ? '重试三维视图' : flat ? '返回三维视图' : '切换到地图'}
      </button>
      <div className="stage-prompt" aria-live="polite">
        {mode === 'unavailable'
          ? 'WebGL 无法启动或已中断，已切换为地图 · 移动与交互仍可使用'
          : flat
            ? '上北下南 · WASD 移动 · E 交互'
            : hint}
      </div>
    </>
  )
}

type MapProps = Required<Pick<GroundProps, 'state' | 'alpine' | 'nearby' | 'joined'>>

/** Coordinates come from the current local or confirmed node projection in millimetres. */
export function GroundMap({ state, alpine, nearby, joined }: MapProps) {
  const targets = alpine ? stations : RESOURCES
  const extent = Math.max(
    7000,
    ...[...targets, state.position, ...nearby.map((p) => p.position)].map(
      (p) => Math.max(Math.abs(p.x), Math.abs(p.z)) + 1700,
    ),
  )
  const scale = 116 / extent
  const point = (p: Point) => `translate(${p.x * scale} ${p.z * scale})`
  const done = state.harvested.length
  const label = alpine ? '北岭观测地图' : '海岸采集地图'
  return (
    <svg
      className={alpine ? 'ground-map ridge' : 'ground-map coast'}
      viewBox="-156 -176 312 340"
      role="img"
      aria-label={label}
      data-testid="ground-map"
    >
      <g className="map-grid" aria-hidden="true">
        {Array.from({ length: 13 }, (_, i) => (
          <path key={i} d={`M${(i - 6) * 20} -120v240 M-120 ${(i - 6) * 20}h240`} />
        ))}
        <circle r="116" />
        <circle r="78" />
        <circle r="39" />
        <path d="M0 -120v240 M-120 0h240" className="map-axis" />
      </g>
      <text x="0" y="-127" className="map-north">
        N
      </text>
      <circle r="12" className={state.beacon ? 'map-base complete' : 'map-base'} />
      <text x="0" y="25">
        {alpine ? '基站' : '信标'}
      </text>
      {targets.map((p, index) => {
        const completed = state.harvested.includes(index)
        const active = !completed && (!alpine || index === done)
        const title = alpine ? stations[index].label : RESOURCE_ITEMS[index].name
        return (
          <g
            key={index}
            transform={point(p)}
            className={completed ? 'map-target complete' : active ? 'map-target active' : 'map-target'}
          >
            <title>
              {title} · {completed ? '完成' : active ? '可前往' : '待校准'}
            </title>
            <circle r="9" />
            <text y="3.7">{completed ? '✓' : index + 1}</text>
          </g>
        )
      })}
      {nearby.map((peer) => (
        <circle
          key={peer.id}
          cx={peer.position.x * scale}
          cy={peer.position.z * scale}
          r="4"
          className="map-peer"
        >
          <title>队友</title>
        </circle>
      ))}
      {joined && (
        <g transform={point(state.position)} data-testid="map-self">
          <circle r="9" className="map-radius" />
          <circle r="4.5" className="map-player">
            <title>你</title>
          </circle>
        </g>
      )}
      <text x="0" y="136" className="map-key">
        {joined ? '橙色 · 你' : '等待加入'}　{nearby.length > 0 ? '蓝色 · 队友　' : ''}
        {alpine ? '仪器' : '样本'} {done} / {targets.length}
      </text>
    </svg>
  )
}
