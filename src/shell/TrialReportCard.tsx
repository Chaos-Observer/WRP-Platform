import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { decodeTrialReport, MAX_TRIAL_BYTES, trialSteps, type TrialReport } from '../protocol/trialReport'
import './trialReport.css'

const labels: Record<NonNullable<TrialReport['stopped_at']>, string> = {
  loopback_unavailable: '建立本机回环连接',
  empty_quorum_read: '从多数派读取初始状态',
  first_commit: '首次提交',
  one_winner: '并发写入只有一个成功',
  one_stale: '拒绝过期的并发写入',
  leader_replaced: '主节点退出后重新选举',
  recover_original: '从新主节点找回原操作',
  idempotent_retry: '重试不重复执行',
  minority_read_fenced: '少数派停止确认读取',
  minority_write_fenced: '少数派停止写入',
  state_after_restart: '重启后恢复世界状态',
  lookup_after_restart: '重启后查回原操作',
  dedup_after_restart: '重启后仍能识别重试',
  shutdown: '关闭进程并清理临时目录',
}

function Results({ report }: { report: TrialReport }) {
  const completed = report.checks.length
  return (
    <div className="trial-result">
      <div className="trial-summary" role="status">
        <strong className={report.passed ? 'trial-good' : 'trial-warning'}>
          {report.passed ? '本机验证通过' : '未完成 · ' + labels[report.stopped_at!]}
        </strong>
        <span>{completed} / {trialSteps.length} 项 · {(report.duration_ms / 1000).toFixed(2)} 秒</span>
      </div>
      <progress aria-label="已完成检查" value={completed} max={trialSteps.length} />
      <dl>
        <dt>运行环境</dt><dd>{report.os} · {report.arch} · {report.family === 'unavailable' ? '回环不可用' : report.family}</dd>
        <dt>运行版本</dt><dd>{report.runtime_version}</dd>
        <dt>源码提交</dt><dd><code>{report.source_revision ?? '未提供'}</code></dd>
        <dt>临时目录</dt><dd>{report.cleaned ? '已清理' : '清理未确认'}</dd>
      </dl>
      <details>
        <summary>查看逐项结果</summary>
        <ol>
          {trialSteps.map((step, index) => (
            <li key={step}>
              {labels[step]} <span>{index < completed ? '通过' : report.stopped_at === step ? '未通过' : '未执行'}</span>
            </li>
          ))}
        </ol>
      </details>
      <p className="connect-help">这是未经签名的单机报告，覆盖一台设备上的三个 QUIC 副本。公网可达性、跨设备互联和独立运营者均未验证。</p>
    </div>
  )
}

export default function TrialReportCard() {
  const [report, setReport] = useState<TrialReport | null>(null)
  const [error, setError] = useState(false)
  const [reading, setReading] = useState(false)
  const sequence = useRef(0)
  const section = useRef<HTMLElement>(null)
  const { hash } = useLocation()
  useEffect(() => {
    if (hash === '#trial-report' && section.current) {
      section.current.focus({ preventScroll: true })
      section.current.scrollIntoView({ block: 'center' })
    }
  }, [hash])
  const clear = () => {
    sequence.current++
    setReport(null)
    setError(false)
    setReading(false)
  }
  const inspect = async (file: File) => {
    clear()
    const current = sequence.current
    setReading(true)
    try {
      if (!file.size || file.size > MAX_TRIAL_BYTES) throw new Error()
      const data = await file.arrayBuffer()
      if (current === sequence.current) setReport(decodeTrialReport(new Uint8Array(data)))
    } catch {
      if (current === sequence.current) setError(true)
    } finally {
      if (current === sequence.current) setReading(false)
    }
  }
  return (
    <section id="trial-report" ref={section} tabIndex={-1} className="connect-card trial-review" aria-labelledby="trial-review-title">
      <span className="eyebrow">LOCAL CHECK · QUIC</span>
      <h2 id="trial-review-title">查看本机验证报告</h2>
      <p>运行体验包中的 <code>Check.cmd</code> 或 <code>wrp-trial check --report result.json</code>，再选择生成的 JSON。文件只在本页内存中处理，不上传、不保存。</p>
      <div className="link-actions">
        <label className="quiet-button trial-file">
          选择验证报告
          <input type="file" accept=".json,application/json" onChange={event => {
            const file = event.currentTarget.files?.[0]
            event.currentTarget.value = ''
            if (file) void inspect(file)
          }} />
        </label>
        {report || error || reading
          ? <button className="quiet-button" type="button" onClick={clear}>清除报告</button>
          : <span>wrp-trial/1 · 最大 8 KiB</span>}
      </div>
      {reading && <p role="status">正在本机检查报告…</p>}
      {error && <p className="trial-warning" role="alert">无法读取报告。请使用体验包生成的完整 JSON，大小不超过 8 KiB。</p>}
      {report && <Results report={report} />}
    </section>
  )
}
