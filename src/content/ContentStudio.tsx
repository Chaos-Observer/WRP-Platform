import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { pelagosPackage } from '../worlds/pelagos/pelagos'
import { verifyLocalContentPackage } from './manifest'
import type { LocalContentFile, VerifiedLocalContent } from './manifest'

export default function ContentStudio() {
  const folder = useRef<HTMLInputElement>(null)
  const generation = useRef(0)
  const [files, setFiles] = useState<LocalContentFile[]>([])
  const [expected, setExpected] = useState('')
  const [result, setResult] = useState<VerifiedLocalContent | null>(null)
  const [notice, setNotice] = useState('选择内容文件夹或同级文件。所有校验仅在当前浏览器进行。')
  const [busy, setBusy] = useState(false)
  const [region, setRegion] = useState<number>()
  useEffect(() => {
    folder.current?.setAttribute('webkitdirectory', '')
    return () => { generation.current++ }
  }, [])
  function select(selection: FileList | null) {
    generation.current++
    setBusy(false)
    setResult(null)
    if (selection && selection.length > 513) {
      setFiles([])
      setNotice('最多选择一份清单和 512 项资源。')
      return
    }
    const chosen = Array.from(selection ?? [])
    const mapped = chosen.map(file => ({
      path: file.webkitRelativePath ? file.webkitRelativePath.split('/').slice(1).join('/') : file.name,
      size: file.size,
      arrayBuffer: () => file.arrayBuffer(),
    }))
    setFiles(mapped)
    setNotice(`已选择 ${chosen.length} 个文件，尚未校验。`)
  }
  async function inspect() {
    const current = ++generation.current
    setBusy(true)
    setResult(null)
    setNotice('正在核对清单、路径、预算和全部资源摘要…')
    try {
      const verified = await verifyLocalContentPackage(files, expected)
      // Regenerate known scenes locally. Never dispatch to imported code.
      let seed: number | undefined
      const match = /^pelagos-v1-(0|[1-9][0-9]{0,9})$/.exec(verified.manifest.package)
      if (match && Number(match[1]) <= 0xffffffff) {
        const candidate = Number(match[1])
        if ((await pelagosPackage(candidate)).digest === verified.digest) seed = candidate
      }
      if (generation.current === current) {
        setRegion(seed)
        setResult(verified)
        setNotice('内容字节校验通过。尚未加载、执行、上传或发布任何内容。')
      }
    } catch (error) {
      const message = error instanceof Error && error.name === 'Error' ? error.message : '请检查清单格式、字段和资源预算。'
      if (generation.current === current) setNotice('校验未通过 · '+message)
    } finally { if (generation.current === current) setBusy(false) }
  }
  return <section className="content-studio">
    <header className="page-intro"><span className="eyebrow">CREATOR STUDIO · LOCAL CONTENT</span>
      <h1>创作内容校验</h1><p>使用开放清单核对世界场景与静态资源。此功能可随门户静态部署，操作不依赖官方账户、上传服务或中心目录。</p>
    </header>
    <section className="connect-card"><h2>检查本地内容包</h2>
      <p>根目录包含 manifest.json。资源支持场景 JSON、GLB、PNG 与 WebP，保留原有子目录。单项上限 64 MiB，资源总量上限 256 MiB，最多 512 项。</p>
      <div className="content-selectors">
        <label>选择内容文件夹<input disabled={busy} ref={folder} type="file" multiple aria-label="选择内容文件夹" onChange={event => select(event.target.files)}/></label>
        <label>选择同级文件<input disabled={busy} type="file" multiple aria-label="选择同级内容文件" onChange={event => select(event.target.files)}/></label>
        <label>预期清单摘要（可选）<input disabled={busy} type="text" aria-label="预期清单摘要" value={expected} autoComplete="off" spellCheck={false} placeholder="从独立可信渠道获得的 64 位小写 SHA-256" onChange={event => {
          generation.current++; setBusy(false); setExpected(event.target.value); setResult(null)
          setNotice('预期摘要已更改，需要重新校验。')
        }}/></label>
      </div>
      <button className="primary-button" disabled={busy || files.length === 0} onClick={() => void inspect()}>{busy ? '正在校验…' : '校验内容包'}</button>
      <p role="status" aria-live="polite">{notice}</p>
      {result && <section className="content-result" aria-label="内容校验结果"><h3>{result.manifest.package}</h3>
        {region !== undefined && <Link className="primary-button" to={'/world/pelagos?seed='+region}>从种子重建环礁</Link>}
        <dl><dt>内容清单摘要</dt><dd><code>{result.digest}</code></dd><dt>资源数量与字节数</dt><dd>{result.manifest.files.length} 项 · {result.totalBytes} 字节</dd>
          <dt>入口</dt><dd>{result.manifest.entry}</dd><dt>清单声明的许可</dt><dd>{result.manifest.license}</dd></dl>
        <p>{result.matchedExpectedDigest ? '已匹配手动提供的预期摘要。其来源可信度仍由你独立确认。' : '未提供独立预期摘要。本次结果仅表示资源与自带清单一致。'}</p>
        <ul aria-label="通过校验的资源">{result.manifest.files.map(file => <li key={file.path}><code>{file.path}</code> · {file.kind} · {file.bytes} 字节</li>)}</ul>
      </section>}
    </section>
    <aside className="notice-panel"><span aria-hidden="true">ⓘ</span><p><strong>当前能力边界</strong> 校验不会解析 3D 文件、打开资源链接、执行脚本、解压归档或修改共享世界。摘要通过无法保证内容无害、作者可信或许可有效。签名发布、来源验证、解析器沙箱、资源分发和节点导入仍待实现。</p></aside>
  </section>
}
