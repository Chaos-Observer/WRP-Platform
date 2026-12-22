import { lazy, Suspense, useState } from 'react'
import '../worlds/pelagos.css'
import { NavLink, Route, Routes } from 'react-router-dom'

const AssetWorkspace = lazy(() => import('../assets/AssetWorkspace'))
const PlayableWorld = lazy(() => import('../worlds/PlayableWorld'))
const SocialWorkspace = lazy(() => import('../social/SocialWorkspace'))
const PelagosExplorer = lazy(() => import('../worlds/PelagosExplorer'))
const ContentStudio = lazy(() => import('../content/ContentStudio'))

const nav = [
  { to: '/', icon: '◈', label: '发现' },
  { to: '/worlds', icon: '◎', label: '世界' },
  { to: '/community', icon: '◉', label: '社区' },
  { to: '/inbox', icon: '▤', label: '消息' },
  { to: '/assets', icon: '◇', label: '资产' },
  { to: '/studio', icon: '✳', label: '创作' },
]

function Sidebar() {
  return <aside className="sidebar">
    <a className="brand" href="/" aria-label="WRP 首页"><span className="brand-mark">W</span><span>WRP<span className="brand-dot">.</span></span></a>
    <div className="network-chip"><i className="preview-dot" /> 门户目录 <span>静态预览</span></div>
    <nav aria-label="主导航">{nav.map(item => <NavLink key={item.to} end={item.to === '/'} to={item.to} className={({ isActive }) => isActive ? 'nav-item active' : 'nav-item'}><span className="nav-icon">{item.icon}</span>{item.label}</NavLink>)}</nav>
    <div className="sidebar-bottom"><button className="account-button" type="button" onClick={() => window.location.assign('/account')}><span className="avatar avatar-self">你</span><span><strong>个人空间</strong><small>连接自己的节点</small></span><span className="chevron">↗</span></button><p>门户可替换 · 节点由你选择</p></div>
  </aside>
}

function Header({ title }: { title: string }) {
  return <header className="topbar"><div className="breadcrumb">WRP <span>/</span> {title}</div><div className="top-actions"><NavLink className="icon-button" aria-label="浏览世界目录" to="/worlds">⌕</NavLink><NavLink className="icon-button" aria-label="打开消息中心" to="/inbox">♧</NavLink><NavLink className="connect-button" to="/account">连接节点 <span>↗</span></NavLink></div></header>
}

function WorldCard({ name, descriptor, members, color, glyph, tag }: { name: string; descriptor: string; members: string; color: string; glyph: string; tag: string }) {
  const target = name === '沧海环礁' ? '/world/pelagos' : name === '赫利俄斯前哨' ? '/world/helios' : name === '北岭气象站' ? '/world/alpine' : '/worlds'
  return <article className={`world-card ${color}`}><NavLink to={target} aria-label={target !== '/worlds' ? `试玩${name}` : `了解${name}`}><div className="world-art"><div className="orbit orbit-one" /><div className="orbit orbit-two" /><div className="planet">{glyph}</div><span className="world-tag">{tag}</span><span className="save-button" aria-hidden="true">↗</span></div><div className="world-info"><div><h3>{name}</h3><p>{descriptor}</p></div><div className="world-meta"><span><i className="preview-dot" />{members}</span><span>目录示例</span></div></div></NavLink></article>
}

