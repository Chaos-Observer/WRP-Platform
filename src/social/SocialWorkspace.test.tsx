import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import SocialWorkspace from './SocialWorkspace'
import { SYNTHETIC_ENVELOPE } from '../protocol/social'
const actor = Array(32).fill(1)
const description = { domain: Array(32).fill(5), actor, host_profile: 'social-single-host/1', end_to_end_encryption: false, replicated: false, delivery_receipts: false }
const capability = 'b'.repeat(64)
const response = (value: unknown) => new Response(JSON.stringify(value), { status: 200 })
async function connect() {
  render(<SocialWorkspace />)
  fireEvent.change(screen.getByLabelText('社交本机客户端地址'), { target: { value: 'http://127.0.0.1:9180' } })
  fireEvent.change(screen.getByLabelText('社交私密会话口令'), { target: { value: capability } })
  fireEvent.click(screen.getByRole('button', { name: '验证并连接社交节点' }))
  await screen.findByText('SOCIAL NODE CONNECTED')
  fireEvent.change(screen.getByLabelText('目标主体标识'), { target: { value: '02'.repeat(32) } })
}
beforeEach(() => { sessionStorage.clear(); localStorage.clear() })
afterEach(() => vi.unstubAllGlobals())
describe('connected social workspace', () => {
  it('persists the exact original operation before forwarding while keeping capability in memory', async () => {
    let request: unknown
    vi.stubGlobal('fetch', vi.fn(async (url, init) => {
      if (String(url).endsWith('/session')) return response({ profile: 'wrp-social-companion/1', description, expires_in_seconds: 1800 })
      request = JSON.parse(String(init.body))
      expect(sessionStorage.length).toBe(1)
      return response({ Accepted: { replayed: false } })
    }))
    await connect()
    fireEvent.click(screen.getByRole('button', { name: '关注目标' }))
    await waitFor(() => expect(screen.getByTestId('social-status')).toHaveTextContent('宿主已接受'))
    expect(request).toMatchObject({ request: { Submit: { profile: 'social-single-host/1', command: { Follow: Array(32).fill(2) } } } })
    expect(sessionStorage.length).toBe(0)
    expect(Object.values(localStorage).some(value => value.includes(capability))).toBe(false)
    expect(screen.queryByLabelText('社交私密会话口令')).not.toBeInTheDocument()
  })
  it('keeps missing lookup pending and retries exact bytes without allowing a second mutation', async () => {
    const bodies: string[] = []
    let attempt = 0
    vi.stubGlobal('fetch', vi.fn(async (url, init) => {
      if (String(url).endsWith('/session')) return response({ profile: 'wrp-social-companion/1', description, expires_in_seconds: 1800 })
      bodies.push(String(init.body))
      if (attempt++ === 0) throw new Error('ack lost')
      return response(attempt === 2 ? { Found: false } : { Accepted: { replayed: true } })
    }))
    await connect()
    fireEvent.click(screen.getByRole('button', { name: '关注目标' }))
    await screen.findByRole('alert')
    expect(screen.getByRole('button', { name: '屏蔽目标' })).toBeDisabled()
    expect(Object.values(sessionStorage).some(value => value.includes(capability))).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: '查询原社交操作' }))
    await waitFor(() => expect(screen.getByTestId('social-status')).toHaveTextContent('尚未找到接受记录'))
    expect(screen.getByText('原操作等待确认')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '按原字节重试社交操作' }))
    await waitFor(() => expect(screen.queryByText('原操作等待确认')).not.toBeInTheDocument())
    expect(bodies[2]).toBe(bodies[0])
    expect(sessionStorage.length).toBe(0)
  })
  it('clears the displayed mailbox before reading after revocation', async () => {
    let reads = 0
    vi.stubGlobal('fetch', vi.fn(async url => {
      if (String(url).endsWith('/session')) return response({ profile: 'wrp-social-companion/1', description, expires_in_seconds: 1800 })
      if (reads++ === 0) return response({ Page: { cursor: { actor, scope: 'Direct', generation: '0', position: '1' }, messages: [{ position: '1', sender: Array(32).fill(2), audience: { Direct: actor }, envelope_base64: SYNTHETIC_ENVELOPE }] } })
      return response({ Rejected: 'Forbidden' })
    }))
    await connect()
    fireEvent.click(screen.getByRole('button', { name: '从头读取邮箱' }))
    await screen.findByTestId('social-mailbox')
    fireEvent.click(screen.getByRole('button', { name: '从头读取邮箱' }))
    await screen.findByRole('alert')
    expect(screen.queryByTestId('social-mailbox')).not.toBeInTheDocument()
  })
})
