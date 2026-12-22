// Isolated compatibility experiment on public source. No release decision.
import {createHash} from 'node:crypto'
import {spawnSync} from 'node:child_process'
import {mkdirSync,readFileSync,writeFileSync,lstatSync} from 'node:fs'
import {resolve,dirname,basename} from 'node:path'
import {networkInterfaces} from 'node:os'
const tool=process.argv[2], root=resolve('.'), temp=resolve('work')
const sha=b=>createHash('sha256').update(b).digest('hex')
const note=message=>console.log('LAB '+message)
function need(condition,label){
  if(!condition)throw Error('qualification: '+label)
}
function run(exe,args,cwd=temp,expected=0){
  const p=spawnSync(exe,args,{cwd,encoding:'utf8',timeout:100000,maxBuffer:24*1024*1024})
  need(!p.error&&!p.signal&&p.status===expected,'tool execution '+basename(exe)+' status '+p.status)
  return p
}
function lock(){
  const json=JSON.parse(readFileSync('package-lock.json','utf8'))
  need(json.lockfileVersion===1,'upstream lock format')
  let count=0,legacy=0,bundled=0
  function visit(map){
    for(const pkg of Object.values(map||{})){
      if(pkg.bundled)bundled++
      else{
        const url=new URL(pkg.resolved)
        need(url.origin==='https://registry.npmjs.org'&&!url.username&&!url.password,'registry')
        need(/^sha(1|512)-[a-zA-Z0-9+/]+=*$/.test(pkg.integrity||''),'integrity')
        if(pkg.integrity.startsWith('sha1-'))legacy++
        count++
      }
      visit(pkg.dependencies)
    }
  }
  visit(json.dependencies)
  note('upstream lock entries '+count+' bundled '+bundled+' legacy digests '+legacy)
  need(count===727&&bundled===66&&legacy===264,'dependency baseline')
}
const write=(name,bytes)=>{
  const filename=resolve(temp,name)
  need(filename.startsWith(temp+'/'),'staged path')
  mkdirSync(dirname(filename),{recursive:true})
  writeFileSync(filename,bytes,{flag:'wx'})
  need(sha(readFileSync(filename))===sha(bytes),'copy verification')
  return filename
}
function inventory(){
  const game=resolve('subject')
  const list=run('git',['ls-tree','-r','HEAD'],game).stdout.trim().split('\n')
  const files=new Map()
  for(const line of list){
    if(!/\.(?:[cm]?js|cpp)$/.test(line))continue
    const [,id,name]=/^100(?:644|755) blob ([a-f0-9]{40})\t([\w./-]+)$/.exec(line)||[]
    need(name&&!files.has(name)&&!name.includes('..')&&lstatSync(resolve(game,name)).isFile(),'source path')
    const b=readFileSync(resolve(game,name))
    const actual=createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex')
    need(actual===id,'source bytes')
    files.set(name,{b,id})
  }
  const digest=sha([...files.keys()].sort().map(p=>p+'\t'+files.get(p).id+'\n').join(''))
  need(files.size===448&&digest==='a0ac7c6fa38cdd9889a32dc2c678bded35637ee13dfac85c8bfc321557491069','reference inventory')
  note('reference inventory '+files.size+' sha256 '+digest)
  return files
}
function offline(){
  need(process.getuid()!==0&&!Object.keys(networkInterfaces()).some(x=>x!=='lo'),'network or identity')
  need(process.versions.node.split('.')[0]==='24','Node version')
}

