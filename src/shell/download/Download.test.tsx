import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'

import { DownloadPage } from './Download'
import { devices, inspectZip, maxBytes, releaseInfo, type Release } from './catalog'
import { published } from './release'

const fixture: Release = {
  version: '0.1.0-alpha.12',
  core: 'a'.repeat(40),
  portal: 'b'.repeat(40),
  archives: {
    'win-x64': { bytes: 3, sha256: '01'.repeat(32) },
    'linux-x64': { bytes: 4, sha256: '02'.repeat(32) },
    'linux-arm64': { bytes: 5, sha256: '03'.repeat(32) },
  },
}

const expected = fixture.archives['win-x64']

function mount(release: Release | null) {
  return render(<MemoryRouter><DownloadPage release={release} /></MemoryRouter>)
}

describe('controlled preview distribution', () => {
  it('pins archive names, version and signer workflow on every platform', () => {
    for (const info of published ? [fixture, published] : [fixture]) {
      for (const { id } of devices) {
        const archive = releaseInfo(info, id)
        expect(archive.name).toBe('WRP-' + info.version + '-controlled-preview-unsigned-' + id + '.zip')
        expect(archive.url).toBe('https://github.com/Chaos-Observer/WRP/releases/download/wrp-preview-v' + info.version + '/' + archive.name)
        expect(archive.proof).toContain('--source-digest ' + info.core)
        expect(archive.proof).toContain('--deny-self-hosted-runners')
        expect(archive.proof).toContain('--signer-workflow Chaos-Observer/WRP/.github/workflows/preview.yml')
      }
    }
  })

  it('does not render a guessed link or local file picker before publication', () => {
    mount(null)
    expect(screen.getByText('等待发布')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /下载 Windows/ })).toBeNull()
    expect(screen.queryByLabelText('选择 ZIP 文件')).toBeNull()
  })

  it('does not allow invalid or ambiguous archive identities', () => {
    const archives = fixture.archives
    for (const bad of [
      { version: '../../other' }, { core: 'g'.repeat(40) }, { portal: 'dev' },
      { archives: { ...archives, 'linux-x64': expected } },
      { archives: { ...archives, 'linux-x64': { ...expected, bytes: 0 } } },
      { archives: { ...archives, 'linux-x64': { bytes: 100, sha256: 'missing' } } },
    ]) expect(() => releaseInfo({ ...fixture, ...bad }, 'win-x64')).toThrow()
  })

  it('rejects mismatched sizes without reading the file', async () => {
    const read = vi.fn()
    for (const size of [0, 1, maxBytes + 1, NaN])
      expect(await inspectZip({ size, arrayBuffer: read }, expected)).toBe('wrong-size')
    expect(await inspectZip({ size: maxBytes + 1, arrayBuffer: read }, { ...expected, bytes: maxBytes + 1 })).toBe('wrong-size')
    expect(read).not.toHaveBeenCalled()
  })

  it('distinguishes digest mismatch from unavailable crypto or a read failure', async () => {
    const fake = { size: 3, arrayBuffer: async () => new ArrayBuffer(3) }
    const digest = vi.fn().mockResolvedValueOnce(new Uint8Array(32).fill(1).buffer)
      .mockResolvedValueOnce(new Uint8Array(32).fill(2).buffer)
    const crypto = { subtle: { digest } as unknown as SubtleCrypto }
    expect(await inspectZip(fake, expected, crypto)).toBe('match')
    expect(await inspectZip(fake, expected, crypto)).toBe('different')
    expect(await inspectZip(fake, expected, { subtle: {} as SubtleCrypto })).toBe('unavailable')
    expect(await inspectZip({ ...fake, arrayBuffer: async () => new ArrayBuffer(2) }, expected, crypto)).toBe('wrong-size')
    expect(await inspectZip({ ...fake, arrayBuffer: async () => { throw Error('private data') } }, expected, crypto)).toBe('unreadable')
    expect(digest).toHaveBeenCalledTimes(2)
    expect(digest).toHaveBeenCalledWith('SHA-256', expect.any(ArrayBuffer))
  })

  it('switches instructions and discards stale asynchronous results', async () => {
    let resolve!: (value: ArrayBuffer) => void
    const result = new Promise<ArrayBuffer>(done => { resolve = done })
    vi.stubGlobal('crypto', { subtle: { digest: () => result } })
    try {
      mount(fixture)
      expect(screen.getByText('Suite.cmd')).toBeVisible()
      fireEvent.change(screen.getByLabelText('选择 ZIP 文件'), { target: { files: [{ size: 3, arrayBuffer: async () => new ArrayBuffer(3) }] } })
      await screen.findByText('正在核对…')
      fireEvent.click(screen.getByRole('radio', { name: /Linux ARM64/ }))
      expect(screen.getByText('./bin/wrp-trial suite')).toBeVisible()
      expect(screen.getByRole('link', { name: /下载 Linux ARM64/ })).toHaveAttribute('href', releaseInfo(fixture, 'linux-arm64').url)
      await act(async () => resolve(new Uint8Array(32).fill(1).buffer))
      expect(screen.queryByText(/文件与本页记录的/)).toBeNull()
      fireEvent.change(screen.getByLabelText('选择 ZIP 文件'), { target: { files: [{ size: 2 }] } })
      expect(await screen.findByRole('alert')).toHaveTextContent('大小不符')
      fireEvent.click(screen.getByRole('radio', { name: /Windows/ }))
      expect(screen.queryByRole('alert')).toBeNull()
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
