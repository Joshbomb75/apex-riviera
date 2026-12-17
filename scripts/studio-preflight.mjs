// Linux / Node 24. Run against a clean, trusted game checkout, including from
// another branch. See docs/studio-preflight.md for the limits of this check.
import {createHash} from 'node:crypto'
import {execFileSync, spawn, spawnSync} from 'node:child_process'
import {closeSync, existsSync, mkdirSync, openSync, readFileSync, realpathSync,
  renameSync, statfsSync, writeFileSync} from 'node:fs'
import {availableParallelism} from 'node:os'
import {basename, dirname, join, resolve, sep} from 'node:path'
import {isDeepStrictEqual, parseArgs} from 'node:util'

const read = path => readFileSync(path, 'utf8')
const digest = path => createHash('sha256').update(readFileSync(path)).digest('hex')
const now = () => new Date().toISOString()
const git = (...args) => execFileSync('git', args, {encoding:'utf8'}).trim()
const gib = 1024 ** 3

export function checkSpace(bytes) {
  if (bytes < 2 * gib) throw Error('Less than 2 GiB free. Hold new jobs and preserve earlier evidence.')
}

export function checkTap(log) {
  const count = key => {
    const lines = [...log.matchAll(new RegExp('^# '+key+' (\\d+)$','gm'))]
    if (lines.length !== 1) throw Error('Missing or ambiguous TAP count for '+key)
    return Number(lines[0][1])
  }
  const tests = count('tests')
  if (!tests || count('pass') !== tests ||
      ['fail','skipped','todo','cancelled'].some(key => count(key) !== 0)) {
    throw Error('Empty, incomplete or failed test run')
  }
  return tests
}

function snapshot() {
  const commit = git('rev-parse','HEAD')
  if (git('rev-parse','--show-prefix') || git('status','--porcelain','-uall')) {
    throw Error('Start at a clean checkout root. Preserve local edits and use a committed snapshot.')
  }
  if (git('ls-files','-v').split('\n').some(line => /^[Sa-z] /.test(line))) {
    throw Error('Use a full checkout without skipped or assume-unchanged files')
  }
  return commit
}

function plan(visual) {
  const {scripts, name, version} = JSON.parse(read('package.json'))
  if (name !== 'apex-riviera') throw Error('Expected the Apex Riviera game root')
  const modules = name => {
    const prefix = 'node --test --test-isolation=none '
    if (!scripts[name]?.startsWith(prefix)) throw Error('Review the changed runner for '+name)
    const files = scripts[name].slice(prefix.length).trim().split(/\s+/)
    if (files.some(file => !/^tests\/[\w-]+\.mjs$/.test(file))) throw Error('Review the test paths for '+name)
    return files
  }
  const full = new Set(modules('test'))
  const seen = new Set()
  const suite = (id, files) => {
    for (const file of files) {
      if (!full.has(file) || seen.has(file)) throw Error('Unexpected or repeated test file '+file)
      seen.add(file)
    }
    return {id, args:['--test','--test-reporter=tap','--test-isolation=none',...files]}
  }
  const cpu = [
    suite('handling',modules('quick:handling')),
    suite('menu',modules('quick:menu')),
    suite('vehicle',['tests/chassis.mjs','tests/canopy.mjs','tests/mechanisms39.mjs','tests/wing-motion.mjs']),
    suite('environment',['tests/audio.mjs','tests/weather.mjs','tests/optics.mjs','tests/roadside.mjs'])
  ]
  const inventory = {id:'inventory',args:['scripts/check-test-inventory.mjs']}
  const frames = visual ? [0,91,191,192,283,383,384,475,575] : []
  const graphics = {id:'poses',args:['scripts/studio.mjs'],frames}
  return {version, inventory, cpu, graphics:visual ? graphics : null}
}

