// Create deterministic SHA-256 provenance for the exact static upload directory.
import { sourceInventory } from './release-sources.mjs'
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const dist = resolve(root, 'dist')
const packageInfo = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'))
const files = readdirSync(dist, { recursive: true, withFileTypes: true })
  .filter(entry => !entry.isDirectory() && !(entry.isFile() && entry.name === 'release-manifest.json' &&
    resolve(entry.parentPath) === dist))
  .map(entry => {
    if (!entry.isFile()) throw Error('Refuse non-regular release input')
    const path = relative(dist, resolve(entry.parentPath, entry.name)).replaceAll('\\', '/')
    if (path === 'release-manifest.json' || path.startsWith('../') || path.includes('/../'))
      throw Error('Invalid release path ' + path)
    const bytes = readFileSync(resolve(dist, path))
    return { path, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') }
  })
  .sort((a, b) => a.path.localeCompare(b.path, 'en'))
const manifest = {
  schema: 'wrp-static-web-release/1',
  trialProfiles: ['wrp-local-trial/1', 'wrp-local-suite/2'],
  version: packageInfo.version,
  ...sourceInventory(),
  built: 'client-asset-inventory-only',
  signed: false,
  files,
}
writeFileSync(resolve(dist, 'release-manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8')
console.log('Wrote release manifest for', files.length, 'static files')
