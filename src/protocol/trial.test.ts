import { describe, expect, it, vi } from 'vitest'
import { chooseTrialPlayer, isLocalTrial } from './trial'

describe('local world trial', () => {
  it('allows only the explicit launcher page on IPv4 loopback', () => {
    expect(isLocalTrial(new URL('http://127.0.0.1:4181/world/helios?trial=1'))).toBe(true)
    for (const url of [
      'https://openwrp.space/world/helios?trial=1',
      'http://127.0.0.1:1234/world/helios?trial=1&address=other',
      'http://127.0.0.1:1234/world/helios#trial=1',
      'http://127.0.0.1:1234/world/alpine?trial=1',
      'http://localhost:1234/world/helios?trial=1',
      'http://127.0.0.1/world/helios?trial=1',
    ]) expect(isLocalTrial(new URL(url))).toBe(false)
  })

  it('does not make a background request from an ordinary portal', async () => {
    const fetcher = vi.fn()
    await expect(chooseTrialPlayer(1, fetcher)).rejects.toThrow('请从本机体验包')
    expect(fetcher).not.toHaveBeenCalled()
  })
})
