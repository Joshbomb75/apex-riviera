// Check the risk tables against the real entry points. Never use the
// inventory to select tests for CI. A missing row mustn't drop a test.
import assert from 'node:assert/strict'
import {readFileSync, readdirSync} from 'node:fs'
import {join} from 'node:path'

const read = path => readFileSync(path, 'utf8')
const {scripts} = JSON.parse(read('package.json'))
const inventory = read('docs/test-inventory.md').replaceAll('\r\n', '\n')
const files = readdirSync('tests', {recursive:true, withFileTypes:true})
  .filter(entry => entry.isFile() && entry.name.endsWith('.mjs'))
  .map(entry => join(entry.parentPath, entry.name).replaceAll('\\', '/'))
const links = text => Array.from(text.matchAll(/\(\.\.\/(tests\/[^)]+\.mjs)\)/g), match => match[1])
const section = title => {
  const content = inventory.split('\n## ' + title + '\n')[1]
  assert.ok(content, 'Missing inventory section: ' + title)
  return content.split('\n## ')[0]
}
const command = name => {
  const prefix = 'node --test --test-isolation=none '
  assert.ok(scripts[name].startsWith(prefix), 'Check the runner for ' + name)
  const paths = scripts[name].slice(prefix.length).trim().split(/\s+/)
  assert.ok(paths[0], 'Empty selection in ' + name)
  assert.equal(new Set(paths).size, paths.length, 'Duplicate path in ' + name)
  return paths
}

function checkPaths(label, documented, actual) {
  assert.equal(new Set(documented).size, documented.length, 'Duplicate link in ' + label)
  const missing = actual.filter(path => !documented.includes(path))
  const stale = documented.filter(path => !actual.includes(path))
  assert.deepEqual({missing, stale}, {missing:[], stale:[]}, 'Update ' + label + ' in docs/test-inventory.md')
}

const full = command('test')
checkPaths('test modules', links(inventory), files)
checkPaths('Default Node suite', links(section('Default Node suite')), full)
for (const name of ['quick:menu', 'quick:handling']) {
  const paths = command(name)
  assert.ok(paths.length < full.length, 'Local selection should be smaller than npm test')
  for (const path of paths) assert.ok(full.includes(path), name + ' outside npm test: ' + path)
}

// The other entry points are run directly or through an npm alias.
// Shared helpers are documented separately, with their callers.
for (const line of section('Other test commands').split('\n')) {
  for (const path of links(line)) {
    const invocation = line.match(/`(npm run [\w:-]+|node [^`]+)`/)?.[1]
    assert.ok(invocation, 'Missing command for ' + path)
    const script = invocation.startsWith('npm run ') ? scripts[invocation.slice(8)] : invocation
    const runs = script?.split(/\s*&&\s*/).some(step => {
      const [node, entry, ...args] = step.split(/\s+/)
      return node === 'node' && (entry === '--test' ? args.includes(path) : entry === path)
    })
    assert.ok(runs, 'Check ' + invocation + ' for ' + path)
  }
}
console.log('Test inventory matches', files.length, 'modules,', full.length, 'in npm test')
