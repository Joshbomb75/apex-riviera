import assert from 'node:assert/strict'
import test from 'node:test'
import {createHash} from 'node:crypto'
import {copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {spawnSync} from 'node:child_process'
import {checkNpm,checkElectron,checkLock,checkCodeQL,electronVersion} from '../scripts/security-check.mjs'
import {checkEvidence,evidence,preflight,playerReport} from '../scripts/release-evidence.mjs'

test('Audit checks fail on missing dependencies, advisories and incomplete responses',()=>{
  const lock=JSON.parse(readFileSync('package-lock.json','utf8'))
  const count=checkLock(lock)
  const report={auditReportVersion:2,metadata:{dependencies:{total:count},vulnerabilities:{total:0}},vulnerabilities:{}}
  checkNpm(report,count)
  assert.throws(()=>checkNpm(report,count+1))
  assert.throws(()=>checkNpm({error:true},count))
  assert.throws(()=>checkNpm({...report,vulnerabilities:{fixture:{}}},count))
  delete lock.packages['node_modules/three'].integrity
  assert.throws(()=>checkLock(lock))
  const runtime=electronVersion(readFileSync('build.mjs','utf8'))
  assert.ok(readFileSync('runtime/SHASUMS256.txt','utf8').includes('electron-v'+runtime+'-win32-x64.zip'))
  assert.throws(()=>electronVersion(''))
  checkElectron({})
  for(const invalid of [undefined,null,[],{electron:[{}]},{error:true}])assert.throws(()=>checkElectron(invalid))
})

test('CodeQL requires completed analysis for each language and checks the findings',()=>{
  const rule={id:'js/test',properties:{'security-severity':'8.0'}}
  const run={tool:{driver:{name:'CodeQL'},extensions:[{rules:[rule]}]},results:[]}
  const reports=[{version:'2.1.0',runs:[run]}]
  checkCodeQL(reports,'js')
  assert.throws(()=>checkCodeQL([],'js'))
  assert.throws(()=>checkCodeQL(reports,'cpp'))
  run.results.push({ruleId:'js/test'})
  assert.throws(()=>checkCodeQL(reports,'js'))
  run.results=[]
  run.invocations=[{executionSuccessful:false}]
  assert.throws(()=>checkCodeQL(reports,'js'))
})

const version='4.10.1'
const file='Apex-Riviera-'+version+'-Windows-x64.zip'
const data=Buffer.from('inert test archive')
const digest=createHash('sha256').update(data).digest('hex')
const env={GITHUB_RUN_ID:'1234',GITHUB_SHA:'a'.repeat(40),GITHUB_RUN_ATTEMPT:'2',GITHUB_REF:'refs/tags/v'+version}
const identity=env.GITHUB_SHA+'/1234/2'
const passed=outputs=>({result:'success',outputs})
const statuses={
  security:passed({dependencies:identity,js:identity,cpp:identity,regression:identity,memory:identity}),
  package:passed({identity,digest}),menu:passed({identity}),gameplay:passed({identity}),
  windows:passed({identity,digest,runner:'Windows-X64',helper:'NotSigned',launcher:'NotSigned'})
}

test('Only results from this commit, run and attempt can qualify the candidate',()=>{
  preflight(statuses,env)
  const record=evidence(version,digest,statuses,env)
  for(const [name,job] of Object.entries(statuses)){
    const missing=structuredClone(statuses)
    delete missing[name]
    assert.throws(()=>evidence(version,digest,missing,env))
    for(const key of Object.keys(job.outputs)){
      if(job.outputs[key]!==identity)continue
      for(const value of [undefined,'failure','skipped','cancelled','b'.repeat(40)+'/1234/2',env.GITHUB_SHA+'/1235/2',env.GITHUB_SHA+'/1234/1']){
        const stale=structuredClone(statuses)
        stale[name].outputs[key]=value
        assert.throws(()=>evidence(version,digest,stale,env))
        if(['security','package'].includes(name))assert.throws(()=>preflight(stale,env))
        const copy=structuredClone(record)
        copy.receipts[key==='identity'?name:key]=value
        assert.throws(()=>checkEvidence(copy,version,digest))
      }
    }
    for(const value of ['failure','skipped','cancelled',undefined]){
      const copy=structuredClone(record)
      copy.checks[name]=value
      assert.throws(()=>checkEvidence(copy,version,digest))
    }
  }
  for(const key of ['windowsDigest','packageDigest'])assert.throws(()=>checkEvidence({...record,[key]:'b'.repeat(64)},version,digest))
  const changed=structuredClone(statuses)
  changed.package.outputs.digest='b'.repeat(64)
  assert.throws(()=>evidence(version,digest,changed,env))
  const media={...env,GITHUB_REF:'refs/heads/engineering-atmosphere'}
  assert.throws(()=>evidence(version,digest,statuses,media))
  const extras=passed({photos:identity,music:identity})
  evidence(version,digest,{...statuses,extras},media)
  delete extras.outputs.music
  assert.throws(()=>evidence(version,digest,{...statuses,extras},media))
})

test('Release evidence requires the Windows digest and every prerequisite',()=>{
  const record=evidence(version,digest,statuses,env)
  checkEvidence(record,version,digest)
  for(const key of Object.keys(statuses)){
    for(const result of ['skipped','failure','cancelled',undefined]){
      const jobs=structuredClone(statuses)
      jobs[key].result=result
      assert.throws(()=>evidence(version,digest,jobs,env))
    }
  }
  assert.throws(()=>evidence(version,'b'.repeat(64),statuses,env))
  assert.throws(()=>checkEvidence(record,'4.10.2',digest))
  assert.throws(()=>checkEvidence({...record,helper:'Unknown'},version,digest))
})

test('The download, checks and player report must all belong to one tested build',t=>{
  const root=mkdtempSync(join(tmpdir(),'riviera-evidence-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const write=(name,content)=>writeFileSync(join(root,name),content)
  mkdirSync(join(root,'scripts'))
  mkdirSync(join(root,'releases/checks'),{recursive:true})
  for(const script of ['scripts/release-evidence.mjs','scripts/check-download.mjs']){
    copyFileSync(script,join(root,script))
  }
  const run=(args,success=true,extra={})=>{
    const child=spawnSync(process.execPath,args,{cwd:root,encoding:'utf8',env:{...process.env,
      ...env,WINDOWS_SHA256:digest,CHECK_RESULTS:JSON.stringify(statuses),...extra}})
    assert.ifError(child.error)
    if(success)assert.equal(child.status,0,child.stderr)
    else assert.equal(child.status,1)
    return child.stdout
  }
  const release=action=>['scripts/release-evidence.mjs',action,file]
  const check=['scripts/check-download.mjs','.']
  const releases='https://github.com/Joshbomb75/apex-riviera/releases'
  const zip=releases+'/download/v'+version+'/'+file
  const report='releases/checks/'+version+'.md'
  const readme=[
    '[Download APEX Riviera '+version+' for Windows x64]('+zip+')',
    '[Latest]('+releases+'/latest) [Notes]('+releases+'/tag/v'+version+')',
    '[Checksum]('+zip+'.sha256)',
    'Get-FileHash -Algorithm SHA256 .\\'+file,
    digest,
    '[Security checks]('+report+')'
  ].join('\n')
  write(file,data)
  write(file+'.sha256',digest+'  '+file+'\n')
  write('package.json',JSON.stringify({version}))
  write('README.md',readme)
  run(check,false) // Missing record
  run(release('record'))
  run(release('verify'))
  run(release('verify'),false,{GITHUB_SHA:'b'.repeat(40)})
  run(release('verify'),false,{GITHUB_RUN_ID:'2345'})
  run(release('verify'),false,{GITHUB_RUN_ATTEMPT:'3'})
  run(release('verify'),false,{GITHUB_REF:'refs/heads/other'})
  run(release('verify'),false,{WINDOWS_SHA256:''})
  run(check,false) // Missing page
  const page=run(release('report'))
  assert.ok(page.includes('/actions/runs/1234/attempts/2)'))
  write(report,page)
  run(check)
  const checkedFile=file+'.checks.json'
  const tested=readFileSync(join(root,checkedFile),'utf8')
  for(const ref of ['refs/heads/playtest','refs/tags/v0.0.1']){
    write(checkedFile,JSON.stringify({...JSON.parse(tested),ref}))
    run(release('report'),false)
    run(check,false)
  }
  write(checkedFile,tested.replaceAll('/1234/2','/1234/3').replace('"attempt": "2"','"attempt": "3"'))
  run(check,false)
  write(checkedFile,tested)
  run(check)
  write(report,page.replace(digest,'b'.repeat(64)))
  run(check,false)
  write(report,page)
  write('README.md',readme.replace(report,'releases/checks/4.10.0.md'))
  run(check,false)
  write('README.md',readme)
  write(file,'different bytes')
  run(release('verify'),false)
  run(check,false)
  // A coordinated swap of all three files still lacks the Windows output.
  const other=createHash('sha256').update('different bytes').digest('hex')
  write(file+'.sha256',other+'  '+file+'\n')
  const record=readFileSync(join(root,file+'.checks.json'),'utf8')
  write(file+'.checks.json',record.replaceAll(digest,other))
  run(release('verify'),false)
  run(release('verify'),true,{WINDOWS_SHA256:other})
})

test('Windows preflight checks every security receipt and the package for this attempt',()=>{
  const stale=structuredClone(statuses)
  stale.package.outputs.digest='absent'
  assert.throws(()=>preflight(stale,env))
  for(const job of ['package','security']){
    for(const result of ['failure','cancelled','skipped',undefined]){
      const other=structuredClone(statuses)
      other[job].result=result
      assert.throws(()=>preflight(other,env))
    }
  }
  const media={...env,GITHUB_REF:'refs/heads/engineering-atmosphere'}
  for(const key of ['photos','music']){
    for(const receipt of [undefined,env.GITHUB_SHA+'/1234/1',env.GITHUB_SHA+'/5678/2','b'.repeat(40)+'/1234/2']){
      const extras=passed({photos:identity,music:identity,[key]:receipt})
      assert.throws(()=>evidence(version,digest,{...statuses,extras},media))
    }
  }
  for(const value of ['','0','02','-1',2,undefined]){
    assert.throws(()=>preflight(statuses,{...env,GITHUB_RUN_ATTEMPT:value}))
    assert.throws(()=>preflight(statuses,{...env,GITHUB_RUN_ID:value}))
  }
})

test('Only the exact historical releases can use their original read-only reports',()=>{
  for(const v of ['4.10.2','4.12.0']){
    const page=readFileSync('releases/checks/'+v+'.md','utf8').replaceAll('\r\n','\n')
    const run=page.match(/actions\/runs\/(\d+)\)/)[1],commit=page.match(/commit\/([a-f0-9]{40})\)/)[1]
    const sha256=page.match(/^([a-f0-9]{64})$/m)[1]
    const record={schema:1,version:v,archive:'Apex-Riviera-'+v+'-Windows-x64.zip',sha256,commit,run,
      checks:{security:'success',package:'success',windows:'success'},
      tested:page.match(/ on (\d{4}-\d{2}-\d{2}) UTC/)[1]+'T00:00:00.000Z',runner:'Windows-X64',launcher:'NotSigned',helper:'NotSigned',hardware:'pending'}
    assert.ok(page.startsWith(playerReport(record)))
    for(const change of [{sha256:digest},{run:'1234'},{commit:env.GITHUB_SHA}]){
      assert.throws(()=>playerReport({...record,...change}))
    }
  }
})
