// Run from a checkout with its dependencies installed. Set SHOTS separately
// for each version. MATCH filters case names, e.g. 'solo-lap-chase-live'.
// Set PROFILE=0 or 8 to limit the presets, STEPS to a comma-separated list
// of 120 Hz ticks relative to the crossing, and WIDTH for another resolution.
// For a candidate run, set REFERENCE to the previous SHOTS directory to
// require identical poses and lower bright-pixel counts on the approach.
// On Linux use Mesa llvmpipe or set SWIFTSHADER=1 to use Chromium's default
// software renderer. Keep the same renderer on both sides of each comparison.
// ISOLATE=1 compares the same scene without individual components. The
// tiles control applies only to the original raised geometry on 4.11.1.
// To reproduce just the isolation run also set MATCH=solo-lap-chase-live.
// Set WAIT=18 to launch later and cross with full sunlight. ISOLATE=shadows
// repeats only the shadow-map control on Ultra+.
// GLARE=1 checks the cockpit's view of the stripe 10 m before the line
// on laps one and three of an assisted five-car race at 608 × 342 on Low.
// GLARE_STEPS=1 instead follows the stripe for 17 consecutive ticks from
// 20 m before the line on lap three, using the same car, lens and lighting.
import assert from 'node:assert/strict'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {build} from 'esbuild'
import {chromium} from 'playwright-core'

