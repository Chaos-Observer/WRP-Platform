// Check both exact build output and an optional live origin without accessing companions.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { resolve, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { sourceInventory } from './release-sources.mjs'
import { gzipSync } from 'node:zlib'
import { origin, pages, pageTitle } from '../src/shell/routes.ts'
import { devices, releaseInfo } from '../src/shell/download/catalog.ts'
import { published } from '../src/shell/download/release.ts'

if (published) {
  for (const { id } of devices) releaseInfo(published, id)
}

const root = fileURLToPath(new URL('../dist/', import.meta.url))
const read = file => readFileSync(resolve(root, file), 'utf8')
const files = readdirSync(root, { recursive: true, withFileTypes: true })
  .filter(entry => !entry.isDirectory()).map(entry => {
    assert(entry.isFile(), 'A release must contain regular files only')
    return relative(root, resolve(entry.parentPath, entry.name)).replaceAll('\\', '/')
  }).sort((a, b) => a.localeCompare(b, 'en'))
const pagePath = page => page.path === '/' ? 'index.html' : page.path.slice(1) + '/index.html'
const fixed = new Set(['CNAME', '404.html', 'robots.txt', 'sitemap.xml', 'site.webmanifest',
  '_headers', 'sbom.cdx.json', 'THIRD-PARTY-NOTICES.txt', 'wrp.svg', 'wrp-192.png', 'wrp-512.png', 'release-manifest.json', ...pages.map(pagePath)])
for (const name of fixed) assert(files.includes(name), 'Missing release input ' + name)
const immutable = files.filter(name => !fixed.has(name))
for (const name of immutable) {
  assert(/^static\/[\w-]+-[\w-]{8}\.(css|js)$/.test(name), 'Unexpected release file ' + name)
  assert(statSync(resolve(root, name)).size <= 500_000, 'Split large output ' + name)
}
const release = JSON.parse(read('release-manifest.json'))
assert.equal(release.schema, 'wrp-static-web-release/1')
assert.equal(release.version, JSON.parse(readFileSync(resolve(root, '../package.json'), 'utf8')).version)
assert.equal(release.signed, false)
assert.deepEqual(release.trialProfiles, ['wrp-local-trial/1', 'wrp-local-suite/2'])
const inventory = sourceInventory()
assert.deepEqual(release.sources, inventory.sources, 'Rebuild after changing source revisions')
assert.deepEqual(release.sourceState, inventory.sourceState, 'Rebuild after changing source state')
if (process.env.WRP_REQUIRE_CLEAN === '1')
  for (const state of Object.values(release.sourceState)) assert.equal(state, 'clean', 'Checkout must be clean to distribute this build')
const indexedFiles = release.files.map(row => row.path)
const outputFiles = files.filter(name => name !== 'release-manifest.json')
assert.deepEqual(indexedFiles, outputFiles)
assert.equal(new Set(indexedFiles).size, indexedFiles.length)
for (const item of release.files) {
  const bytes = readFileSync(resolve(root, item.path))
  assert.equal(bytes.length, item.bytes, 'Size changed ' + item.path)
  assert.equal(createHash('sha256').update(bytes).digest('hex'), item.sha256, 'Digest changed ' + item.path)
}
const software = JSON.parse(read('sbom.cdx.json'))
assert.equal(software.bomFormat, 'CycloneDX')
const notices = read('THIRD-PARTY-NOTICES.txt')
for (const component of software.components) {
  assert.ok(notices.includes(component.name + ' ' + component.version + ' | ' + component.licenses[0].expression))
  assert.ok(component.purl.startsWith('pkg:npm/'))
}
for (const name of ['react', 'react-dom', 'three', 'zod'])
  assert.ok(software.components.some(entry => entry.name === name), 'Missing bundled package ' + name)
const headerFile = read('_headers')
assert.ok(!headerFile.includes('/static/*') && headerFile.split('\n').filter(line => line.startsWith('/')).length <= 100)
for (const path of immutable)
  assert.ok(headerFile.includes('/' + path + '\n  Cache-Control: public, max-age=31536000, immutable'))
for (const line of ['Content-Security-Policy:', 'X-Content-Type-Options: nosniff',
  'X-Frame-Options: DENY', 'Referrer-Policy: no-referrer', 'Cross-Origin-Opener-Policy: same-origin',
  'Cross-Origin-Resource-Policy: same-origin', 'Permissions-Policy:',
  'Strict-Transport-Security: max-age=31536000', 'Cache-Control: no-cache',
  'Cache-Control: public, max-age=31536000, immutable'])
  assert(headerFile.includes(line), 'Missing provider header ' + line)
