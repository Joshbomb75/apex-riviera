// This record lives alongside the tested ZIP. Producing it cannot change the
// bytes tested on Windows. The tag job attests to the ZIP and its record.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {createReadStream,readFileSync,writeFileSync} from 'node:fs'

const repo='https://github.com/Joshbomb75/apex-riviera'
const archive=version=>'Apex-Riviera-'+version+'-Windows-x64.zip'
const security=['dependencies','js','cpp','regression','memory']
const mediaRef='refs/heads/engineering-atmosphere'
const required=ref=>['security','package','menu','gameplay','windows',...(ref===mediaRef?['extras']:[])]
const members=name=>name==='security'?security:name==='extras'?['photos','music']:[name]

function identity(commit,run,attempt){
  assert.match(commit,/^[a-f0-9]{40}$/)
  assert.match(run,/^[1-9]\d*$/)
  assert.match(attempt,/^[1-9]\d*$/)
  return [commit,run,attempt].join('/')
}

// Matrix legs export distinct keys. A successful aggregate alone cannot
// establish which legs ran or whether a partial rerun reused an old job.
function receipts(needs,env,jobs){
  const expected=identity(env.GITHUB_SHA,env.GITHUB_RUN_ID,env.GITHUB_RUN_ATTEMPT)
  const checks={}
  for(const name of jobs){
    const job=needs[name]
    assert.equal(job?.result,'success','Missing or failed check: '+name)
    for(const key of members(name)){
      const value=job.outputs[key===name?'identity':key]
      assert.equal(value,expected,'Missing or stale receipt: '+key)
      checks[key]=value
    }
  }
  return checks
}

export function preflight(needs,env){
  receipts(needs,env,['security','package'])
  assert.match(needs.package.outputs.digest,/^[a-f0-9]{64}$/)
}

export function checkEvidence(record,version,sha256){
  assert.match(version,/^\d+\.\d+\.\d+$/)
  assert.match(sha256,/^[a-f0-9]{64}$/)
  // Only the three published schema 1 records are readable. Promotion requires v2.
  if(record.schema===1){
    for(const name of ['security','package','windows'])assert.equal(record.checks[name],'success','Missing or failed check: '+name)
    const published={
      '4.10.2':['49710487628','ededdc56baad4e84afd9e2566358b5cdd955e9a8',
        'b842af357baec1e288ca0f65179400e51378d926b39d7c3ddeb369981707cb05'],
      '4.12.0':['49850464664','ceecd80a726eb7662b271d5703873c2f9115fbf1',
        'f01fc62493f8e8108024f6424d55e21641b6810471433327be6f11c3a0f99947'],
      '4.13.0':['50006434958','2f8481216f42f660839abbfb6e1bdedd48af62e8',
        'fcdff59880bca8d4652cf89ebdb9e0d7f6e4adf38268ce546b2f7c76c33df3f2']
    }
    assert.deepEqual([record.run,record.commit,sha256],published[version],'Unrecognized legacy record')
  }else{
    assert.equal(record.schema,2)
    assert.equal(typeof record.ref,'string')
    assert.match(record.ref,/^refs\/(heads|tags)\/.+/)
    const expected=identity(record.commit,record.run,record.attempt)
    for(const name of required(record.ref)){
      assert.equal(record.checks[name],'success','Missing or failed check: '+name)
      for(const key of members(name))assert.equal(record.receipts[key],expected,'Missing or stale receipt: '+key)
    }
    assert.equal(record.windowsDigest,sha256)
    assert.equal(record.packageDigest,sha256)
  }
  assert.equal(record.version,version)
  assert.equal(record.archive,archive(version))
  assert.equal(record.sha256,sha256)
  assert.match(record.commit,/^[a-f0-9]{40}$/)
  assert.match(record.run,/^\d+$/)
  assert.equal(new Date(record.tested).toISOString(),record.tested)
  assert.equal(record.runner,'Windows-X64')
  assert.equal(record.launcher,'NotSigned')
  assert.equal(record.helper,'NotSigned')
  assert.equal(record.hardware,'pending')
}

