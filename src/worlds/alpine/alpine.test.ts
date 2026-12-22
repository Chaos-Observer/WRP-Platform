import { expect, it } from 'vitest'
import { calibrate, stations, walk } from './alpine'
import { initialSimulation } from '../shared/movement'

it('holds the survey boundary and keeps the station building out of the route', () => {
  const state = initialSimulation()
  for (const position of [{ x: 8000, z: 0 }, { x: 4000, z: -5000 }]) {
    expect(walk({ ...state, position }, 1, 0).position).toEqual(position)
  }
})
it('rejects out-of-order calibration, premature upload and duplicate completion', () => {
  let state = initialSimulation()
  expect(() => calibrate({ ...state, position: stations[1] })).toThrow()
  for (const position of stations) {
    state = calibrate({ ...state, position })
    expect(() => calibrate(state)).toThrow()
  }
  const result = calibrate({ ...state, position: { x: 0, z: 0 } })
  expect(result.beacon).toBe(true)
  expect(result.materials).toBe(0)
  expect(() => calibrate(result)).toThrow()
})
