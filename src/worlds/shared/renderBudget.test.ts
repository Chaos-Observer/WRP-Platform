import { expect, test } from 'vitest'
import { initialSimulation } from './movement'
import { resolution, stillView } from './renderBudget'

test('canvas budget is bounded without upscaling a low-density screen', () => {
  for (const compact of [true, false]) {
    for (const [w, h] of [[1, 1], [350, 450], [1920, 900], [4096, 2160]]) {
      const ratio = resolution(w, h, 3, compact)
      expect(ratio).toBeGreaterThan(0)
      expect(Math.floor(w * ratio) * Math.floor(h * ratio)).toBeLessThanOrEqual(compact ? 230400 : 2073600)
      expect(resolution(w, h, 0.75, compact)).toBeLessThanOrEqual(0.75)
    }
  }
})

test('stationary projections ignore time but repaint every visible change', () => {
  const state = initialSimulation()
  const input = { state, joined: false, nearby: [{ id: 'a', position: { x: 0, z: 0 } }] }
  const before = stillView(input, 0)
  expect(stillView({ ...input, state: { ...state, tick: 230 } }, 0)).toBe(before)
  expect(stillView(input, 1)).not.toBe(before)
  expect(stillView({ ...input, joined: true }, 0)).not.toBe(before)
  expect(stillView({ ...input, nearby: [] }, 0)).not.toBe(before)
  for (const delta of [{ position: { x: 0, z: 250 } }, { harvested: [0] }, { beacon: true }]) {
    expect(stillView({ ...input, state: { ...state, ...delta } }, 0)).not.toBe(before)
  }
  input.nearby[0].position.x = 250
  expect(stillView(input, 0)).not.toBe(before)
})
