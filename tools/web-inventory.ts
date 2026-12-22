import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

interface Component {
  type: 'library'
  name: string
  version: string
  'bom-ref': string
  purl: string
  licenses: { expression: string }[]
}

/** Use emitted chunks so build/test tools and local paths stay out of the client inventory. */
export function webInventory(moduleIds: string[]) {
  const modules = new Set<string>()
  for (const raw of moduleIds) {
    const id = raw.replaceAll('\\', '/').replace(/^\0/, '').split('?', 1)[0]
    const marker = '/node_modules/'
    const start = id.lastIndexOf(marker)
    if (start < 0) continue
    const prefix = id.slice(0, start + marker.length)
    const names = id.slice(prefix.length).split('/')
    const packageName = names.slice(0, names[0].startsWith('@') ? 2 : 1).join('/')
    assert.match(packageName, /^(?:@[\w.-]+\/)?[\w-][\w.-]*$/)
    modules.add(prefix + packageName)
  }
  const inventory = new Map<string, { component: Component, notice: string }>()
  for (const directory of modules) {
    const info = JSON.parse(readFileSync(join(directory, 'package.json'), 'utf8'))
    assert.equal(typeof info.license, 'string', 'Missing license declaration for ' + info.name)
    assert.match(info.version, /^[\w.+-]+$/)
    const ref = 'pkg:npm/' + info.name.replace(/^@/, '%40') + '@' + info.version
    const texts = readdirSync(directory, { withFileTypes: true })
      .filter(file => file.isFile() && /^(?:licen[cs]e|notice|copying)(?:[.-].*)?$/i.test(file.name))
      .map(file => file.name).sort()
      .map(file => readFileSync(join(directory, file), 'utf8').trim().replaceAll('\r\n', '\n'))
    assert(texts.length > 0, 'Review missing distribution terms for ' + info.name)
    const component: Component = {
      type: 'library', name: info.name, version: info.version, 'bom-ref': ref, purl: ref,
      licenses: [{ expression: info.license }],
    }
    const notice = [info.name + ' ' + info.version + ' | ' + info.license, ...texts].join('\n\n')
    if (inventory.has(ref)) assert.equal(inventory.get(ref)?.notice, notice)
    inventory.set(ref, { component, notice })
  }
  assert(inventory.size > 0, 'No third-party runtime components found')
  const sorted = [...inventory.keys()].sort().map(key => inventory.get(key)!)
  const document = {
    bomFormat: 'CycloneDX', specVersion: '1.6', version: 1,
    components: sorted.map(({ component }) => component),
  }
  const heading = 'WRP-Platform | Runtime packages referenced by the production browser chunks'
  return {
    sbom: JSON.stringify(document, null, 2) + '\n',
    notices: [heading, ...sorted.map(entry => entry.notice)].join('\n\n') + '\n',
  }
}
