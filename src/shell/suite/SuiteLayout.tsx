import { useEffect, useRef, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { suitePath, type TrialService } from '../../protocol/suiteRoute'
import { WorldArt } from '../catalog/WorldArt'
import { services } from './services'
import './suite.css'

function ServiceMark({ social }: { social: boolean }) {
  return <svg viewBox="0 0 52 52" aria-hidden="true" className="suite-mark">
    <g stroke="currentColor" strokeWidth="1.6" fill="none" strokeLinejoin="round">
      {social ? <>
        <path d="m9 12h28a4 4 0 0 1 4 4v14a4 4 0 0 1-4 4H23l-9 7v-7H9a4 4 0 0 1-4-4V16a4 4 0 0 1 4-4Z" />
        <path d="M15 20h16M15 26h10M13 7h26a7 7 0 0 1 7 7v12" />
      </> : <>
        <path d="M26 5 45 16v20L26 47 7 36V16Z M26 47V26L7 16M26 26l19-10M16 11l19 10v8" />
        <path fill="currentColor" opacity=".16" d="M26 26 45 16v20L26 47Z" />
      </>}
    </g>
  </svg>
}

function Directory() {
  return <>
    <section className="suite-hero">
      <div>
        <span className="eyebrow">WRP · 本机协作体验</span>
        <h1>和队友一起探索</h1>
        <p>在两个标签页中打开同一项任务，各选一位探索者。切换任务后，节点会继续保留这轮进度。</p>
        <a className="primary-button" href={suitePath('home')} target="_blank" rel="noopener noreferrer">打开队友标签页 ↗</a>
      </div>
      <aside aria-label="本轮范围">
        <div><strong>5</strong> 组服务</div>
        <div><strong>15</strong> 个本机副本</div>
        <div><strong>2</strong> 位探索者</div>
      </aside>
    </section>
    <h2 className="suite-section-title">共同世界</h2>
    <div className="suite-worlds">
      {(['helios', 'alpine', 'pelagos'] as const).map((key, index) => (
        <Link className="suite-place" key={key} to={suitePath(key)} aria-label={'进入' + services[key].name}>
          <WorldArt id={key} />
          <div>
            <span className="eyebrow">0{index + 1} / {key.toUpperCase()}</span>
            <h3>{services[key].name}<span aria-hidden="true">↗</span></h3>
            <p>{services[key].guide}</p>
          </div>
        </Link>
      ))}
    </div>
    <h2 className="suite-section-title">物品与联系</h2>
    <div className="suite-services">
      {(['assets', 'social'] as const).map(key => (
        <Link className="suite-place" key={key} to={suitePath(key)} aria-label={'进入' + services[key].name}>
          <ServiceMark social={key === 'social'} />
          <div>
            <h3>{services[key].name}<span aria-hidden="true">↗</span></h3>
            <p>{services[key].guide}</p>
          </div>
        </Link>
      ))}
    </div>
  </>
}

export default function SuiteLayout({ route, children }: {
  route: TrialService | 'home'
  children: ReactNode
}) {
  const main = useRef<HTMLElement>(null)
  useEffect(() => {
    document.title = (route === 'home' ? '本机协作体验' : services[route].name) + ' · WRP'
    main.current?.focus({ preventScroll: true })
    document.documentElement.scrollTop = 0
  }, [route])
  return <div className="suite-shell">
    <a className="skip-link" href="#main-content" onClick={event => {
      event.preventDefault()
      main.current?.focus()
    }}>跳到主要内容</a>
    <header>
      <Link className="brand" to={suitePath('home')} aria-label="协作体验首页">
        <span className="brand-mark">W</span>WRP
      </Link>
      <nav aria-label="协作体验导航">
        <Link to={suitePath('home')} aria-current={route === 'home' ? 'page' : undefined}>总览</Link>
        {(Object.keys(services) as TrialService[]).map(id => (
          <Link key={id} to={suitePath(id)} aria-current={route === id ? 'page' : undefined}>{services[id].label}</Link>
        ))}
      </nav>
      <span className="suite-local">本机 · 合成身份</span>
    </header>
    <main tabIndex={-1} ref={main} id="main-content">
      {route === 'home' ? <Directory /> : children}
    </main>
    <footer>
      <span>仅限本机 · 每个服务由三个独立进程共同确认</span>
      <span>在启动窗口按回车结束，最迟 30 分钟后清除本轮临时数据。</span>
    </footer>
  </div>
}
