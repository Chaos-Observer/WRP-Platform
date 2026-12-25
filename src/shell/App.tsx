import { lazy, Suspense } from 'react'
import { Link, Route, Routes, useLocation } from 'react-router-dom'
import { suiteRoute } from '../protocol/suiteRoute'
import { Home } from './Home'
import { Account } from './Account'
import { Navigation } from './Navigation'
import { WorldDirectory } from './catalog/Directory'

const Download = lazy(() => import('./download/Download'))
const SuiteLayout = lazy(() => import('./suite/SuiteLayout'))
const AssetWorkspace = lazy(() => import('../assets/AssetWorkspace'))
const PlayableWorld = lazy(() => import('../worlds/PlayableWorld'))
const SocialWorkspace = lazy(() => import('../social/SocialWorkspace'))
const PelagosExplorer = lazy(() => import('../worlds/pelagos/PelagosExplorer'))
const OrbitalCity = lazy(() => import('../worlds/orbital/OrbitalCity'))
const ContentStudio = lazy(() => import('../content/ContentStudio'))
const PlatformConsole = lazy(() => import('../platform/PlatformConsole'))

function MissingPage() {
  return (
    <section className="page-intro">
      <h1>找不到这个页面</h1>
      <p>该链接可能已更新。可以从目录重新选择世界。</p>
      <Link className="text-link" to="/worlds">
        打开世界目录 →
      </Link>
    </section>
  )
}

export default function App() {
  // Subscribe to SPA navigation, but only the browser can supply the origin.
  useLocation()
  const route = suiteRoute(new URL(window.location.href))
  const loading = <div className="loading-world" role="status">正在载入页面…</div>
  const pages = (
      <Suspense fallback={loading}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/download" element={<Download />} />
          <Route path="/worlds" element={<WorldDirectory />} />
          <Route path="/world/pelagos" element={<PelagosExplorer />} />
          <Route path="/world/orbital-city" element={<OrbitalCity />} />
          <Route path="/world/alpine" element={<PlayableWorld key="alpine" alpine />} />
          <Route path="/world/helios" element={<PlayableWorld key="helios" />} />
          <Route path="/community" element={<SocialWorkspace />} />
          <Route path="/inbox" element={<SocialWorkspace />} />
          <Route path="/studio" element={<ContentStudio />} />
          <Route path="/assets" element={<AssetWorkspace />} />
          <Route path="/account" element={<Account />} />
          <Route path="/console" element={<PlatformConsole />} />
          <Route path="*" element={<MissingPage />} />
        </Routes>
      </Suspense>
  )
  if (route) return <Suspense fallback={loading}><SuiteLayout route={route}>{pages}</SuiteLayout></Suspense>
  return <Navigation>{pages}</Navigation>
}
