import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { GroundMap } from './GroundViewport'
import { initialSimulation } from './movement'

it('projects only joined actors and never invents a local character in a remote world', () => {
  const state = initialSimulation()
  const nearby = [{ id: 'peer', position: { x: 1200, z: 300 } }]
  const { rerender } = render(<GroundMap alpine state={state} nearby={nearby} joined={false} />)
  expect(screen.queryByTestId('map-self')).toBeNull()
  expect(screen.getByText(/等待加入/)).toBeInTheDocument()
  expect(screen.getByRole('img')).toHaveAccessibleName('北岭观测地图')
  rerender(<GroundMap alpine state={{ ...state, harvested: [0] }} nearby={nearby} joined />)
  expect(screen.getByTestId('map-self')).toBeInTheDocument()
  expect(screen.getByText(/仪器 1 \/ 3/)).toBeInTheDocument()
  expect(state.harvested).toEqual([])
})
