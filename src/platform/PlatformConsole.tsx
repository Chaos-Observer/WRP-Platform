import { useMemo, useState } from 'react'
import { NavLink } from 'react-router-dom'
import './platform-console.css'

type ConnectionState = '未连接' | '意图已记录' | '已验证'

type ConnectionProfile = {
  id: string
  name: string
  transport: string
  endpoint: string
  state: ConnectionState
  detail: string
}

const initialConnections: ConnectionProfile[] = [
  {
    id: 'companion',
    name: '本机伴随客户端',
    transport: 'QUIC / TLS 1.3',
    endpoint: '由本机客户端提供',
    state: '未连接',
    detail: '当前预览不会连接本机伴随程序。真实会话需要伴随程序返回经验证的握手。',
  },
  {
    id: 'ipv6',
    name: '公网 IPv6 节点',
    transport: 'WRP-Link / QUIC',
    endpoint: '尚未配置',
    state: '未连接',
    detail: '目标连接需验证节点签名的 EndpointDescriptor、身份和最新检查点。当前预览不执行验证。',
  },
  {
    id: 'relay',
    name: '受控中继',
    transport: 'QUIC relay',
    endpoint: '未选择运行者',
    state: '未连接',
    detail: '目标中继只转发加密传输，不拥有账户、资产或世界状态权威。当前预览不连接中继。',
  },
]

const domains = [
  { id: 'account', name: '个人账户域', authority: '账户控制者', scope: '身份、设备、恢复与资产索引', policy: 'account-domain/v1' },
  { id: 'orionis', name: 'Orionis 轨道城', authority: '参与者共同签署', scope: '区域状态、活动、物品与 AI 代理', policy: 'world-domain/v1' },
  { id: 'social', name: '社交关系域', authority: '用户选择的社交节点', scope: '关系、邀请、房间与消息信封', policy: 'social-domain/v1' },
]

const roles = [
  ['账户控制者', '注册设备、撤销能力、批准控制域迁移', '高风险操作需要设备签名'],
  ['世界运行者', '提交世界规则、维护区域副本、发布检查点', '不能改变账户域或他人资产归属'],
  ['区域协调者', '编排活动、调度写入者、处理暂时冲突', '只能在授权区域和时间窗内写入'],
  ['观察者', '读取公开状态、下载内容清单、验证回执', '只读能力，不产生状态变更'],
] as const

const receipts = [
  { id: 'r-019a', time: '本地预览', domain: 'Orionis / 曙光环', action: '进入意图', result: '待目标节点确认', hash: '未签名' },
  { id: 'r-0199', time: '本地预览', domain: '个人账户域', action: '读取设备清单', result: '门户未持有设备私钥', hash: '本地说明' },
  { id: 'r-0198', time: '本地预览', domain: 'Pelagos / 环礁', action: '导出检查点', result: '可离线重放', hash: '随包提供' },
]

function stateClass(state: ConnectionState) {
  return state === '已验证' ? 'console-state verified' : state === '未连接' ? 'console-state idle' : 'console-state pending'
}

