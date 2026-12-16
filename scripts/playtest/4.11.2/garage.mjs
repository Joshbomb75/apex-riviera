// Probe the actual menu loop and both real renderers. Supply ROOT pointing to
// a built checkout to run the identical route against an earlier version.
import {build} from 'esbuild'
import {chromium} from 'playwright-core'
import {mkdirSync,readFileSync,readdirSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'

const {CHROME='/usr/bin/chromium',ROOT='.',OUT='dist/garage',WIDTH='832',SCALE='.7',
  PRESETS='0,8',VISITS='3',HARDWARE='0'}=process.env
const width=Number(WIDTH),height=width*9/16,root=resolve(ROOT)
const source=path=>readFileSync(join(root,path),'utf8')
const main=source('src/main.js')+`
  import {chassis as labels,liveries as colours} from './constructor.js';
  window.garageState=()=>({g,session,settings,mode,clock,labels,colours});
`
const images=Object.fromEntries(readdirSync(join(root,'media/preview')).filter(f=>f.endsWith('.jpg'))
  .map(f=>[f.slice(0,-4),'data:image/jpeg;base64,'+readFileSync(join(root,'media/preview',f),'base64')]))
const {outputFiles}=await build({stdin:{contents:main,resolveDir:join(root,'src')},target:'chrome120',
  bundle:true,minify:true,write:false,define:{RIVIERA_BACKDROPS:JSON.stringify(images)}})
// The offline build contains one inline bundle. Verify its bounds and its
// existing CSP hash before changing just the code and the matching digest.
function instrument(document,code){
  const open='<script>',close='</script>'
  const tag=document.indexOf(open),start=tag+open.length,end=document.indexOf(close)
  assert.ok(tag>=0&&end>start&&tag===document.lastIndexOf(open)&&end===document.lastIndexOf(close),
    'Expected one inline game bundle')
  assert.ok(code.length&&!code.toLowerCase().includes('</script'),'Invalid inline probe')
  const hash=text=>createHash('sha256').update(text).digest('base64')
  const original=hash(document.slice(start,end))
  const meta='<meta http-equiv="Content-Security-Policy" content="'
  const policy=document.indexOf(meta),limit=document.indexOf('">',policy)
  const prefix="script-src 'sha256-",directive=prefix+original+"'"
  const pos=document.indexOf(directive)
  assert.ok(policy>=0&&policy===document.lastIndexOf(meta)&&limit<tag&&
    pos>=policy+meta.length&&pos+directive.length<=limit&&pos===document.lastIndexOf(directive),
    'Expected a CSP hash matching the original game bundle')
  const digest=pos+prefix.length
  return document.slice(0,digest)+hash(code)+document.slice(digest+original.length,start)+code+document.slice(end)
}
const html=instrument(source('dist/index.html'),outputFiles[0].text)
const browser=await chromium.launch({executablePath:CHROME,...(HARDWARE==='1'?{}:{
  env:{...process.env,LIBGL_ALWAYS_SOFTWARE:'1',LP_NUM_THREADS:'1',EGL_PLATFORM:'surfaceless'},
  args:['--no-sandbox','--ignore-gpu-blocklist','--enable-webgl','--enable-gpu','--use-gl=angle','--use-angle=gl-egl']
})})
mkdirSync(OUT,{recursive:true})
try{
  for(const preset of PRESETS.split(',').map(Number)){
    const settings={venue:'azur',wet:false,golden:false,volume:0,music:0,chassis:0,livery:0,
      films:false,view:1,preset,quality:preset===8?3:0,scale:Number(SCALE),menuMotion:'full'}
    const report={preset,settings,width,height,bundle:createHash('sha256').update(html).digest('hex'),steps:[],visits:[]}
    const page=await browser.newPage({viewport:{width,height},offline:true})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(-500))})
    const cdp=await page.context().newCDPSession(page)
    await cdp.send('Performance.enable',{timeDomain:'threadTicks'})
    const cpu=async()=>(await cdp.send('Performance.getMetrics')).metrics.find(m=>m.name==='TaskDuration')?.value
    await page.addInitScript(settings=>{
      localStorage.setItem('riviera-08',JSON.stringify({settings}))
      const raf=requestAnimationFrame.bind(window),queue=new Map()
      let id=0,renderer,gl,timer,queries=[],results={},rendered=[],disposed=0
      window.requestAnimationFrame=fn=>{queue.set(++id,fn);return id}
      window.cancelAnimationFrame=key=>queue.delete(key)
      function probe(){
        renderer=garageState().g.renderer
        gl=renderer.getContext()
        timer=gl.getExtension('EXT_disjoint_timer_query_webgl2')
        const draw=renderer.render.bind(renderer)
        const seen=new WeakSet()
        renderer.render=(scene,camera)=>{
          draw(scene,camera)
          if(!scene.isScene||!camera.isPerspectiveCamera||camera.fov<25)return
          const cars=[]
          scene.traverseVisible(o=>{
            if(o.userData.livery)cars.push(o)
          })
          if(!cars.length)return
          for(const car of cars)car.traverse(o=>{
            if(!o.geometry||seen.has(o.geometry))return
            seen.add(o.geometry)
            o.geometry.addEventListener('dispose',()=>disposed++)
          })
          rendered.push({id:cars[0].id,count:cars.length,name:cars[0].name,paint:cars[0].userData.livery,
            camera:camera.id,pos:camera.position.toArray(),fov:camera.fov})
        }
      }
      window.results=()=>results
      window.gpu=()=>({size:[gl.drawingBufferWidth,gl.drawingBufferHeight],timer:!!timer,
        renderer:gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)})
      window.stepGarage=async(keys,slot)=>{
        let turns=0,target,prior=0,first=0,handler=0,gap=0,latest,previous,draw=0,fence=0
        const frames=[]
        for(;;){
          const now=await new Promise(raf)
          if(!turns){
            first=performance.now()
            for(const code of keys){
              if(code==='Garage')Array.from(document.querySelectorAll('#choices button')).find(b=>b.textContent.startsWith('Garage')).click()
              else for(const type of ['keydown','keyup'])document.dispatchEvent(new KeyboardEvent(type,{code,key:code,cancelable:true,bubbles:true}))
            }
            handler=performance.now()-first
          }
          const q=timer&&gl.createQuery()
          if(q)gl.beginQuery(timer.TIME_ELAPSED_EXT,q)
          const start=performance.now()
          if(turns)gap=Math.max(gap,start-prior)
          prior=start
          rendered=[]
          const batch=[...queue.values()]
          queue.clear()
          for(const fn of batch)fn(now)
          const drawn=performance.now()
          draw+=drawn-start
          if(!renderer)probe()
          if(q){
            gl.endQuery(timer.TIME_ELAPSED_EXT)
            queries.push({q,slot})
          }
          // Synchronise with the completed colour buffer. Actual presentation
          // may be later. Only compare the same probe, machine and preset.
          gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4))
          fence+=performance.now()-drawn
          const done=performance.now()-first
          const {mode,clock,settings,labels,colours}=garageState()
          target={name:labels[settings.chassis].code,paint:colours[settings.livery].name}
          latest=rendered.at(-1)
          if(gl.getError()||gl.isContextLost())throw Error('WebGL interruption')
          frames.push({clock,done,...latest})
          if(latest&&previous&&latest.camera===previous.camera&&latest.pos.every((v,i)=>v===previous.pos[i]))throw Error('Stopped camera')
          previous=latest
          turns++
          const panel=document.querySelector('#panel')
          if(mode==='car'&&panel.dataset.course&&!panel.dataset.live)throw Error('Poster fallback')
          const ready=mode!=='car'||latest?.name.includes(target.name)&&latest.paint===target.paint
          if(ready&&panel.dataset.live!=='pending'||turns===60){
            await new Promise(raf)
            const turn=performance.now()-first
            gap=Math.max(gap,first+turn-prior)
            if(timer){
              const invalid=gl.getParameter(timer.GPU_DISJOINT_EXT)
              queries=queries.filter(({q,slot})=>{
                if(!invalid&&!gl.getQueryParameter(q,gl.QUERY_RESULT_AVAILABLE))return true
                if(!invalid)(results[slot]??=[]).push(gl.getQueryParameter(q,gl.QUERY_RESULT)/1e6)
                gl.deleteQuery(q)
                return false
              })
            }
            return {turn,done,handler,gap,draw,fence,frames,mode,target,turns,ready,disposed,live:panel.dataset.live,
              programs:renderer.info.programs.length,...renderer.info.memory}
          }
        }
      }
    },settings)
    await page.route('http://localhost/garage',r=>r.fulfill({body:html,contentType:'text/html'}))
    await page.goto('http://localhost/garage')
    await page.evaluate(()=>document.fonts.ready)
    let phase
    const step=async(label,...keys)=>{
      const start=await cpu()
      const data=await page.evaluate(args=>stepGarage(...args),[keys,report.steps.length])
      data.cpuMs=((await cpu())-start)*1000
      report.steps.push({phase,label,keys,...data})
      assert.deepEqual(errors,[])
      assert.ok(data.ready,'Stale '+JSON.stringify(data))
      if(['open','first paint','repeat paint','first chassis','grid'].includes(label))console.log(phase,label,data.target,data.done,data.cpuMs)
      if(data.mode==='car'){
        const frame=data.frames.at(-1)
        assert.equal(frame.count,1)
        assert.ok(frame.name.includes(data.target.name))
        assert.equal(frame.paint,data.target.paint)
      }
      return data
    }
    const shot=label=>page.screenshot({path:join(OUT,preset+'-'+phase+'-'+label+'.png')})
    const checkpoint=async()=>{
      await cdp.send('HeapProfiler.collectGarbage')
      const {usedSize,backingStorageSize}=await cdp.send('Runtime.getHeapUsage')
      const {geometries,textures,programs,disposed}=report.steps.at(-1)
      const info={phase,geometries,textures,programs,disposed,usedSize,backingStorageSize}
      report.visits.push(info)
      console.log(preset,info)
    }
    const flush=()=>writeFileSync(join(OUT,preset+'.json'),JSON.stringify(report,null,2))
    await step('boot')
    report.gpu=await page.evaluate(()=>gpu())
    console.log(report.gpu)
    const R='ArrowRight',L='ArrowLeft',D='ArrowDown',U='ArrowUp',B='Escape',A='Enter'
    for(phase of ['home','browse','ready']){
      if(phase==='browse')await step('select', 'Home',A,'End',U)
      if(phase==='ready')await step('confirm',D,A)
      const key=phase==='home'?'Garage':'KeyG'
      const open=await step('open',key)
      assert.equal(open.mode,'car')
      if(phase!=='home')assert.ok(open.live.startsWith(phase==='browse'?'orbit-':'dive-'))
      await shot('initial')
      await step('first paint',D,R)
      await shot('paint')
      await step('repeat paint',L)
      await step('first chassis',U,R)
      await shot('chassis')
      // Every combination, with two reversals before the final input.
      for(let chassis=0;chassis<3;chassis++){
        const dir=chassis===1?L:R,back=dir===R?L:R
        for(let i=0;i<8;i++)await step('reverse paint',...(i===0?[D]:[]),dir,back,dir)
        await step('reverse chassis',U,R,L,R)
      }
      await step('leave',B)
      await checkpoint()
      flush()
      for(let i=1;i<Number(VISITS);i++){
        await step('return',key)
        await step('burst',R,L,R,D,L,R,L,U,R,L,R)
        await step('leave',B)
        await checkpoint()
      }
      flush()
    }
    // Leave Ready, select the Home venue and launch immediately after the
    // final two edits, without a preparation frame in between.
    await step('road',B,'Home',A,'KeyG')
    const grid=await step('grid',R,D,R,B,'Home',A)
    assert.equal(grid.mode,'drive')
    assert.ok(grid.frames.at(-1).name.includes(grid.target.name))
    assert.equal(grid.frames.at(-1).paint,grid.target.paint)
    await shot('grid')
    report.gpuSamples=await page.evaluate(()=>results())
    flush()
    await page.close()
  }
}finally{await browser.close()}
