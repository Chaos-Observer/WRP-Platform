import { lazy, Suspense } from 'react'
import { NavLink } from 'react-router-dom'

const TrialReportCard = lazy(() => import('./TrialReportCard'))

export function Account() {
  return (
    <>
      <section className="page-intro">
        <span className="eyebrow">YOUR IDENTITY · YOUR NODE</span>
        <h1>连接你的节点</h1>
        <p>
          统一账户、设备恢复与跨世界资产库是 WRP
          的设计目标。当前可用的是用户自有伴随客户端与指定世界的真实连接。
        </p>
        <NavLink className="text-link" to="/download">下载客户端并检查安装包 →</NavLink>
      </section>
      <div className="connection-grid">
        <section className="connect-card">
          <span className="eyebrow">PELAGOS · 账户与设备</span>
          <h2>用已登记的设备一起调查环礁</h2>
          <p>在独立客户端完成设备登记，启动 wrp-account-companion 后连接账户区域。你和伙伴可以分工采样、恢复栖息地并导出共同记录。</p>
          <NavLink className="primary-button" to="/world/pelagos?connect=account">进入账户共同调查 →</NavLink>
          <div className="connect-help">仅适用于固定成员试验组。设备授权由账户域核验，门户不接收设备私钥。</div>
        </section>
        <section className="connect-card">
          <span className="eyebrow">HELIOS · 共同世界</span>
          <h2>连接 Rust 共同世界</h2>
          <p>
            启动你自己的 wrp-browser-companion，在世界页面输入本机地址和短期会话口令。伴随客户端使用双向认证
            QUIC 连接你选择的宿主，私钥保留在本机进程。
          </p>
          <NavLink className="primary-button" to="/world/helios">
            打开共同世界连接 <span>→</span>
          </NavLink>
          <div className="connect-help">
            <span>⌑</span>会话口令仅保留在浏览器内存。账户恢复与设备管理必须通过独立 Rust
            客户端完成，门户不能改变账户控制面。
          </div>
          <div className="endpoint-foot">
            <span>QUIC / TLS 1.3 · 宿主地址由本机配置指定</span>
            <span>门户不代管你的私钥</span>
          </div>
        </section>
        <section className="connect-card">
          <span className="eyebrow">WRP LINK · 独立互联实验</span>
          <h2>用邀请码连接其他设备</h2>
          <p>
            使用单独发行的 WRP Link，邀请朋友加入临时前哨，或用三台设备计算环礁地形、保存副本并导入 3D 场景。客户端会尝试直连和中继，连接结果取决于网络环境。
          </p>
          <div className="link-actions">
            <a
              className="primary-button"
              href="https://github.com/Chaos-Observer/WRP/releases/tag/wrp-link-v0.1.0-alpha.2"
            >
              下载 WRP Link alpha.2 ↗
            </a>
            <NavLink className="text-link" to="/world/pelagos">
              在沧海环礁载入检查点 →
            </NavLink>
          </div>
          <div className="connect-help">
            Windows x64 · Linux x64 / ARM64 · 独立实验版，使用 n0 中继服务。请只用合成数据，邀请码仅在独立客户端中输入。
          </div>
        </section>
        <Suspense fallback={<p role="status">正在载入本机报告工具…</p>}>
          <TrialReportCard />
        </Suspense>
      </div>
      <div className="notice-panel">
        <span>◈</span>
        <p>
          <strong>账户能力边界</strong> 当前实现已提供 Rust 账户区域
          API、固定副本组探测、故障转移、设备撤销和离线调查导出。跨世界统一资产库、动态成员目录、多运营者互信与账户恢复界面尚未完成。
        </p>
      </div>
    </>
  )
}