export default function PlatformConsole() {
  const [connections, setConnections] = useState(initialConnections)
  const [endpoint, setEndpoint] = useState('')
  const [notice, setNotice] = useState('静态预览模式。账户、设备、节点、域、角色和回执均为页面示例数据。')
  const checkedCount = useMemo(() => connections.filter((item) => item.state === '已验证').length, [connections])

  function recordConnectionIntent(id: string) {
    if (id === 'ipv6' && !endpoint.trim()) {
      setNotice('请先输入 IPv6 地址或 EndpointDescriptor。该静态预览不会解析或验证输入内容。')
      return
    }
    setConnections((items) => items.map((item) => item.id === id ? {
      ...item,
      endpoint: id === 'ipv6' ? endpoint.trim() : item.endpoint,
      state: '意图已记录',
    } : item))
    setNotice(id === 'companion'
      ? '已在当前页面记录本机连接意图。没有建立伴随客户端会话，也没有完成 QUIC/TLS 握手。'
      : id === 'ipv6'
        ? '已在当前页面记录 IPv6 连接意图。没有连接节点，也没有验证 EndpointDescriptor、签名或检查点。'
        : '已在当前页面记录中继连接意图。没有建立中继连接或验证节点身份。')
  }

  return <div className="platform-console">
    <section className="page-intro console-intro">
      <span className="eyebrow">PLATFORM WORKBENCH PREVIEW · REPLACEABLE PORTAL</span>
      <h1>运行工作台</h1>
      <p>这是可替换门户中的静态工作台预览。当前账户、设备、节点、世界域、角色和活动信息都是页面示例。此页面没有连接 WRP 节点或执行账户操作。</p>
      <div className="console-notice" role="status"><i />{notice}</div>
    </section>

    <section className="console-summary" aria-label="工作台摘要">
      <div><span className="eyebrow">ACCOUNT</span><strong>did:wrp:local-preview</strong><small>静态预览标识，不可用于认证</small></div>
      <div><span className="eyebrow">DEVICE</span><strong>未登记到门户</strong><small>设备密钥只由本机客户端管理</small></div>
      <div><span className="eyebrow">CONNECTIONS</span><strong>{checkedCount} / {connections.length} 已验证</strong><small>没有把离线目录算作在线节点</small></div>
      <div><span className="eyebrow">PROTOCOL</span><strong>wrp/1 · candidate</strong><small>规则版本随域检查点演进</small></div>
    </section>

    <div className="console-columns">
      <section className="console-card" id="network">
        <header><div><span className="eyebrow">01 · NETWORK</span><h2>节点与连接</h2></div><span className="console-badge">用户选择运行者</span></header>
        <p className="console-muted">输入只保存在当前页面状态，不会发起网络连接。公网 IPv6、QUIC 直连和中继是目标路径，当前尚未接入。</p>
        <label className="console-field">公网 IPv6 / EndpointDescriptor
          <input value={endpoint} onChange={(event) => setEndpoint(event.target.value.slice(0, 160))} placeholder="例如 [2001:db8::1]:4433 或 wrp://..." inputMode="url" />
        </label>
        <div className="connection-list">{connections.map((item) => <article className="connection-row" key={item.id}>
          <div className="connection-icon" aria-hidden>{item.id === 'companion' ? '⌂' : item.id === 'ipv6' ? '↔' : '◌'}</div>
          <div className="connection-copy"><strong>{item.name}</strong><span>{item.transport} · {item.endpoint}</span><small>{item.detail}</small></div>
          <div className="connection-action"><span className={stateClass(item.state)}>{item.state}</span><button className="quiet-button" onClick={() => recordConnectionIntent(item.id)}>{item.state === '未连接' ? '记录连接意图' : '更新连接意图'}</button></div>
        </article>)}</div>
      </section>

      <section className="console-card" id="domains">
        <header><div><span className="eyebrow">02 · DOMAINS</span><h2>账户与世界域</h2></div><NavLink className="text-link" to="/account">账户详情 →</NavLink></header>
        <p className="console-muted">下方域与权限信息为静态示例。目标实现会把域作为独立状态和授权边界，门户不会合并不同域的权威。</p>
        <div className="domain-list">{domains.map((domain) => <article className="domain-row" key={domain.id}><div className="domain-mark">{domain.id === 'account' ? '◇' : domain.id === 'orionis' ? '◎' : '◉'}</div><div><strong>{domain.name}</strong><span>{domain.scope}</span><small>权威 · {domain.authority}　策略 · {domain.policy}</small></div><button className="icon-button" aria-label={`查看${domain.name}`}>↗</button></article>)}</div>
      </section>
    </div>

    <div className="console-columns">
      <section className="console-card" id="governance">
        <header><div><span className="eyebrow">03 · GOVERNANCE</span><h2>角色与能力</h2></div><span className="console-badge">最小权限</span></header>
        <p className="console-muted">下方角色矩阵为静态示例。目标实现由域维护角色目录，并将能力绑定范围、策略版本和撤销状态。</p>
        <div className="role-table" role="table" aria-label="角色与能力矩阵"><div className="role-head" role="row"><span>角色</span><span>可执行范围</span><span>约束</span></div>{roles.map(([role, scope, limit]) => <div className="role-line" role="row" key={role}><strong>{role}</strong><span>{scope}</span><small>{limit}</small></div>)}</div>
      </section>

      <section className="console-card" id="activity">
        <header><div><span className="eyebrow">04 · ACTIVITY</span><h2>跨世界活动流</h2></div><NavLink className="text-link" to="/world/orbital-city">打开轨道城 →</NavLink></header>
        <p className="console-muted">下方回执为静态示例。真实状态变化必须由目标域返回签名回执，视觉预测不会写入世界状态。</p>
        <div className="receipt-list">{receipts.map((receipt) => <article className="receipt-row" key={receipt.id}><span className="receipt-time">{receipt.time}</span><div><strong>{receipt.action}</strong><span>{receipt.domain}</span></div><span className="receipt-result">{receipt.result}<small>{receipt.hash}</small></span></article>)}</div>
      </section>
    </div>

    <section className="console-card console-roadmap">
      <header><div><span className="eyebrow">RELEASE BOUNDARY</span><h2>当前版本的诚实边界</h2></div><NavLink className="quiet-button" to="/download">获取受控体验包</NavLink></header>
      <div className="roadmap-grid"><div><strong>其他示例已局部验证</strong><span>本机伴随客户端、Rust 世界与资产服务、离线回放、确定性内容清单、门户路由与安全响应头。当前 `/console` 仍为静态预览。</span></div><div><strong>仍需公网验收</strong><span>不同运营者的 IPv6/QUIC 互联、真实 DNS 与 HTTPS、端到端加密审计、跨域信任和独立签名发布。</span></div><div><strong>不由门户决定</strong><span>账户控制权、资产归属、世界状态和复制权威。任何门户都可以被替换，数据仍应由 WRP 节点保存和验证。</span></div></div>
    </section>
  </div>
}
