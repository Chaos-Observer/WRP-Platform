import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CompanionClient } from '../../protocol/companion'
import type { WorldCommand } from '../../protocol/world'
import { ConnectedWorld } from './ConnectedWorld'
vi.mock('../shared/groundScene', () => ({ createGroundScene: () => () => {} }))
const actor = Array(32).fill(1)
const session = {
  profile: 'wrp-browser-companion/1',
  host_profile: 'helios-raft-host/1',
  actor,
  world: Array(32).fill(5),
  expires_in_seconds: 1800,
}
const state = {
  profile: 'helios-local/1',
  revision: '1',
  tick: '1',
  players: [{ actor, position: { x: 0, z: 0 }, materials: 0 }],
  harvested: [],
  beacon: false,
}
const response = (value: unknown) => new Response(JSON.stringify(value))
describe('world recovery controls', () => {
  it('queues an explicit original-key lookup while a background snapshot is outstanding', async () => {
    let release!: (value: Response) => void
    const delayed = new Promise<Response>((done) => {
      release = done
    })
    let read = 0,
      lookups = 0
    const client = new CompanionClient('http://127.0.0.1:9180', 'a'.repeat(64), async (input, init) => {
      if (String(input).endsWith('/session')) return response(session)
      const request = JSON.parse(String(init?.body)).request
      if (request === 'Snapshot') return read++ === 0 ? delayed : response({ Snapshot: state })
      if ('Lookup' in request) {
        lookups++
        return response({ Found: { revision: '1', tick: '1', replayed: true } })
      }
      throw new Error('lost acknowledgement')
    })
    await client.connect()
    await expect(client.submit('Join', '0')).rejects.toThrow('lost acknowledgement')
    render(<ConnectedWorld client={client} disconnect={() => {}} />)
    await waitFor(() => expect(read).toBe(1))
    fireEvent.click(screen.getByRole('button', { name: '查询原操作' }))
    expect(screen.getByRole('button', { name: '查询原操作' })).toBeDisabled()
    expect(lookups).toBe(0)
    await act(async () => {
      release(response({ Snapshot: state }))
    })
    await waitFor(() => expect(lookups).toBe(1))
    await waitFor(() => expect(screen.queryByText('保留了原始待确认操作')).not.toBeInTheDocument())
    expect(client.pending).toBeNull()
    expect(screen.getByText(/可信副本组与多数派确认/)).toBeInTheDocument()
  })
})

