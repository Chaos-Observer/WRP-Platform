// Never publish Playwright traces, page text, locals, raw errors or request
// bodies from the two-player and connected-node fixtures.
import { basename } from 'node:path'

function scenario(file) {
  const name = basename(file ?? '')
  return /^[a-z-]+\.spec\.ts$/.test(name) ? name : 'browser'
}

function lastFailure(steps) {
  for (const step of [...steps].reverse()) {
    if (step.error || step.duration < 0) return lastFailure(step.steps) ?? step
  }
}

function category(error) {
  const message = error?.message ?? ''
  if (/timeout|deadline|timed out/i.test(message)) return 'deadline'
  if (/exited before readiness|fixture readiness/.test(message)) return 'native-startup'
  if (/Command failed|spawnSync/.test(message)) return 'native-command'
  if (/strict mode violation/i.test(message)) return 'ambiguous-locator'
  if (/browser.*closed|crash/i.test(message)) return 'browser-exit'
  if (/expect\(/.test(message)) return 'assertion'
  return 'unexpected-error'
}

export default class BrowserReporter {
  printsToStdio() { return true }

  onTestEnd(test, result) {
    const name = scenario(test.location.file)
    const elapsed = Math.ceil(result.duration / 1000)
    if (result.status === 'passed' || result.status === 'skipped') {
      console.log(`${name}:${test.location.line} ${result.status} (${elapsed}s)`)
      return
    }
    const step = lastFailure(result.steps)
    const line = [result.error?.location, step?.location, test.location]
      .find(location => scenario(location?.file) === name)?.line
    const stepType = step?.category?.replace(/[^a-zA-Z.]/g, '') ?? 'unknown'
    console.log(`::error::${name}:${Number(line)} ${result.status} (${elapsed}s) ${category(result.error)}, step ${stepType}`)
  }

  onError(error) {
    console.log(`::error::Browser runner ${category(error)}`)
  }
}
