import { useEffect, useRef, useState } from 'react'
import { NavLink } from 'react-router-dom'
import { devices, inspectZip, releaseInfo, repository, type Archive, type Outcome, type Release, type Target } from './catalog'
import { published } from './release'
import './download.css'

const notices: Record<Outcome, string> = {
  'wrong-size': '大小不符。请检查系统架构和下载进度，暂时不要运行。',
  different: '摘要不符。不要运行此文件，请从已核验的发布页重新下载。',
  match: '文件与本页记录的 SHA-256 一致。解压前还应独立核对发布来源。',
  unavailable: '当前环境无法在浏览器内计算摘要，请在 HTTPS 页面、本机回环或系统工具中核对。',
  unreadable: '读取文件失败。请重新选择完整 ZIP，或使用系统工具核对。',
}

function ArchiveCheck({ expected }: { expected: Archive }) {
  const [state, setState] = useState<Outcome | 'checking' | null>(null)
  const sequence = useRef(0)
  useEffect(() => () => { sequence.current++ }, [])
  async function check(file: File) {
    const id = ++sequence.current
    setState('checking')
    const result = await inspectZip(file, expected)
    if (sequence.current === id) setState(result)
  }
  return (
    <div className="kit-check">
      <div>
        <h3>核对下载文件</h3>
        <p>只在本机计算 SHA-256。不会上传、解压或运行文件。</p>
      </div>
      <label className="kit-picker">
        {state === 'checking' ? '正在核对…' : '选择 ZIP 文件'}
        <input aria-label="选择 ZIP 文件" type="file" accept=".zip,application/zip" disabled={state === 'checking'}
          onChange={event => {
            const file = event.currentTarget.files?.[0]
            event.currentTarget.value = ''
            if (file) void check(file)
          }} />
      </label>
      {state && state !== 'checking' &&
        <p className={state === 'match' ? 'kit-confirmed' : 'kit-warning'}
          role={state === 'match' ? 'status' : 'alert'}>{notices[state]}</p>}
      <details>
        <summary>查看参考摘要和文件大小</summary>
        <code>{expected.sha256}</code>
        <p>{expected.bytes.toLocaleString('zh-CN')} 字节</p>
      </details>
    </div>
  )
}

function Voters() {
  return (
    <svg className="kit-figure" viewBox="0 0 360 168" aria-hidden="true">
      <defs>
        <linearGradient id="kit-link" x1="0%" y1="0%" x2="95%" y2="100%">
          <stop stopColor="#b5a0ff"/><stop offset="1" stopColor="#6bddd3"/>
        </linearGradient>
      </defs>
      {[0, 1, 2, 3, 4].map(group => (
        <g key={group} transform={'translate(' + (39 + 70 * group) + ' 84)'}>
          <path d="M0 -52 L-22 34 L22 34 Z" fill="none" stroke="url(#kit-link)" strokeWidth="1.6"/>
          <path d="M0 -52 V34" stroke="#9587cc" opacity=".6" strokeDasharray="3 5"/>
          {[[0, -52], [-22, 34], [22, 34]].map(([x, y]) =>
            <g key={x}>
              <circle cx={x} cy={y} r="12" fill={group === 2 ? '#7ddfd0' : '#b4a1ff'} opacity=".13"/>
              <circle cx={x} cy={y} r="5" fill={y < 0 ? '#cbbbff' : '#80e7d4'}/>
            </g>
          )}
          <text y="64" textAnchor="middle" fill="#b9c0da" fontSize="11">
            {['海岸', '雪山', '环礁', '资产', '社交'][group]}
          </text>
        </g>
      ))}
    </svg>
  )
}

export function DownloadPage({ release }: { release: Release | null }) {
  const [target, setTarget] = useState<Target>('win-x64')
  const device = devices.find(item => item.id === target)!
  const archive = release && releaseInfo(release, target)
  const windows = target === 'win-x64'
  return (
    <div className="kit">
      <header className="kit-intro">
        <div>
          <span className="eyebrow">WRP · CONTROLLED PREVIEW</span>
          <h1>下载客户端</h1>
          <p>一台电脑，两个探索者。启动五组独立服务，在海岸交接样本、共同观测雪山，或把合金交给同伴。</p>
          <NavLink to="/worlds">只想先看看？在浏览器中试玩 →</NavLink>
        </div>
        <figure><Voters /><figcaption>五个服务 · 每组三个投票进程 · 单机运行</figcaption></figure>
      </header>
      <div className="kit-columns">
        <section className="kit-box">
          <div className="kit-heading">
            <h2>选择体验包</h2>
            <span>{release ? release.version : '等待发布'}</span>
          </div>
          <fieldset>
            <legend>操作系统与处理器</legend>
            {devices.map(entry =>
              <label className="kit-device" key={entry.id}>
                <input type="radio" name="platform" checked={target === entry.id} onChange={() => setTarget(entry.id)} />
                <span>{entry.os} <b>{entry.architecture}</b></span>
                <small>{entry.label}</small>
              </label>
            )}
          </fieldset>
          {archive ? <>
            <a className="kit-download" href={archive.url} rel="noreferrer">
              <strong>下载 {device.os} {device.architecture}</strong>
              <span>ZIP · {(archive.bytes / 1048576).toFixed(1)} MiB　↓</span>
            </a>
            <div className="kit-meta"><span>含网页和原生程序</span><a href={archive.release} rel="noreferrer">全部文件与源码 ↗</a></div>
            <ArchiveCheck key={target} expected={archive} />
          </> : <p className="kit-pending">组合包核验完成后会在这里提供下载。<a href={repository + '/releases'} rel="noreferrer">查看 GitHub 发布记录 ↗</a></p>}
        </section>
        <section className="kit-instructions">
          <h2>首次运行</h2>
          <ol>
            <li>
              <h3>核对来源，解压到新目录</h3>
              <p>程序尚未签名。请使用受信任的 GitHub 发布记录核对文件与构建来源，保留完整目录结构。</p>
              {archive && <details>
                <summary>使用 GitHub CLI 验证构建来源</summary>
                <p>在下载目录中使用以下命令，验证失败时请停止。</p>
                <code>{archive.proof}</code>
              </details>}
            </li>
            <li>
              <h3>{windows ? '双击启动脚本' : '在解压目录打开终端'}</h3>
              <p>五组服务使用 <code>{windows ? 'Suite.cmd' : './bin/wrp-trial suite'}</code>。只体验海岸时可用 <code>{windows ? 'Play.cmd' : './bin/wrp-trial play'}</code>。</p>
            </li>
            <li>
              <h3>在两个标签页选择不同角色</h3>
              <p>打开终端显示的本机地址。终端保持运行，回车结束。最长 30 分钟，结束后临时身份和进度会被清理。</p>
            </li>
          </ol>
          <div className="kit-report">
            <h3>检查副本恢复</h3>
            <p>运行 <code>{windows ? 'Check.cmd' : './bin/wrp-trial check --report ../result.json'}</code>，用生成的 JSON 查看结果。</p>
            <NavLink to="/account#trial-report">打开本机报告工具 →</NavLink>
          </div>
        </section>
      </div>
      <p className="kit-scope">此体验使用临时测试数据。请勿导入真实资产、私钥或私人消息，也不要将端口暴露到公网。跨设备组网需要单独配置与验收。</p>
    </div>
  )
}

export default function Download() {
  return <DownloadPage release={published} />
}
