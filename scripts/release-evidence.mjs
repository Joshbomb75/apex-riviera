// This record lives alongside the tested ZIP. Producing it cannot change the
// bytes tested on Windows. The tag job attests to the ZIP and its record.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {createReadStream,readFileSync,writeFileSync} from 'node:fs'

const repo='https://github.com/Joshbomb75/apex-riviera'
const archive=version=>'Apex-Riviera-'+version+'-Windows-x64.zip'
const jobs=['security','package','windows']

export function checkEvidence(record,version,sha256){
  assert.match(version,/^\d+\.\d+\.\d+$/)
  assert.match(sha256,/^[a-f0-9]{64}$/)
  assert.equal(record.schema,1)
  if(version==='4.16.7'){
    assert.equal(record.commit,'c01d016bf4c4c1226b4c07187c902735f2dfb448')
    assert.equal(record.sha256,'dc2c9b3d6c3deb0e4831e28de97cda657f8216271d4b5b5027eb71b705d35eee')
    assert.match(record.verificationCommit,/^[a-f0-9]{40}$/)
    assert.equal(record.attempt,'1')
    assert.ok(['refs/tags/verify-4.16.7.1','refs/heads/codex/verify-4167-native'].includes(record.verificationRef))
  }
  if(version==='4.16.6'||version==='4.16.7'||version==='4.16.8'){
    assert.equal(record.sourceAnalysis,'skipped')
    assert.equal(record.securityScope,'dependency advisories and desktop policy tests')
  }
  assert.equal(record.version,version)
  assert.equal(record.archive,archive(version))
  assert.equal(record.sha256,sha256)
  assert.match(record.commit,/^[a-f0-9]{40}$/)
  assert.match(record.run,/^\d+$/)
  assert.equal(new Date(record.tested).toISOString(),record.tested)
  for(const name of jobs)assert.equal(record.checks[name],'success','Missing or failed check: '+name)
  assert.equal(record.runner,'Windows-X64')
  assert.equal(record.launcher,'NotSigned')
  assert.equal(record.helper,'NotSigned')
  assert.equal(record.hardware,'pending')
}

export function evidence(version,sha256,needs,env){
  const {digest,runner,launcher,helper}=needs.windows.outputs
  assert.equal(sha256,digest,'These bytes differ from the Windows test')
  const checks=Object.fromEntries(jobs.map(name=>[name,needs[name]?.result]))
  const record={schema:1,version,archive:archive(version),sha256,commit:env.GITHUB_SHA,
    run:env.GITHUB_RUN_ID,tested:new Date().toISOString(),checks,runner,launcher,helper,hardware:'pending'}
  if(version==='4.16.6'||version==='4.16.7'||version==='4.16.8'){
    record.sourceAnalysis='skipped'
    record.securityScope='dependency advisories and desktop policy tests'
  }
  if(version==='4.16.7'){
    record.commit='c01d016bf4c4c1226b4c07187c902735f2dfb448'
    record.verificationCommit=env.GITHUB_SHA
    record.verificationRef=env.GITHUB_REF
    record.attempt=env.GITHUB_RUN_ATTEMPT
  }
  checkEvidence(record,version,sha256)
  return record
}

export function playerReport(record){
  const {version,archive,sha256,commit,run,tested}=record
  checkEvidence(record,version,sha256)
  const release=repo+'/releases'
  if(version==='4.16.6'||version==='4.16.7'||version==='4.16.8')return `# APEX Riviera ${version} · Security checks

[GitHub Actions](${repo}/actions/runs/${run}) tested **${archive}** on ${tested.slice(0,10)} UTC.

Both the game and the wheel helper are unsigned. Windows can show an unknown publisher warning.

${version==='4.16.7'?'The first tag check did not observe the intro audio. A [separate verification run]('+repo+'/commit/'+record.verificationCommit+') checked the unchanged game ZIP and signed its build record under '+record.verificationRef+'.\n\n':''}| Check | Result for this build |
| --- | --- |
| Download | The Windows runner verified the [SHA-256](${release}/download/v${version}/${archive}.sha256) and launched the extracted game. |
| Opening and Campaign | ${version!=='4.16.6'?'The full stereo intro played automatically on the Windows audio clock. The game reached Home and started Port Azur. Physical speaker output was not tested.':'The game reached Home automatically and started the Port Azur lesson against Marchi.'} |
| Package and wheel | Archive integrity, desktop permissions and the wheel helper self-test passed. |
| Dependencies | The locked dependencies and Electron passed advisory checks. |
| Source analysis | Skipped for this release. Earlier JavaScript and C++ scans do not cover ${version}. |

These checks did not include a physical wheel or a long session on gaming hardware.

[Release](${release}/tag/v${version}) · [Source](${repo}/commit/${commit}) · [Check record](${release}/download/v${version}/${archive}.checks.json)

This SHA-256 identifies the tested ZIP. It does not establish publisher identity.

\`\`\`text
${sha256}
\`\`\`
`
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
      if(version==='4.16.7'){
        assert.equal(record.verificationCommit,process.env.GITHUB_SHA)
        assert.equal(record.verificationRef,process.env.GITHUB_REF)
        assert.equal(record.verificationRef,'refs/tags/verify-4.16.7.1')
        assert.equal(record.attempt,process.env.GITHUB_RUN_ATTEMPT)
      }else assert.equal(record.commit,process.env.GITHUB_SHA)
      assert.equal(record.run,process.env.GITHUB_RUN_ID)
    }
  }
}
