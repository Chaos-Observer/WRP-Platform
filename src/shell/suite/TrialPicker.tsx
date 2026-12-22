import { useState } from 'react'
import { suitePath, type TrialService } from '../../protocol/suiteRoute'
import { chooseServicePlayer, pilotName, type Pilot, type TrialSession } from '../../protocol/trial'
import { WorldArt } from '../catalog/WorldArt'
import { services } from './services'

export function TrialPicker({ service, disabled, connect }: {
  service: TrialService
  disabled?: boolean
  connect: (session: TrialSession) => Promise<void>
}) {
  const [pending, setPending] = useState<Pilot | null>(null)
  const [error, setError] = useState(false)
  async function enter(player: Pilot) {
    if (disabled || pending) return
    setError(false)
    setPending(player)
    try {
      const session = await chooseServicePlayer(service, player)
      await connect(session)
    } catch {
      setError(true)
    } finally {
      setPending(null)
    }
  }
  const entry = services[service]
  return <section className="suite-picker" aria-labelledby="choose-pilot">
    {service !== 'assets' && service !== 'social' && <WorldArt id={service} />}
    <div>
      <span className="eyebrow">{entry.name} · 本机三副本</span>
      <h1 id="choose-pilot">{entry.task}</h1>
      <p>{entry.guide}</p>
      <p>每人选择不同的角色。同一角色可以在会话结束前重新进入。</p>
      <div className="trial-actions">
        {([1, 2] as const).map(id => (
          <button type="button" key={id} disabled={disabled || pending !== null}
            className={id === 1 ? 'primary-button' : 'quiet-button'} onClick={() => void enter(id)}>
            {pilotName(id)}
          </button>
        ))}
        <a href={suitePath(service)} className="text-link" target="_blank" rel="noopener noreferrer">打开队友标签页 ↗</a>
      </div>
      {pending && <p role="status">正在确认{pilotName(pending)}的会话…</p>}
      {error && <p role="alert">没能确认本机试用身份。请检查启动窗口和当前服务后重试。</p>}
    </div>
  </section>
}