function clang(files){
  const cc='/usr/bin/clang++-18',tidy='/usr/bin/clang-tidy-18',gxx='/usr/bin/x86_64-w64-mingw32-g++-posix'
  const version=(exe,flag)=>run(exe,[flag]).stdout.trim()
  for(const exe of [cc,tidy])need(/\bversion 18\.1\.3\b/.test(version(exe,'--version')),'LLVM version')
  const target=version(gxx,'-dumpmachine'), release=version(gxx,'-dumpfullversion')
  need(/^[a-zA-Z0-9_.-]{1,48}$/.test(target)&&/^[a-zA-Z0-9_.+-]{1,48}$/.test(release),'compiler identity format')
  note('compiler triple '+target+' version '+release)
  need(target==='x86_64-w64-mingw32','POSIX target')
  need(release==='13.2.0','POSIX version')
  const std=dirname(version(gxx,'-print-libgcc-file-name'))+'/include/c++'
  need(std.endsWith('/13-posix/include/c++'),'compiler ABI')
  const flags=['--target=x86_64-w64-windows-gnu','--sysroot=/usr/x86_64-w64-mingw32','-nostdinc++',
    '-isystem',std,'-isystem',std+'/x86_64-w64-mingw32','-isystem',std+'/backward',
    '-std=c++17','-O2','-Wall','-Wextra','-fstack-protector-strong','-D_FORTIFY_SOURCE=2']
  const opts=['--config={}','--checks=-*,clang-analyzer-*,clang-diagnostic-*','--warnings-as-errors=*','--header-filter=.*']
  const list=run(tidy,[...opts,'--list-checks']).stdout
  need(list.includes('clang-analyzer-deadcode.DeadStores'),'analyzer registration')
  note('Clang 18 target ready, checks sha256 '+sha(list))
  const control='unsigned probe(unsigned v){unsigned x; x=v+1u; x=v+2u; return x;}\n'
  const a=write('seed.cpp',control),b=write('clean.cpp',control.replace('x=v+1u; ',''))
  const parse=write('incomplete.cpp','unsigned unfinished(\n')
  const error=run(cc,[...flags,'-fsyntax-only',parse],temp,1)
  need(/error:/.test(error.stderr),'invalid translation unit')
  const analyze=(p,status=0)=>run(tidy,[...opts,p,'--',...flags],temp,status)
  const bad=analyze(a,1)
  need((bad.stdout+bad.stderr).match(/clang-analyzer-deadcode\.DeadStores/g)?.length===1,'dead assignment control')
  function clean(p){
    const result=analyze(p)
    need(!/error:|warning:|skipped|suppressed|warnings? generated/i.test(result.stdout+result.stderr),'diagnostic or omission')
  }
  clean(b)
  note('Clang three controls passed')
  const units=[...files.keys()].filter(p=>p.endsWith('.cpp'))
  need(units.length===1&&units[0]==='native/wheel.cpp','native scope')
  const wheel=write('native/wheel.cpp',files.get(units[0]).b)
  const macros=run(cc,[...flags,'-dM','-E',wheel]).stdout
  for(const key of ['_WIN64 1','__MINGW64__ 1','_WIN32_WINNT 0x0601','DIRECTINPUT_VERSION 0x0800','__cplusplus 201703L','_FORTIFY_SOURCE 2'])
    need(macros.includes('#define '+key+'\n'),'macro '+key)
  const ast=run(cc,[...flags,'-Werror','-fsyntax-only','-MD','-MF','deps','-Xclang','-ast-dump','-Xclang','-ast-dump-filter','-Xclang','main',wheel])
  need(/FunctionDecl .* main .*int \(int, char \*\*\)/.test(ast.stdout)&&!ast.stderr,'AST')
  need(readFileSync(resolve(temp,'deps'),'utf8').includes('/x86_64-w64-mingw32/include/dinput.h'),'DirectInput')
  note('one Windows translation unit parsed with DirectInput')
  clean(wheel)
  need(sha(readFileSync(wheel))===sha(files.get(units[0]).b),'native input changed')
  note('Clang clean completion on public native file')
}

