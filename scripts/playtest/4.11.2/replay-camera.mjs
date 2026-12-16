// From the checkout, optionally pass another revision's source root.
// OUT=<dir> stores summaries and per-frame traces. SHOTS=1 renders the
// specified frames instead. COURSES=azur,canyon limits either check.
// BASELINE=<existing OUT> requires the sampled trajectories to match.
import {build} from 'esbuild'
import {chromium} from 'playwright-core'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {resolve,join} from 'node:path'
import {gzipSync} from 'node:zlib'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'

const out=process.env.OUT,shots=!!process.env.SHOTS
if(out)await mkdir(out,{recursive:true})
if(shots)assert.ok(out,'Give OUT a directory for the rendered frames')
const {outputFiles}=await build({bundle:true,write:false,
  stdin:{resolveDir:resolve(process.argv[2]??'.'),contents:`
  import {PMREMGenerator,Raycaster,Vector3} from 'three'
  import {createGraphics} from './src/graphics.js'
  import {Session} from './src/session.js'
  import {Benchmark} from './src/benchmark.js'
  import {Recorder} from './src/film.js'
  import {FlightReplay} from './src/flight/replay.js'
  import {eventViews} from './src/flight/camera.js'
  import {CanyonRace} from './src/flight/race.js'
  import {OrbitRace} from './src/orbit/race.js'
  import {DiveRace} from './src/dive/race.js'
  import {createFlightGraphics} from './src/flight/render.js'
  import {createOrbitGraphics} from './src/orbit/render.js'
  import {createDiveGraphics} from './src/dive/render.js'

  // Keep the actual renderer's camera calculations. Omit GPU paint only
  // during the 60 Hz pose sweep. Capture checks run real WebGL separately.
  const {course,shots}=window.options
  if(!shots)PMREMGenerator.prototype.fromScene=()=>({texture:null,dispose(){}})
  const flight=[CanyonRace,createFlightGraphics]
  const [Race,graphics]=({canyon:flight,fjord:flight,orbit:[OrbitRace,createOrbitGraphics],
    dive:[DiveRace,createDiveGraphics]})[course]||[null,createGraphics]
  const settings={course,venue:course,quality:0,preset:0,wet:false,scale:1,view:1,
    fov:63,motion:1,deadzone:.08,chassis:0,livery:0,halo:0,apex:1,blur:.65}
  const canvas=document.querySelector('canvas'),g=graphics(canvas,settings),camera=g.camera
  if(!shots){
    g.renderer.render=g.renderer.setRenderTarget=()=>{}
    // Steering wheel text and evolving tyre marks do not feed the lens.
    for(const op of ['drawImage','fillText','strokeText','fillRect','strokeRect','fill','stroke','clearRect'])
      CanvasRenderingContext2D.prototype[op]=()=>{}
  }
  window.views=Race?eventViews:['Director','Cockpit','Low chase','T-cam','High chase','Trackside']
  let tape
  window.record=throttle=>{
    const s=Race?new Race({course,assist:true}):new Session(g.track)
    s.countdown=0
    tape=Race?new FlightReplay():new Recorder(s.race)
    if(Race)tape.record(s)
    const driver=new Benchmark()
    for(let i=0;i<120*20;i++){
      if(Race)s.tick(1/120,{throttle,steer:0,pitch:0,brake:0,digital:true})
      else s.tick({...driver.control(s),throttle},{beep(){}})
      tape.record(Race?s:s.race)
    }
    return Array.from({length:601},(_,i)=>{
      const p=tape.at(i/30).cars[0]
      return [p.s,p.x,p.y,p.speed,p.heading,p.pitch,p.yaw,p.bank,p.gear,p.resets]
    })
  }
  const replay={}
  function draw(time,name,rate,x){
    const state=tape.at(time),view=views.indexOf(name)-(Race?0:1)
    if(x!=null)state.cars[0].x=x
    if(Race)g.draw(1/60,Object.assign(replay,state),view)
    else g.draw(rate/60,state.time,state,1,false,false,{kind:'replay',view,time,rate})
    return state.cars[0]
  }
  window.capture=({time,name})=>{
    const p=draw(time,name,1)
    return [p.s,p.speed*3.6,g.renderer.getContext().getError(),canvas.toDataURL('image/jpeg',.95)]
  }
  window.trace=({name,rate})=>{
    let last,fov,peak=0,zoom=0,first,lastCut,seek=0
    const frames=[]
    for(let i=0;i<=20*60/rate;i++){
      const t=i*rate/60,p=draw(t,name,rate)
      const cut=p.resets??-1
      const angle=last&&lastCut===cut?last.angleTo(camera.quaternion)*180/Math.PI:0
      const change=last&&lastCut===cut?Math.abs(camera.fov-fov):0
      if(!Number.isFinite(angle+change+p.s+camera.position.length()))throw Error('Invalid camera pose')
      const frame=[i/60,t,p.s,p.speed*3.6,angle,change,camera.fov,...camera.position.toArray(),...camera.quaternion.toArray(),cut]
      if(angle>peak){peak=angle;first=frame}
      zoom=Math.max(zoom,change)
      frames.push(frame)
      last=camera.quaternion.clone();fov=camera.fov;lastCut=cut
    }
    // Force backwards and forwards jumps and replay the end from the start.
    for(const t of [9,6,9,20,0]){
      draw(t,name,rate)
      const target=frames[t*60/rate],pose=[camera.fov,...camera.position.toArray(),...camera.quaternion.toArray()]
      seek=Math.max(seek,...pose.map((x,i)=>Math.abs(x-target[6+i])))
    }
    return {peak,zoom,first,seek,frames}
  }
  // Check sightlines through the actual opaque scene meshes. In addition
  // to the recorded clip, put the car beside either wall on the straight.
  window.clearance=()=>{
    g.renderer.render=g.renderer.setRenderTarget=()=>{}
    const car=g.scene.children.find(m=>m.userData.livery)
    const edge=Race?course==='orbit'?10.85:course==='dive'?8.35:8.85:7.8
    const probes=[[2,-edge],[2,edge],[3.85],[8],[11],[16.533333333333335],[16.566666666666666]]
    const blocked=[]
    for(const name of Race?['Flyby','Mechanism']:['Director','Trackside']){
      for(const [time,x] of probes){
        const p=draw(time,name,1,x)
        g.scene.updateMatrixWorld(true)
        const target=car.position.clone().add(new Vector3(0,.72,0))
        const sight=target.sub(camera.position)
        const ray=new Raycaster(camera.position,sight.clone().normalize(),.06,sight.length()-.15)
        const obstacles=[]
        for(const root of g.scene.children)if(root!==car)root.traverseVisible(m=>{
          if(m.isMesh&&m.material?.opacity>.7&&!m.material.transparent)obstacles.push(m)
        })
        const hit=ray.intersectObjects(obstacles,false)[0]
        if(hit)blocked.push({name,time,x:p.x,object:hit.object.name,range:hit.distance})
      }
    }
    return {tested:2*probes.length,blocked}
  }
  window.dispose=()=>g.dispose()
`}})
const reference=process.env.BASELINE&&JSON.parse(await readFile(join(process.env.BASELINE,'summary.json'),'utf8'))
const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',
  args:['--disable-accelerated-2d-canvas','--enable-unsafe-swiftshader',
    ...(process.env.MESA?['--use-gl=angle','--use-angle=gl-egl','--ignore-gpu-blocklist',
      '--ozone-platform=headless','--in-process-gpu','--no-zygote']:['--use-angle=swiftshader'])]})
