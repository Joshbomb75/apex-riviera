// Run from the repository root. Pass an exported source root as argv[2]
// to run the same probe against an earlier revision without changing HEAD.
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {resolve} from 'node:path'
import {chromium} from 'playwright-core'

const root=resolve(process.argv[2]??'.')
const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',
  args:['--enable-unsafe-swiftshader']})
try{
  // Import the renderer directly. No application build, user storage,
  // network traffic or GPU painting is needed to measure camera transforms.
  const page=await browser.newPage({viewport:{width:800,height:450}})
  const origin='https://spin.test'
  await page.route('**/*',async route=>{
    const {origin:host,pathname}=new URL(route.request().url())
    if(host!==origin)return route.abort()
    if(pathname==='/')return route.fulfill({contentType:'text/html',body:`
      <script type="importmap">{"imports":{"three":"/three/build/three.module.js",
      "three/addons/":"/three/examples/jsm/"}}</script><canvas></canvas>`})
    if(!/^\/(src|three)\/[a-zA-Z0-9_./-]+\.js$/.test(pathname))return route.abort()
    const file=pathname.startsWith('/src/')?root+pathname:resolve('node_modules')+pathname
    return route.fulfill({contentType:'text/javascript',body:await readFile(file)})
  })
  await page.goto(origin)
  const results=await page.evaluate(async()=>{
    const T=await import('three')
    T.PMREMGenerator.prototype.fromScene=()=>({texture:null,dispose(){}})
    const {createGraphics}=await import('/src/graphics.js')
    const {Race}=await import('/src/physics.js')
    const {wrap}=await import('/src/tyres.js')
    const settings={venue:'azur',wet:false,quality:0,preset:0,scale:1,view:1,fov:63,helmet:false,
      chassis:0,livery:0,halo:0,seat:0,reach:0,apex:1,motion:0,deadzone:.08}
    const g=createGraphics(document.querySelector('canvas'),settings)
    g.renderer.render=()=>{}
    const pad={axes:[0,0,0,0]}
    const rows=[]
    for(const fps of [30,120])for(const wet of [false,true])for(const assist of [false,true])
    for(const angle of [0,90,150,180])for(const view of [1,0])for(const glance of [false,true]){
      settings.view=view
      const r=new Race(g.track,0,wet),p=r.cars[0],yaw=angle*Math.PI/180,trace=[]
      Object.assign(p,{s:100,x:0,speed:12,heading:0,yaw,beta:yaw,brake:1})
      // Keep the physics at 120 Hz. Hold the brake for a full second
      // after stopping, with a second deliberate glance while parked.
      let parked=0
      for(let i=0;i<4*fps&&parked<fps;i++){
        for(let k=0;k<120/fps;k++)r.step(1/120,{throttle:0,brake:1,steer:0,manual:true,assist,digital:false})
        if(!p.speed)parked++
        pad.axes[2]=glance&&(i<fps*.2||parked>fps*.2&&parked<=fps*.4) ? .5 : 0
        g.draw(1/fps,r.time,r,1,false,false,null,pad)
        const frame=g.track.sample(p.s),cam=g.camera.position.clone().sub(frame.pos)
        const dir=g.camera.getWorldDirection(new T.Vector3())
        const offset=wrap(Math.atan2(dir.dot(frame.right),dir.dot(frame.forward))-p.yaw)
        trace.push({s:p.s,x:p.x,speed:p.speed,yaw:p.yaw,heading:p.heading,steer:p.steer,
          camS:p.s+cam.dot(frame.forward),camX:cam.dot(frame.right),offset})
      }
      rows.push({fps,wet,assist,angle,view,glance,trace})
    }
    return rows
  })
  const round=n=>+n.toFixed(4)
  const retreat=(trace,key)=>Math.max(...trace.map(t=>t[key]))-trace.at(-1)[key]
  const summary=results.filter(r=>!r.glance).map(({fps,wet,assist,angle,view,trace})=>{
    const look=results.find(r=>r.fps===fps&&r.wet===wet&&r.assist===assist&&r.angle===angle&&r.view===view&&r.glance).trace
    const first=trace.findIndex(t=>!t.speed)
    assert.ok(first>0&&trace.length-first===fps)
    const parked=trace.slice(first)
    const peak=Math.max(...parked.map(t=>Math.abs(t.offset)))
    const physical=({s,x,speed,yaw,heading,steer})=>[s,x,speed,yaw,heading,steer]
    assert.deepEqual(trace.map(physical),look.map(physical))
    assert.ok(Math.abs(look[first+Math.floor(.35*fps)].offset-trace[first+Math.floor(.35*fps)].offset)>.1)
    assert.ok(Math.abs(look.at(-1).offset-trace.at(-1).offset)<1e-6)
    if(!process.argv[2]){
      assert.ok(peak<.25*Math.PI/180)
      assert.ok(retreat(trace,'s')<.001&&retreat(trace,'camS')<.005)
    }
    return {fps,wet,assist,angle,view:view?'Chase':'Cockpit',retreat_m:round(retreat(trace,'s')),
      camera_retreat_m:round(retreat(trace,'camS')),
      max_offset_deg:round(180/Math.PI*Math.max(...trace.map(t=>Math.abs(t.offset)))),
      stop_offset_deg:round(180/Math.PI*trace[first].offset),
      parked_peak_deg:round(180/Math.PI*peak),
      final_look_error_deg:round(180/Math.PI*(look.at(-1).offset-trace.at(-1).offset))}
  })
  if(process.env.TRACE)console.log(JSON.stringify(results))
  else console.table(summary)
}finally{
  await browser.close()
}
