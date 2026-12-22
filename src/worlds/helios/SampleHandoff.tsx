import { useState } from 'react'
import type { WorldCommand, WorldView } from '../../protocol/world'
import { isLocalTrial } from '../../protocol/trial'
import { within } from '../shared/movement'
import './handoff.css'

const center = { x: 0, z: 0 }
const identity = (actor: number[]) => actor.map(byte => byte.toString(16).padStart(2, '0')).join('')

function pilot(actor: number[]) {
  if (isLocalTrial(new URL(window.location.href))) {
    if (actor.every(byte => byte === 1)) return '探索者一'
    if (actor.every(byte => byte === 2)) return '探索者二'
  }
  const id = identity(actor)
  return id.slice(0, 6) + '…' + id.slice(-6)
}

interface Props {
  view: WorldView
  actor: number[]
  locked: boolean
  queue: (command: WorldCommand) => void
}

/** Keep the selected participant stable across updates and require explicit confirmation. */
export function SampleHandoff({ view, actor, locked, queue }: Props) {
  const [choice, setChoice] = useState('')
  const [amount, setAmount] = useState(1)
  const ownId = identity(actor)
  const self = view.players.find(player => identity(player.actor) === ownId)
  const others = view.players.filter(player => identity(player.actor) !== ownId)
  const peer = choice ? others.find(player => identity(player.actor) === choice)
    : others.length === 1 ? others[0] : undefined
  if (!self || !others.length || view.beacon) return null
  const available = Math.min(amount, self.materials)
  const ready = within(self.position, center) && peer && within(peer.position, center)
  const submit = () => {
    if (!ready || !peer || !available || locked) return
    queue({ TransferSamples: { recipient: peer.actor, amount: available } })
  }
  return (
    <section className="sample-handoff" aria-label="样本交接">
      <div><strong>样本交接</strong><span>信标范围 1.5 m</span></div>
      {others.length > 1 && (
        <label>接收人
          <select aria-label="接收人" value={choice} onChange={event => setChoice(event.target.value)}>
            <option value="">选择一位同伴</option>
            {others.map((player, index) => (
              <option key={identity(player.actor)} value={identity(player.actor)}>
                {index + 1} · {pilot(player.actor)} · {player.materials} 份
              </option>
            ))}
          </select>
        </label>
      )}
      {peer && (
        <details>
          <summary>{pilot(peer.actor)} · 持有 {peer.materials} 份 · {within(peer.position, center) ? '在信标旁' : '在外探索'}</summary>
          <code>{identity(peer.actor)}</code>
        </details>
      )}
      {!self.materials ? <p>背包为空。采集样本，或在信标旁接收同伴的材料。</p>
        : !ready ? <p>选择同伴，两人都回到信标旁才能交接。</p>
        : peer && (
          <>
            {self.materials > 1 && (
              <label>交出数量
                <select aria-label="交出数量" value={available} onChange={event => setAmount(Number(event.target.value))}>
                  {Array.from({ length: self.materials }, (_, index) => (
                    <option key={index} value={index + 1}>{index + 1} 份</option>
                  ))}
                </select>
              </label>
            )}
            <button type="button" className="quiet-button" onClick={submit} disabled={locked}>
              交给{pilot(peer.actor)} {available} 份
            </button>
          </>
        )}
    </section>
  )
}
