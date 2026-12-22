import type { Point, Simulation } from './movement'

export interface Projection {
  state: Simulation
  joined: boolean
  nearby: readonly { id: string; position: Point }[]
}

/** Keep the backing buffer within budget even on high-DPI phones and 4K monitors. */
export function resolution(width: number, height: number, scale: number, compact: boolean) {
  const pixels = compact ? 230_400 : 2_073_600
  return Math.min(scale || 1, compact ? 1 : 1.5, Math.sqrt(pixels / (width * height)))
}

/** A tick or a confirmation by itself has no visual effect in a still scene. */
export function stillView({ state, joined, nearby }: Projection, cameraRevision: number) {
  return JSON.stringify([
    cameraRevision, joined, state.position.x, state.position.z, state.beacon, state.harvested,
    nearby.map(({ id, position }) => [id, position.x, position.z]),
  ])
}