const html = read('index.html')
const startup = [...html.matchAll(/(?:src|href)="\/(static\/[^"]+)"/g)].map(match => match[1])
assert(startup.some(path => path.endsWith('.js')) && startup.some(path => path.endsWith('.css')))
assert(!startup.some(path => /three-|groundScene|PlayableWorld|Pelagos/.test(path)), 'World engine must stay lazy')
const startupSize = startup.reduce((size, name) => size + gzipSync(read(name)).length, 0)
assert(startupSize <= 165_000, 'Initial JS and CSS exceed 165 kB compressed')
assert.equal(read('CNAME').trim(), new URL(origin).hostname)
assert(read('robots.txt').includes('Sitemap: ' + origin + '/sitemap.xml'))
assert(read('404.html').includes('noindex,follow'))
for (const icon of JSON.parse(read('site.webmanifest')).icons)
  assert(files.includes(icon.src.slice(1)), 'Missing icon ' + icon.src)
const crawled = [...read('sitemap.xml').matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1])
assert.deepEqual(crawled, pages.filter(page => page.index).map(page => origin + page.path))
for (const page of pages) {
  const entry = read(pagePath(page))
  assert(entry.includes('<title>' + pageTitle(page) + '</title>'), 'Incorrect title ' + page.path)
  assert(entry.includes('rel="canonical" href="' + origin + page.path + '"'))
  assert(entry.includes('name="robots" content="' + (page.index ? 'index' : 'noindex') + ',follow"'))
  assert(!entry.includes('src="/src/') && !entry.includes('http://127.0.0.1'))
  for (const asset of startup) assert(entry.includes('"/' + asset + '"'), 'Mixed release ' + page.path)
}
console.log('PASS', pages.length, 'routes,', immutable.length, 'hashed assets,', startupSize, 'startup bytes (gzip), verified SHA-256 inventory. Source state:', release.sourceState)

const [host, ...other] = process.argv.slice(2)
assert.equal(other.length, 0, 'Use a single origin')
if (host) {
  const url = new URL(host)
  assert(url.href === url.origin + '/' && (url.origin === origin ||
      (url.protocol === 'http:' && ['127.0.0.1','[::1]'].includes(url.hostname))), 'Expected public HTTPS or numeric loopback origin')
  const policy = JSON.parse(readFileSync(new URL('../deploy/headers.json', import.meta.url), 'utf8'))
  async function get(path) {
    const response = await fetch(url.origin + path, { redirect: 'manual', signal: AbortSignal.timeout(10_000) })
    if ([301, 302, 307, 308].includes(response.status)) {
      assert.equal(new URL(response.headers.get('location'), response.url).href, url.origin + path + '/')
      return await fetch(url.origin + path + '/', { redirect: 'error', signal: AbortSignal.timeout(10_000) })
    }
    return response
  }
  const verifyBytes = async (response, name) => {
    const item = release.files.find(entry => entry.path === name)
    assert(item, 'Missing release entry ' + name)
    const bytes = Buffer.from(await response.arrayBuffer())
    assert.equal(bytes.length, item.bytes, name + ' size')
    assert.equal(createHash('sha256').update(bytes).digest('hex'), item.sha256, name + ' digest')
  }
  for (const page of pages) {
    const response = await get(page.path)
    assert.equal(response.status, 200, page.path)
    for (const [key, value] of Object.entries(policy)) assert.equal(response.headers.get(key), value, page.path + ' ' + key)
    if (url.protocol === 'https:') assert.match(response.headers.get('strict-transport-security') ?? '', /max-age=[1-9]\d*/)
    assert.match(response.headers.get('content-type'), /^text\/html/)
    await verifyBytes(response, pagePath(page))
  }
  const deployedManifest = await get('/release-manifest.json')
  assert.equal(deployedManifest.status, 200)
  assert.deepEqual(await deployedManifest.json(), release)
  // Pages consumes upload directives and normalizes index.html URLs.
  // Verify pages by their public route, never by a provider-private filename.
  const publicFiles = release.files.filter(item => !item.path.endsWith('.html') && !['CNAME', '_headers'].includes(item.path))
  for (const { path } of publicFiles) {
    const response = await get('/' + path)
    assert.equal(response.status, 200, path)
    if (path.startsWith('static/')) {
      assert.equal(response.headers.get('cache-control'), 'public, max-age=31536000, immutable', path)
      assert.match(response.headers.get('content-type') ?? '', path.endsWith('.css') ? /^text\/css/ : /^(text|application)\/javascript/)
    }
    await verifyBytes(response, path)
  }
  const absent = await get('/static/wrp-missing.js')
  assert.equal(absent.status, 404, 'Missing scripts must never return HTML with HTTP 200')
  assert.doesNotMatch(absent.headers.get('cache-control') ?? '', /immutable/)
  const notFound = await get('/unknown-route')
  assert.equal(notFound.status, 404)
  await verifyBytes(notFound, '404.html')
  console.log('PASS HTTP routes, missing-file handling and', publicFiles.length, 'public assets at', url.origin)
}
