import { describe, expect, it } from 'vitest'
import { missing, origin, pageFor, pages, pageTitle } from './routes'

describe('public route contract', () => {
  it('uses one explicit origin and stable, duplicate-free static paths', () => {
    expect(origin).toBe('https://openwrp.space')
    expect(pages[0].path).toBe('/')
    expect(new Set(pages.map(page => page.path)).size).toBe(pages.length)
    for (const page of pages) {
      expect(page.path.startsWith('/')).toBe(true)
      expect(page.path.startsWith('//')).toBe(false)
      expect(page.path.includes('?')).toBe(false)
      expect(page.description.trim().length).toBeGreaterThan(12)
      expect(pageTitle(page)).toContain(page.name)
    }
  })

  it('normalizes one route slash and avoids indexing account or device views', () => {
    expect(pageFor('/worlds/')).toEqual(pageFor('/worlds'))
    expect(pageFor('/worlds?query')).toBe(missing)
    for (const path of ['/community', '/inbox', '/assets', '/account', '/console'])
      expect(pageFor(path).index).toBe(false)
  })

  it('uses a safe title and noindex metadata for unknown locations', () => {
    expect(pageFor('/off-domain-route')).toBe(missing)
    expect(pageTitle(missing)).toBe('找不到这个页面 · WRP')
  })
})
