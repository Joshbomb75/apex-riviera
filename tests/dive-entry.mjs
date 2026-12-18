// Repeat the same instrumented Borealis race in one WebGL context. Run
// SOURCE=/path/to/old/checkout BASELINE=1 for the pre-fix measurements.
// SWITCH=1 starts in Chase and selects Cockpit on the road, then repeats
// with a paused seat preview. SWITCH=wet waits until first immersion.
// Readback timings are not display timings.
import {chromium} from 'playwright-core'
import {build} from 'esbuild'
import {mkdirSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'

const width=Number(process.env.WIDTH)||512
const switching=!!process.env.SWITCH
const switchAt=process.env.SWITCH==='wet'?406:289
const checks=[]
// Use the measured version's gate and the two original exit offsets.
const {gates,landing,split}=await import(pathToFileURL(resolve(process.env.SOURCE||'.','src/dive/course.js')))
const middle=Math.round(gates[1].s-56),exit=Math.round(landing+31),spray=Math.round(landing+66)
if(process.env.PROFILE)assert.ok(['0','8'].includes(process.env.PROFILE),'Use PROFILE=0 or PROFILE=8')
const out=process.env.SHOTS||'dist/dive-entry'
mkdirSync(out,{recursive:true})
const {outputFiles}=await build({bundle:true,write:false,stdin:{
  resolveDir:resolve(process.env.SOURCE||'.'),contents:`
  import {createDiveGraphics} from './src/dive/render.js'
  import {DiveRace} from './src/dive/race.js'
  import {DiveAudio} from './src/dive/audio.js'
  import {diveHud} from './src/dive/hud.js'
  import {applyProfile,profiles} from './src/profile.js'
  const {profile,view}=window.options
  const settings={wet:false,view,scale:1,halo:0,motion:1,fov:63,blur:.65,tear:0,dirt:false,chassis:0,livery:0}
  applyProfile(settings,profiles[profile])
  const canvas=document.querySelector('canvas')
  const sound=new DiveAudio()
  sound.start()
  const hud=diveHud()
  const g=createDiveGraphics(canvas,settings)
  const {renderer,camera,scene}=g,gl=renderer.getContext(),info=renderer.info
  const now=()=>performance.now()
  const pixel=new Uint8Array(4)
  const sync=()=>gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel)
  let row,object,loading=true,bound,staging=false
  const unusedMirrors=new Map()
  function begin(){
    row={links:[],allocations:[],bufferBytes:0,passes:[],particles:0,particleMs:0,audioMs:0,wash:[],washMs:0,mirrorStages:0,mirrorLinks:0}
  }
  function hook(target,key,before){
    const fn=target[key]
    target[key]=function(...args){before(...args);return fn.apply(this,args)}
  }
  const wash=sound.wash
  sound.wash=function(enter,car){
    row.wash.push(enter?'in':'out')
    const start=now()
    wash.call(this,enter,car)
    row.washMs+=now()-start
  }
  // Track which linear mirror programs are actually used on the road,
  // in traffic and during the opposite mirror cadence on the next run.
  hook(gl,'linkProgram',program=>{
    row.links.push(object||'other')
    if(staging){
      row.mirrorLinks++
      unusedMirrors.set(program,object)
    }
  })
  hook(gl,'useProgram',program=>bound=program)
  hook(gl,'bufferData',(_,data)=>row.bufferBytes+=data.byteLength??data)
  hook(gl,'texStorage2D',(target,levels,format,w,h)=>row.allocations.push([w,h,object]))
  const draw=renderer.renderBufferDirect
  renderer.renderBufferDirect=function(cam,sc,geo,mat,obj,group){
    object=obj.name||mat.name||mat.type
    const start=obj.isPoints?now():0
    draw.call(this,cam,sc,geo,mat,obj,group)
    if(!staging&&unusedMirrors.size)unusedMirrors.delete(bound)
    if(obj.isPoints){row.particles+=geo.attributes.position.count;row.particleMs+=now()-start}
    object=null
  }
  const render=renderer.render
  renderer.render=function(sc,cam){
    const target=this.getRenderTarget()
    staging=profile===0&&target&&this.getScissorTest()&&cam.layers.isEnabled(31)
    if(staging)row.mirrorStages++
    const kind=staging?'mirror-stage':loading?'prepare':sc!==scene?'post':cam===camera?'main':
      target?.width===Math.round(target?.height*16/9)?'reflection':'mirror'
    const start=now(),calls=info.render.calls,links=row.links.length,bytes=row.bufferBytes
    render.call(this,sc,cam)
    staging=false
    row.passes.push({kind,ms:now()-start,calls:info.render.calls-calls,links:row.links.length-links,bytes:row.bufferBytes-bytes})
  }
  function end(start){
    row.submitMs=now()-start
    sync()
    row.elapsedMs=now()-start
    row.gl=gl.getError()
    row.unseenMirrors=[...unusedMirrors.values()]
    row.programs=info.programs.length
    Object.assign(row,info.memory)
    return row
  }
  window.init=async()=>{
    begin()
    const start=now()
    await g.prepare({traffic:true})
    loading=false
    if(renderer.getRenderTarget()||renderer.getScissorTest())throw Error('Preparation leaked render state')
    const ext=gl.getExtension('WEBGL_debug_renderer_info')
    row.device=ext&&gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)
    return end(start)
  }
  let race
  window.sample=({s,capture,switchTo,paused,mirrorCheck})=>{
    begin()
    if(!s){
      race=new DiveRace({assist:true,solo:false})
      settings.view=view
    }
    const p=race.player
    // Step the real road and water solvers at 120 Hz. Keep sound live at
    // 60 Hz even between images so both splash transients actually fire.
    while(p.s<s&&race.time<55){
      for(let i=0;i<2;i++)race.tick(1/120,{throttle:1})
      const start=now()
      sound.update(1/60,race,settings.view,.65)
      row.audioMs=Math.max(row.audioMs,now()-start)
    }
    if(s&&p.s<s)throw Error('Could not reach '+s)
    const start=now()
    if(switchTo!==undefined)settings.view=switchTo
    const current=settings.view
    g.draw(paused?0:mirrorCheck?1/10:1/60,race,current)
    end(start)
    hud.drive(race,current,false,true,k=>k,camera)
    return {...row,s,view:current,paused,actual:p.s,y:camera.position.y,depth:p.depth,time:race.time,
      air:p.air,traffic:race.cars.filter(c=>c!==p&&c.air&&Math.abs(p.s-c.s)<100).length,
      gates:p.gates,resets:p.resets,cue:document.querySelector('#diveCue').textContent,
      calls:info.render.calls,image:capture?canvas.toDataURL().split(',')[1]:null}
  }
  window.finish=()=>{sound.dispose();g.dispose()}
`}})
const angle=process.env.MESA
  ?['--ignore-gpu-blocklist','--enable-webgl','--enable-gpu','--use-gl=angle','--use-angle=gl-egl']
  :['--enable-unsafe-swiftshader','--use-angle=swiftshader']
const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',
  args:['--no-sandbox',...angle,'--disable-dev-shm-usage',
    '--autoplay-policy=no-user-gesture-required','--renderer-process-limit=1']})
