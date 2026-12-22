import { expect, test } from '@playwright/test'

test('built portal enforces production headers and refuses inline scripts and remote connections', async ({ page }) => {
  const response = await page.goto('/account')
  expect(response?.status()).toBe(200)
  const headers = response!.headers()
  expect(headers['content-security-policy']).toContain("script-src 'self'")
  expect(headers['content-security-policy']).toContain("frame-ancestors 'none'")
  expect(headers['x-frame-options']).toBe('DENY')
  expect(headers['referrer-policy']).toBe('no-referrer')
  expect(headers['x-content-type-options']).toBe('nosniff')
  expect(headers['cross-origin-resource-policy']).toBe('same-origin')
  expect(headers['permissions-policy']).toContain('camera=()')
  expect(headers['cross-origin-opener-policy']).toBe('same-origin')
  await expect(page.getByRole('link', { name: /打开共同世界连接/ })).toBeVisible()
  const result = await page.evaluate(async () => {
    const violations: string[] = []
    document.addEventListener('securitypolicyviolation', event => violations.push(event.effectiveDirective))
    const script = document.createElement('script')
    script.textContent = 'globalThis.__wrp_untrusted_inline_ran = true'
    document.body.append(script)
    try { await fetch('https://example.invalid/wrp-denied', { signal: AbortSignal.timeout(2000) }) } catch { /* CSP must reject before network access. */ }
    await new Promise(done => setTimeout(done, 50))
    const ran = Boolean((globalThis as typeof globalThis & { __wrp_untrusted_inline_ran?: boolean }).__wrp_untrusted_inline_ran)
    script.remove()
    return { ran, violations }
  })
  expect(result.ran).toBe(false)
  expect(result.violations).toContain('script-src-elem')
  expect(result.violations).toContain('connect-src')
})
