import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import PlatformConsole from './PlatformConsole'

describe('platform runtime workbench', () => {
  it('keeps the portal honest before a node is selected', () => {
    render(<MemoryRouter><PlatformConsole /></MemoryRouter>)
    expect(screen.getByRole('heading', { name: '运行工作台' })).toBeInTheDocument()
    expect(screen.getByText('0 / 3 已验证')).toBeInTheDocument()
    expect(screen.getByText('未连接')).toBeInTheDocument()
    expect(screen.getByText('没有把离线目录算作在线节点')).toBeInTheDocument()
    expect(screen.getByText(/视觉预测不会写入世界状态/)).toBeInTheDocument()
  })

  it('requires an endpoint before saving a public IPv6 connection intent', () => {
    render(<MemoryRouter><PlatformConsole /></MemoryRouter>)
    fireEvent.click(screen.getAllByRole('button', { name: '请求连接' })[1])
    expect(screen.getByText(/请先输入节点的 IPv6/)).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('公网 IPv6 / EndpointDescriptor'), { target: { value: '[2001:db8::1]:4433' } })
    fireEvent.click(screen.getAllByRole('button', { name: '请求连接' })[1])
    expect(screen.getByText(/已保存连接意图/)).toBeInTheDocument()
    expect(screen.getByText(/2001:db8::1/)).toBeInTheDocument()
    expect(screen.getByText('0 / 3 已验证')).toBeInTheDocument()
  })

  it('marks only the local companion after a local handshake intent', () => {
    render(<MemoryRouter><PlatformConsole /></MemoryRouter>)
    fireEvent.click(screen.getAllByRole('button', { name: '请求连接' })[0])
    expect(screen.getByText('1 / 3 已验证')).toBeInTheDocument()
    expect(screen.getByText(/已建立本地连接意图/)).toBeInTheDocument()
    expect(screen.getByText('本机伴随客户端')).toBeInTheDocument()
    expect(screen.getByText(/公网 IPv6、QUIC 直连和中继是可组合的路径/)).toBeInTheDocument()
  })
})
