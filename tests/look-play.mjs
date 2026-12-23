// CHROME=/path/to/chromium node tests/look-play.mjs after npm run build.
// Optional SHOTS=dir writes paired views. COURSE=azur selects one circuit.
// Exercise the real controller, session, vehicles, cameras, HUD and menus.
// Control the frame clock and skip GPU painting except for requested captures.
import assert from 'node:assert/strict'
import {mkdirSync,readFileSync} from 'node:fs'
import {gameScript} from './browser-renderer.mjs'
import {chromium} from 'playwright-core'

const {CHROME='/usr/bin/chromium',COURSE,SHOTS,WIDTH=960}=process.env
const courses={canyon:'Canyon Flight',fjord:'Frostfjord',orbit:'Earthrise',dive:'Borealis Sound',
  azur:'Port Azur',summit:'Col du Vent',dune:'Sirocco Park'}
const road=['azur','summit','dune']
const read=path=>readFileSync(path,'utf8')
const main=read('src/main.js').replaceAll('requestAnimationFrame(loop)','window.nextFrame=loop')
  .replace('lab.tick(session);','sampleStep(session.player,input);lab.tick(session);')
// The trajectory-only pass never needs a GPU reflection map or shader warmup.
const probe=`
import {PMREMGenerator} from 'three'
if(!window.captures)PMREMGenerator.prototype.fromScene=()=>({texture:null,dispose(){}})
window.currentMode=()=>mode
window.pan=()=>photo.state?.x
window.advance=millis=>window.nextFrame(last+millis)
`
const probeRenderer=`
    import {createGraphics as roadGraphics} from './graphics.js'
    import {createTrack} from './track.js'
    // In special events only the home menu uses the road scene.
    export const createGraphics=(canvas,settings)=>window.special?
      {renderer:{domElement:canvas},track:Object.assign(createTrack(null,settings.venue),{setLights(){}}),draw(){},dispose(){}}:
      roadGraphics(canvas,settings)
  `
const script=await gameScript({main,probe,road:probeRenderer,
  plugins:[{name:'observe-drive',setup(b){
    b.onLoad({filter:/[\\/]src[\\/]flight[\\/]event\.js$/},({path})=>{
      // Leave every argument intact for rendered shots, including traffic.
      const event=read(path),prepare='const prepared=await graphics.prepare?.('
      const gated='const prepared=!window.captures||await graphics.prepare?.('
      assert.equal(event.split(prepare).length,2,'expected one event preparation call')
      const controls='sample?input:pilot.tick(input,air,race)'
      const tick=`(trial??race).tick(step,${controls});`
      assert.equal(event.split(tick).length-1,1,'expected exactly one flight physics tick for telemetry')
      // Capture the argument in place so receiver lookup still precedes pilot input.
      const contents=event.replace(prepare,gated)
        .replace(tick,`let driveControls;
          (trial??race).tick(step,driveControls=${controls});
          sampleStep(race.player,driveControls);`)
      assert.ok(contents.includes(gated),'capture preparation probe')
      return {contents}
    })
    b.onLoad({filter:/[\\/]src[\\/](graphics|(?:flight|orbit|dive)[\\/]render)\.js$/},({path})=>({
      contents:read(path).replace('renderFrame(renderer,scene,camera,',`
        window.shot={view,behind:!!frame.behind,look:[glance.x,glance.y],pose:camera.matrixWorld.toArray(),fov:camera.fov,model:car.name,
          facing:camera.getWorldDirection(camera.position.clone()).applyQuaternion(car.quaternion.clone().invert()).toArray(),
          seat:camera.position.clone().sub(car.position).applyQuaternion(car.quaternion.clone().invert()).toArray(),
          paint:car.userData.livery,helmet:canvas.classList.contains('helmet'),halo:car.userData.haloPost.opacity}
        if(!window.paint)return
        renderFrame(renderer,scene,camera,`)
    }))
  }}]
})
const html=read('src/index.html').replace(/<meta http-equiv=.*?>/,'')
  .replace('<!--style-->',()=>read('dist/index.html').match(/<style>.*?<\/style>/s)[0])
  .replace('<!--bundle-->',()=>'<script>'+script+'</script>')