export function evidence(version,sha256,needs,env){
  if(env.GITHUB_REF?.startsWith('refs/tags/'))assert.equal(env.GITHUB_REF,'refs/tags/v'+version)
  const jobs=required(env.GITHUB_REF)
  const verified=receipts(needs,env,jobs)
  const {digest,runner,launcher,helper}=needs.windows.outputs
  assert.equal(sha256,digest,'These bytes differ from the Windows test')
  const checks=Object.fromEntries(jobs.map(name=>[name,needs[name]?.result]))
  const record={schema:2,ref:env.GITHUB_REF,attempt:env.GITHUB_RUN_ATTEMPT,receipts:verified,
    packageDigest:needs.package.outputs.digest,windowsDigest:digest,version,archive:archive(version),sha256,commit:env.GITHUB_SHA,
    run:env.GITHUB_RUN_ID,tested:new Date().toISOString(),checks,runner,launcher,helper,hardware:'pending'}
  checkEvidence(record,version,sha256)
  return record
}

export function playerReport(record){
  const {version,archive,sha256,commit,run,tested}=record
  checkEvidence(record,version,sha256)
  const release=repo+'/releases'
  return `# APEX Riviera ${version} · Security checks

[GitHub Actions](${repo}/actions/runs/${run}) tested **${archive}** on ${tested.slice(0,10)} UTC.

Both the game and the wheel helper are unsigned. Windows can show an unknown publisher warning.

| Check | Result for this build |
| --- | --- |
| Download | The Windows runner verified the [SHA-256](${release}/download/v${version}/${archive}.sha256) and opened the extracted game. |
| Code and dependencies | The JavaScript, C++ and dependency checks passed, including a separate advisory check for Electron. |
| Offline permissions | Checks for local fullscreen permission, blocked embedded windows and packaged file integrity passed. |
| Wheel | The simulated force limits and Windows helper self-test passed. |
| Memory | Automated preset changes, race restarts and scene cleanup passed with software rendering. |

These checks do not cover a physical wheel or a 60-minute session on a gaming GPU.

[Release](${release}/tag/v${version}) · [Source](${repo}/commit/${commit}) · [Check record](${release}/download/v${version}/${archive}.checks.json)

The SHA-256 below identifies the tested ZIP. It does not establish publisher identity.

\`\`\`text
${sha256}
\`\`\`
`
}

if(import.meta.main){
  const [command,file]=process.argv.slice(2)
  if(command==='preflight'){
    preflight(JSON.parse(process.env.CHECK_RESULTS),process.env)
    process.exit(0)
  }
  assert.equal(process.argv.length,4)
  const version=JSON.parse(readFileSync('package.json','utf8')).version
  assert.equal(file,archive(version))
  const hash=createHash('sha256')
  for await(const data of createReadStream(file))hash.update(data)
  const digest=hash.digest('hex')
  assert.equal(readFileSync(file+'.sha256','utf8').trim(),digest+'  '+file)
  const path=file+'.checks.json'
  if(command==='record'){
    const record=evidence(version,digest,JSON.parse(process.env.CHECK_RESULTS),process.env)
    writeFileSync(path,JSON.stringify(record,null,2)+'\n',{flag:'wx'})
  }else{
    const record=JSON.parse(readFileSync(path,'utf8'))
    checkEvidence(record,version,digest)
    if(command==='report')process.stdout.write(playerReport(record))
    else{
      assert.equal(command,'verify')
      assert.equal(digest,process.env.WINDOWS_SHA256,'Archive differs from Windows job output')
      assert.equal(record.schema,2)
      assert.equal(record.ref,process.env.GITHUB_REF)
      assert.equal(record.attempt,process.env.GITHUB_RUN_ATTEMPT)
      assert.equal(record.commit,process.env.GITHUB_SHA)
      assert.equal(record.run,process.env.GITHUB_RUN_ID)
    }
  }
}
