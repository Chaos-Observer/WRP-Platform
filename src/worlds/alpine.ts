import { initialSimulation, transition, within, type Simulation } from './simulation'

export const stations = [
  { x: -4000, z: 0, label: '风速', reading: '6.4 m/s' },
  { x: -4000, z: -4500, label: '气压', reading: '746 hPa' },
  { x: 3500, z: -4500, label: '积雪', reading: '38 cm' },
]
export function calibrate(state: Simulation): Simulation {
  if (state.beacon) throw new Error('本轮观测已完成')
  const index = state.harvested.length
  const target = stations[index] ?? initialSimulation().position
  if (!within(state.position, target)) throw new Error(index < stations.length ? '请先到达下一台指定仪器' : '请返回基站')
  if (index === stations.length) return { ...state, beacon: true }
  return { ...state, harvested: [...state.harvested, index] }
}
export function walk(state: Simulation, x: number, z: number) {
  const next = transition(state, { type: 'tick', x, z })
  // Keep players inside the survey clearing, away from the forest and ridge.
  const { x: east, z: south } = next.position
  const blocked = Math.abs(east) > 8000 || Math.abs(south) > 8000 ||
    (east >= 4100 && south < -4300)
  return blocked ? { ...next, position: state.position } : next
}
