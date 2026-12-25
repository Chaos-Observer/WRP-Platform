import { useEffect, useRef, useState, type ReactNode } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'

import { origin, pageFor, pageTitle } from './routes'

const nav = [
  { to: '/', icon: '◈', label: '发现' },
  { to: '/worlds', icon: '◎', label: '世界' },
  { to: '/community', icon: '◉', label: '社区' },
  { to: '/inbox', icon: '▤', label: '消息' },
  { to: '/assets', icon: '◇', label: '资产' },
  { to: '/studio', icon: '✳', label: '创作' },
  { to: '/download', icon: '↓', label: '下载客户端' },
  { to: '/console', icon: '⌘', label: '运行工作台' },
]

function Sidebar() {
  const navigate = useNavigate()
  return (
    <aside className="sidebar">
      <NavLink className="brand" to="/" aria-label="WRP 首页">
        <span className="brand-mark">W</span>
        <span>
          WRP<span className="brand-dot">.</span>
        </span>
      </NavLink>
      <div className="network-chip">
        <i className="preview-dot" /> 门户目录 <span>静态预览</span>
      </div>
      <nav aria-label="主导航">
        {nav.map((item) => (
          <NavLink
            key={item.to}
            end={item.to === '/'}
            to={item.to}
            className={({ isActive }) => (isActive ? 'nav-item active' : 'nav-item')}
          >
            <span className="nav-icon">{item.icon}</span>
            {item.label}
          </NavLink>
        ))}
      </nav>
      <div className="sidebar-bottom">
        <button className="account-button" type="button" onClick={() => navigate('/account')}>
          <span className="avatar avatar-self">你</span>
          <span>
            <strong>个人空间</strong>
            <small>连接自己的节点</small>
          </span>
          <span className="chevron">↗</span>
        </button>
        <p>门户可替换 · 节点由你选择</p>
      </div>
    </aside>
  )
}

function Header({ title }: { title: string }) {
  return (
    <header className="topbar">
      <div className="breadcrumb">
        <NavLink to="/" aria-label="返回发现页">WRP</NavLink> <span>/</span> {title}
      </div>
      <div className="top-actions">
        <NavLink className="icon-button" aria-label="浏览世界目录" to="/worlds">
          ⌕
        </NavLink>
        <NavLink className="icon-button" aria-label="打开消息中心" to="/inbox">
          ✉
        </NavLink>
        <NavLink className="connect-button" to="/account">
          连接节点 <span>↗</span>
        </NavLink>
      </div>
    </header>
  )
}

export function Navigation({ children }: { children: ReactNode }) {
  const [mobileOpen, setMobileOpen] = useState(false)
  const { pathname } = useLocation()
  const page = pageFor(pathname)
  const content = useRef<HTMLDivElement>(null)
  const previous = useRef(pathname)
  useEffect(() => {
    document.title = pageTitle(page)
    document.querySelector('link[rel="canonical"]')?.setAttribute('href', origin + page.path)
    document.querySelector('meta[name="description"]')?.setAttribute('content', page.description)
    document.querySelector('meta[name="robots"]')?.setAttribute('content', (page.index ? 'index' : 'noindex') + ',follow')
    if (previous.current !== pathname) {
      previous.current = pathname
      setMobileOpen(false)
      content.current?.focus({ preventScroll: true })
      document.documentElement.scrollTop = 0
    }
  }, [page, pathname])
  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">跳到主要内容</a>
      <Sidebar />
      <main className="main-area">
        <Header title={page.name} />
        <nav className="mobile-nav" aria-label="移动导航">
          <button type="button" onClick={() => setMobileOpen((open) => !open)} aria-expanded={mobileOpen}>
            {mobileOpen ? '× 收起' : '☰ 菜单'}
          </button>
          {mobileOpen &&
            nav.map((item) => (
              <NavLink key={item.to} to={item.to} onClick={() => setMobileOpen(false)}>
                {item.label}
              </NavLink>
            ))}
        </nav>
        <div ref={content} tabIndex={-1} id="main-content" className="content-wrap">{children}</div>
        <footer className="footer">
          <span>WRP · 开放、互通、由你选择运行者</span>
          <span>
            Apache-2.0 · <a href="https://github.com/Chaos-Observer/WRP/tree/wrp-v1-alpha">核心协议仓库 ↗</a>
          </span>
        </footer>
      </main>
    </div>
  )
}
