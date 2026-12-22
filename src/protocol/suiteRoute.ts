export const suiteRoutes = {
  helios: '/world/helios',
  alpine: '/world/alpine',
  pelagos: '/world/pelagos',
  assets: '/assets',
  social: '/inbox',
} as const
export type TrialService = keyof typeof suiteRoutes

export function loopbackLauncher(url: URL) {
  return url.protocol === 'http:' && url.hostname === '127.0.0.1' && Number(url.port) > 0
    && !url.username && !url.password && !url.hash
}

export function suiteRoute(url: URL): TrialService | 'home' | null {
  if (!loopbackLauncher(url) || url.search !== '?suite=1') return null
  if (url.pathname === '/') return 'home'
  return (Object.keys(suiteRoutes) as TrialService[]).find(key => suiteRoutes[key] === url.pathname) ?? null
}

export function inSuite(service: TrialService) {
  return suiteRoute(new URL(window.location.href)) === service
}

export const suitePath = (service: TrialService | 'home') =>
  (service === 'home' ? '/' : suiteRoutes[service]) + '?suite=1'
