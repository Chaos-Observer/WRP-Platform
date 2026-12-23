// Offline comparison with the output of WRP's independent GitHub verification.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createReadStream, lstatSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { devices, releaseInfo, repository } from '../src/shell/download/catalog.ts'
import { published } from '../src/shell/download/release.ts'

const usage = 'Usage: pnpm verify:downloads PATH_TO_AUDIT_DIRECTORY'
if (process.argv.slice(2).includes('--help')) {
  console.log(usage)
  process.exit(0)
}
if (process.argv.length !== 3) {
  console.error(usage)
  process.exit(2)
}
if (!published) {
  console.error('No independently verified preview release is registered in the portal yet.')
  process.exit(2)
}
const dir = resolve(process.argv[2])
const regular = (file, max) => {
  const stat = lstatSync(file)
  assert(stat.isFile() && stat.size > 0 && stat.size <= max, 'Expected a bounded regular file')
  return stat.size
}
const input = join(dir, 'audit.json')
regular(input, 128 * 1024)
const audit = JSON.parse(readFileSync(input, 'utf8'))
assert.equal(audit.schema, 'wrp-github-preview-audit/1')
assert.equal(audit.github_build_provenance, true)
assert.equal(audit.application_signed, false)
assert.equal(audit.workflow, 'Chaos-Observer/WRP/.github/workflows/preview.yml')
assert.equal(audit.version, published.version)
assert.equal(audit.tag, 'wrp-preview-v' + published.version)
assert.match(audit.tag_object, /^[a-f0-9]{40}$/)
assert.equal(audit.release, repository + '/releases/tag/' + audit.tag)
assert.deepEqual(audit.sources, { WRP: published.core, 'WRP-Platform': published.portal })
assert.equal(Object.keys(audit.assets).length, 16)
for (const { id } of devices) {
  const kit = releaseInfo(published, id)
  assert.deepEqual(audit.assets[kit.name], { bytes: kit.bytes, sha256: kit.sha256 })
  const file = join(dir, 'assets', kit.name)
  assert.equal(regular(file, kit.bytes), kit.bytes)
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(file)) hash.update(chunk)
  assert.equal(hash.digest('hex'), kit.sha256)
  console.log('PASS', id, kit.bytes, 'bytes', kit.sha256)
}
console.log('PASS Portal inventory and all three local ZIPs match the supplied GitHub audit.')
