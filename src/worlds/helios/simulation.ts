import { advance, within, type Point, type Simulation } from '../shared/movement'

/** Local reference profile. Millimetres and 100 ms ticks match wrp-world.
 * The browser owns this preview state. It is never a node decision or ledger. */
export const PROFILE = 'helios-local/1'
export const RESOURCES: readonly Point[] = [{ x: 3000, z: 0 }, { x: 0, z: -4000 }, { x: -3500, z: 1000 }]
export const RESOURCE_ITEMS = [
  { id: 'sample-01', name: '潮汐合金碎片', location: '东侧潮池' },
  { id: 'sample-02', name: '玄武岩芯样', location: '北部玄武岩台' },
  { id: 'sample-03', name: '太阳晶尘', location: '西南坡地' },
] as const
export type Action = { type: 'tick'; x: number; z: number } | { type: 'gather'; resource: number } | { type: 'build' }
export function transition(state: Simulation, action: Action): Simulation {
  if (action.type === 'tick') return advance(state, action.x, action.z)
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
