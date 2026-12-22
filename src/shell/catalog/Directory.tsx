import { Link, useSearchParams } from 'react-router-dom'
import { filters, playable, selectWorlds, type Entry } from './worlds'
import { WorldArt } from './WorldArt'
import './directory.css'

function WorldCard({ entry }: { entry: Entry }) {
  const available = 'access' in entry
  const body = (
    <>
      <div className="world-art">
        {available ? (
          <WorldArt id={entry.id} />
        ) : (
          <div aria-hidden className="planet">
            {entry.glyph}
          </div>
        )}
        <span className="world-tag">{entry.tag}</span>
        {available && (
          <span className="save-button" aria-hidden>
            ↗
          </span>
        )}
      </div>
      <div className="world-info">
        <h3>{entry.name}</h3>
        <p>{entry.description}</p>
        <div className="world-meta">
          <span>
            <i className="preview-dot" />
            {available ? entry.access : '概念设计 · 暂未开放'}
          </span>
          {available && <span className="play-intent">试玩 →</span>}
        </div>
      </div>
    </>
  )
  return (
    <article className={`world-card card-${entry.id} ${available ? 'available' : 'concept'}`}>
      {available ? (
        <Link to={`/world/${entry.id}`} aria-label={`试玩${entry.name}`}>
          {body}
        </Link>
      ) : (
        body
      )}
    </article>
  )
}

export function PlayableGrid() {
  return (
    <section className="world-grid catalog-grid" aria-label="可试玩的世界">
      {playable.map((entry) => (
        <WorldCard key={entry.id} entry={entry} />
      ))}
    </section>
  )
}

export function WorldDirectory() {
  const [params, setParams] = useSearchParams()
  const search = (params.get('q') ?? '').slice(0, 64)
  const updateSearch = (value: string) => {
    const next = new URLSearchParams(params)
    if (value) next.set('q', value.slice(0, 64))
    else next.delete('q')
    setParams(next, { replace: true })
  }
  const filter = filters.find((f) => f.id === params.get('kind'))?.id ?? 'all'
  const visible = selectWorlds(filter, search)
  const reset = () => {
    setParams({})
  }
  return (
    <>
      <section className="page-intro">
        <span className="eyebrow">WORLD DIRECTORY</span>
        <h1>发现世界</h1>
        <p>先在浏览器里试玩。想和同伴一起行动，可在海岸或雪场连接自己的节点。</p>
      </section>
      <div className="filter-row">
        {filters.map(({ id, label }) => (
          <button
            key={id}
            className={`filter-pill${filter === id ? ' selected' : ''}`}
            aria-pressed={filter === id}
            onClick={() => setParams({ ...(id === 'all' ? {} : { kind: id }), ...(search ? { q: search } : {}) })}
          >
            {label}
          </button>
        ))}
        <label className="directory-search">
          <span aria-hidden>⌕</span>
          <input
            type="search"
            value={search}
            maxLength={64}
            aria-label="搜索世界"
            placeholder="按名称或玩法搜索"
            onChange={(event) => updateSearch(event.target.value)}
          />
        </label>
      </div>
      <p className="directory-note" role="status">
        当前显示 {visible.length} 项 · {visible.filter((e) => 'access' in e).length} 个可试玩
      </p>
      {visible.length ? (
        <section className="world-grid catalog-grid" aria-label="世界列表">
          {visible.map((entry) => (
            <WorldCard key={entry.id} entry={entry} />
          ))}
        </section>
      ) : (
        <div className="notice-panel directory-empty">
          {filter === 'online' ? (
            <p>
              <strong>没有实时节点数据</strong> 当前目录未连接运行节点，无法确认在线状态。
            </p>
          ) : (
            <p>
              <strong>没有匹配的世界</strong> 试试“海岸”“雪场”或“调查”。
            </p>
          )}
          <button className="quiet-button" onClick={reset}>
            查看全部世界
          </button>
        </div>
      )}
      <div className="notice-panel">
        <span aria-hidden>ⓘ</span>
        <p>
          <strong>目录预览模式</strong>{' '}
          当前没有实际节点、运行人数或实时状态。共享操作的结果以所选节点的回执为准。
        </p>
      </div>
    </>
  )
}
