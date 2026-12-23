import { afterEach, describe, expect, it, vi } from 'vitest'
import { suitePath, suiteRoute, suiteRoutes, type TrialService } from './suiteRoute'
import { checkActor, chooseServicePlayer, chooseTrialPlayer } from './trial'

const origin = 'http://127.0.0.1:48765'
const valid = {
  profile: 'wrp-local-suite/2', service: 'alpine', player: 1,
  address: 'http://127.0.0.1:43021', capability: '4'.repeat(64),
}
const headers = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }
function visit(path: string) {
  vi.stubGlobal('window', { location: { href: origin + path } })
}
afterEach(() => vi.unstubAllGlobals())

describe('suite launch', () => {
  it('exposes only five explicitly requested, loopback-only domain pages', () => {
    expect(suiteRoute(new URL(origin + suitePath('home')))).toBe('home')
    for (const id of Object.keys(suiteRoutes) as TrialService[]) {
      expect(suiteRoute(new URL(origin + suitePath(id)))).toBe(id)
    }
    for (const url of [
      'https://openwrp.space/?suite=1', 'http://localhost:8765/?suite=1',
      'http://127.0.0.1/?suite=1', 'http://127.0.0.1:0/?suite=1',
      'https://openwrp.space//127.0.0.1:9876/?suite=1', 'http://demo@127.0.0.1:8765/?suite=1',
      origin + '/community?suite=1', origin + '/assets?suite=1#link',
      origin + '/?suite=1&payload=abc', origin + '/world/alpine?suite=1&suite=1',
      origin + '/world/alpine?trial=1', origin + '/studio?suite=1',
    ]) expect(suiteRoute(new URL(url))).toBeNull()
  })

  it('requests one selected service only, with no redirects, referrer or credentials', async () => {
    visit(suitePath('alpine'))
    const fetcher = vi.fn(async () => new Response(JSON.stringify(valid), { headers }))
    await expect(chooseServicePlayer('social', 1, fetcher)).rejects.toThrow()
    expect(fetcher).not.toHaveBeenCalled()
    const session = await chooseServicePlayer('alpine', 1, fetcher)
    expect(session.service).toBe('alpine')
    expect(fetcher).toHaveBeenCalledWith('/__wrp_trial/suite', expect.objectContaining({
      method: 'POST', mode: 'same-origin', credentials: 'omit', redirect: 'error',
      cache: 'no-store', referrerPolicy: 'no-referrer', headers: { 'X-WRP-Trial': '1' }, body: 'alpine:1',
    }))
  })

  it('does not consume another service or player, malformed metadata or oversized replies', async () => {
    visit(suitePath('alpine'))
    const raw = JSON.stringify(valid)
    for (const body of [
      ...[{ service: 'assets' }, { player: 2 }, { actor: [] }, { address: 'http://127.0.0.1:65536' },
        { address: 'http://localhost:4150' }, { address: 'http://127.0.0.1:4150/' }, { capability: '' },
        { profile: 'wrp-local-suite/1' }, { profile: 'wrp-local-trial/1' }].map(item => JSON.stringify({ ...valid, ...item })),
      raw.replace('"player":1', '"player":2,"player":1'), raw.replace('"player":1', '"player":1.0'),
      raw + ' '.repeat(1024),
    ]) {
      await expect(chooseServicePlayer('alpine', 1, async () => new Response(body, { headers }))).rejects.toThrow()
    }
    await expect(chooseServicePlayer('alpine', 1, async () => Response.json(valid))).rejects.toThrow()
  })

  it('does not attach a delayed reply from another local launcher on the same page', async () => {
    const move = () => vi.stubGlobal('window', { location: { href: window.location.href.replace('48765', '38978') } })
    visit('/world/helios?trial=1')
    await expect(chooseTrialPlayer(1, async () => {
      move()
      return new Response(JSON.stringify({ player: 1, address: valid.address, capability: valid.capability,
        profile: 'wrp-local-trial/1' }), { headers })
    })).rejects.toThrow()
    visit(suitePath('alpine'))
    await expect(chooseServicePlayer('alpine', 1, async () => {
      move()
      return new Response(JSON.stringify(valid), { headers })
    })).rejects.toThrow()
  })

  it('rejects a late reply after navigating away and checks the actual node principal', async () => {
    visit(suitePath('alpine'))
    await expect(chooseServicePlayer('alpine', 1, async () => {
      visit(suitePath('assets'))
      return new Response(JSON.stringify(valid), { headers })
    })).rejects.toThrow()
    expect(() => checkActor(Array(32).fill(1), 1)).not.toThrow()
    for (const actor of [undefined, [], [1], Array(32).fill(2), [...Array(31).fill(1), 2]]) {
      expect(() => checkActor(actor, 1)).toThrow()
    }
  })
})