function opengrep(files){
  const exe=resolve(temp,'opengrep')
  need(/\b2\.2\.0\b/.test(run(exe,['--version']).stdout),'Opengrep version')
  function scan(folder,rules,paths,flow=false){
    const config=write(folder+'.yaml',JSON.stringify({rules}))
    const args=['scan','--config',config,'--json','--strict','--jobs','2','--max-target-bytes','4194304']
    if(flow)args.push('--enable-interfile')
    const cwd=resolve(temp,folder)
    const report=spawnSync(exe,[...args,'.'],{cwd,encoding:'utf8',timeout:100000,maxBuffer:24*1024*1024})
    need(!report.error&&!report.signal&&Number.isInteger(report.status),'Opengrep process '+folder)
    note(folder+' exit '+report.status)
    const data=JSON.parse(report.stdout)
    if(Array.isArray(data?.errors)&&data.errors.length){
      note(folder+' errors '+data.errors.length+' expected files '+paths.length)
      for(const e of data.errors.slice(0,18)){
        const code=Number.isInteger(e?.code)?e.code:-1
        const type=String(e?.type)
        const kind=/parse|syntax/i.test(type)?'parse':/timeout/i.test(type)?'timeout':/memory/i.test(type)?'memory':'other'
        const index=paths.indexOf(String(e?.path||'').replace(/^\.\//,''))
        note(folder+' code '+code+' category '+kind+' path index '+index)
      }
    }
    if(report.status!==0&&Array.isArray(data?.paths?.scanned)){
      const observed=new Set(data.paths.scanned.map(x=>String(x).replace(/^\.\//,'')))
      const missing=paths.flatMap((x,i)=>observed.has(x)?[]:[i])
      note(folder+' observed '+observed.size+' missing '+missing.length+' indices '+missing.slice(0,18).join(' '))
    }
    need(report.status===0,'tool execution opengrep status '+report.status)
    need(Array.isArray(data.results)&&Array.isArray(data.errors)&&!data.errors.length,'report '+folder)
    const names=data.paths?.scanned?.map(x=>x.replace(/^\.\//,'')).sort()
    note(folder+' scanned '+(names?.length??0)+' expected '+paths.length+' rows '+data.results.length+' report sha256 '+sha(report.stdout))
    need(JSON.stringify(names)===JSON.stringify([...paths].sort()),'file coverage '+folder)
    return data.results.map(x=>[x.check_id.split('.').pop(),x.path.replace(/^\.\//,'')])
  }
  const rule=(id,lang,pattern)=>({id,languages:[lang],severity:'INFO',message:'Qualification marker',pattern})
  let failed=0
  function check(name,fn){
    try{fn();note(name+' verified')}
    catch(e){failed++;note(name+' incomplete '+safeReason(e))}
  }
  // First inventory only. Two positive API markers are expected in this public tree.
  check('coverage',()=>{
    const manifest=[]
    for(const [name,{b}] of files){
      const dest=/\.[mc]js$/.test(name)?name+'.js':name
      write('coverage/'+dest,b)
      manifest.push(dest)
    }
    write('coverage/.semgrepignore','\n')
    const rows=scan('coverage',[rule('bridge','javascript','contextBridge.exposeInMainWorld(...)'),
      rule('foreground','cpp','GetForegroundWindow()')],manifest)
    need(rows.some(([id,p])=>id==='bridge'&&p==='preload.cjs.js')&&
         rows.some(([id,p])=>id==='foreground'&&p==='native/wheel.cpp'),'API markers')
    for(const [name,{b}] of files){
      const dest=/\.[mc]js$/.test(name)?name+'.js':name
      need(sha(readFileSync(resolve(temp,'coverage',dest)))===sha(b),'staged input changed')
    }
  })
  // Inert names only. No OS action or real data is involved.
  for(const [lang,ext] of [['javascript','js'],['typescript','ts'],['cpp','cpp']]){
    for(const mode of ['local','function','file'])for(const fixed of [true,false]){
      const dir=lang+'-'+mode+(fixed?'-clean':'-seed')
      check(dir,()=>{
        const paths=[]
        function put(tag,text){const p=tag+'.'+ext;paths.push(p);write(dir+'/'+p,text+'\n')}
        const cpp=lang==='cpp', input=fixed?'7':'studioNumber()'
        const head=cpp?'int studioNumber(); void studioDisplay(int value);':''
        const open=cpp?'void drive() {':'function drive() {'
        const helper=cpp?'void forwardMark(int value){studioDisplay(value);}':
          'function forwardMark(value){studioDisplay(value);}'
        if(mode==='local'){
          put('check',head+open+'studioDisplay('+input+');}')
        }else if(mode==='function'){
          put('check',head+helper+open+'forwardMark('+input+');}')
        }else{
          put('helper',(cpp?'void studioDisplay(int value);':'export ')+helper)
          put('check',(cpp?'int studioNumber(); void forwardMark(int value);':"import {forwardMark} from './helper';")+
            open+'forwardMark('+input+');}')
        }
        const rows=scan(dir,[{id:'passage',languages:[lang],severity:'INFO',message:'Synthetic flow',
          mode:'taint',options:{taint_interfile:true},
          'pattern-sources':[{pattern:'studioNumber()'}],'pattern-sinks':[{pattern:'studioDisplay(...)'}]}],paths,true)
        if(fixed)need(rows.length===0,'fixed control')
        else need(rows.length===1&&rows[0][0]==='passage'&&rows[0][1]===(mode==='file'?'helper':'check')+'.'+ext,'flow oracle')
      })
    }
  }
  need(failed===0,'Opengrep qualification failures '+failed)
}

async function electrong(files){
  const upstream=resolve('electro')
  const build=run(process.execPath,['node_modules/babel-cli/bin/babel.js','./src','--out-dir','dist'],upstream)
  need(!build.stderr.includes('Error:'),'Babel')
  run('cp',['-a','kb','db','dist/'],upstream)
  for(const sub of ['util/md2html/stylesheets','util/assets']){
    run('cp',['-a','src/'+sub,'dist/'+sub],upstream)
  }
  note('ElectroNG core built offline')
  const checks=['ContextIsolationJSCheck','SandboxJSCheck']
  const ids=['CONTEXT_ISOLATION_JS_CHECK','SANDBOX_JS_CHECK']
  const {initiateScan}=await import(resolve(upstream,'dist/core.js')).then(m=>m.default??m)
  const scan=async(filesByName,which)=>{
    const dir=resolve(temp,which)
    const todo=new Map()
    for(const [file,data] of filesByName){
      need(!/eng-disable/i.test(data.toString()),'suppression marker')
      const dest=write(which+'/'+file+'.js',data)
      todo.set(dest,sha(data))
    }
    const all=new Map(todo)
    let pending,final
    const result=await new Promise((accept,reject)=>{
      const fail=()=>reject(Error('incomplete engine stream'))
      const timer=setTimeout(fail,45000)
      initiateScan({input:dir,electronVersionOverride:'45.7.0',customScan:[...checks],
        projectFile:false,output:false}).subscribe({
        next(e){
          try{
            need(!final,'late stream event')
            if(e.status==='Checking file'){
              need(!pending&&todo.has(e.file),'file order')
              pending=e.file
            }else if(e.status==='New Issues Pushed'){
              need(pending&&Array.isArray(e.issues)&&todo.delete(pending),'positive parse')
              pending=null
            }else if(e.status==='Completed'){
              need(!pending&&!todo.size&&e.progress==='100.0','all inputs')
              for(const key of ['errors','globalChecks','decorators'])need(Array.isArray(e[key])&&!e[key].length,key)
              need(Array.isArray(e.issues)&&e.atomicChecks?.length===2&&checks.every((name,i)=>
                e.atomicChecks.some(c=>c.name===name&&c.id===ids[i])),'check registration')
              final=e
            }
          }catch{fail()}
        },
        error:fail,
        complete(){clearTimeout(timer);if(final)accept(final);else fail()}
      })
    })
    for(const [path,digest] of all)need(sha(readFileSync(path))===digest,'staged bytes changed')
    note(which+' successful parses '+all.size+' issues '+result.issues.length)
    for(const issue of result.issues)need(all.has(issue.file)&&all.get(issue.file)===issue.fileAttr?.sha2,'issue input')
    return result.issues
  }
  const example=value=>'new BrowserWindow({webPreferences:{sandbox:'+value+',contextIsolation:'+value+'}});\n'
  const rows=await scan([['seed.cjs',example(false)],['fixed.cjs',example(true)]],'paired')
  need(rows.length===2&&ids.every(id=>rows.some(x=>x.id===id&&basename(x.file)==='seed.cjs.js')),'desktop controls')
  note('ElectroNG paired controls passed')
  const subset=[...files].filter(([name])=>name.endsWith('.cjs')).map(([name,data])=>[name,data.b])
  need(subset.length===4,'desktop inventory')
  need((await scan(subset,'desktop')).length===0,'desktop review required')
}
async function main(){
  if(tool==='lock')return lock()
  offline()
  const files=inventory()
  switch(tool){
    case 'clang': clang(files);break
    case 'opengrep': opengrep(files);break
    case 'electrong': await electrong(files);break
    default: throw Error('unexpected role')
  }
  need(inventory().size===files.size,'changed input')
  note('finished '+tool+' compatibility checks only')
}
// Never echo scanner findings, private paths or source into a public log.
function safeReason(e){return /^qualification: [A-Za-z0-9 ._+/-]{1,100}$/.test(e.message)?e.message.slice(15):'execution incomplete'}
main().catch(e=>{
  console.error('LAB HOLD '+safeReason(e))
  process.exitCode=1
})
