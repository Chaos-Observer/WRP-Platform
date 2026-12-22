import { render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import App from './App'

function renderAt(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('WRP platform shell', () => {
  it('shows world discovery without claiming the preview directory is live', () => {
    renderAt('/worlds')
    expect(screen.getByRole('heading', { name: '发现世界' })).toBeInTheDocument()
    expect(screen.getByText(/目录预览模式/)).toBeInTheDocument()
    expect(screen.getByText('门户目录')).toBeInTheDocument()
    expect(screen.getByText(/当前没有实际节点、运行人数或实时状态/)).toBeInTheDocument()
  })

  it('explains the missing trusted-node identity contract', () => {
    renderAt('/account')
    expect(screen.getByRole('heading', { name: '连接你的节点' })).toBeInTheDocument()
    expect(screen.getByText(/尚未完成/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /打开共同世界连接/ })).toHaveAttribute('href', '/world/helios')
    expect(screen.getByRole('link', { name: /下载 WRP Link/ })).toHaveAttribute(
      'href',
      'https://github.com/Chaos-Observer/WRP/releases/tag/wrp-link-v0.1.0-alpha.2',
    )
    expect(screen.getByRole('link', { name: /在沧海环礁载入检查点/ })).toHaveAttribute(
      'href',
      '/world/pelagos',
    )
    expect(screen.getByRole('link', { name: /进入账户共同调查/ })).toHaveAttribute(
      'href', '/world/pelagos?connect=account',
    )
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
  })

  it('connects the inbox to a user-owned social companion while disclosing encryption limits', async () => {
    renderAt('/inbox')
    expect(await screen.findByRole('heading', { name: '社区与消息' })).toBeInTheDocument()
    expect(
      screen.getByText(/支持独立单宿主或静态多数派复制组。尚无联邦、设备恢复和端到端加密/),
    ).toBeInTheDocument()
    expect(screen.getByLabelText('社交本机客户端地址')).toBeInTheDocument()
    expect(screen.getByLabelText('社交私密会话口令')).toHaveAttribute('type', 'password')
    expect(screen.getByText(/托管节点可以读取信封字节/)).toBeInTheDocument()
  })
  it('keeps community authority on the selected Rust node', async () => {
    renderAt('/community')
    expect(await screen.findByRole('heading', { name: '社区与消息' })).toBeInTheDocument()
    expect(screen.getByText(/关系、邀请和邮箱由你选择的 Rust 社交节点维护/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '发送合成私信测试' })).not.toBeInTheDocument()
  })
})
