import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { productionHeaders } from './headers'

describe('production portal policy', () => {
  it('keeps the operator header manifest and Caddy example aligned', () => {
    const manifest = JSON.parse(readFileSync('deploy/headers.json', 'utf8'))
    const example = readFileSync('deploy/Caddyfile.example', 'utf8')
    expect(manifest).toEqual(productionHeaders)
    for (const [name, value] of Object.entries(productionHeaders)) expect(example).toContain(`${name} "${value}"`)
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
