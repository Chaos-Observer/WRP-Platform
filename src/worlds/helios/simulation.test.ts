import { describe, expect, it } from 'vitest'
import vectors from '../../../../WRP/specs/examples/helios-movement-1.json'
import { initialSimulation, moved, terrainHeight, type Point } from '../shared/movement'
import { RESOURCES, transition } from './simulation'

describe('Helios local reference profile', () => {
  it('consumes the exact movement vectors used by Rust', () => {
    for (const vector of vectors) expect(moved(vector.position, vector.x, vector.z)).toEqual(vector.expected)
  })
  it('rejects remote gathers, duplicate harvests and incomplete construction', () => {
    const initial = initialSimulation()
    expect(() => transition(initial, { type: 'gather', resource: 0 })).toThrow('OutOfRange')
    expect(() => transition(initial, { type: 'build' })).toThrow('MaterialsRequired')
    const near = { ...initial, position: RESOURCES[0]! }
    const gathered = transition(near, { type: 'gather', resource: 0 })
    expect(() => transition(gathered, { type: 'gather', resource: 0 })).toThrow('ResourceGone')
    expect(initial.materials).toBe(0)
  })
  it('completes the exploration loop with movement and atomic material consumption', () => {
    let state = initialSimulation()
    const walk = (point: Point) => {
      for (let count = 0; count < 400 && Math.hypot(point.x - state.position.x, point.z - state.position.z) > 250; count++) {
        const axis = (delta: number) => Math.abs(delta) > 176 ? Math.sign(delta) : 0
        state = transition(state, { type: 'tick', x: axis(point.x - state.position.x), z: axis(point.z - state.position.z) })
      }
    }
    RESOURCES.forEach((point, resource) => { walk(point); state = transition(state, { type: 'gather', resource }) })
    expect(state.materials).toBe(3)
    walk({ x: 0, z: 0 })
    state = transition(state, { type: 'build' })
    expect(state.beacon).toBe(true)
    expect(state.materials).toBe(0)
    expect(() => transition(state, { type: 'build' })).toThrow('AlreadyBuilt')
  })
  it('bounds movement and keeps the landing area level', () => {
    expect(() => moved({ x: 0, z: 0 }, 10, 0)).toThrow('InvalidMove')
    expect(moved({ x: 24000, z: 0 }, 1, 0).x).toBe(24000)
    expect(terrainHeight(3, 4)).toBe(0)
    expect(Number.isFinite(terrainHeight(20, 20))).toBe(true)
  })
})
