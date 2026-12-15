// Capture Port Azur contacts at 120 Hz, then play each incident back from two
// cameras using the actual replay buffer. No edits to positions after the start.
// node tests/contact-views.mjs                  key frames for all five cases
// REEL=1 SHOTS=dist/hits node tests/contact-views.mjs   2 s MP4s via FFmpeg
// Optional SCENE=quarter WIDTH=640 CHROME=/path/to/chromium
// AUDIO=1 writes only audio and telemetry. FPS=10 halves the render budget.
// For earlier builds, copy this file and contact-scenes.mjs into that checkout.
// Each scene has matching cockpit and rival JPEGs, 48 kHz stereo signed 16-bit
// audio from the cockpit and the raw positions, speed and yaw at each tick.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdirSync,writeFileSync} from 'node:fs'
import {build} from 'esbuild'
import {chromium} from 'playwright-core'
import {scenarios} from './contact-scenes.mjs'

const {SHOTS='dist/contact',WIDTH='640',CHROME='/usr/bin/chromium',SCENE,REEL,AUDIO,FPS='20'}=process.env
assert.ok(['10','20'].includes(FPS))
const width=Number(WIDTH),height=2*Math.round(9*width/32)
const fps=REEL==='1'?Number(FPS):20
const names=[...scenarios,'wall']
if(SCENE)assert.ok(names.includes(SCENE))
const {outputFiles}=await build({bundle:true,write:false,stdin:{resolveDir:process.cwd(),contents:`
import {createGraphics} from './src/graphics.js'
import {createTrack} from './src/track.js'
import {Race} from './src/physics.js'
import {resetTyres} from './src/tyres.js'
import {RaceAudio} from './src/audio.js'
import {Recorder} from './src/film.js'
import {contactScene} from './tests/contact-scenes.mjs'

const canvas=document.querySelector('canvas')
const settings={venue:'azur',wet:false,quality:0,scale:1,view:0,halo:0,motion:1,fov:63,blur:.65,taa:false,tear:0,dirt:false}
const g=${AUDIO==='1'}?{track:createTrack(),scene:{}}:createGraphics(canvas,settings)
let rec,name,anchor
// The cockpit uses the regular driving camera. Track the other car at a
// constant offset in the road frame so rotation is visible, even during a spin.
// Positions are (lateral, height, forward) in metres relative to the car.
const shots={
  tap:[-3,5.2,7.5,0,-2.3,48],
  quarter:[-5,5.3,5,-.85,-1,53],
  squeeze:[-6.5,5.5,5,-.9,.65,54],
  pileup:[7.2,5.3,-1.7,0,2,74],
  wall:[-4,4.9,6.25,0,.65,44]
}
g.scene.onBeforeRender=(renderer,scene,camera)=>{
  if(!anchor||camera!==g.camera)return
  const [x,y,z,dx,dz,fov]=shots[name]
  const {pos,up,forward,right}=g.track.sample(anchor.s)
  camera.position.copy(pos).addScaledVector(up,y).addScaledVector(forward,z)
    .addScaledVector(right,Math.max(-8,Math.min(8,x+anchor.x)))
  camera.up.copy(up)
  camera.lookAt(pos.addScaledVector(right,anchor.x+dx).addScaledVector(up,.6).addScaledVector(forward,dz))
  camera.fov=fov
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld()
}

window.record=async key=>{
  name=key
  const race=new Race(g.track,name==='wall'?0:name==='pileup'?3:1)
  const p=race.cars[0]
  let input
  if(name==='wall'){
    Object.assign(p,{s:12,x:3,speed:58,gear:4,yaw:.18,heading:.18})
    resetTyres(p)
    input={throttle:.22,brake:0,steer:0,assist:false}
  }else input=contactScene(name,race)
  rec=new Recorder(race)
  const trace=[]
  for(let i=0;i<=240;i++){
    if(i){
      race.step(1/120,input)
      rec.record(race)
    }
    trace.push(race.cars.map(({s,x,speed,yaw,impact})=>({s,x,speed,yaw,impact})))
  }
  // Suspend the offline audio clock every display tick to catch short impacts.
  const ctx=new OfflineAudioContext(2,96000,48000)
  const resume=ctx.resume.bind(ctx)
  ctx.resume=()=>{}
  window.AudioContext=function(){return ctx}
  const audio=new RaceAudio(g.track.length)
  audio.setWet(false)
  audio.setVolume(.5)
  audio.start()
  const drive=t=>{
    const {cars}=rec.at(t)
    audio.update(1/60,cars[0],cars)
  }
  drive(0)
  let error
  for(let i=1;i<120;i++)ctx.suspend(i/60).then(()=>{
    try{drive(i/60)}catch(e){error=e}
    return resume()
  })
  const sound=await ctx.startRendering()
  if(error)throw error
  const stereo=new Int16Array(sound.length*2)
  for(let c=0;c<2;c++){
    sound.getChannelData(c).forEach((v,i)=>stereo[2*i+c]=Math.round(32767*Math.min(1,Math.max(-1,v))))
  }
  let pcm=''
  const bytes=new Uint8Array(stereo.buffer)
  for(let i=0;i<bytes.length;i+=4096)pcm+=String.fromCharCode(...bytes.subarray(i,i+4096))
  return {trace,pcm:btoa(pcm)}
}

window.capture=({view,t})=>{
  const race=rec.at(t)
  anchor=view?(race.cars[1]||race.cars[0]):null
  g.draw(1/${fps},t,race,1,false,false,{kind:'replay',time:t,view})
  return {valid:g.camera.matrixWorld.elements.every(Number.isFinite),error:g.renderer.getContext().getError(),
    triangles:g.renderer.info.render.triangles,frame:canvas.toDataURL('image/jpeg',.95).split(',')[1]}
}
`}})
const browser=await chromium.launch({executablePath:CHROME,args:[
  '--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-dev-shm-usage'
]})
try{
  const page=await browser.newPage({offline:true,viewport:{width,height}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(-400))})
  await page.setContent('<canvas></canvas>')
  await page.addScriptTag({content:outputFiles[0].text})
  for(const name of SCENE?[SCENE]:names){
    const out=SHOTS+'/'+name
    mkdirSync(out,{recursive:true})
    const {trace,pcm}=await page.evaluate(key=>window.record(key),name)
    const tick=trace.findIndex(row=>row[0].impact>0)
    assert.ok(tick>0&&tick<120,name+' missed contact')
    assert.ok(trace.flat().every(c=>Object.values(c).every(Number.isFinite)))
    for(let i=0;i<trace[0].length;i++)assert.ok(trace.some(row=>row[i].impact>0),name+' car '+i)
    const audio=Buffer.from(pcm,'base64')
    assert.equal(audio.length,384000)
    let energy=0,peak=0
    for(let i=0;i<audio.length;i+=2){
      const amp=audio.readInt16LE(i)/32768
      energy+=amp*amp
      peak=Math.max(peak,Math.abs(amp))
    }
    assert.ok(Math.sqrt(energy/192000)>.005&&peak<1,name+' silent or clipped')
    writeFileSync(out+'/trace.json',JSON.stringify(trace))
    writeFileSync(out+'/cockpit.pcm',audio)
    if(AUDIO==='1'){
      console.log(name,'audio, contact at tick '+tick)
      continue
    }
    const frames=REEL==='1'?Array.from({length:fps*2},(_,i)=>i):[0,Math.ceil(tick/6),Math.ceil(tick/6)+4,39]
    for(const [view,id] of ['cockpit','follow'].entries()){
      for(const i of frames){
        const {valid,error,triangles,frame}=await page.evaluate(args=>window.capture(args),{view,t:i/fps})
        assert.ok(valid&&triangles>0)
        assert.equal(error,0)
        assert.deepEqual(errors,[])
        writeFileSync(out+'/'+id+'-'+String(i).padStart(2,'0')+'.jpg',Buffer.from(frame,'base64'))
      }
      console.log(name,id,frames.length+' frames, contact at tick '+tick)
    }
    if(REEL==='1')execFileSync('ffmpeg',[
      '-v','error','-y','-framerate',FPS,'-i','cockpit-%02d.jpg','-framerate',FPS,'-i','follow-%02d.jpg',
      '-f','s16le','-ar','48000','-ac','2','-i','cockpit.pcm','-t','2','-filter_complex','[0:v][1:v]hstack[v]',
      '-map','[v]','-map','2:a','-c:v','libx264','-crf','18','-pix_fmt','yuv420p','-c:a','aac',
      '-movflags','+faststart',name+'.mp4'
    ],{cwd:out})
  }
}finally{await browser.close()}