try{
  for(const profile of process.env.PROFILE?[+process.env.PROFILE]:[0,8]){
    for(const view of switching?[1]:process.env.VIEW?[+process.env.VIEW]:[0,1]){
      const page=await browser.newPage({viewport:{width,height:Math.round(width*9/16)}})
      const errors=[]
      page.on('pageerror',e=>errors.push(e.message))
      page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(-2000))})
      await page.setContent('<canvas id="world"></canvas><div id="film" hidden></div>')
      await page.evaluate(options=>window.options=options,{profile,view})
      await page.addScriptTag({content:outputFiles[0].text})
      const label=(profile===0?'low':'ultraPlus')+'-'+(switching?(switchAt===406?'wet':'change'):view?'chase':'cockpit')
      const result={profile,view,width,prepare:await page.evaluate(()=>window.init())}
      console.log(label,'prepared',result.prepare.elapsedMs.toFixed(1),result.prepare.device)
      assert.equal(result.prepare.gl,0)
      if(!process.env.BASELINE){
        assert.equal(result.prepare.mirrorStages,profile===0?1:0)
        if(profile===0)assert.ok(result.prepare.mirrorLinks>0)
      }
      for(const lap of ['cold','warm']){
        const rows=result[lap]=[]
        const frames=switching&&profile===8?[0,289,390,406,414,610,exit]:
          switching&&switchAt===289?[0,289,331,372,390,397,403,406,414,425,441,610,middle,exit,spray]:
          [0,223,289,372,390,403,406,414,425,441,610,middle,exit,spray]
        // Keep both original splash sequences. In Narrows the bend hides
        // two prepared variants from the 610 m rear view. Sample beyond
        // the split as well, allowing a whole Low mirror interval to elapse.
        const rear=split+95
        if(profile===0&&!view&&!switching&&lap==='warm'&&!process.env.BASELINE)
          frames.splice(frames.indexOf(middle),0,rear)
        for(const s of frames){
          const capture=[390,406,414,425,441,610,middle,exit,spray].includes(s)
          const switchTo=switching&&s===switchAt?0:undefined
          const paused=switchTo===0&&lap==='warm'
          const mirrorCheck=s===rear
          const {image,...row}=await page.evaluate(o=>window.sample(o),{s,capture,switchTo,paused,mirrorCheck})
          if(mirrorCheck){
            assert.ok(row.passes.some(p=>p.kind==='mirror'&&p.calls>0))
            assert.deepEqual(row.unseenMirrors,[])
          }
          rows.push(row)
          writeFileSync(out+'/'+label+'.json',JSON.stringify(result,null,2))
          assert.deepEqual(errors,[])
          assert.equal(row.gl,0)
          assert.equal(row.resets,0)
          assert.ok(row.calls>0&&row.cue)
          if(capture){
            assert.ok(image.length>3000)
            writeFileSync(out+'/'+label+'-'+lap+'-'+s+'.png',Buffer.from(image,'base64'))
          }
          console.log(label,lap,s,row.y.toFixed(1),row.submitMs.toFixed(1),row.elapsedMs.toFixed(1),
            row.links.length,row.bufferBytes,row.allocations.length,row.particles,row.wash)
        }
        assert.deepEqual(rows.flatMap(r=>r.wash),['in','out'])
        assert.ok(rows.find(r=>r.s===610).traffic>0)
        assert.match(rows.find(r=>r.s===610).cue,/Current Channel/)
        assert.equal(rows.at(-1).gates,3)
        const resurfaced=rows.find(r=>r.s===exit)
        assert.ok(!resurfaced.air&&resurfaced.actual>=landing&&resurfaced.y>0,'exit sample must be back above water')
        if(switching){
          assert.equal(rows[0].view,1)
          assert.equal(rows.find(r=>r.s===switchAt).paused,lap==='warm')
          assert.equal(rows.at(-1).view,0)
        }
        if(!process.env.BASELINE){
          if(profile===0){
            assert.equal(rows.reduce((n,r)=>n+r.mirrorStages,0),0)
            if(switching){
              const seat=rows.find(r=>r.s===switchAt)
              // The old road switch linked 12 programs. Deferred mirror
              // preparation would push this up to 37 in the same frame.
              assert.ok(seat.links.length<=(lap==='cold'?12:0))
            }
            if(!switching&&!view&&lap==='warm')assert.deepEqual(rows.at(-1).unseenMirrors,[])
          }
          // A deliberate first-ever switch at immersion pays for both
          // views on that frame. Count it separately from later frames.
          const crossing=rows.filter(r=>r.s>=372&&!(switching&&lap==='cold'&&r.s===switchAt))
          for(const r of crossing)if(r.links.length)checks.push({label,lap,s:r.s,unexpectedLinks:r.links})
          // Gate boards and the canopy copy were previously uploaded in
          // the crossing. Speed-dependent wheel markings are unrelated.
          assert.equal(crossing.flatMap(r=>r.allocations).filter(([w,h,o])=>
            o==='MeshBasicMaterial'&&h===144||!o&&w===width&&h===Math.round(width*9/16)).length,0)
          assert.ok(crossing.some(r=>r.particles>0))
          assert.equal(crossing.some(r=>r.passes.some(p=>p.kind==='reflection')),profile===8)
        }
      }
      await page.evaluate(()=>window.finish())
      await page.close()
    }
  }
}finally{await browser.close()}
assert.deepEqual(checks,[])
