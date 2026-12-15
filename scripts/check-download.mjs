// node scripts/check-download.mjs [directory containing the two GitHub assets]
// The published version is independent of an in-progress package.json bump.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {createReadStream, readFileSync} from 'node:fs'
import {join} from 'node:path'

const directory=process.argv[2]
const readme=readFileSync(new URL('../README.md',import.meta.url),'utf8')
const releases='https://github.com/Joshbomb75/apex-riviera/releases'
const version=readme.match(/\[Download APEX Riviera (\d+\.\d+\.\d+) for Windows x64\]/)?.[1]
assert.ok(version,'Missing Windows download version in README')
const name=`Apex-Riviera-${version}-Windows-x64.zip`
const zip=`${releases}/download/v${version}/${name}`
const links=Array.from(readme.matchAll(/\]\(([^)]+)\)/g),m=>m[1])
assert.deepEqual(links.filter(url=>url.includes('/releases/download/')).sort(),[zip,zip+'.sha256'])
assert.ok(links.includes(releases+'/latest'),'Missing latest release link')
assert.ok(links.includes(releases+'/tag/v'+version),'Missing versioned release notes')
assert.ok(readme.includes(`[Download APEX Riviera ${version} for Windows x64](${zip})`),'Incorrect download link')
assert.ok(readme.includes('Get-FileHash -Algorithm SHA256 .\\'+name),'Incorrect PowerShell filename')
const hash=readme.match(/^[a-f0-9]{64}$/im)?.[0].toLowerCase()
assert.ok(hash,'Missing SHA-256 in README')

async function asset(suffix=''){
  if(directory)return createReadStream(join(directory,name+suffix))
  const response=await fetch(zip+suffix,{signal:AbortSignal.timeout(300000)})
  if(!response.ok)throw Error(`HTTP ${response.status} fetching ${zip+suffix}`)
  return response.body
}

if(!directory){
  const latest=await fetch(releases+'/latest',{method:'HEAD',signal:AbortSignal.timeout(30000)})
  assert.ok(latest.ok,'GitHub latest release is unavailable')
  assert.equal(latest.url,releases+'/tag/v'+version,'README points to an older public build')
}
let checksum=''
for await(const chunk of await asset('.sha256'))checksum+=Buffer.from(chunk).toString('utf8')
assert.deepEqual(checksum.trim().split(/\s+/),[hash,name],'Published checksum differs from README')
const digest=createHash('sha256')
for await(const chunk of await asset())digest.update(chunk)
assert.equal(digest.digest('hex'),hash,'ZIP differs from published checksum')
console.log('Verified',name,'SHA-256',hash)
