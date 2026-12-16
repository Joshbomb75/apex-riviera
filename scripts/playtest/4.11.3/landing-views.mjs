// Render the five-car trajectories from pavement.mjs on the source tree
// being compared. Run npm run build there for the inline HUD styles.
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {build} from 'esbuild'
import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {loadSource,landing,closeDelay} from './pavement.mjs'

const {CHROME='/usr/bin/chromium',SOURCE='.',SHOTS='dist/landing-views',WIDTH='832',COURSE}=process.env
const close=process.env.CLOSE==='1'
const source=await loadSource(pathToFileURL(resolve(SOURCE)+'/'))
const width=Number(WIDTH),height=Math.round(width*9/16)
const css=readFileSync(resolve(SOURCE,'dist/index.html'),'utf8').match(/<style>.*?<\/style>/s)[0]
const {outputFiles}=await build({bundle:true,write:false,stdin:{resolveDir:resolve(SOURCE),contents:`
import {createFlightGraphics} from './src/flight/render.js'
import {createOrbitGraphics} from './src/orbit/render.js'
import {createDiveGraphics} from './src/dive/render.js'
import {createGraphics} from './src/graphics.js'
import {instruments} from './src/flight/instruments.js'
import {orbitHud} from './src/orbit/hud.js'
import {diveHud} from './src/dive/hud.js'
import {CanyonRace} from './src/flight/race.js'
import {OrbitRace} from './src/orbit/race.js'
import {DiveRace} from './src/dive/race.js'
import {Race} from './src/physics.js'
import {applyProfile,profiles} from './src/profile.js'
const {course,wet}=window.variant
const azur=course==='azur',dive=course==='dive',orbit=course==='orbit'
const settings={course,venue:course,wet,scale:1,halo:0,motion:0,deadzone:.08,apex:1,
  fov:63,blur:0,tear:0,dirt:false,chassis:0,livery:0}
applyProfile(settings,profiles[0])
const canvas=document.querySelector('canvas')
const g=(azur?createGraphics:orbit?createOrbitGraphics:dive?createDiveGraphics:createFlightGraphics)(canvas,settings)
const hud=azur?null:(orbit?orbitHud:dive?diveHud:instruments)()
const RaceType=dive?DiveRace:orbit?OrbitRace:CanyonRace
const r=azur?new Race(g.track,0):new RaceType({course,wet})
window.prepare=()=>g.prepare?.()
window.draw=({state,view,hideMarks})=>{
  if(azur){
    const marks=g.scene.getObjectByName('Tyre marks')
    marks.visible=!hideMarks
    const p=r.cars[0]
    while(p.s<state.s&&r.time<15)r.step(1/120,{assist:true,throttle:1,steer:0,brake:0})
    g.draw(1/60,r.time,r,view,false,false,{kind:'replay',view,time:r.time})
  }else{
    const {cars,...fields}=state
    Object.assign(r,fields)
    r.cars.forEach((c,i)=>Object.assign(c,cars[i]))
    r.order.sort((a,b)=>b.s-a.s)
    g.draw(1/60,r,view)
    hud.drive(r,view,false,false,k=>k.slice(3),g.camera)
  }
  return {s:r.cars[0].s,n:r.cars.length,time:r.time,air:r.cars[0].air,cue:document.querySelector('.raceCue')?.innerText,
    valid:g.camera.matrixWorld.elements.every(Number.isFinite),triangles:g.renderer.info.render.triangles,
    error:g.renderer.getContext().getError()}
}
window.closeView=()=>g.dispose()
`}})

function frames(course,wet){
  if(course==='azur')return [
    {id:'launch',state:{s:4},view:5},{id:'braking',state:{s:232},view:5},
    {id:'no-marks',state:{s:232},view:5,hideMarks:true},{id:'restored',state:{s:232},view:5}]
  const shots=[]
  for(const manual of close?[true]:[true,false]){
    const log=[]
    let contact
    const result=landing(source,course,wet,manual,false,close?closeDelay(course,wet):undefined,(r,i)=>{
      if(r.player.air&&r.player.gates>=2||contact!=null||log.length){
        if(!r.player.air)contact??=log.length
        const {countdown,message,time,approach,assist}=r
        log.push({countdown,message,time,approach,assist,cars:r.cars.map(c=>({...c}))})
      }
    })
    assert.ok(result.post&&!result.resets&&contact>120)
    if(close)assert.ok(result.contact.gap<10&&result.field.every(c=>c.end&&!c.resets&&!c.impact))
    const mode=close?'close':manual?'manual':'assisted'
    for(const [offset,view] of [[-120,0],[-48,5],[-3,1],[0,1],[15,5]]){
      shots.push({id:mode+'-'+offset+'-v'+view,state:log[contact+offset],view})
    }
  }
  return shots
}
const browser=await chromium.launch({executablePath:CHROME,args:[
  '--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-dev-shm-usage'
]})
mkdirSync(SHOTS,{recursive:true})
try{
  for(const course of close?['canyon','fjord']:COURSE?COURSE.split(','):['azur','canyon','fjord','orbit','dive']){
    for(const wet of ['canyon','fjord'].includes(course)?[false,true]:[false]){
      const page=await browser.newPage({offline:true,viewport:{width,height}})
      page.setDefaultTimeout(240000)
      const errors=[]
      page.on('pageerror',e=>errors.push(e.message))
      page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,400))})
      await page.setContent('<!doctype html>'+css+'<canvas id="world"></canvas><div id="lens"></div><div id="film" hidden></div>')
      await page.evaluate(variant=>window.variant=variant,{course,wet})
      await page.addScriptTag({content:outputFiles[0].text})
      await page.evaluate(()=>window.prepare())
      const log=[],name=course+(wet?'-wet':'')
      for(const shot of frames(course,wet)){
        const info=await page.evaluate(shot=>window.draw(shot),shot)
        assert.ok(info.valid&&info.triangles>0&&!info.error)
        if(course!=='azur')assert.equal(info.n,5)
        const file=name+'-'+shot.id+'.png'
        await page.evaluate(()=>document.fonts.ready)
        await page.screenshot({path:resolve(SHOTS,file)})
        log.push({file,...info})
        console.log(file,info.s,info.cue?.replaceAll('\n',' / '))
        assert.deepEqual(errors,[])
      }
      writeFileSync(resolve(SHOTS,name+'.json'),JSON.stringify(log,null,2))
      await page.evaluate(()=>window.closeView())
      await page.close()
    }
  }
}finally{await browser.close()}
