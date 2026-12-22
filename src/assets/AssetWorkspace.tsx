import { TrialPicker } from '../shell/suite/TrialPicker'
import { inSuite } from '../protocol/suiteRoute'
import { checkActor, pilotHex, pilotName } from '../protocol/trial'
import '../styles/workspaces.css'
import { useState } from 'react'
import { AssetClient, type AssetAction, type AssetBalance } from '../protocol/assets'
const hex = (value: number[]) => value.map((n) => n.toString(16).padStart(2, '0')).join('')
function targetId(value: string) {
  if (!/^[0-9a-fA-F]{64}$/.test(value)) throw new Error('目标主体需为 64 位十六进制标识')
  return value.match(/../g)!.map((byte) => Number.parseInt(byte, 16))
}
export default function AssetWorkspace() {
  const [address, setAddress] = useState('http://127.0.0.1:')
  const [secret, setSecret] = useState('')
  const [client, setClient] = useState<AssetClient | null>(null)
  const [item, setItem] = useState('survey-alloy')
  const [target, setTarget] = useState('')
  const [quantity, setQuantity] = useState('1')
  const [view, setView] = useState<AssetBalance | null>(null)
  const [pending, setPending] = useState(false)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('尚未连接资产节点')
  const [error, setError] = useState('')
  async function run(work: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await work()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '资产请求失败')
    } finally {
      setBusy(false)
      setPending(Boolean(client?.pending))
    }
  }
  async function connect() {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const next = await AssetClient.connect(address, secret)
      setClient(next)
      setPending(next.pending)
      setSecret('')
      setStatus('已连接资产节点，请读取本人余额')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '资产连接失败')
    } finally {
      setBusy(false)
    }
  }
  function exportPending() {
    if (!client || busy) return
    try {
      const text = client.recoveryFile()
      const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
      const link = document.createElement('a')
      link.href = url
      link.download = 'wrp-asset-recovery.json'
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 10000)
      setStatus('已生成独立复核文件。原操作仍待确认。')
    } catch {
      setError('复核文件生成失败。请保留当前标签页，重新核对连接。')
    }
  }
  async function mutate(kind: 'Issue' | 'Transfer' | 'Reserve' | 'Release') {
    if (!client || !view) return
    await run(async () => {
      const action: AssetAction =
        kind === 'Issue'
          ? { Issue: { item: view.item, to: targetId(target), quantity } }
          : kind === 'Transfer'
            ? { Transfer: { item: view.item, to: targetId(target), quantity } }
            : kind === 'Reserve'
              ? { Reserve: { item: view.item, quantity } }
              : { Release: { item: view.item, quantity } }
      const currentItem = view.item
      setView(null)
      try {
        setStatus(await client.submit(view.revision, action))
        setView(await client.balance(currentItem))
      } finally {
        setPending(client.pending)
      }
    })
  }
  const suite = inSuite('assets')
  if (suite && !client) return (
    <TrialPicker service="assets" connect={async session => {
      const next = await AssetClient.connect(session.address, session.capability)
      checkActor(next.session.actor, session.player)
      const initial = await next.balance(item)
      setTarget(pilotHex(1))
      setView(initial)
      setPending(next.pending)
      setClient(next)
      setError('')
      setStatus('已读取' + pilotName(session.player) + '的实验合金余额。')
    }} />
  )
  return (
    <div className="social-workspace">
      <section className="page-intro">
        <span className="eyebrow">YOUR ASSET NODE</span>
        <h1>个人资产实验室</h1>
        <p>{suite
          ? '资产由三个本机副本共同维护。切换页面后仍可查看，结束本轮试用后清除。'
          : '余额和原操作由独立 Rust 资产副本组维护。退出门户后，资产状态保留在所选节点。'}</p>
      </section>
      <div className="notice-panel">
        <span>◇</span>
        <p>
          <strong>受控实验资产</strong>{' '}
          当前使用静态测试身份和可信多数派，尚无生产账户恢复、现实价值、托管或跨域转移。不同世界的物品背包尚未自动接入此资产域。
        </p>
      </div>
      {!client ? (
        <form
          className="connect-card social-connect"
          onSubmit={(event) => {
            event.preventDefault()
            void connect()
          }}
        >
          <h2>连接资产伴随客户端</h2>
          <p>启动 wrp-asset-companion，输入本机地址与短期口令。私钥留在本机。</p>
          <label>
            资产客户端地址
            <input value={address} onChange={(event) => setAddress(event.target.value)} autoComplete="off" />
          </label>
          <label>
            资产会话口令
            <input
              type="password"
              value={secret}
              onChange={(event) => setSecret(event.target.value)}
              autoComplete="off"
            />
          </label>
          <button className="primary-button" disabled={busy}>
            连接本人资产节点
          </button>
        </form>
      ) : (
        <>
          <section className="scope-card">
            <h2>已认证资产会话</h2>
            {suite && <p>当前角色 · <b>{pilotName(client.session.actor[0] === 1 ? 1 : 2)}</b></p>}
            <p>
              主体 <code data-testid="asset-actor">{hex(client.session.actor)}</code>
            </p>
            <p>
              资产域 <code>{hex(client.session.world)}</code>
            </p>
            <p>
              多数派读取 · 编码预算 {client.session.maximum_encoded_state_bytes} 字节 · 接受操作上限{' '}
              {client.session.maximum_accepted_operations}
            </p>
            <button
              disabled={busy || pending}
              onClick={() => {
                setClient(null)
                setView(null)
                setStatus('已断开本页资产会话')
              }}
            >
              断开资产连接
            </button>
          </section>
          {pending && (
            <section className="notice-panel">
              <span>◷</span>
              <div>
                <strong>资产原操作等待确认</strong>
                <p>原操作绑定资产域、主体和授权策略，保留在当前标签页。没有查询到记录仍可能处于在途状态。</p>
                <p>
                  关闭页面前可保存复核文件。文件包含交易内容和标识，请私下保管。使用独立客户端的
                  --recover-file 选项可只读核验。
                </p>
                <button disabled={busy} onClick={exportPending}>
                  导出原操作复核文件
                </button>
                <button
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      setView(null)
                      setStatus(await client.resolve(true))
                    })
                  }
                >
                  查询原资产操作
                </button>
                <button
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      setView(null)
                      setStatus(await client.resolve(false))
                    })
                  }
                >
                  按原字节重试资产操作
                </button>
              </div>
            </section>
          )}
          <section className="scope-card social-connect">
            <h2>本人余额与操作</h2>
            <label>
              物品名称
              <input
                value={item}
                disabled={busy}
                onChange={(event) => {
                  setItem(event.target.value)
                  setView(null)
                }}
              />
            </label>
            <button
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  setView(null)
                  setView(await client.balance(item))
                  setStatus('已读取多数派确认的本人余额')
                })
              }
            >
              读取本人资产余额
            </button>
            {view && (
              <dl className="node-state" data-testid="asset-balance">
                <dt>物品</dt>
                <dd>{view.item}</dd>
                <dt>版本</dt>
                <dd>{view.revision}</dd>
                <dt>可用</dt>
                <dd data-testid="asset-available">{view.available}</dd>
                <dt>预留</dt>
                <dd data-testid="asset-reserved">{view.reserved}</dd>
              </dl>
            )}
            <label>
              数量
              <input
                value={quantity}
                disabled={busy || pending}
                onChange={(event) => setQuantity(event.target.value)}
                inputMode="numeric"
              />
            </label>
            <label>
              目标主体
              {suite ? <select className="suite-choice" value={target} disabled={busy || pending}
                onChange={event => setTarget(event.target.value)}>
                {([1, 2] as const).map(id => <option key={id} value={pilotHex(id)}>
                  {pilotName(id)}{id === client.session.actor[0] ? '（我）' : ''}
                </option>)}
              </select> : <input
                value={target}
                disabled={busy || pending}
                onChange={(event) => setTarget(event.target.value)}
                autoComplete="off"
                placeholder="64 位十六进制标识"
              />}
            </label>
            <div className="social-actions">
              {view?.may_issue && (
                <button disabled={busy || pending} onClick={() => void mutate('Issue')}>
                  发行测试物品
                </button>
              )}
              <button disabled={busy || pending || !view} onClick={() => void mutate('Transfer')}>
                转移可用物品
              </button>
              <button disabled={busy || pending || !view} onClick={() => void mutate('Reserve')}>
                预留物品
              </button>
              <button disabled={busy || pending || !view} onClick={() => void mutate('Release')}>
                释放预留
              </button>
            </div>
            <p>
              每次操作使用当前余额的版本前提。竞争导致版本过期时，需要重新读取和决策。数量以十进制字符串传输，保留完整
              u64 精度。
            </p>
          </section>
        </>
      )}
      <p role="status" data-testid="asset-status">
        {status}
      </p>
      {error && (
        <p role="alert" className="scope-warning">
          {error}
        </p>
      )}
    </div>
  )
}
