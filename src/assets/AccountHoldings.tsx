import type { AccountAssetClient, Inventory } from '../protocol/accountAssets'
import './holdings.css'

type Props = {
  client: AccountAssetClient
  page: Inventory | null
  busy: boolean
  refresh: (next: boolean) => void
  choose: (name: string) => void
  lookup: (file: File) => void
}

export function AccountHoldings({ client, page, busy, refresh, choose, lookup }: Props) {
  const { grant, spend, issue } = client.session
  return (
    <section className="scope-card holdings" aria-labelledby="inventory-heading">
      <header>
        <div>
          <span className="eyebrow">ACCOUNT INVENTORY</span>
          <h2 id="inventory-heading">我的持仓</h2>
        </div>
        <button type="button" disabled={busy} onClick={() => refresh(false)}>刷新持仓</button>
      </header>
      <div className="holding-access" data-testid="asset-access">
        <span>可读取</span>
        {spend && <span>可支配</span>}
        {issue && <span>可发行</span>}
        {!spend && !issue && <span>只读设备</span>}
      </div>
      <p>当前设备授权代次 {grant.epoch} · 仅显示这个资产域内的持仓</p>
      {page && <div data-testid="asset-inventory">
        <div className="holding-summary">
          <span>版本 {page.revision}</span>
          <span>本页 {page.items.length} 种</span>
        </div>
        {page.items.length ? <table>
          <thead><tr><th>物品</th><th>可用</th><th>预留</th></tr></thead>
          <tbody>
            {page.items.map(row => (
              <tr key={row.item}>
                <th scope="row"><button type="button" disabled={busy} onClick={() => choose(row.item)}
                  aria-label={'读取 ' + row.item + ' 余额'}><bdi>{row.item}</bdi></button></th>
                <td>{row.available}</td><td>{row.reserved}</td>
              </tr>
            ))}
          </tbody>
        </table> : <p className="holding-empty">还没有持仓。收到或发行物品后，刷新即可查看。</p>}
        {page.next && <div className="social-actions">
          <button type="button" disabled={busy} onClick={() => refresh(true)}>下一页持仓</button>
        </div>}
      </div>}
      {!page && <p>持仓尚未同步。刷新后可按物品查看可用和预留数量。</p>}
      <details>
        <summary>只读复核其他设备的操作</summary>
        <p>选择本账户导出的 JSON 原件，最多 8 KiB。当前设备会向已选节点查询原操作。文件不能授予权限，也不会触发重发。</p>
        <label>选择账户资产复核文件
          <input type="file" accept="application/json,.json" disabled={busy} onChange={event => {
            const file = event.currentTarget.files?.[0]
            event.currentTarget.value = ''
            if (file) lookup(file)
          }} />
        </label>
      </details>
    </section>
  )
}
