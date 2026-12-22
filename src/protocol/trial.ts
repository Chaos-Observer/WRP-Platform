import { z } from 'zod'
import { CompanionClient } from './companion'
import { readBoundedJson } from './loopback'
import { inSuite, loopbackLauncher, type TrialService } from './suiteRoute'

const fields = {
  player: z.union([z.literal(1), z.literal(2)]),
  address: z.string().regex(/^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}$/)
    .refine(value => Number(value.split(':').at(-1)) <= 65535 && !value.endsWith(':80')),
  capability: z.string().regex(/^[0-9a-f]{64}$/),
}
const session = z.strictObject({ ...fields, profile: z.literal('wrp-local-trial/1') })
const suiteSession = z.strictObject({
  ...fields, profile: z.literal('wrp-local-suite/1'),
  service: z.enum(['helios', 'alpine', 'pelagos', 'assets', 'social']),
})
export type Pilot = 1 | 2
export type TrialSession = z.infer<typeof suiteSession>

export function isLocalTrial(url: URL) {
  return loopbackLauncher(url) && url.pathname.replace(/\/$/, '') === '/world/helios' && url.search === '?trial=1'
}

async function request(path: 'session' | 'suite', body: string, fetcher: typeof fetch) {
  const response = await fetcher('/__wrp_trial/' + path, {
    method: 'POST', mode: 'same-origin', credentials: 'omit', cache: 'no-store',
    headers: { 'X-WRP-Trial': '1' }, redirect: 'error', referrerPolicy: 'no-referrer',
    body, signal: AbortSignal.timeout(5000),
  })
  if (!response.ok || response.headers.get('content-type')?.split(';')[0].trim() !== 'application/json'
    || response.headers.get('cache-control') !== 'no-store') {
    throw new Error('本次体验已结束。请重新启动本机体验包。')
  }
  return readBoundedJson(response, 1024, true)
}

export async function chooseTrialPlayer(player: Pilot, fetcher: typeof fetch = fetch) {
  const launch = window.location.href
  if (!isLocalTrial(new URL(launch))) throw new Error('请从本机体验包打开前哨。')
  const data = session.safeParse(await request('session', String(player), fetcher))
  if (!data.success || data.data.player !== player || window.location.href !== launch) throw new Error('无法确认试用身份。')
  return new CompanionClient(data.data.address, data.data.capability)
}

export async function chooseServicePlayer(service: TrialService, player: Pilot, fetcher: typeof fetch = fetch) {
  const launch = window.location.href
  if (!inSuite(service)) throw new Error('请从本机协作体验选择服务。')
  const data = suiteSession.safeParse(await request('suite', service + ':' + player, fetcher))
  if (!data.success || data.data.service !== service || data.data.player !== player || window.location.href !== launch) {
    throw new Error('服务或角色不匹配。')
  }
  return data.data
}

export function checkActor(actor: readonly number[] | undefined, player: Pilot) {
  if (actor?.length !== 32 || actor.some(byte => byte !== player)) throw new Error('节点登记与试用身份不符。')
}
export const pilotHex = (player: Pilot) => ('0' + player).repeat(32)
export const pilotName = (player: Pilot) => player === 1 ? '探索者一' : '探索者二'
