// Provide exact lab files to a browser from an isolated origin. Reject all other requests.
const { readFile } = require('node:fs/promises')
const { resolve } = require('node:path')
const origin = 'https://wrp.invalid'
exports.openLab = async (page, entry, names) => {
  const types = { html: 'text/html', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml' }
  const unexpected = []
  await page.route('**/*', async route => {
    const url = new URL(route.request().url())
    const file = url.pathname.substring(1)
    if (url.origin !== origin || !names.includes(file)) {
      unexpected.push(url.href)
      return route.abort()
    }
    const body = await readFile(resolve(__dirname, '../../labs/web', file))
    return route.fulfill({ contentType: types[file.split('.').at(-1)] + ';charset=utf-8', body })
  })
  await page.goto(origin + '/' + entry)
  return unexpected
}