function Home() {
  return <><section className="hero"><div className="hero-copy"><span className="eyebrow"><span className="spark">✳</span> 一张开放的世界网络</span><h1>世界不止一个。<br /><em>可能性没有边界。</em></h1><p>在用户选择的节点上运行世界、社区、创作与智能体。带上同一个身份与资产，自由探索彼此连接的数字宇宙。</p><div className="hero-actions"><NavLink className="primary-button" to="/worlds">探索世界 <span>↗</span></NavLink><NavLink className="quiet-button" to="/studio">开始创作 <span>→</span></NavLink></div><div className="hero-foot"><span><i className="online-dot" />本地产品预览</span><span>开源协议 · 独立节点 · 共同创造</span></div></div><div className="hero-scene" aria-label="星球与空间站插画"><div className="starfield"/><div className="hero-ring ring-a"/><div className="hero-ring ring-b"/><div className="hero-planet"><span>WRP</span></div><div className="station"><div className="station-core"/><div className="station-wing"/></div><div className="scene-label label-top"><span>01 / WORLD</span><b>新世界正在生成</b></div><div className="scene-label label-bottom"><span>DESIGN PREVIEW</span><b><i className="online-dot"/> 网络未连接 · 界面示例</b></div><div className="scene-coordinate">42° 18′ 06″ N<br/>018° 45′ 32″ E</div></div></section>
    <section className="section-heading"><div><span className="eyebrow">CURATED UNIVERSE</span><h2>从这里开始探索</h2><p>每一个世界由运行者维护，加入前可查看规则和运行方式。</p></div><NavLink className="text-link" to="/worlds">浏览全部世界 <span>→</span></NavLink></section>
    <section className="world-grid"><WorldCard name="曙光轨道站" descriptor="边境贸易 · 协作生存" members="世界设计示例" color="card-aurora" glyph="◉" tag="探索 · 社交"/><WorldCard name="群星档案馆" descriptor="共同书写 · AI 叙事" members="世界设计示例" color="card-library" glyph="✦" tag="故事 · 共创"/><WorldCard name="潮汐花园" descriptor="生态模拟 · 慢生活" members="世界设计示例" color="card-garden" glyph="✺" tag="模拟 · 生活"/></section>
    <section className="bottom-promo"><div className="promo-symbol">✳</div><div><span className="eyebrow">MADE TO BE BUILT TOGETHER</span><h2>你的世界，不需要等待许可。</h2><p>创建节点、设计规则、邀请他人，也可以带着自己的 AI 一起加入。</p></div><NavLink to="/studio" className="primary-button">打开创作空间 <span>↗</span></NavLink></section>
  </>
}

function Worlds() {
  const [filter, setFilter] = useState('全部世界')
  const cards = [
    { name: '沧海环礁', descriptor: '种子地形 · 栖息地修复', members: '本地调查与重放', color: 'card-pelagos', glyph: '≈', tag: '3D · 实验', kind: '3d' },
    { name: '曙光轨道站', descriptor: '边境贸易 · 协作生存', members: '世界设计示例', color: 'card-aurora', glyph: '◉', tag: '探索 · 社交', kind: 'social' },
    { name: '群星档案馆', descriptor: '共同书写 · AI 叙事', members: '世界设计示例', color: 'card-library', glyph: '✦', tag: '故事 · 共创', kind: 'creative' },
    { name: '潮汐花园', descriptor: '生态模拟 · 慢生活', members: '世界设计示例', color: 'card-garden', glyph: '✺', tag: '模拟 · 生活', kind: 'creative' },
    { name: '北岭气象站', descriptor: '雪山观测 · 仪器校准', members: '支持协作观测', color: 'card-alpine', glyph: '❄', tag: '3D · 实验', kind: '3d' },
    { name: '赫利俄斯前哨', descriptor: '程序化海岸地貌 · 多人探险', members: '可交互设计原型', color: 'card-helios', glyph: '☼', tag: '3D · 实验', kind: '3d' },
  ]
  const visible = filter === '全部世界' ? cards : filter === '适合共创' ? cards.filter(card => card.kind === 'creative') : filter === '3D 场景' ? cards.filter(card => card.kind === '3d') : []
  return <><section className="page-intro"><span className="eyebrow">WORLD DIRECTORY</span><h1>发现世界</h1><p>世界由独立运行者托管。开始之前，先了解它的规则、节点和社区。</p></section><div className="filter-row">{['全部世界', '正在运行', '适合共创', '3D 场景'].map(option => <button key={option} className={filter === option ? 'filter-pill selected' : 'filter-pill'} aria-pressed={filter === option} onClick={() => setFilter(option)}>{option}</button>)}<span className="directory-note">门户目录是发现入口，世界状态来自其运行节点。</span></div><section className="world-grid world-grid-full">{visible.map(card => <WorldCard key={card.name} name={card.name} descriptor={card.descriptor} members={card.members} color={card.color} glyph={card.glyph} tag={card.tag}/>)}</section>{filter === '正在运行' && <div className="notice-panel"><span>ⓘ</span><p><strong>没有实时节点数据</strong> 当前目录没有接入运行节点，因此不能确认世界正在运行。</p></div>}<div className="notice-panel"><span>ⓘ</span><p><strong>目录预览模式</strong> 目录条目用于展示发现体验，当前没有实际节点、运行人数或实时状态。</p></div></>
}

