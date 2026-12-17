// Capture the actual HUD and the 3D scene together at repeatable points.
// Run npm run build first. Optional COURSE=canyon|fjord|orbit, WET=1,
// WIDTH=1280, PROFILE=2, CHROME=... and SHOTS=... select other captures.
// GRID=all checks cockpit and chase at all five Earthrise starting positions.
import assert from 'node:assert/strict'
import {mkdirSync,readFileSync} from 'node:fs'
import {build} from 'esbuild'
import {chromium} from 'playwright-core'

const {WIDTH='960',PROFILE='0',WET,COURSE,SHOTS='dist/approaches',CHROME='/usr/bin/chromium'}=process.env
const width=Number(WIDTH),height=Math.round(width*9/16)
const css=readFileSync('dist/index.html','utf8').match(/<style>.*?<\/style>/s)[0]
const {outputFiles}=await build({bundle:true,write:false,stdin:{resolveDir:process.cwd(),contents:`
import {CanyonRace} from './src/flight/race.js'
import {OrbitRace} from './src/orbit/race.js'
import {instruments} from './src/flight/instruments.js'
import {orbitHud} from './src/orbit/hud.js'
import {createFlightGraphics} from './src/flight/render.js'
import {createOrbitGraphics} from './src/orbit/render.js'
import * as station from './src/orbit/course.js'
import {directFlight} from './scripts/playtest/4.11.3/orbit-controls.mjs'
import {applyProfile,profiles} from './src/profile.js'
const {course,wet,profile}=window.run
const orbit=course==='orbit'
const settings={course,wet,scale:1,halo:0,motion:1,fov:63,blur:.65,tear:0,dirt:false,chassis:0,livery:0}
applyProfile(settings,profiles[profile])
const g=(orbit?createOrbitGraphics:createFlightGraphics)(document.querySelector('canvas'),settings)
const hud=(orbit?orbitHud:instruments)()
const Race=orbit?OrbitRace:CanyonRace
let race,route,p,ticks
function reset(solo){
  race=new Race({course,solo,wet,assist:false,approach:'manual'})
  route=orbit?station:race.route
  p=race.player
  ticks=0
}
reset(false)
// Fixed Direct inputs from the grid. No state writes, steering assist or
// teleporting to the landing. Go through the last ring on actual controls.
function controls(){
  const {s}=p
  if(!p.air)return {throttle:1}
  const t=ticks++/120
  if(orbit)return directFlight(route,s,t)
  return course==='canyon'?{
    steer:s<400?1:s>540&&s<640?-1:s>776&&s<819?1:0,
    pitch:s<435?1:s>876&&s<970?-1:0,throttle:1
  }:{
    steer:s<530?-1:s>690&&s<900?.57:s>944&&s<1132?-.55:s>1207&&s<1310?.4:0,
    pitch:s<610?1:s>1100&&s<1390?-.38:0,throttle:1
  }
}
window.prepare=()=>g.prepare()
window.draw=({shot,view,slot})=>{
  // Follow one of the five cars on the grid. Keep the original positions,
  // running order and road state. The timed run starts with a fresh race.
  if(shot==='grid'){
    reset(false)
    p=race.player=race.cars[slot]
    race.cars=[p,...race.cars.filter(c=>c!==p)]
  }
  if(shot==='ring')reset(true)
  const last=route.gates.at(-1).s
  if(shot==='retry'){
    if(!race.recover())throw Error('Unable to recover')
  }else if(shot==='miss'){
    const start=race.time
    // Fly straight on from the checkpoint without braking or descending.
    while(p.resets===1&&race.time-start<15)race.tick(1/120,{throttle:1})
    if(p.resets!==2||!p.air||p.gates!==route.gates.length)throw Error('Missing automatic retry')
  }else if(shot!=='grid'){
    const target=shot==='ring'?last+10:shot==='late'?route.touchdown+12:
      route.landing-(shot==='inbound'?145:24)
    // Allow the longer Direct approach while retaining a bounded run.
    const deadline=orbit?60:50
    while(p.s<target&&race.time<deadline&&!p.resets)race.tick(1/120,controls())
    if(!p.air||p.aided||p.gates!==route.gates.length||p.resets||p.s<target)throw Error('Cannot reach '+shot+' '+race.message)
  }
  g.draw(1/60,race,view)
  hud.drive(race,view,false,false,k=>k.slice(3),g.camera)
  const cue=document.querySelector('.raceCue')
  return {s:p.s,gates:p.gates,air:p.air,last,position:race.position,notice:cue.innerText,valid:g.camera.matrixWorld.elements.every(Number.isFinite),
    error:g.renderer.getContext().getError(),shown:!cue.hidden,triangles:g.renderer.info.render.triangles}
}
window.closeView=()=>g.dispose()
`}})
const browser=await chromium.launch({executablePath:CHROME,args:[
  '--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-dev-shm-usage'
]})
mkdirSync(SHOTS,{recursive:true})
try{
  for(const course of COURSE?[COURSE]:['canyon','fjord','orbit']){
    assert.ok(['canyon','fjord','orbit'].includes(course))
    const wet=course!=='orbit'&&(WET==null?course==='fjord':WET==='1')
    const page=await browser.newPage({offline:true,viewport:{width,height}})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,400))})
    page.setDefaultTimeout(240000)
    await page.setContent('<!doctype html>'+css+'<canvas id="world"></canvas><div id="lens"></div><div id="film" hidden></div>')
    await page.evaluate(run=>window.run=run,{course,wet,profile:Number(PROFILE)})
    await page.addScriptTag({content:outputFiles[0].text})
    await page.evaluate(()=>window.prepare())
    const slots=process.env.GRID==='all'?[0,1,2,3,4]:[0]
    const stations=course==='orbit'?slots.flatMap(i=>[['grid',0,i],['grid',1,i]]):[]
    const pastTarget=course==='orbit'?[]:[['late',1]]
    for(const [shot,view,slot] of [...stations,['ring',1],['inbound',0],['threshold',1],...pastTarget,['retry',1],['miss',1]]){
      const state=await page.evaluate(args=>window.draw(args),{shot,view,slot})
      if(shot==='grid')assert.equal(state.position,5-slot)
      assert.ok(state.valid&&state.shown&&state.triangles>0)
      assert.equal(state.error,0)
      if(shot==='late')assert.match(state.notice,/Passed/i)
      if(shot==='retry'||shot==='miss'){
        assert.ok(state.air&&Math.abs(state.s-state.last)<.01)
        assert.ok(await page.locator('.raceRecovery').isVisible(),'Retry reason is missing')
      }
      await page.evaluate(()=>document.fonts.ready)
      const id=course+'-'+(wet?'wet-':'')+shot+(slot?'-p'+state.position:'')+'-'+view
      await page.screenshot({path:SHOTS+'/'+id+'.jpg',quality:95})
      assert.deepEqual(errors,[])
      console.log(id,Math.round(state.s),state.notice.replaceAll('\n',' / '))
    }
    await page.evaluate(()=>window.closeView())
    await page.close()
  }
}finally{await browser.close()}
