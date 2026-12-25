import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import PlatformConsole from './PlatformConsole'

afterEach(() => vi.restoreAllMocks())

describe('static platform workbench preview', () => {
  it('keeps the portal honest before a node is selected', () => {
    render(<MemoryRouter><PlatformConsole /></MemoryRouter>)
    expect(screen.getByRole('heading', { name: '运行工作台' })).toBeInTheDocument()
    expect(screen.getByText('0 / 3 已验证')).toBeInTheDocument()
    expect(screen.getAllByText('未连接')).toHaveLength(3)
    expect(screen.getByText('没有把离线目录算作在线节点')).toBeInTheDocument()
    expect(screen.getByText(/当前账户、设备、节点、世界域/)).toBeInTheDocument()
    expect(screen.getByText(/视觉预测不会写入世界状态/)).toBeInTheDocument()
  })

  it('records a page-local endpoint intent without claiming network verification', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    render(<MemoryRouter><PlatformConsole /></MemoryRouter>)
    fireEvent.click(screen.getAllByRole('button', { name: '记录连接意图' })[1])
    expect(screen.getByText(/该静态预览不会解析或验证/)).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('公网 IPv6 / EndpointDescriptor'), { target: { value: '[2001:db8::1]:4433' } })
    fireEvent.click(screen.getAllByRole('button', { name: '记录连接意图' })[1])
    expect(screen.getByText(/没有连接节点，也没有验证 EndpointDescriptor/)).toBeInTheDocument()
    expect(screen.getByText(/2001:db8::1/)).toBeInTheDocument()
    expect(screen.getByText('0 / 3 已验证')).toBeInTheDocument()
    expect(screen.getByText('意图已记录')).toBeInTheDocument()
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('never marks a local companion as verified after only recording an intent', () => {
    render(<MemoryRouter><PlatformConsole /></MemoryRouter>)
    fireEvent.click(screen.getAllByRole('button', { name: '记录连接意图' })[0])
    expect(screen.getByText('0 / 3 已验证')).toBeInTheDocument()
    expect(screen.getByText(/没有建立伴随客户端会话/)).toBeInTheDocument()
    expect(screen.getByText('意图已记录')).toBeInTheDocument()
    expect(screen.getByText('本机伴随客户端')).toBeInTheDocument()
    expect(screen.getByText(/公网 IPv6、QUIC 直连和中继是目标路径/)).toBeInTheDocument()
  })
})