const follow=process.env.GLARE_STEPS==='1'
const glare=follow||process.env.GLARE==='1'
const width=glare?608:Number(process.env.WIDTH)||640
const out=process.env.SHOTS||'dist/orbit-finish'
const steps=(process.env.STEPS||'-24,-6,-4,-2,0').split(',').map(Number)
const reference=process.env.REFERENCE
const delay=Number(process.env.WAIT)||0
assert.ok(delay>=0&&delay<=30)
assert.ok(steps.length&&steps.every((step,i)=>Number.isInteger(step)&&(!i||steps[i-1]<step)))
const match=new RegExp(process.env.MATCH||'')
const profiles=glare?[0]:process.env.PROFILE?[Number(process.env.PROFILE)]:[0,8]
const {outputFiles}=await build({bundle:true,write:false,stdin:{resolveDir:process.cwd(),contents:`
  import {Vector3,Matrix4} from 'three'
  import {createOrbitGraphics} from './src/orbit/render.js'
  import {OrbitRace} from './src/orbit/race.js'
  import {length,sample} from './src/orbit/course.js'
  import {FlightReplay} from './src/flight/replay.js'
  import {applyProfile,profiles} from './src/profile.js'

  const canvas=document.querySelector('canvas')
  const settings={wet:false,scale:1,halo:0,motion:1,fov:63,blur:.65,tear:0,dirt:false,chassis:0,livery:0}
  if(window.glare)Object.assign(settings,{chassis:2,livery:5,view:0})
  applyProfile(settings,profiles[window.profile])
  const g=createOrbitGraphics(canvas,settings),gl=g.renderer.getContext()
  const debug=gl.getExtension('WEBGL_debug_renderer_info')
  window.graphics=debug?gl.getParameter(debug.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER)
  window.ready=g.prepare()
  const dt=1/120,input={steer:0,pitch:0,digital:true,throttle:1,brake:0}
  let race,tape,tick,crossing,playback
  const advance=()=>race.tick(dt,race.time<window.delay?{}:input)
  window.finishPaint=({lap,step})=>{
    race??=new OrbitRace({solo:false,assist:true,laps:3})
    const tracking=step!=null
    for(let i=0;race.player.s<lap*length-(tracking?20:10);i++){
      if(i>50000||race.player.resets)throw Error('Expected a clean run into lap '+lap)
      race.tick(dt,input)
    }
    if(step>0)race.tick(dt,input)
    g.draw(tracking?dt:1/60,race,0)
    // In this view the glare covers both rows of the chequered stripe.
    // Inspect vertical contrast in each column, including the tile edges.
    if(canvas.width!==608||canvas.height!==342)throw Error('Unexpected glare frame size')
    const {width,height}=canvas
    const rgb=new Uint8Array(width*height*4),ranges=[]
    gl.readPixels(0,0,width,height,gl.RGBA,gl.UNSIGNED_BYTE,rgb)
    const centre=sample(length-.5)
    const [left,right]=[-10,10].map(x=>{
      const spot=new Vector3(centre.x+x,0,centre.z).project(g.camera)
      return [width*(spot.x+1)/2,height*(1-spot.y)/2]
    })
    for(let x=228;x<294;x++){
      // Fixed rows 179–186 for the two anchors. During the moving
      // sequence track the centre and include four rows above and below.
      const y=left[1]+(x+.5-left[0])*(right[1]-left[1])/(right[0]-left[0])
      const first=tracking?Math.floor(y)-4:179
      const column=[]
      for(let row=first;row<first+(tracking?9:8);row++){
        const i=4*((height-1-row)*width+x)
        column.push((rgb[i]+rgb[i+1]+rgb[i+2])/3)
      }
      ranges.push(Math.max(...column)-Math.min(...column))
    }
    ranges.sort((a,b)=>a-b)
    return {time:race.time,s:race.player.s,offset:race.player.s-lap*length,lap:race.lap,step,
      median:(ranges[32]+ranges[33])/2,
      resolved:ranges.filter(v=>v>=20).length,error:gl.getError(),image:canvas.toDataURL().split(',')[1]}
  }
  // Identify 4.11.1 station parts by world-space placement, independent
  // of the current mesh order or how many beams the preset adds.
  const deck=g.scene.getObjectByName('Magnetic deck')
  const canvasMap=deck.material.map
  const painter=canvasMap.image.getContext('2d')
  const original=painter.getImageData(0,0,canvasMap.image.width,canvasMap.image.height)
  const tiles=[],arrows=[],lights=[],contact=[],edges=[]
  const matrix=new Matrix4()
  g.scene.traverse(o=>{
    if(o.renderOrder===-1)contact.push(o.material)
    if(o.name==='Magnetic deck'&&o!==deck)edges.push(o)
    if(o.name!=='Station steelwork')return
    if(o.material.isMeshBasicMaterial)lights.push(o)
    for(let i=0;i<o.count;i++){
      o.getMatrixAt(i,matrix)
      const [x,y,z]=matrix.elements.slice(12)
      if(Math.abs(y-.023)<.001&&Math.abs(x)<12&&z>420&&z<421.1)
        tiles.push([o,i,matrix.clone()])
      if(o.material.isMeshBasicMaterial&&Math.abs(x)<10&&y>0&&y<.04&&z>130&&z<360)
        arrows.push([o,i,matrix.clone()])
    }
  })
  const stars=g.scene.getObjectByName('Earthrise star field')
  const shadows=g.renderer.shadowMap.enabled
  const hidden=new Matrix4().makeTranslation(0,-5000,0)
  const launch=deck.material.emissiveMap&&deck.material.emissive.clone()
  window.raised=!!tiles.length
  window.isolate=layer=>{
    if(!launch&&(tiles.length!==96||arrows.length!==216))throw Error('Unknown station layout')
    if(launch){
      deck.material.emissive.copy(launch)
      if(layer==='lights'||layer==='arrows')deck.material.emissive.setScalar(0)
    }
    for(const items of [tiles,arrows]){
      for(const [o,i,pose] of items){
        o.setMatrixAt(i,layer===(items===tiles?'tiles':'arrows')?hidden:pose)
        o.instanceMatrix.needsUpdate=true
      }
    }
    if(layer==='seams'){
      painter.fillStyle='#495264'
      painter.fillRect(0,0,original.width,original.height)
    }else painter.putImageData(original,0,0)
    canvasMap.needsUpdate=true
    g.renderer.shadowMap.enabled=shadows&&layer!=='shadows'
    for(const o of lights)o.visible=layer!=='lights'
    for(const o of edges)o.visible=layer!=='edges'
    for(const material of contact)material.visible=layer!=='contact'
    stars.visible=layer!=='stars'
    return {tiles:tiles.length,arrows:arrows.length,lights:lights.length,
      edges:edges.length,contact:contact.length,shadows,
      sparks:!!g.scene.getObjectByName('Titanium skid sparks')}
  }
  window.start=({solo,flag})=>{
    race=new OrbitRace({solo,assist:true,laps:flag?1:3})
    tape=new FlightReplay()
    for(tick=0;tick<13000&&race.player.s<length;tick++){
      advance()
      tape.record(race)
    }
    if(tick>=13000||race.player.resets)throw Error('Expected one clean lap')
    if(flag?race.finishTime===null:race.lap!==2)throw Error('Wrong crossing')
    crossing=tick
    playback={}
    race=new OrbitRace({solo,assist:true,laps:flag?1:3})
    tick=0
  }
  // Compare the same projected area of the acceleration strips, without
  // counting stars or the barriers. The shared reference plane is near the
  // top of the 4.11.1 arrows. Include all pixels, even those between lamps.
  function strips(){
    const camera=g.camera
    const origin=camera.position,dir=new Vector3(),line=sample(length).z
    const {width,height}=canvas
    const rgb=new Uint8Array(width*height*4)
    gl.readPixels(0,0,width,height,gl.RGBA,gl.UNSIGNED_BYTE,rgb)
    let count=0,bright=0,peak=0,sum=0,squares=0
    for(let j=0;j<height;j++)for(let i=0;i<width;i++){
      dir.set((i+.5)*2/width-1,(j+.5)*2/height-1,0).unproject(camera).sub(origin)
      if(dir.y>=0)continue
      const t=(.036-origin.y)/dir.y
      const x=Math.abs(origin.x+t*dir.x),s=line-(origin.z+t*dir.z)
      if(x<6.9||x>9.2||s<60||s>290)continue
      const k=(j*width+i)*4,value=(rgb[k]+rgb[k+1]+rgb[k+2])/3
      count++
      if(value>140)bright++
      peak=Math.max(peak,value)
      sum+=value
      squares+=value*value
    }
    const mean=count?sum/count:0
    return {count,bright,peak,mean,sd:count?Math.sqrt(Math.max(0,squares/count-mean*mean)):0}
  }
  window.take=({step,view,replay,previous})=>{
    while(tick<crossing+step){advance();tick++}
    const state=replay?Object.assign(playback,tape.at(race.time)):race
    const {time,cars,lap,finishTime}=state,p=cars[0]
    g.draw(previous==null?1/60:(step-previous)*dt,state,view)
    const point=(s,x)=>{
      const a=sample(s)
      const pt=new Vector3(a.x+Math.cos(a.yaw)*x,0,a.z-Math.sin(a.yaw)*x).project(g.camera)
      return [(pt.x+1)*canvas.width/2,(1-pt.y)*canvas.height/2]
    }
    return {time,step,lap,finishTime,s:p.s,speed:p.speed,impact:p.impact,
      cars:cars.map(c=>[c.s-length,c.x,c.finishTime]),camera:g.camera.matrixWorld.elements,
      strips:strips(),
      line:[-10,0,10].flatMap(x=>[-1,0].map(s=>point(length+s,x))),
      error:gl.getError(),image:canvas.toDataURL('image/png').split(',')[1]}
  }
  window.closeView=()=>g.dispose()
`}})
const mesa=process.platform==='linux'&&!process.env.SWIFTSHADER
const options=mesa?['--ignore-gpu-blocklist','--enable-webgl','--enable-gpu','--use-gl=angle','--use-angle=gl-egl']:
  ['--enable-unsafe-swiftshader','--use-angle=swiftshader']
