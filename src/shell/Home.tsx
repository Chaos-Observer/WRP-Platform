import { NavLink } from 'react-router-dom'
import { PlayableGrid } from './catalog/Directory'

export function Home() {
  return (
    <>
      <section className="hero">
        <div className="hero-copy">
          <span className="eyebrow">
            <span className="spark">✳</span> 一张开放的世界网络
          </span>
          <h1>
            世界不止一个。
            <br />
            <em>可能性没有边界。</em>
          </h1>
          <p>在海岸采集材料，去雪场记录气象，或修复一片环礁。选择自己的节点，和同伴一起建设。</p>
          <div className="hero-actions">
            <NavLink className="primary-button" to="/worlds">
              探索世界 <span>↗</span>
            </NavLink>
            <NavLink className="quiet-button" to="/studio">
              开始创作 <span>→</span>
            </NavLink>
          </div>
          <div className="hero-foot">
            <span>
              <i className="online-dot" />
              本地产品预览
            </span>
            <span>开源协议 · 独立节点 · 共同创造</span>
          </div>
        </div>
        <div className="hero-scene" aria-label="星球与空间站插画">
          <div className="starfield" />
          <div className="hero-ring ring-a" />
          <div className="hero-ring ring-b" />
          <div className="hero-planet">
            <span>WRP</span>
          </div>
          <div className="station">
            <div className="station-core" />
            <div className="station-wing" />
          </div>
          <div className="scene-label label-top">
            <span>01 / WORLD</span>
            <b>星球与轨道</b>
          </div>
          <div className="scene-label label-bottom">
            <span>DESIGN PREVIEW</span>
            <b>
              <i className="online-dot" /> 静态插画 · 目录预览
            </b>
          </div>
          <div className="scene-coordinate">
            42° 18′ 06″ N<br />
            018° 45′ 32″ E
          </div>
        </div>
      </section>
      <section className="section-heading">
        <div>
          <span className="eyebrow">CURATED UNIVERSE</span>
          <h2>从这里开始探索</h2>
          <p>三种可试玩的世界。先在本地探索，也可以连接自己的节点。</p>
        </div>
        <NavLink className="text-link" to="/worlds">
          浏览全部世界 <span>→</span>
        </NavLink>
      </section>
      <PlayableGrid />
      <section className="bottom-promo">
        <div className="promo-symbol">✳</div>
        <div>
          <span className="eyebrow">MADE TO BE BUILT TOGETHER</span>
          <h2>你的世界，不需要等待许可。</h2>
          <p>从种子生成一座岛屿，导出作品，交给独立客户端复核。</p>
        </div>
        <NavLink to="/studio" className="primary-button">
          打开创作空间 <span>↗</span>
        </NavLink>
      </section>
    </>
  )
}
