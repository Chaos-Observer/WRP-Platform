import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import type { Plugin } from 'vite'
import { webInventory } from './web-inventory'
import { productionHeaders } from '../src/security/headers'
import { missing, origin, pages, pageTitle, type Page } from '../src/shell/routes'

const immutable = 'public, max-age=31536000, immutable'

function htmlFor(template: string, page: Page) {
  const text = (value: string) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;')
  return template
    .replace(/<title>[^<]*<\/title>/, '<title>' + text(pageTitle(page)) + '</title>')
    .replace(/<meta name="description"[^>]*>/, '<meta name="description" content="' + text(page.description) + '" />')
    .replace(/<meta name="robots"[^>]*>/, '<meta name="robots" content="' + (page.index ? 'index' : 'noindex') + ',follow" />')
    .replace(/<link rel="canonical"[^>]*>/, '<link rel="canonical" href="' + origin + page.path + '" />')
}

// Pages joins repeated response headers. Keep mutable and immutable rules disjoint.
export function cloudflareHeaders(files: string[]) {
  const { 'Cache-Control': mutable, ...security } = productionHeaders
  const routes = pages.flatMap(({ path }) => path === '/' ? ['/'] : [path, path + '/'])
  return [
    '/*',
    ...Object.entries(security).map(([name, value]) => '  ' + name + ': ' + value),
    '  Strict-Transport-Security: max-age=31536000',
    ...files.map(file => '/' + file).flatMap(path => [path, '  Cache-Control: ' + immutable]),
    ...[...routes, '/404.html', '/release-manifest.json', '/sbom.cdx.json', '/THIRD-PARTY-NOTICES.txt', '/site.webmanifest', '/robots.txt', '/sitemap.xml']
      .flatMap(path => [path, '  Cache-Control: ' + mutable]),
    '',
  ].join('\n')
}

/** Static hosts can open every route directly with JavaScript redirects disabled. */
export function staticSite(): Plugin {
  let directory: string
  return {
    name: 'wrp-static-routes',
    enforce: 'post',
    configResolved(config) {
      directory = resolve(config.root, config.build.outDir)
    },
    generateBundle(_options, bundle) {
      const moduleIds = Object.values(bundle).flatMap(item => item.type === 'chunk' ? Object.keys(item.modules) : [])
      const { sbom, notices } = webInventory(moduleIds)
      this.emitFile({ type: 'asset', fileName: 'sbom.cdx.json', source: sbom })
      this.emitFile({ type: 'asset', fileName: 'THIRD-PARTY-NOTICES.txt', source: notices })
    },
    writeBundle(_options, bundle) {
      const template = readFileSync(join(directory, 'index.html'), 'utf8')
      for (const page of pages) {
        const path = join(directory, page.path.slice(1), 'index.html')
        mkdirSync(dirname(path), { recursive: true })
        writeFileSync(path, htmlFor(template, page))
      }
      writeFileSync(join(directory, '404.html'), htmlFor(template, missing))
      const files = Object.keys(bundle).filter(name => name.startsWith('static/')).sort()
      writeFileSync(join(directory, '_headers'), cloudflareHeaders(files))
      const urls = pages.filter(page => page.index).map(page => '  <url><loc>' + origin + page.path + '</loc></url>')
      writeFileSync(join(directory, 'sitemap.xml'), [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
        ...urls, '</urlset>', '',
      ].join('\n'))
    },
    configurePreviewServer(server) {
      // Preview exactly the ten static entries. Vite's normal SPA fallback masks
      // stale routes and returns index.html with HTTP 200 for missing scripts.
      const paths = new Set(readdirSync(directory, { recursive: true, withFileTypes: true })
        .filter(entry => entry.isFile() && !['CNAME', '_headers'].includes(entry.name))
        .map(entry => '/' + relative(directory, join(entry.parentPath, entry.name)).replaceAll('\\', '/')))
      const entries = new Map<string, string>()
      for (const page of pages) {
        const file = (page.path === '/' ? '' : page.path) + '/index.html'
        entries.set(page.path, file)
        if (page.path !== '/') entries.set(page.path + '/', file)
      }
      server.middlewares.use((request, response, next) => {
        if (!request.url || !['HEAD', 'GET'].includes(request.method ?? '')) return next()
        const route = request.url.split('?', 1)[0]
        const file = entries.get(route) ?? route
        if (paths.has(file) && !file.endsWith('.html') && !file.startsWith('/static/')) return next()
        const status = paths.has(file) ? 200 : 404
        const resource = status === 200 ? file : '/404.html'
        const bytes = readFileSync(join(directory, resource))
        const type = resource.endsWith('.css') ? 'text/css' : resource.endsWith('.js') ? 'text/javascript' : 'text/html'
        response.writeHead(status, {
          ...productionHeaders,
          'Content-Type': type + '; charset=utf-8',
          'Content-Length': bytes.length,
          'Cache-Control': resource.startsWith('/static/') ? immutable : productionHeaders['Cache-Control'],
        })
        response.end(request.method === 'HEAD' ? undefined : bytes)
      })
    },
  }
}
