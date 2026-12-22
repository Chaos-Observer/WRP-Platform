import { z } from 'zod'
import { CompanionClient } from './companion'

const session = z.object({
  profile: z.literal('wrp-local-trial/1'),
  player: z.union([z.literal(1), z.literal(2)]),
  address: z.string().regex(/^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}$/),
  capability: z.string().regex(/^[0-9a-f]{64}$/),
}).strict()

// No remote website can request a locally generated trial session.
export function isLocalTrial(url: URL) {
  return url.protocol === 'http:' && url.hostname === '127.0.0.1' && Boolean(url.port)
    && !url.username && !url.password && !url.hash
    && url.pathname.replace(/\/$/, '') === '/world/helios' && url.search === '?trial=1'
}

export async function chooseTrialPlayer(player: 1 | 2, fetcher: typeof fetch = fetch) {
  if (!isLocalTrial(new URL(window.location.href))) throw new Error('请从本机体验包打开前哨。')
  const response = await fetcher('/__wrp_trial/session', {
    method: 'POST', mode: 'same-origin', credentials: 'omit', cache: 'no-store',
    headers: { 'X-WRP-Trial': '1' }, redirect: 'error', referrerPolicy: 'no-referrer',
    body: String(player), signal: AbortSignal.timeout(5000),
  })
  if (!response.ok || !response.headers.get('content-type')?.startsWith('application/json')) {
    throw new Error('本次体验已结束。请重新启动本机体验包。')
  }
  const data = session.safeParse(await response.json())
  if (!data.success || data.data.player !== player) throw new Error('无法确认试用身份。')
  return new CompanionClient(data.data.address, data.data.capability)
}
