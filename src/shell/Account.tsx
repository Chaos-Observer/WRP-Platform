import { NavLink } from 'react-router-dom'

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
      </section>
      <section className="connect-card">
        <h2>用 WRP Link 邀请朋友</h2>
        <p>
          两台设备可加入临时前哨。三台设备可共同计算环礁地形、保存副本，再把检查点带回 3D
          场景。独立客户端自动尝试直连与公共中继，无需手填 IP 或端口。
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
          Windows x64 · Linux x64 / ARM64 · 未签名预发布。只用合成数据，邀请码仅在独立客户端中输入。中继由 n0
          提供。
        </div>
      </section>
      <section className="connect-card">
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
