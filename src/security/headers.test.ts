import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { cloudflareHeaders } from '../../tools/static-site'
import { pages } from '../shell/routes'
import { productionHeaders } from './headers'

describe('production portal policy', () => {
  it('keeps the operator header manifest and both Caddy sites aligned', () => {
    const manifest = JSON.parse(readFileSync('deploy/headers.json', 'utf8'))
    const sites = ['deploy/Caddyfile.example', 'deploy/Caddyfile.openwrp.space'].map(file => readFileSync(file, 'utf8'))
    expect(manifest).toEqual(productionHeaders)
    for (const site of sites) {
      for (const [name, value] of Object.entries(productionHeaders)) expect(site).toContain(name + ' "' + value + '"')
      expect(site).toContain('Strict-Transport-Security "max-age=31536000"')
      expect(site).toContain('header @immutable Cache-Control "public, max-age=31536000, immutable"')
      expect(site).toContain('header @mutable Cache-Control "no-cache"')
      expect(site).toContain('try_files {path}/index.html {path} =404')
    }
    expect(sites[1]).toContain('openwrp.space {')
    expect(readFileSync('public/CNAME', 'utf8').trim()).toBe('openwrp.space')
  })

  it('generates disjoint Cloudflare cache rules with a shared security policy', () => {
    const rules = cloudflareHeaders(['static/app-12345678.js']).trim().split(/\n(?=\/)/)
    const common = rules[0].split('\n')
    expect(common.shift()).toBe('/*')
    for (const [name, value] of Object.entries(productionHeaders)) {
      if (name !== 'Cache-Control') expect(common).toContain('  ' + name + ': ' + value)
    }
    expect(common).toContain('  Strict-Transport-Security: max-age=31536000')
    expect(common.join('\n')).not.toContain('Cache-Control:')
    expect(rules.join('\n')).not.toContain('/static/*')
    expect(rules).toContain('/static/app-12345678.js\n  Cache-Control: public, max-age=31536000, immutable')
    for (const { path } of pages) {
      expect(rules).toContain(path + '\n  Cache-Control: no-cache')
      if (path !== '/') expect(rules).toContain(path + '/\n  Cache-Control: no-cache')
    }
    expect(new Set(rules.map(rule => rule.split('\n')[0])).size).toBe(rules.length)
  })

  it('allows only the selected local browser adapter and same-origin assets', () => {
    const policy = productionHeaders['Content-Security-Policy']
    expect(policy).toContain("connect-src 'self' http://127.0.0.1:*")
    expect(policy).not.toContain("'unsafe-inline'")
    expect(policy).not.toContain("'unsafe-eval'")
    expect(policy).toContain("object-src 'none'")
    expect(policy).toContain("base-uri 'none'")
    expect(productionHeaders['Permissions-Policy']).toContain('microphone=()')
  })
})