// Keep this descriptor open in both parent and workers. An interrupted parent
// cannot release the host lock while its Node test processes are still alive.
export function lock(path) {
  const fd = openSync(path,'a',0o600)
  const result = spawnSync('flock',['-n','3'],{stdio:['ignore','ignore','inherit',fd]})
  if (result.status !== 0) {
    closeSync(fd)
    throw result.error || Error('Studio checks already running in this workspace. Inspect the current run before resuming.')
  }
  return fd
}

export async function pool(tasks, limit, execute) {
  const pending = [...tasks]
  let failure
  async function worker() {
    while (pending.length && !failure) {
      try { await execute(pending.shift()) }
      catch (err) { failure ??= err }
    }
  }
  await Promise.all(Array.from({length:limit}, worker))
  if (failure) throw failure
}

function space(directory) {
  const {bavail,bsize} = statfsSync(directory)
  return bavail*bsize
}

function report(run) {
  console.log(run.version,run.commit,run.status)
  for (const job of run.attempts) {
    console.log(job.id,job.status,job.tests ?? '',job.log,job.ms == null ? '' : job.ms+' ms')
  }
  if (run.problem) console.log(run.problem)
  const session = run.sessions.at(-1)
  if (session.reused.length) console.log('Reused verified outputs:',session.reused.join(', '))
  if (session.finished) console.log('Session time:',Date.parse(session.finished)-Date.parse(session.started),'ms')
  console.log('Focused checks only. Version acceptance requires the full playtest workflow.')
}

function framePaths(task, prefix) {
  return (task.frames ?? []).map(n => join(prefix,String(n).padStart(4,'0')+'.jpg'))
}

function artifacts(dir, task, prefix) {
  const log = prefix+'.log'
  const text = read(join(dir,log))
  let tests
  if (task.id === 'inventory') {
    if (!/^Test inventory matches \d+ modules, \d+ in npm test/m.test(text)) throw Error('Missing inventory confirmation')
  } else if (!task.frames) tests = checkTap(text)
  const files = [log,...framePaths(task,prefix)]
  const hashes = Object.fromEntries(files.map(file => [file,digest(join(dir,file))]))
  return {hashes,...(tests ? {tests} : {})}
}

function execute(task,dir,prefix,fd,chrome) {
  const output = openSync(join(dir,prefix+'.log'),'wx',0o600)
  const env = {...process.env}
  if (task.frames) Object.assign(env,{
    CHECKOUT:process.cwd(),CHROME:chrome,OUT:join(dir,prefix),WIDTH:'1280',
    AA:'1',CANOPY:'0',RESUME:'0',SAMPLES:task.frames.join(',')
  })
  return new Promise((ok,fail) => {
    try {
      const child = spawn(process.execPath,task.args,{env,stdio:['ignore',output,output,fd]})
      child.once('error',fail)
      child.once('close',(code,signal) => {
        if (code === 0) ok()
        else fail(Error(task.id+' stopped ('+(signal ?? code)+'). Inspect '+prefix+'.log'))
      })
    } finally { closeSync(output) }
  })
}