function Account() {
  return <><section className="page-intro"><span className="eyebrow">YOUR IDENTITY · YOUR NODE</span><h1>连接你的节点</h1><p>统一账户、设备恢复与跨世界资产库是 WRP 的设计目标。当前可用的是用户自有伴随客户端与指定世界的真实连接。</p></section>
    <section className="connect-card">
      <h2>用 WRP Link 邀请朋友</h2>
      <p>两台设备可加入临时前哨。三台设备可共同计算环礁地形、保存副本，再把检查点带回 3D 场景。独立客户端自动尝试直连与公共中继，无需手填 IP 或端口。</p>
      <div className="link-actions">
        <a className="primary-button" href="https://github.com/Chaos-Observer/WRP/releases/tag/wrp-link-v0.1.0-alpha.2">下载 WRP Link alpha.2 ↗</a>
        <NavLink className="text-link" to="/world/pelagos">在沧海环礁载入检查点 →</NavLink>
      </div>
      <div className="connect-help">Windows x64 · Linux x64 / ARM64 · 未签名预发布。只用合成数据，邀请码仅在独立客户端中输入。中继由 n0 提供。</div>
    </section>
    <section className="connect-card"><h2>连接 Rust 共同世界</h2><p>启动你自己的 wrp-browser-companion，在世界页面输入本机地址和短期会话口令。伴随客户端使用双向认证 QUIC 连接你选择的宿主，私钥保留在本机进程。</p><NavLink className="primary-button" to="/world/helios">打开共同世界连接 <span>→</span></NavLink><div className="connect-help"><span>⌑</span>会话口令仅保留在浏览器内存。账户恢复与设备管理必须通过独立 Rust 客户端完成，门户不能改变账户控制面。</div><div className="endpoint-foot"><span>QUIC / TLS 1.3 · 宿主地址由本机配置指定</span><span>门户不代管你的私钥</span></div></section><div className="notice-panel"><span>◈</span><p><strong>账户能力边界</strong> 当前实现已提供 Rust 账户区域 API、固定副本组探测、故障转移、设备撤销和离线调查导出。跨世界统一资产库、动态成员目录、多运营者信任、公网发现与账户区域的完整门户界面仍在开发中，仍有生产能力尚未完成。</p></div></>
}

export default function App() {
  const [mobileOpen, setMobileOpen] = useState(false)
  return <div className="app-shell"><Sidebar/><main className="main-area"><Header title="开放世界网络"/><div className="mobile-nav"><button onClick={() => setMobileOpen(!mobileOpen)} aria-expanded={mobileOpen}>☰ 菜单</button>{mobileOpen && nav.map(item => <NavLink key={item.to} to={item.to} onClick={() => setMobileOpen(false)}>{item.label}</NavLink>)}</div><div className="content-wrap"><Suspense fallback={<div className="loading-world">正在载入世界场景…</div>}><Routes><Route path="/" element={<Home/>}/><Route path="/worlds" element={<Worlds/>}/><Route path="/world/pelagos" element={<PelagosExplorer/>}/><Route path="/world/alpine" element={<PlayableWorld alpine/>}/><Route path="/world/helios" element={<PlayableWorld/>}/><Route path="/community" element={<SocialWorkspace/>}/><Route path="/inbox" element={<SocialWorkspace/>}/><Route path="/studio" element={<ContentStudio/>}/><Route path="/assets" element={<AssetWorkspace/>}/><Route path="/account" element={<Account/>}/><Route path="*" element={<Home/>}/></Routes></Suspense></div><footer className="footer"><span>WRP · 开放、互通、由你选择运行者</span><span>Apache-2.0 · <a href="https://github.com/Chaos-Observer/WRP/tree/wrp-v1-alpha">核心协议仓库 ↗</a></span></footer></main></div>
}
