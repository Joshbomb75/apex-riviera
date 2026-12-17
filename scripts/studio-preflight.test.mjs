import assert from 'node:assert/strict'
import {execFileSync, spawnSync} from 'node:child_process'
import {closeSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {test} from 'node:test'
import {checkSpace, checkTap, lock, pool} from './studio-preflight.mjs'

const runner = join(import.meta.dirname,'studio-preflight.mjs')
const temporary = t => {
  const dir = mkdtempSync(join(tmpdir(),'riviera-preflight-'))
  t.after(() => rmSync(dir,{recursive:true,force:true}))
  return dir
}

test('never claim success for an incomplete or ambiguous TAP report', () => {
  const ok = '# tests 2\n# pass 2\n# fail 0\n# cancelled 0\n# skipped 0\n# todo 0\n'
  assert.equal(checkTap(ok),2)
  for (const invalid of [ok+ok,'',ok.replaceAll('2','0'),ok.replace('pass 2','pass 1'),
    ...['skipped','todo','cancelled','fail'].map(k => ok.replace(k+' 0',k+' 1'))]) {
    assert.throws(() => checkTap(invalid))
  }
})

test('stop at low disk space and exclude overlapping coordinators', t => {
  assert.throws(() => checkSpace(1.4*1024**3),/2 GiB/)
  checkSpace(2*1024**3)
  const path = join(temporary(t),'lock')
  const fd = lock(path)
  try { assert.throws(() => lock(path),/already running/) }
  finally { closeSync(fd) }
  closeSync(lock(path))
})

test('a failure stops dispatch and still waits for the other active worker', async () => {
  const events = []
  await assert.rejects(pool(['first','second','third'],2,async id => {
    events.push(id)
    if (id === 'first') throw Error('failed')
    await new Promise(resolve => setImmediate(resolve))
    events.push('finished')
  }),/failed/)
  assert.deepEqual(events,['first','second','finished'])
})

function fixture(t) {
  const root = temporary(t)
  const cwd = join(root,'game')
  const output = join(root,'attempt')
  for (const dir of ['tests','node_modules','scripts']) mkdirSync(join(cwd,dir),{recursive:true})
  const write = (file,content) => writeFileSync(join(cwd,file),content)
  const git = (...args) => execFileSync('git',args,{cwd})
  const files = ['grip','menu','chassis','canopy','mechanisms39','wing-motion','audio','weather','optics','roadside']
  const command = (...ids) => 'node --test --test-isolation=none '+ids.map(id => 'tests/'+id+'.mjs').join(' ')
  write('package.json',JSON.stringify({name:'apex-riviera',version:'fixture',scripts:{
    test:command(...files),'quick:handling':command('grip'),'quick:menu':command('menu')
  }}))
  write('scripts/check-test-inventory.mjs',"console.log('Test inventory matches 10 modules, 10 in npm test')")
  write('.gitignore','node_modules/\n')
  write('node_modules/.package-lock.json','{}')
  for (const name of files) write('tests/'+name+'.mjs',
    "import test from 'node:test'; test('"+name+"',()=>{if(process.env.FAIL_TASK === '"+name+"')throw Error('forced failure')})")
  git('init','-q')
  git('add','.')
  git('-c','user.name=Fixture','-c','user.email=test@example.invalid','-c','commit.gpgsign=false','commit','-qm','fixture')
  // Let the child start its own node:test process outside this test worker.
  const {NODE_TEST_CONTEXT,...baseEnv} = process.env
  const run = (args=[],env={}) => spawnSync(process.execPath,[runner,...args,output],{
    cwd,encoding:'utf8',env:{...baseEnv,...env}
  })
  const record = () => JSON.parse(readFileSync(join(output,'run.json'),'utf8'))
  return {run,record,write,output,git}
}

test('resume checks evidence, keeps failed attempts and refuses a changed baseline', t => {
  const {run,record,write,output,git} = fixture(t)
  const fail = run(['--jobs','1'],{FAIL_TASK:'menu'})
  assert.equal(fail.status,1)
  const current = record()
  assert.equal(current.status,'hold')
  assert.deepEqual(current.attempts.map(job=>job.status),['pass','pass','failed'])
  assert.equal(run(['--resume']).status,0)
  assert.deepEqual(record().sessions.at(-1).reused,['inventory','handling'])
  const attempts = record().attempts
  assert.equal(attempts[2].status,'failed')
  assert.equal(run(['--resume']).status,0)
  assert.deepEqual(record().attempts,attempts)
  writeFileSync(join(output,'handling-2.log'),'truncated')
  assert.equal(run(['--resume']).status,0)
  assert.equal(record().attempts.length,attempts.length+1)
  assert.equal(record().attempts.at(-1).id,'handling')
  assert.equal(run(['--resume','--visual']).status,1)
  assert.equal(run().status,1)
  write('local-edit','new')
  assert.match(run(['--resume']).stderr,/clean checkout/)
  git('add','local-edit')
  git('-c','user.name=Fixture','-c','user.email=test@example.invalid','-c','commit.gpgsign=false','commit','-qm','new baseline')
  assert.match(run(['--resume']).stderr,/Inputs changed/)
})
