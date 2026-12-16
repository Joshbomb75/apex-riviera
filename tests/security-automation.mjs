import assert from 'node:assert/strict'
import test from 'node:test'
import {createHash} from 'node:crypto'
import {copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {spawnSync} from 'node:child_process'
import {checkNpm,checkElectron,checkLock,checkCodeQL,electronVersion} from '../scripts/security-check.mjs'
import {checkEvidence,evidence} from '../scripts/release-evidence.mjs'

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
const env={GITHUB_RUN_ID:'1234',GITHUB_SHA:'a'.repeat(40)}
const statuses={security:{result:'success'},package:{result:'success'},windows:{result:'success',
  outputs:{digest,runner:'Windows-X64',helper:'NotSigned',launcher:'NotSigned'}}}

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
      ...env,CHECK_RESULTS:JSON.stringify(statuses),...extra}})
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
  run(check,false) // Missing page
  const page=run(release('report'))
  write(report,page)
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
})
