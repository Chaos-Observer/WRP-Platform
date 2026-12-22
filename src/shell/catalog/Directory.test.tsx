import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { PlayableGrid, WorldDirectory } from './Directory'
import { concepts, playable, selectWorlds } from './worlds'

describe('directory preview', () => {
  it('only links directly to the three playable scenes', () => {
    render(
      <MemoryRouter>
        <PlayableGrid />
      </MemoryRouter>,
    )
    expect(screen.getAllByRole('link')).toHaveLength(3)
    for (const entry of playable) {
      expect(screen.getByRole('link', { name: '试玩' + entry.name })).toHaveAttribute(
        'href',
        '/world/' + entry.id,
      )
    }
  })

  it('filters locally by gameplay and id without treating concepts as running nodes', () => {
    expect(selectWorlds('play', ' aLPine ')).toEqual([playable[1]])
    expect(selectWorlds('all', '样本')).toEqual([playable[2]])
    expect(selectWorlds('creative', '')).toEqual([concepts[1], concepts[2]])
    expect(selectWorlds('online', '')).toEqual([])
    expect(new Set([...concepts, ...playable].map((entry) => entry.id)).size).toBe(6)
  })

  it('supports direct filtered navigation, empty results and reset', () => {
    render(
      <MemoryRouter initialEntries={['/worlds?kind=play']}>
        <WorldDirectory />
      </MemoryRouter>,
    )
    expect(screen.getByRole('button', { name: '3D 场景' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getAllByRole('article')).toHaveLength(3)
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '校准' } })
    expect(screen.getByRole('link', { name: '试玩北岭气象站' })).toBeVisible()
    expect(screen.getAllByRole('article')).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: '正在运行' }))
    expect(screen.queryAllByRole('article')).toHaveLength(0)
    expect(screen.getByText('没有实时节点数据')).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: '查看全部世界' }))
    expect(screen.getByRole('searchbox')).toHaveValue('')
    expect(screen.getAllByRole('article')).toHaveLength(6)
    for (const entry of concepts) {
      const card = screen.getByRole('heading', { name: entry.name }).closest('article')!
      expect(within(card).queryByRole('link')).toBeNull()
      expect(within(card).getByText(/暂未开放/)).toBeVisible()
    }
  })
})
