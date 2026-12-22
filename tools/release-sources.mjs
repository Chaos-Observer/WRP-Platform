import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

function inspect(relative, override) {
  const cwd = fileURLToPath(new URL(relative, import.meta.url))
  const git = (...args) => spawnSync('git', args, { cwd, encoding: 'utf8', windowsHide: true })
  const head = git('rev-parse', '--verify', 'HEAD')
  const revision = head.status === 0 ? head.stdout.trim() : override
  assert.match(revision ?? '', /^[0-9a-f]{40}$/, 'Require a Git checkout or an explicit source revision for ' + relative)
  if (override) assert.equal(override, revision, 'Configured revision differs from checkout')
  if (head.status !== 0) return { revision, state: 'external' }
  const status = git('status', '--porcelain=v1', '-uno')
  assert.equal(status.status, 0, 'Unable to inspect Git source state')
  const untracked = git('ls-files', '--others', '--exclude-standard')
  assert.equal(untracked.status, 0, 'Unable to inspect untracked source inputs')
  return { revision, state: status.stdout || untracked.stdout ? 'modified' : 'clean' }
}

export function sourceInventory() {
  const platform = inspect('../', process.env.WRP_PLATFORM_SOURCE_REVISION)
  const core = inspect('../../WRP/', process.env.WRP_CORE_SOURCE_REVISION)
  return {
    sources: { 'WRP-Platform': platform.revision, WRP: core.revision },
    sourceState: { 'WRP-Platform': platform.state, WRP: core.state },
  }
}
