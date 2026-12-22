import { TrialPicker } from '../shell/suite/TrialPicker'
import { inSuite } from '../protocol/suiteRoute'
import { checkActor, pilotHex, pilotName } from '../protocol/trial'
import '../styles/workspaces.css'
import { useState } from 'react'
import { SocialCompanionClient, SocialRejectedError, SYNTHETIC_ENVELOPE, type SocialCommand, type SocialDescription, type SocialPage, type SocialReply, type SocialScope } from '../protocol/social'

const hex = (bytes: number[]) => bytes.map(byte => byte.toString(16).padStart(2, '0')).join('')
function parseHex(value: string, length: number) {
  if (!new RegExp(`^[0-9a-fA-F]{${length * 2}}$`).test(value)) throw new Error(`请输入 ${length * 2} 位十六进制标识`)
  return value.match(/../g)!.map(byte => Number.parseInt(byte, 16))
}
function outcome(reply: SocialReply) {
  if (typeof reply === 'object' && 'Accepted' in reply) return reply.Accepted.replayed ? '宿主已接受，原操作已恢复' : '宿主已接受'
  if (typeof reply === 'object' && 'Found' in reply) return reply.Found ? '已找到原操作的接受记录' : '尚未找到接受记录，原操作继续保留'
  if (typeof reply === 'object' && 'Rejected' in reply) return `宿主拒绝本次操作（${reply.Rejected}）`
  return '未获得确定结果，原操作继续保留'
}
export default function SocialWorkspace() {
  const [address, setAddress] = useState('http://127.0.0.1:')
  const [capability, setCapability] = useState('')
  const [client, setClient] = useState<SocialCompanionClient | null>(null)
  const [session, setSession] = useState<SocialDescription | null>(null)
  const [target, setTarget] = useState('')
  const [room, setRoom] = useState('')
  const [roomMailbox, setRoomMailbox] = useState(false)
  const [relation, setRelation] = useState<{ following: boolean; blocked: boolean } | null>(null)
  const [role, setRole] = useState<string | null>(null)
  const [page, setPage] = useState<SocialPage | null>(null)
  const [pending, setPending] = useState(false)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('尚未连接社交节点')
  const [error, setError] = useState('')
  async function run(work: () => Promise<void>) {
    if (busy) return
    setBusy(true); setError('')
    try { await work() }
    catch (error) { setError(error instanceof SocialRejectedError ? `节点拒绝请求（${error.reason}）` : error instanceof Error ? error.message : '请求失败') }
    finally { setBusy(false); setPending(Boolean(client?.pending)) }
  }
  async function activate(base: string, token: string, player?: 1 | 2) {
    const next = new SocialCompanionClient(base, token)
    const description = await next.connect()
    if (player) {
      if (!description.replicated) throw new Error('需要已登记的社交副本组。')
      checkActor(description.actor, player)
      setTarget(pilotHex(player === 1 ? 2 : 1))
      setRoom('05'.repeat(16))
    }
    const storage = `wrp-social-pending/1/${hex(description.domain)}/${hex(description.actor)}` + (description.replicated ? `/raft/${hex(description.enrollment_policy)}` : '')
    next.setPendingStorage(record => record === null ? sessionStorage.removeItem(storage) : sessionStorage.setItem(storage, record))
    const record = sessionStorage.getItem(storage)
    if (record) next.restorePending(record)
    setClient(next); setSession(description); setPending(Boolean(next.pending)); setCapability(''); setStatus('社交节点已连接')
  }
  async function connect() {
    if (busy) return
    setBusy(true); setError('')
    try {
      await activate(address, capability)
    } catch (error) { setError(error instanceof Error ? error.message : '连接失败') }
    finally { setBusy(false) }
  }
  async function mutate(command: () => SocialCommand) {
    if (!client) return
    await run(async () => {
      const input = command()
      setPage(null); setRelation(null); setRole(null)
      try { setStatus(outcome(await client.submit(input))) }
      finally { setPending(Boolean(client.pending)) }
    })
  }
  async function readMailbox(reset: boolean) {
    if (!client) return
    await run(async () => {
      const scope: SocialScope = roomMailbox ? { Room: parseHex(room, 16) } : 'Direct'
      const cursor = reset ? null : page?.cursor ?? null
      // Clear displayed envelopes before authorization is checked again.
      setPage(null)
      const next = await client.readMailbox(scope, cursor)
      setPage(next); setStatus('已读取本次邮箱页，尚无送达或已读回执')
    })
  }
  const suite = inSuite('social')
  if (suite && !client) return <TrialPicker service="social"
    connect={session => activate(session.address, session.capability, session.player)} />
  const locked = busy || pending
  return <div className="social-workspace">
    <section className="page-intro"><span className="eyebrow">YOUR SOCIAL NODE</span><h1>社区与消息</h1><p>关系、邀请和邮箱由你选择的 Rust 社交节点维护。门户只连接用户自有的本机伴随客户端。</p></section>
    <div className="notice-panel"><span>ⓘ</span><p><strong>实验服务边界</strong> 支持独立单宿主或静态多数派复制组。尚无联邦、设备恢复和端到端加密。这里只发送固定合成测试信封，请勿通过此服务传输真实私密内容。QUIC 保护传输链路，托管节点可以读取信封字节。</p></div>
    {!client ? <form className="connect-card social-connect" onSubmit={event => { event.preventDefault(); void connect() }}>
      <h2>连接自己的社交客户端</h2><p>启动 wrp-social-companion，将私密会话口令只输入本页。会话有效期为 30 分钟，口令保留在内存。</p>
      <label>社交本机客户端地址<input aria-label="社交本机客户端地址" value={address} onChange={event => setAddress(event.target.value)} autoComplete="off" spellCheck={false} /></label>
      <label>社交私密会话口令<input aria-label="社交私密会话口令" type="password" value={capability} onChange={event => setCapability(event.target.value)} autoComplete="off" /></label>
      <button className="primary-button" disabled={busy}>验证并连接社交节点</button>
    </form> : <>
      <section className="scope-card social-session"><span className="eyebrow">SOCIAL NODE CONNECTED</span><h2>已认证的社交会话</h2>{suite && <p>当前角色 · <b>{pilotName(session!.actor[0] === 1 ? 1 : 2)}</b></p>}<p>服务剖面 <code>{session!.host_profile}</code></p>{session?.replicated && <p data-testid="social-quorum">多数派确认 · 自动选择已登记节点 · 编码状态上限 {session.maximum_encoded_state_bytes} 字节</p>}<p>当前主体 <code data-testid="social-actor">{hex(session!.actor)}</code></p><p>服务域 <code>{hex(session!.domain)}</code></p><button className="quiet-button" disabled={busy || pending} onClick={() => { setClient(null); setSession(null); setPage(null); setRelation(null); setRole(null); setStatus('已断开本页社交会话') }}>断开本页连接</button></section>
      {pending && <section className="notice-panel social-pending"><span>◷</span><div><strong>原操作等待确认</strong><p>继续保留原键与原字节。未找到接受记录时仍可按原键重试。关系命令与合成测试信封的恢复记录保存在本标签页。</p><button disabled={busy} onClick={() => void run(async () => { setStatus(outcome(await client.lookupPending())) })}>查询原社交操作</button><button disabled={busy} onClick={() => void run(async () => { setStatus(outcome(await client.retryPending())) })}>按原字节重试社交操作</button></div></section>}
      <div className="social-grid"><section className="scope-card"><span className="eyebrow">CONSENT AND RELATIONSHIPS</span><h2>关系与同意</h2>{suite ? <p>联系对象 · <b>{pilotName(session!.actor[0] === 1 ? 2 : 1)}</b></p> : <label>目标主体标识<input aria-label="目标主体标识" value={target} disabled={busy} onChange={event => { setTarget(event.target.value); setRelation(null) }} placeholder="64 位十六进制标识" autoComplete="off" spellCheck={false} /></label>}
        <div className="social-actions"><button disabled={locked} onClick={() => void run(async () => { setRelation(null); setRelation(await client.relationship(parseHex(target, 32))) })}>读取本人关系</button><button disabled={locked} onClick={() => void mutate(() => ({ Follow: parseHex(target, 32) }))}>关注目标</button><button disabled={locked} onClick={() => void mutate(() => ({ Unfollow: parseHex(target, 32) }))}>取消关注目标</button><button disabled={locked} onClick={() => void mutate(() => ({ Block: parseHex(target, 32) }))}>屏蔽目标</button><button disabled={locked} onClick={() => void mutate(() => ({ Unblock: parseHex(target, 32) }))}>解除屏蔽目标</button></div>
        {relation && <p data-testid="social-relationship">关注 {relation.following ? '是' : '否'} · 屏蔽 {relation.blocked ? '是' : '否'}</p>}<p>关注允许目标向你发送信封。解除屏蔽后需要重新关注。界面只查询你自己的选择。</p><button disabled={locked} onClick={() => void mutate(() => ({ Direct: { to: parseHex(target, 32), envelope_base64: SYNTHETIC_ENVELOPE } }))}>发送合成私信测试</button>
      </section><section className="scope-card"><span className="eyebrow">INVITATION AND MEMBERSHIP</span><h2>社区房间</h2>{suite ? <p>协作房间 · <b>前哨观测队</b></p> : <label>房间标识<input aria-label="房间标识" value={room} disabled={busy} onChange={event => { setRoom(event.target.value); setRole(null); setPage(null) }} placeholder="32 位十六进制标识" autoComplete="off" spellCheck={false} /></label>}<button disabled={locked} onClick={() => { setRoom(hex(Array.from(crypto.getRandomValues(new Uint8Array(16))))); setRole(null); setPage(null) }}>生成房间标识</button>
        <div className="social-actions"><button disabled={locked} onClick={() => void run(async () => { setRole(null); setRole(await client.roomRole(parseHex(room, 16))) })}>读取本人群角色</button><button disabled={locked} onClick={() => void mutate(() => ({ CreateRoom: parseHex(room, 16) }))}>创建房间</button><button disabled={locked} onClick={() => void mutate(() => ({ Invite: { room: parseHex(room, 16), member: parseHex(target, 32) } }))}>邀请目标加入</button><button disabled={locked} onClick={() => void mutate(() => ({ AcceptInvite: parseHex(room, 16) }))}>接受房间邀请</button><button disabled={locked} onClick={() => void mutate(() => ({ LeaveRoom: parseHex(room, 16) }))}>退出房间</button><button disabled={locked} onClick={() => void mutate(() => ({ RemoveMember: { room: parseHex(room, 16), member: parseHex(target, 32) } }))}>移除目标成员</button></div>
        {role && <p data-testid="social-room-role">当前角色 {role}</p>}<p>邀请需要对方接受。群消息只开放最新一次入群后的历史，退出或被移除后读取会被拒绝。</p><button disabled={locked} onClick={() => void mutate(() => ({ Post: { room: parseHex(room, 16), envelope_base64: SYNTHETIC_ENVELOPE } }))}>发送合成群消息测试</button>
      </section></div>
      <section className="scope-card social-mailbox"><span className="eyebrow">PRIVATE MAILBOX</span><h2>读取节点邮箱</h2><label className="social-checkbox"><input type="checkbox" checked={roomMailbox} disabled={busy} onChange={event => { setRoomMailbox(event.target.checked); setPage(null) }} />读取当前房间邮箱</label><div className="social-actions"><button disabled={busy} onClick={() => void readMailbox(true)}>从头读取邮箱</button><button disabled={busy || !page} onClick={() => void readMailbox(false)}>读取下一页</button></div>
        {page && <div data-testid="social-mailbox"><p>本页 {page.messages.length} 条 · 邮箱位置 {page.cursor.position} · 入群代次 {page.cursor.generation}</p><ul>{page.messages.map(message => <li key={message.position}><span>位置 {message.position} · 来自主体 {hex(message.sender).slice(0, 12)}…</span><p>{message.envelope_base64 === SYNTHETIC_ENVELOPE ? '合成测试信封' : '不透明信封，当前界面不解码内容'}</p></li>)}</ul></div>}
      </section>
    </>}
    <p className="social-status" role="status" data-testid="social-status">{status}</p>{error && <p className="scope-warning" role="alert">{error}</p>}
  </div>
}
