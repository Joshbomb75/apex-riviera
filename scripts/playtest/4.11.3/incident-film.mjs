// Run from repo root with Chromium and FFmpeg. Pass an older source checkout
// as argument to film the same inputs. See docs/playtests/4.11.3-film.md.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs'
import {join,resolve,relative} from 'node:path'
import {build} from 'esbuild'
import {chromium} from 'playwright-core'
import {scenarios} from '../../../tests/contact-scenes.mjs'

const {CHROME='/usr/bin/chromium',OUT='dist/incidents',WIDTH='384',FPS='10',MATCH='.',REFERENCE}=process.env
const width=Number(WIDTH),height=2*Math.round(width*9/32),fps=Number(FPS),duration=3
assert.ok(width>=320&&width%2===0&&[10,12,15,20,30,60].includes(fps))
const filter=new RegExp(MATCH)
const root=process.argv[2]?resolve(process.argv[2]):process.cwd()
const version=JSON.parse(readFileSync(join(root,'package.json'))).version
const {outputFiles,metafile}=await build({bundle:true,write:false,metafile:true,globalName:'film',
  entryPoints:['scripts/playtest/4.11.3/incident-render.js'],plugins:[{
    // Use the current fixtures with just one revision of the game, including
    // resetTyres imported by the fixtures.
    name:'revision',setup(b){
      b.onResolve({filter:/^\.\..*\/src\//},({resolveDir,path})=>{
        const file=relative('src',resolve(resolveDir,path))
        if(!file.startsWith('..'))return {path:join(root,'src',file)}
      })
    }
  }]})
if(process.argv[2])assert.ok(!Object.keys(metafile.inputs).some(key=>key.startsWith('src/')))

function movie(dir){
  execFileSync('ffmpeg',['-y','-v','error','-filter_complex_threads','1',
    '-framerate',FPS,'-i','player-%03d.jpg','-framerate',FPS,'-i','rival-%03d.jpg',
    '-f','s16le','-ar','48000','-ac','2','-i','replay.pcm','-t',String(duration),
    '-filter_complex','[0:v][1:v]hstack[v]','-map','[v]','-map','2:a','-threads','1',
    '-c:v','libx264','-crf','17','-pix_fmt','yuv420p','-c:a','aac','-movflags','+faststart',
    'incident.mp4'],{cwd:dir})
}

const browser=await chromium.launch({executablePath:CHROME,args:[
  '--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-dev-shm-usage'
]})
const errors=[]
let count=0
try{
  for(const course of ['azur','canyon','fjord','orbit','dive']){
    const stretches=course==='azur'?['grid']:course==='dive'?['out','back','under']:['out','back']
    const scenes=stretches.flatMap(stretch=>{
      const names=stretch==='under'?['clear','rear']:scenarios
      return names.map(name=>({stretch,name,id:[course,stretch,name].join('-')}))
    }).filter(s=>filter.test(s.id))
    if(!scenes.length)continue
    const page=await browser.newPage({offline:true,viewport:{width,height}})
    page.on('pageerror',e=>errors.push(e.message))
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(-400))})
    await page.setContent('<canvas></canvas>')
    await page.evaluate(o=>window.options=o,{course,fps,duration})
    await page.addScriptTag({content:outputFiles[0].text})
    assert.deepEqual(errors,[])
    for(const scene of scenes){
      const dir=join(OUT,scene.id)
      mkdirSync(dir,{recursive:true})
      const trace=await page.evaluate(s=>film.record(s),scene)
      const tick=trace.findIndex(row=>row[0].impact>0)
      assert.ok(trace.flat().every(c=>Object.values(c).every(Number.isFinite)),scene.id)
      const submerged=scene.stretch==='under'
      if(!process.argv[2]){
        if(!submerged){
          for(const [i,car] of trace.at(-1).entries()){
            assert.ok(trace.some(row=>row[i].impact>0),scene.id+' missed car '+i)
            assert.ok(!car.wall&&car.speed>10,scene.id+' recovery, car '+i)
          }
        }
        if(scene.name==='clear')assert.equal(tick,-1)
        else assert.ok(tick>0&&tick<120&&trace[tick][1].impact>0,scene.id)
        assert.ok(trace.flat().every(c=>!!c.air===submerged&&!c.resets),scene.id)
      }
      const data={version,width,height,fps,duration,tick,trace}
      if(REFERENCE){
        const prior=JSON.parse(readFileSync(join(REFERENCE,scene.id,'trace.json')))
        for(const key of ['width','height','fps','duration'])assert.equal(data[key],prior[key])
        assert.deepEqual(trace[0],prior.trace[0],scene.id+' initial state')
        if(submerged)assert.deepEqual(trace,prior.trace,scene.id+' all five trajectories')
      }
      writeFileSync(join(dir,'trace.json'),JSON.stringify(data))
      const pcm=Buffer.from(await page.evaluate(()=>film.audio()),'base64')
      assert.equal(pcm.length,48000*duration*4)
      let energy=0
      for(let i=0;i<pcm.length;i+=2)energy+=(pcm.readInt16LE(i)/32768)**2
      assert.ok(Math.sqrt(2*energy/pcm.length)>.005,scene.id+' silent mix')
      writeFileSync(join(dir,'replay.pcm'),pcm)
      const centres=[]
      for(const [view,label] of ['player','rival'].entries()){
        // Also keep the first complete 30 Hz replay sample after the hit.
        const indices=Array.from({length:duration*fps},(_,i)=>i)
        if(tick>0)indices.push(Math.ceil(tick/4)*fps/30)
        for(const [i,index] of indices.entries()){
          const {visible,centre,error,triangles,jpeg}=await page.evaluate(args=>film.frame(args),{view,index})
          assert.ok(visible&&centre.every(x=>Math.abs(x)<1)&&triangles>0,[scene.id,label,index,centre].join(' '))
          assert.equal(error,0)
          assert.deepEqual(errors,[])
          centres.push({view,index,centre})
          const suffix=i===duration*fps?'impact':String(index).padStart(3,'0')
          writeFileSync(join(dir,label+'-'+suffix+'.jpg'),Buffer.from(jpeg,'base64'))
        }
      }
      writeFileSync(join(dir,'framing.json'),JSON.stringify(centres))
      movie(dir)
      console.log(version,scene.id,'contact',tick,'frames',centres.length)
      count++
    }
    await page.evaluate(()=>film.dispose())
    await page.close()
  }
  assert.ok(count>0,'No matching incidents')
  assert.deepEqual(errors,[])
}finally{await browser.close()}
