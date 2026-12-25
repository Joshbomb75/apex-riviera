// node scripts/check-download.mjs [directory containing the GitHub assets] [local trailer file]
// The published version is independent of an in-progress package.json bump.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {createReadStream, readFileSync} from 'node:fs'
import {join} from 'node:path'
import {checkEvidence,playerReport} from './release-evidence.mjs'

const directory=process.argv[2]
const trailerFile=process.argv[3]
assert.ok(!trailerFile||directory,'A local trailer requires a local asset directory')
const readme=readFileSync(new URL('../README.md',import.meta.url),'utf8')
const releases='https://github.com/Joshbomb75/apex-riviera/releases'
const version=readme.match(/\[Download APEX Riviera (\d+\.\d+\.\d+) for Windows x64\]/)?.[1]
assert.ok(version,'Missing Windows download version in README')
const name=`Apex-Riviera-${version}-Windows-x64.zip`
const zip=`${releases}/download/v${version}/${name}`
const links=Array.from(readme.matchAll(/\]\(([^)]+)\)/g),m=>m[1])
const trailer=['4.16.6','4.16.7','4.16.8'].includes(version)?releases+'/download/v4.16.6/Apex-Riviera-Gameplay-Trailer-Final.mp4':null
const expected=[zip,zip+'.sha256']
if(trailer)expected.push(trailer)
assert.deepEqual(links.filter(url=>url.includes('/releases/download/')).sort(),expected.sort())
assert.ok(!trailerFile||trailer,'This version has no trailer link')
if(trailer){
  const media=directory?createReadStream(trailerFile??join(directory,trailer.split('/').pop())):
    await fetch(trailer,{signal:AbortSignal.timeout(300000)}).then(response=>{
      assert.ok(response.ok,'Trailer is unavailable')
      return response.body
    })
  const digest=createHash('sha256')
  let bytes=0
  for await(const chunk of media){
    bytes+=chunk.length
    assert.ok(bytes<=174780941,'Unexpected video size')
    digest.update(chunk)
  }
  assert.equal(bytes,174780941)
  if(version==='4.16.8')assert.ok(readme.includes('[Download the gameplay trailer]('+trailer+') · 1 min 18 sec\n'),'Incorrect trailer label')
  else assert.ok(readme.includes('[Download the gameplay trailer]('+trailer+') · 1 min 18 sec · MP4 · 1080p60 · '+Math.round(bytes/1_000_000)+' MB\n'),'Incorrect trailer label')
  assert.equal(digest.digest('hex'),'98ebea566ccf39ae26245ca25624e0d8d3733e212fb9ea6f586adc9918baf42f','Wrong gameplay trailer')
}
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
async function metadata(suffix){
  const chunks=[]
  let total=0
  for await(const chunk of await asset(suffix)){
    total+=chunk.length
    assert.ok(total<=16384,'Oversized release metadata')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks).toString('utf8')
}
const checksum=await metadata('.sha256')
assert.deepEqual(checksum.trim().split(/\s+/),[hash,name],'Published checksum differs from README')
const digest=createHash('sha256')
let bytes=0
for await(const chunk of await asset()){
  bytes+=chunk.length
  digest.update(chunk)
}
assert.ok(bytes>0,'Empty Windows ZIP')
assert.equal(digest.digest('hex'),hash,'ZIP differs from published checksum')
// Use the actual downloaded archive and Windows Explorer units for the displayed size.
if(version==='4.16.7')assert.ok(readme.includes('### [Download APEX Riviera '+version+' for Windows x64]('+zip+') · '+Math.round(bytes/1_000_000)+' MB\n'),'Incorrect displayed Windows ZIP size')
if(version.localeCompare('4.16.8','en',{numeric:true})>=0)assert.ok(readme.includes('### [Download APEX Riviera '+version+' for Windows x64]('+zip+') · '+Math.round(bytes/1048576)+' MB\n'),'Incorrect displayed Windows ZIP size')
// 4.9.1 predates the separate evidence asset. Never label it with checks
// from a later development build.
const [major,minor,patch]=version.split('.').map(Number)
if(major>4||major===4&&(minor>10||minor===10&&patch>=1)){
  const record=JSON.parse(await metadata('.checks.json'))
  checkEvidence(record,version,hash)
  if(version==='4.16.8'){
    assert.equal(record.commit,'d5e2987413e1568d65dee41e066452ffffd5b476')
    assert.equal(record.run,'51858651827')
    assert.equal(record.sha256,'269d624cd076cce46ca9ac3310083a1a0a2ca3711d4a9749b3c8ceab7d2f9ed2')
    assert.equal(bytes,173215787)
  }
  if(version==='4.16.7'){
    assert.equal(record.commit,"c01d016bf4c4c1226b4c07187c902735f2dfb448",'Unexpected 4.16.7 verification commit')
    assert.equal(record.sha256,"dc2c9b3d6c3deb0e4831e28de97cda657f8216271d4b5b5027eb71b705d35eee",'Unexpected 4.16.7 verification sha256')
    assert.equal(record.verificationCommit,"fd29f5394aa018c1aabfcb32b37f41e84213c892",'Unexpected 4.16.7 verification verificationCommit')
    assert.equal(record.verificationRef,"refs/tags/verify-4.16.7.1",'Unexpected 4.16.7 verification verificationRef')
    assert.equal(record.attempt,"1",'Unexpected 4.16.7 verification attempt')
    assert.equal(record.run,"51271296636",'Unexpected 4.16.7 verification run')
  }
  const path='releases/checks/'+version+'.md'
  assert.equal((readme.match(/\[Security checks\]\(/g)||[]).length,1,'Expected one security link')
  assert.ok(readme.includes('[Security checks]('+path+')'),'Incorrect security link')
  const report=readFileSync(new URL('../'+path,import.meta.url),'utf8').replaceAll('\r\n','\n')
  assert.ok(report.startsWith(playerReport(record)),'Security results differ from the tested release')
}else{
  assert.ok(!readme.includes('[Security checks]('),'This release predates the recorded checks')
}
console.log('Verified',name,'SHA-256',hash)
