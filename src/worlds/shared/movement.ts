/** Millimetres and 100 ms ticks for local previews. The node owns shared state. */
export const TICK_MS = 100
export const BOUNDARY_MM = 24_000
export const INTERACTION_MM = 1500
export interface Point {
  x: number
  z: number
}
export interface Simulation {
  position: Point
  harvested: number[]
  materials: number
  beacon: boolean
  tick: number
  lastMoveTick: number | null
}
export const initialSimulation = (): Simulation => ({
  position: { x: 0, z: 0 },
  harvested: [],
  materials: 0,
  beacon: false,
  tick: 0,
  lastMoveTick: null,
})
export function within(a: Point, b: Point, radius = INTERACTION_MM): boolean {
  return (a.x - b.x) ** 2 + (a.z - b.z) ** 2 <= radius ** 2
}
export function moved(position: Point, x: number, z: number): Point {
  if (![x, z].every((axis) => Number.isInteger(axis) && Math.abs(axis) <= 1) || (x === 0 && z === 0))
    throw new Error('InvalidMove')
  const step = x !== 0 && z !== 0 ? 176 : 250
  const clamp = (value: number) => Math.min(BOUNDARY_MM, Math.max(-BOUNDARY_MM, value))
  return { x: clamp(position.x + x * step), z: clamp(position.z + z * step) }
}

export function advance(state: Simulation, x: number, z: number): Simulation {
  if (x === 0 && z === 0) return { ...state, tick: state.tick + 1 }
  return {
    ...state,
    tick: state.tick + 1,
    lastMoveTick: state.tick + 1,
    position: moved(state.position, x, z),
  }
}

/** Smooth deterministic terrain, flat within the landing area. Rendering only,
 * excluded from authoritative movement/collision in this local profile. */
export function terrainHeight(x: number, z: number): number {
  const edge = Math.min(1, Math.max(0, (Math.hypot(x, z) - 8) / 10))
  return edge * (1.2 + Math.sin(x * 0.21) * Math.cos(z * 0.18) * 2.1 + Math.sin((x + z) * 0.45) * 0.35)
}
