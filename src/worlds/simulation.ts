/** Local reference profile. Millimetres and 100 ms ticks match wrp-world.
 * The browser owns this preview state. It is never a node decision or ledger. */
export const PROFILE = 'helios-local/1'
export const TICK_MS = 100
export const BOUNDARY_MM = 24_000
export const INTERACTION_MM = 1500
export interface Point { x: number; z: number }
export const RESOURCES: readonly Point[] = [{ x: 3000, z: 0 }, { x: 0, z: -4000 }, { x: -3500, z: 1000 }]
export const RESOURCE_ITEMS = [
  { id: 'sample-01', name: '潮汐合金碎片', location: '东侧潮池' },
  { id: 'sample-02', name: '玄武岩芯样', location: '北部玄武岩台' },
  { id: 'sample-03', name: '太阳晶尘', location: '西南坡地' },
] as const
export interface Simulation {
  position: Point
  harvested: number[]
  materials: number
  beacon: boolean
  tick: number
  lastMoveTick: number | null
}
export const initialSimulation = (): Simulation => ({ position: { x: 0, z: 0 }, harvested: [], materials: 0, beacon: false, tick: 0, lastMoveTick: null })
export function within(a: Point, b: Point, radius = INTERACTION_MM): boolean {
  return (a.x - b.x) ** 2 + (a.z - b.z) ** 2 <= radius ** 2
}
export function moved(position: Point, x: number, z: number): Point {
  if (![x, z].every(axis => Number.isInteger(axis) && Math.abs(axis) <= 1) || (x === 0 && z === 0)) throw new Error('InvalidMove')
  const step = x !== 0 && z !== 0 ? 176 : 250
  const clamp = (value: number) => Math.min(BOUNDARY_MM, Math.max(-BOUNDARY_MM, value))
  return { x: clamp(position.x + x * step), z: clamp(position.z + z * step) }
}
export type Action = { type: 'tick'; x: number; z: number } | { type: 'gather'; resource: number } | { type: 'build' }
export function transition(state: Simulation, action: Action): Simulation {
  if (action.type === 'tick') {
    if (action.x === 0 && action.z === 0) return { ...state, tick: state.tick + 1 }
    return { ...state, tick: state.tick + 1, lastMoveTick: state.tick + 1, position: moved(state.position, action.x, action.z) }
  }
  if (action.type === 'gather') {
    const target = RESOURCES[action.resource]
    if (!target || !Number.isInteger(action.resource)) throw new Error('InvalidResource')
    if (state.harvested.includes(action.resource)) throw new Error('ResourceGone')
    if (!within(state.position, target)) throw new Error('OutOfRange')
    return { ...state, harvested: [...state.harvested, action.resource], materials: state.materials + 1 }
  }
  if (state.beacon) throw new Error('AlreadyBuilt')
  if (!within(state.position, { x: 0, z: 0 })) throw new Error('OutOfRange')
  if (state.materials < 3) throw new Error('MaterialsRequired')
  return { ...state, materials: state.materials - 3, beacon: true }
}

/** Smooth deterministic terrain, flat within the landing area. Rendering only,
 * excluded from authoritative movement/collision in this local profile. */
export function terrainHeight(x: number, z: number): number {
  const edge = Math.min(1, Math.max(0, (Math.hypot(x, z) - 8) / 10))
  return edge * (1.2 + Math.sin(x * 0.21) * Math.cos(z * 0.18) * 2.1 + Math.sin((x + z) * 0.45) * 0.35)
}