function controller({course,asphalt,captures}){
  // The clock advances by integer milliseconds, even on a restart.
  const time=performance.now.bind(performance)
  performance.now=()=>Math.round(time())
  window.captures=captures
  window.special=!asphalt
  const settings={venue:asphalt?course:'azur',manual:asphalt,assist:false,wet:course==='summit',
    chassis:2,livery:4,helmet:true,seat:2,reach:-2,fov:71,motion:0,halo:2,
    preset:0,view:0,volume:0,films:false,rumble:0}
  localStorage.setItem('riviera-08',JSON.stringify({settings}))
  for(const key of ['riviera-flight-11','riviera-earthrise-16','riviera-borealis-19']){
    const config={course,solo:true,hasField:true,view:0,assist:false,approach:'manual'}
    localStorage.setItem(key,JSON.stringify({config}))
  }
  const pad={id:'Test controller',connected:true,index:0,mapping:'standard',axes:[0,0,0,0],buttons:[]}
  navigator.getGamepads=()=>[pad]
  window.trace=[]
  window.sampleStep=(p,input)=>{
    const {s,x,y,speed,gear,bank,pitch,heading,steer,air,aided,resets}=p
    window.driver={s,x,y,speed,gear,bank,pitch,heading,steer,air,aided,resets,
      steering:input.steer,climb:input.pitch}
    const values=[s,x,y??0,speed,gear,bank,pitch,heading,steer,p.yaw??0,p.vertical??0,
      input.steer,input.pitch??0,input.throttle,input.brake,input.shift??0,+input.digital]
    if(!values.every(Number.isFinite))throw Error('Invalid telemetry '+values)
    trace.push(values)
  }
  window.run=({ms,step=50,buttons=[],left=[0,0],right=[0,0],capture,disconnect})=>{
    const start=trace.length
    pad.connected=!disconnect
    pad.axes=[...left,...right]
    pad.buttons=Array.from({length:17},(_,i)=>({pressed:buttons.includes(i),value:+buttons.includes(i)}))
    for(let t=0;t<ms;t+=step){
      window.paint=capture&&t>=ms-2*step
      advance(step)
    }
    return {mode:currentMode(),...window.shot,...window.driver,sampled:trace.length>start}
  }
}

// Project the new forward vector onto the old camera's right and up axes.
// Comparing the same frame twice cancels steering, track banking and G loads.
function compare(base,test,label){
  const [a,b]=[base.pose,test.pose]
  assert.equal(test.view,base.view,label)
  assert.ok([...a,...b].every(Number.isFinite),label)
  const dot=i=>-a[i]*b[8]-a[i+1]*b[9]-a[i+2]*b[10]
  const [x,y,z]=[dot(0),dot(4),-dot(8)]
  const note=label+' '+JSON.stringify({x,y,z})
  if(label==='cockpit')assert.ok(x>.4&&y>.01,note)
  else if(label==='chase')assert.ok(x<-.25,note)
  else if(label==='tcam')assert.ok(y<-.08,note)
  else if(label==='high')assert.ok(x>.25,note)
  else if(label==='behind')assert.ok(z<-.6,note)
  else assert.ok(z>.999,note)
}

