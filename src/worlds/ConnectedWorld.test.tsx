import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { CompanionClient } from '../protocol/companion'
import { ConnectedWorld } from './ConnectedWorld'
vi.mock('./groundScene', () => ({ createGroundScene: () => () => {} }))
const actor = Array(32).fill(1)
const session = { profile: 'wrp-browser-companion/1', host_profile: 'helios-raft-host/1', actor, world: Array(32).fill(5), expires_in_seconds: 1800 }
const state = { profile: 'helios-local/1', revision: '1', tick: '1', players: [{ actor, position: { x: 0, z: 0 }, materials: 0 }], harvested: [], beacon: false }
const response = (value: unknown) => new Response(JSON.stringify(value))
describe('world recovery controls', () => {
  it('queues an explicit original-key lookup while a background snapshot is outstanding', async () => {
    let release!: (value: Response) => void
    const delayed = new Promise<Response>(done => { release = done })
    let read = 0, lookups = 0
    const client = new CompanionClient('http://127.0.0.1:9180', 'a'.repeat(64), async (input, init) => {
      if (String(input).endsWith('/session')) return response(session)
      const request = JSON.parse(String(init?.body)).request
      if (request === 'Snapshot') return read++ === 0 ? delayed : response({ Snapshot: state })
      if ('Lookup' in request) { lookups++; return response({ Found: { revision: '1', tick: '1', replayed: true } }) }
      throw new Error('lost acknowledgement')
    })
    await client.connect()
    await expect(client.submit('Join', '0')).rejects.toThrow('lost acknowledgement')
    render(<ConnectedWorld client={client} disconnect={() => {}} />)
    await waitFor(() => expect(read).toBe(1))
    fireEvent.click(screen.getByRole('button', { name: '查询原操作' }))
    expect(screen.getByRole('button', { name: '查询原操作' })).toBeDisabled()
    expect(lookups).toBe(0)
    await act(async () => { release(response({ Snapshot: state })) })
    await waitFor(() => expect(lookups).toBe(1))
    await waitFor(() => expect(screen.queryByText('保留了原始待确认操作')).not.toBeInTheDocument())
    expect(client.pending).toBeNull()
    expect(screen.getByText(/可信副本组与多数派确认/)).toBeInTheDocument()
  })
})