const round=n=>+n.toFixed(5)
const summary=[]
try{
  for(const course of (process.env.COURSES||'azur,summit,dune,canyon,fjord,orbit,dive').split(',')){
    const page=await browser.newPage({viewport:{width:800,height:450}})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
    await page.setContent('<canvas></canvas>')
    await page.evaluate(options=>window.options=options,{course,shots})
    await page.addScriptTag({content:outputFiles[0].text})
    const views=await page.evaluate(()=>window.views)
    for(const throttle of shots?[1]:[1,.67]){
      const trajectory=await page.evaluate(n=>window.record(n),throttle)
      const hash=createHash('sha256').update(JSON.stringify(trajectory)).digest('hex')
      console.log(course,throttle,hash)
      if(reference)assert.equal(hash,reference.find(r=>r.course===course&&r.throttle===throttle).hash)
      if(shots){
        const targets=views.includes('Trackside')?
          [['Trackside',3.8333333333333335],['Trackside',3.8666666666666667],
            ['Director',6.9],['Director',9.5],['Director',14],['Low chase',9.5]]:
          [['Flyby',8],['Flyby',11],['Mechanism',8],['Mechanism',16.533333333333335],
            ['Mechanism',16.566666666666666],['Low chase',8]]
        for(const [name,time] of targets){
          const [s,speed,error,url]=await page.evaluate(args=>window.capture(args),{time,name})
          assert.equal(error,0)
          const jpeg=Buffer.from(url.split(',')[1],'base64')
          assert.ok(jpeg.length>5000)
          await writeFile(join(out,course+'-'+name.replace(' ','-')+'-'+time+'.jpg'),jpeg)
          console.log(name,time,s,speed)
        }
        const check=await page.evaluate(()=>window.clearance())
        await writeFile(join(out,course+'-sightlines.json'),JSON.stringify(check,null,2))
        console.log(course,check)
        continue
      }
      for(const name of views)for(const rate of [.25,.5,1,2]){
        const {peak,zoom,first,seek,frames}=await page.evaluate(args=>window.trace(args),{name,rate})
        const [elapsed,t,s,speed]=first.map(round)
        summary.push({course,throttle,name,rate,rotation:round(peak),zoom:round(zoom),seek:round(seek),
          elapsed,t,s,speed,hash})
        if(rate===2)console.log(name,'deg/frame',round(peak),'FOV change',round(zoom),'at',t,s,speed,'seek',round(seek))
        if(!process.argv[2]&&['Director','Trackside','Flyby','Mechanism'].includes(name)){
          assert.ok(peak<4&&zoom<.35&&seek<1e-6,JSON.stringify(summary.at(-1)))
        }
        if(out){
          const header='elapsed_s,replay_s,station_m,km_h,rotation_deg,zoom_deg,fov_deg,x,y,z,qx,qy,qz,qw,reset'
          const csv=[header,...frames.map(row=>row.map(round).join(','))].join('\n')
          await writeFile(join(out,[course,throttle,name.replace(' ','-'),rate].join('-')+'.csv.gz'),gzipSync(csv,{level:1}))
        }
      }
    }
    if(out&&!shots)await writeFile(join(out,'summary.json'),JSON.stringify(summary,null,2))
    assert.deepEqual(errors,[])
    await page.evaluate(()=>window.dispose())
    await page.close()
  }
}finally{await browser.close()}