async function drive(browser,course){
  const asphalt=road.includes(course)
  const page=await browser.newPage({viewport:{width:+WIDTH,height:Math.round(WIDTH*9/16)}})
  const errors=[]
  page.on('pageerror',e=>{errors.push(e.message);console.error(e)})
  page.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.error(m.text().slice(0,400))}})
  page.setDefaultTimeout(240000)
  await page.route('**/*',r=>r.fulfill({contentType:'text/html',body:html}))
  await page.addInitScript(controller,{course,asphalt,captures:!!SHOTS})
  await page.goto('http://localhost/look')
  const mode=id=>page.waitForFunction(id=>window.currentMode?.()===id,id)
  const click=name=>page.locator('#choices button').filter({hasText:new RegExp('^'+name)}).first().click()
  const run=options=>page.evaluate(options=>window.run(options),options)
  async function staticMenu(id){
    await mode(id)
    const active=()=>page.locator('#choices button.active').textContent()
    const initial=await active()
    for(const right of [[1,0],[0,-1],[0,1],[0,0]]){
      assert.equal((await run({ms:250,right})).mode,id)
      assert.equal(await active(),initial)
    }
  }
  await staticMenu('home')
  await click('Race')
  await click(courses[course])
  await staticMenu('venues')
  if(asphalt){await click('Race setup');await click('Time trial')}
  else await click('Start Grand Prix')
  const live=asphalt?'drive':'sky',paused=asphalt?'pause':'skyPause'
  await mode(live)
  const baseline={}
  function checkTelemetry(state,label){
    assert.ok(state.sampled&&Number.isFinite(state.speed)&&Number.isFinite(state.s),
      `Missing telemetry for ${course} at ${label}`)
  }
  function checkRear(state,rear){
    assert.equal(state.behind,rear)
    if(!rear)return
    assert.equal(state.helmet,false)
    assert.equal(state.halo,1)
    assert.equal(state.fov,62)
    assert.ok(state.facing[2]>.999,'Lens must face straight back')
    assert.ok(Math.abs(state.seat[2]-2.82)<1e-7,'Lens must clear the rear wing')
    assert.deepEqual(state.look,[0,0])
  }
  let ticks
  for(const look of [false,true]){
    const sample=async(label,view,ms,right,buttons=[7],left=[0,0])=>{
      const capture=!!SHOTS&&['cockpit','chase','tcam','high','behind'].includes(label)
      const rear=label==='behind'&&look
      if(rear)buttons=[...buttons,4]
      const state=await run({ms,right:look?right:[0,0],left,buttons,capture})
      checkTelemetry(state,label)
      assert.equal(state.mode,live)
      assert.equal(state.view,view)
      checkRear(state,rear)
      assert.match(state.model,/RX-8/)
      assert.equal(state.paint,'Vermilion')
      assert.equal(state.helmet,view===0)
      assert.equal(state.halo,view===0?0:1)
      if(view===0)assert.equal(state.fov,74)
      if(!asphalt)assert.ok(state.air&&!state.resets&&!state.aided,JSON.stringify(state))
      if(capture)await page.screenshot({path:SHOTS+'/'+course+'-'+label+(look?'-look':'-neutral')+'.jpg',quality:94})
      if(look)compare(baseline[label],state,label)
      else baseline[label]=state
      return state
    }
    // No teleport or injected race state. Drive off the grid using RT.
    const delay={canyon:11000,fjord:12500,orbit:11750,dive:11875}
    // Exercise Space while still on the road, then release to the same
    // cockpit. The reference run has identical inputs except for looking.
    await run({ms:3250,step:125,buttons:[7]})
    if(look)await page.keyboard.down('Space')
    const rear=await run({ms:250,step:125,buttons:[7]})
    checkTelemetry(rear,'rear')
    checkRear(rear,look)
    assert.equal(rear.view,0)
    const speed=page.locator(asphalt?'#speed':'.raceSpeed:visible b')
    assert.equal(await speed.isVisible(),look,'Show speed when looking back hides the wheel')
    if(look)assert.equal(await speed.textContent(),String(Math.round(rear.speed*3.6)))
    if(look)await page.keyboard.up('Space')
    const launch=await run({ms:(delay[course]??5750)-3500,step:125,buttons:[7]})
    checkTelemetry(launch,'launch')
    checkRear(launch,false)
    assert.ok(!await speed.isVisible(),'Cockpit instruments return after release')
    assert.ok(launch.view===0&&launch.helmet&&launch.fov===74)
    assert.ok(launch.speed>10&&launch.s>0,JSON.stringify(launch))
    if(asphalt)assert.equal(launch.gear,1)
    // Compare the four poses before reaching the first gate. These input
    // pairs deliberately exercise both sticks, not a route through the ring.
    const first=await sample('cockpit',0,asphalt?400:300,[.85,-.45],[7,0],[.23,-.36])
    const second=await sample('chase',1,asphalt?350:300,[-.95,0],[7,3],[-.23,.33])
    assert.ok(first.steering>.1&&second.steering<-.1)
    if(asphalt)assert.equal(first.gear,2)
    else assert.ok(first.climb<-.2&&second.climb>.2,'Pull left stick back to climb')
    await run({ms:50,buttons:[7]})
    await sample('tcam',2,asphalt?350:300,[0,.9],[3,asphalt?6:7])
    await run({ms:50,buttons:[7]})
    await sample('high',asphalt?3:5,asphalt?350:300,[.9,0],[3,asphalt?6:7])
    // LB and right stick together during a downshift or a small pitch
    // input. The drive and pitch history must match the no-look run.
    const behind=await sample('behind',asphalt?3:5,150,[-1,0],asphalt?[1]:[7],[.07,.15])
    if(asphalt)assert.equal(behind.gear,1)
    const restored=await run({ms:50,buttons:[7]})
    checkRear(restored,false)
    assert.equal(restored.view,asphalt?3:5)
    await sample('centre',0,550,[.02,.01],[3,7])
    ticks=await page.evaluate(look=>{
      if(look){
        if(trace.length!==reference.length)throw Error('Different step count')
        const j=trace.findIndex((row,i)=>row.some((v,k)=>v!==reference[i][k]))
        if(j!==-1)throw Error('Trajectory diverged at step '+j+' '+JSON.stringify([reference[j],trace[j]]))
      }else window.reference=trace
      const n=trace.length
      window.trace=[]
      return n
    },look)
    assert.ok(ticks>800)
    await run({ms:50,buttons:[9],right:[1,0]})
    await staticMenu(paused)
    if(!look)await click('Restart')
  }
  await click('Instant replay')
  await mode(asphalt?'film':'skyReplay')
  await page.keyboard.press('Space')
  checkRear(await run({ms:100,buttons:[4],right:[1,0]}),false)
  await run({ms:50})
  checkRear(await run({ms:50,buttons:[4]}),false)
  await page.keyboard.press('Space')
  assert.equal(await page.evaluate(()=>pan()),undefined)
  await run({ms:200,buttons:[5],right:[1,0]})
  assert.ok(await page.evaluate(()=>pan()>0),'Photo mode keeps its independent right-stick pan')
  await run({ms:50,buttons:[1]})
  await run({ms:50})
  await run({ms:50,buttons:[1]})
  await mode(paused)
  // Update the live cockpit without leaving the race or rebuilding its car.
  await click('Settings')
  await click('Camera & seat')
  for(const option of ['Perspective','Seat height','Seat position','Field of view','Halo pillar'])await click(option)
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await mode(paused)
  await click('Resume')
  const resumed=await run({ms:150,right:[1,0]})
  assert.deepEqual(resumed.look,[0,0],'Right stick must recenter after pause')
  assert.equal(resumed.view,0)
  assert.equal(resumed.helmet,false)
  assert.equal(resumed.halo,.17)
  assert.equal(resumed.fov,75)
  assert.ok(Math.abs(resumed.seat[1]-1.05)<1e-7&&Math.abs(resumed.seat[2]-.3)<1e-7)
  await run({ms:50})
  assert.ok((await run({ms:150,right:[1,0]})).look[0]>.8)
  checkRear(await run({ms:50,buttons:[4]}),true)
  await page.evaluate(()=>window.dispatchEvent(new Event('blur')))
  await mode(paused)
  await run({ms:50,buttons:[4],right:[1,0]})
  await click('Resume')
  const focused=await run({ms:100,buttons:[4],right:[1,0]})
  checkRear(focused,false)
  assert.deepEqual(focused.look,[0,0])
  await run({ms:50})
  checkRear(await run({ms:50,buttons:[4]}),true)
  assert.equal((await run({ms:50,disconnect:true})).mode,paused)
  // Resuming with the mouse before plugging back in must not turn the
  // first poll of an already-held LB or stick into a camera command.
  await click('Resume')
  const reconnected=await run({ms:100,buttons:[4],right:[1,0]})
  checkRear(reconnected,false)
  assert.deepEqual(reconnected.look,[0,0])
  await run({ms:50})
  checkRear(await run({ms:50,buttons:[4]}),true)
  if(course==='azur'){
    // Release the steering input while still accelerating. Switching the
    // device used for prompts used to change the steering unwind rate.
    for(const keyboard of [true,false])for(const action of ['none','rear','telemetry']){
      await page.keyboard.press('Escape')
      await mode(paused)
      await run({ms:50})
      await click('Restart')
      await mode(live)
      await page.evaluate(()=>{window.trace=[]})
      const buttons=keyboard?[]:[7]
      if(keyboard)await page.keyboard.down('w')
      await run({ms:5500,step:125,buttons})
      if(keyboard)await page.keyboard.down('d')
      await run({ms:250,buttons,left:keyboard?[0,0]:[.65,0]})
      if(keyboard)await page.keyboard.up('d')
      if(action!=='none'){
        if(keyboard)buttons.push(action==='rear'?4:13)
        else await page.keyboard.down(action==='rear'?'Space':'t')
      }
      const state=await run({ms:1550,buttons})
      checkRear(state,action==='rear')
      if(keyboard)await page.keyboard.up('w')
      else if(action!=='none')await page.keyboard.up(action==='rear'?'Space':'t')
      const changed=await page.evaluate(baseline=>{
        if(baseline)window.reference=trace
        if(trace.length!==reference.length)throw Error('Mixed-device step count changed')
        return trace.findIndex((row,i)=>row.some((v,k)=>v!==reference[i][k]))
      },action==='none')
      assert.equal(changed,-1,(keyboard?'Keyboard':'Gamepad')+' steering changed on '+action)
    }
  }
  assert.deepEqual(errors,[])
  console.log(courses[course],ticks,'identical physics steps,',asphalt?'four cameras and rear view':'four cameras and rear view in Direct')
  await page.close()
}

const browser=await chromium.launch({executablePath:CHROME,args:[
  '--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-dev-shm-usage','--disable-accelerated-2d-canvas'
]})
try{
  if(SHOTS)mkdirSync(SHOTS,{recursive:true})
  if(COURSE)assert.ok(Object.hasOwn(courses,COURSE))
  for(const course of COURSE?[COURSE]:Object.keys(courses))await drive(browser,course)
}finally{await browser.close()}