const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',
  env:mesa?{...process.env,LIBGL_ALWAYS_SOFTWARE:'1',LP_NUM_THREADS:'1',EGL_PLATFORM:'surfaceless'}:process.env,
  args:['--no-sandbox','--disable-dev-shm-usage',...options]})
try{
  for(const profile of profiles){
    const page=await browser.newPage({viewport:{width,height:Math.round(width*9/16)}})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(-1500))})
    await page.setContent('<canvas></canvas>')
    await page.evaluate(values=>{Object.assign(window,values)},{profile,delay,glare})
    await page.addScriptTag({content:outputFiles[0].text})
    await page.evaluate(async()=>{await window.ready})
    assert.deepEqual(errors,[])
    console.log(profile,await page.evaluate(()=>window.graphics))
    if(glare){
      const dir=out+(follow?'/glare-steps':'/glare')
      mkdirSync(dir,{recursive:true})
      const frames=[]
      const shots=follow?Array.from({length:17},(_,step)=>({lap:3,step})):[{lap:1},{lap:3}]
      for(const shot of shots){
        const {image,...frame}=await page.evaluate(shot=>window.finishPaint(shot),shot)
        assert.deepEqual(errors,[])
        assert.equal(frame.error,0)
        assert.equal(frame.lap,shot.lap)
        const file=follow?'tick'+shot.step:'lap'+shot.lap
        writeFileSync(dir+'/'+file+'.png',Buffer.from(image,'base64'))
        frames.push(frame)
      }
      writeFileSync(dir+'/frames.json',JSON.stringify(frames,null,2))
      console.log('Finish paint',frames)
      for(const frame of frames){
        // Distant chequers are smaller than one pixel. Check the resolved
        // columns in the last ten samples and contrast from 10 m onwards.
        if(!follow||frame.step>=7)assert.ok(frame.resolved>=60,'Unreadable finish in lap '+frame.lap)
        if(!follow||frame.step>=14)assert.ok(frame.median>=40,'Low contrast in lap '+frame.lap)
      }
      await page.evaluate(()=>window.closeView())
      await page.close()
      continue
    }
    const raised=await page.evaluate(()=>window.raised)
    const controls=[...(raised?['tiles']:[]),'seams','edges','lights','arrows','contact','stars',...(profile?['shadows']:[])]
    const selected=(process.env.ISOLATE||'').split(',')
    const layers=['full',...controls.filter(k=>selected.includes('1')||selected.includes(k))]
    for(const solo of [true,false])for(const flag of [false,true])for(const view of [1,0])for(const replay of [false,true]){
      const name=[profile,solo?'solo':'traffic',flag?'flag':'lap',view?'chase':'cockpit',replay?'replay':'live'].join('-')
      if(!match.test(name))continue
      for(const layer of layers){
        if(process.env.ISOLATE)console.log(layer,await page.evaluate(k=>window.isolate(k),layer))
        await page.evaluate(o=>window.start(o),{solo,flag})
        const dir=out+'/'+name+(layer==='full'?'':'-no-'+layer)
        mkdirSync(dir,{recursive:true})
        const frames=[]
        let previous
        for(const step of steps){
          const {image,...frame}=await page.evaluate(o=>window.take(o),{step,view,replay,previous})
          previous=step
          assert.deepEqual(errors,[])
          assert.equal(frame.error,0)
          assert.ok(frame.camera.every(Number.isFinite)&&image.length>5000)
          writeFileSync(dir+'/'+step+'.png',Buffer.from(image,'base64'))
          frames.push(frame)
        }
        writeFileSync(dir+'/frames.json',JSON.stringify(frames,null,2))
        console.log(name,frames.length,'frames',frames.map(f=>f.strips.bright+'/'+f.strips.count))
        if(reference&&!process.env.ISOLATE){
          const old=JSON.parse(readFileSync(reference+'/'+name+'/frames.json'))
          const pose=({strips,...state})=>state
          assert.deepEqual(frames.map(pose),old.map(pose),name+' pose, timer or camera changed')
          const approach=rows=>rows.filter(f=>f.step>=-24&&f.step<=0)
          assert.deepEqual(approach(frames).map(f=>f.strips.count),approach(old).map(f=>f.strips.count))
          const bright=rows=>approach(rows).reduce((n,f)=>n+f.strips.bright,0)
          if(!delay&&solo&&bright(old)>0)assert.ok(bright(frames)<bright(old),name+' unresolved lights')
        }
      }
    }
    await page.evaluate(()=>window.closeView())
    await page.close()
  }
}finally{await browser.close()}