async function runChecks(dir,opts,fd) {
  const path = join(dir,'run.json')
  const {visual,resume} = opts
  const commit = snapshot()
  const tasks = plan(visual)
  const chrome = visual ? realpathSync(process.env.CHROME || '/usr/bin/chromium') : null
  const inputs = {root:process.cwd(),commit,node:process.version,runner:digest(import.meta.filename),
    dependencies:digest('node_modules/.package-lock.json'),tasks,
    browser:chrome ? [chrome,execFileSync(chrome,['--version'],{encoding:'utf8'}).trim()] : null}
  const jobs = Math.min(Number(opts.jobs),availableParallelism())
  if (!resume) mkdirSync(dir)
  const run = resume ? JSON.parse(read(path)) : {
    version:tasks.version,commit,inputs,started:now(),attempts:[],sessions:[]
  }
  if (!isDeepStrictEqual(inputs,run.inputs) || run.invalidated) {
    throw Error('Inputs changed. Preserve this record and choose a new run directory.')
  }
  const save = () => {
    writeFileSync(path+'.tmp',JSON.stringify(run,null,2)+'\n',{mode:0o600})
    renameSync(path+'.tmp',path)
  }
  const guard = () => {
    try {
      if (snapshot() !== commit) throw Error('The game commit changed')
      if (digest(import.meta.filename) !== inputs.runner ||
          digest('node_modules/.package-lock.json') !== inputs.dependencies) {
        throw Error('Runner or installed dependency record changed')
      }
    } catch (error) {
      run.invalidated = true
      throw error
    }
  }
  for (const attempt of run.attempts) if (attempt.status === 'running') attempt.status = 'interrupted'
  const session = {started:now(),jobs,freeBytes:space(dir),reused:[]}
  run.sessions.push(session)
  run.status = 'running'
  delete run.problem
  save()

  async function check(task) {
    const previous = run.attempts.findLast(item => item.id === task.id)
    if (previous?.status === 'pass') {
      const prefix = task.id+'-'+previous.number
      try {
        if (isDeepStrictEqual(previous.proof,artifacts(dir,task,prefix))) {
          session.reused.push(task.id)
          return
        }
      } catch { /* Missing or unreadable proof requires another run. */ }
    }
    checkSpace(Math.min(space(dir),space(process.cwd())))
    const number = run.attempts.length+1
    const prefix = task.id+'-'+number
    const entry = {id:task.id,number,log:prefix+'.log',status:'running',started:now()}
    run.attempts.push(entry)
    save()
    console.log('Starting',task.id)
    const start = performance.now()
    try {
      await execute(task,dir,prefix,fd,chrome)
      entry.proof = artifacts(dir,task,prefix)
      entry.tests = entry.proof.tests
      entry.status = 'pass'
    } catch (error) {
      entry.status = 'failed'
      entry.problem = error.message
      throw error
    } finally {
      entry.ms = Math.round(performance.now()-start)
      entry.finished = now()
      save()
    }
  }

  try {
    await check(tasks.inventory)
    await pool(tasks.cpu,jobs,check)
    guard()
    if (tasks.graphics) await check(tasks.graphics)
    guard()
    run.status = 'checks passed'
  } catch (error) {
    run.status = 'hold'
    run.problem = error.message
    try { guard() } catch (e) { run.problem += ' / '+e.message }
    throw error
  } finally {
    session.finished = now()
    session.freeBytesAfter = space(dir)
    save()
    report(run)
  }
}

async function main() {
  const {values,positionals} = parseArgs({allowPositionals:true,options:{
    jobs:{type:'string',default:'2'},visual:{type:'boolean',default:false},
    resume:{type:'boolean'},status:{type:'boolean'}
  }})
  if (positionals.length !== 1 || !/^[123]$/.test(values.jobs) || (values.status && values.resume)) {
    throw Error('Usage: node scripts/studio-preflight.mjs [--jobs 1|2|3] [--visual] [--resume | --status] RUN_DIR')
  }
  const requested = resolve(positionals[0])
  if (values.status) {
    console.log('Last saved state. A running entry may have been interrupted.')
    return report(JSON.parse(read(join(requested,'run.json'))))
  }
  if (process.platform !== 'linux' || process.versions.node.split('.')[0] !== '24') throw Error('Use Node 24 on Linux')
  const root = realpathSync('.')
  const parent = realpathSync(dirname(requested))
  const dir = join(parent,basename(requested))
  if (dir === root || dir.startsWith(root+sep) || (existsSync(dir) && realpathSync(dir) !== dir)) {
    throw Error('Choose a private run directory outside the game checkout')
  }
  process.umask(0o077)
  const fd = lock(join(parent,'.riviera-studio.lock'))
  try { await runChecks(dir,values,fd) }
  finally { closeSync(fd) }
}

if (import.meta.main) {
  main().catch(error => {
    console.error(error.message)
    process.exitCode = 1
  })
}