describe('Helios visibility and input scheduling', () => {
  const advance = async (ms: number) => {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(ms)
    })
  }
  const visible = (value: boolean) => {
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(!value)
    fireEvent(document, new Event('visibilitychange'))
  }
  const connect = async (handle: (request: unknown) => Response | Promise<Response>) => {
    const client = new CompanionClient('http://127.0.0.1:9180', 'b'.repeat(64), async (input, init) => {
      if (String(input).endsWith('/session')) return response(session)
      return handle(JSON.parse(String(init?.body)).request)
    })
    await client.connect()
    return client
  }
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  it('pauses reads while hidden, backs off failures, resumes immediately and releases held keys', async () => {
    let reads = 0,
      writes = 0
    const client = await connect((request) => {
      if (request === 'Snapshot') {
        if (++reads < 3) throw new Error('offline')
        return response({ Snapshot: { ...state, tick: String(reads) } })
      }
      writes++
      throw new Error('unexpected movement')
    })
    const { unmount } = render(<ConnectedWorld client={client} disconnect={() => {}} />)
    await advance(0)
    expect(reads).toBe(1)
    await advance(499)
    expect(reads).toBe(1)
    await advance(1000)
    expect(reads).toBe(2)
    await advance(1)
    expect(reads).toBe(3)
    const stage = screen.getByRole('group', { name: /节点海岸探索/ })
    fireEvent.keyDown(stage, { key: 'd' })
    visible(false)
    await advance(30000)
    expect(reads).toBe(3)
    visible(true)
    await advance(0)
    expect(reads).toBe(4)
    expect(writes).toBe(0)
    unmount()
    await advance(30000)
    expect(reads).toBe(4)
  })

  it('keeps a recovered decision final when the subsequent projection cannot be read', async () => {
    let reads = 0,
      lookups = 0,
      submits = 0
    const client = await connect((request) => {
      if (request === 'Snapshot') {
        reads++
        throw new Error('no projection')
      }
      if (typeof request === 'object' && request && 'Lookup' in request) {
        lookups++
        return response({ Found: { revision: '1', tick: '1', replayed: true } })
      }
      submits++
      throw new Error('lost acknowledgement')
    })
    await expect(client.submit('Join', '0')).rejects.toThrow()
    render(<ConnectedWorld client={client} disconnect={() => {}} />)
    await advance(0)
    await advance(500)
    expect(reads).toBe(2)
    fireEvent.click(screen.getByRole('button', { name: '查询原操作' }))
    await advance(0)
    expect(lookups).toBe(1)
    expect(client.pending).toBeNull()
    expect(screen.queryByText('保留了原始待确认操作')).toBeNull()
    expect(screen.getByText(/原操作结果已解析.*世界投影暂不可用/)).toBeVisible()
    expect(screen.getByRole('button', { name: '加入此共同世界' })).toBeDisabled()
    await advance(30000)
    expect(submits).toBe(1)
    expect(lookups).toBe(1)
  })

  it('keeps a held direction change during an outstanding movement without overlapping writes', async () => {
    let release!: (value: Response) => void
    const first = new Promise<Response>((done) => { release = done })
    const moves: unknown[] = []
    let snapshots = 0
    const client = await connect((request) => {
      if (request === 'Snapshot') {
        snapshots++
        const revision = String(1 + moves.length)
        return response({ Snapshot: { ...state, tick: String(snapshots), revision } })
      }
      if (!request || typeof request !== 'object' || !('Submit' in request)) throw Error('unexpected command')
      const { intent } = request.Submit as { intent: { command: WorldCommand; expected_revision: number } }
      moves.push([intent.expected_revision, intent.command])
      return moves.length === 1 ? first : response({ Applied: { revision: '3', tick: '2', replayed: false } })
    })
    const { unmount } = render(<ConnectedWorld client={client} disconnect={() => {}} />)
    await advance(0)
    const stage = screen.getByRole('group', { name: /节点海岸探索/ })
    fireEvent.keyDown(stage, { key: 'd' })
    await advance(0)
    fireEvent.keyUp(stage, { key: 'd' })
    fireEvent.keyDown(stage, { key: 'w' })
    await advance(1000)
    expect(moves).toEqual([[1, { Move: { x: 1, z: 0 } }]])
    await act(async () => { release(response({ Applied: { revision: '2', tick: '1', replayed: false } })) })
    await advance(0)
    fireEvent.keyUp(stage, { key: 'w' })
    await advance(1000)
    expect(moves).toEqual([[1, { Move: { x: 1, z: 0 } }], [2, { Move: { x: 0, z: -1 } }]])
    expect(client.pending).toBeNull()
    unmount()
  })

  it.each(['release', 'blur', 'unknown'] as const)('cancels in-flight turns on %s', async (event) => {
    let finish!: (value: Response) => void
    const first = new Promise<Response>((done) => { finish = done })
    let writes = 0
    let reads = 0
    const client = await connect((request) => {
      if (request === 'Snapshot') {
        return response({ Snapshot: { ...state, tick: String(++reads), revision: writes ? '2' : '1' } })
      }
      if (typeof request === 'object' && request && 'Lookup' in request) {
        return response({ Found: { revision: '2', tick: '1', replayed: true } })
      }
      writes++
      return first
    })
    const { unmount } = render(<ConnectedWorld client={client} disconnect={() => {}} />)
    await advance(0)
    const stage = screen.getByRole('group', { name: /节点海岸探索/ })
    fireEvent.keyDown(stage, { key: 'd' })
    await advance(0)
    fireEvent.keyUp(stage, { key: 'd' })
    fireEvent.keyDown(stage, { key: 'w' })
    if (event === 'release') fireEvent.keyUp(stage, { key: 'w' })
    if (event === 'blur') fireEvent.blur(stage)
    await act(async () => {
      finish(response(event === 'unknown' ? 'Unavailable' : { Applied: { revision: '2', tick: '1', replayed: false } }))
    })
    if (event === 'unknown') {
      expect(client.pending).not.toBeNull()
      fireEvent.click(screen.getByRole('button', { name: '查询原操作' }))
    }
    await advance(1500)
    expect(client.pending).toBeNull()
    expect(writes).toBe(1)
    unmount()
  })

  it('rejects stale keyboard input and leaves failed operations available for explicit recovery', async () => {
    let reads = 0,
      submits = 0
    const client = await connect((request) => {
      if (request === 'Snapshot') {
        if (++reads === 2) throw new Error('read timed out')
        return response({ Snapshot: { ...state, tick: String(reads) } })
      }
      submits++
      throw new Error('unknown outcome')
    })
    render(<ConnectedWorld client={client} disconnect={() => {}} />)
    await advance(500)
    const stage = screen.getByRole('group', { name: /节点海岸探索/ })
    fireEvent.keyDown(stage, { key: 'd' })
    await advance(500)
    expect(submits).toBe(0)
    expect(reads).toBe(3)
    fireEvent.keyDown(stage, { key: 'd' })
    await advance(0)
    expect(submits).toBe(1)
    expect(screen.getByText('保留了原始待确认操作')).toBeVisible()
    const bytes = client.pending!.bytes
    await advance(5000)
    expect(client.pending!.bytes).toBe(bytes)
    expect(submits).toBe(1)
  })
})
