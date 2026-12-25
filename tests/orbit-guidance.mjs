import test from 'node:test'
import assert from 'node:assert/strict'
import {dock,gates,length,distance} from '../src/orbit/course.js'
import {OrbitRace} from '../src/orbit/race.js'
import {captureEnd,dockSpeed,dockLimits} from '../src/orbit/dock.js'
import {approachCue} from '../src/flight/approach.js'
import {onFinal,dockForecast,brakeDistance} from '../src/orbit/guidance.js'
import {burnCue} from '../src/orbit/hud.js'
import {orbitalPanel} from '../src/orbit/instruments.js'
import {step} from '../src/session.js'

const car={air:true,gates:gates.length,s:dock-220,speed:dockSpeed,x:0,y:3,heading:0,
  vertical:0,vz:dockSpeed,vx:0}

test('Earthrise final instruments require the scored last gate and release on capture',()=>{
  for(const lap of [0,1,2]){
    const last=gates.at(-1).s+length*lap
    assert.ok(onFinal({...car,s:last}))
    assert.ok(!onFinal({...car,s:last-1}))
    assert.ok(!onFinal({...car,gates:2,s:last}))
    assert.ok(!onFinal({...car,s:last,capture:true}))
  }
  assert.ok(!onFinal({...car,air:false}))
})

test('coasting to the rotating deck predicts the simulated crossing on either side',()=>{
  for(const vx of [-1.5,1.5]){
    const race=new OrbitRace({assist:false,solo:true})
    race.countdown=0
    const p=Object.assign(race.player,car,{vx,x:1,s:length+dock-120,lap:2})
    const {projected}=dockForecast(p)
    assert.equal(Math.sign(projected),-Math.sign(vx))
    // A straight extrapolation misses the rotation of the deck.
    assert.ok(Math.abs(projected-(p.x-vx*120/p.vz))>.6)
    for(let i=0;i<400&&!p.capture&&!p.resets;i++)race.tick(step,{})
    assert.ok(p.capture)
    assert.ok(Math.abs(distance(p.s)-dock)<1)
    assert.ok(Math.abs(projected-p.x)<.02)
  }
})

test('the deck accepts racing speed without a brake or lift instruction',()=>{
  const {minSpeed,maxDrift,maxOffset,window}=dockLimits
  for(const vz of [minSpeed,dockSpeed,66,66.01,300/3.6,105]){
    for(const s of [gates.at(-1).s,dock-185,dock-.5,dock+window]){
      const p={...car,vz,speed:vz,s}
      assert.equal(dockForecast(p).issue,'')
      const {brake,coast}=burnCue(p)
      assert.ok(!brake&&!coast)
    }
  }
  assert.equal(dockForecast({...car,vz:minSpeed-.01}).issue,'Too slow')
  assert.equal(dockForecast({...car,vx:-maxDrift-.01}).issue,'Drifting right')
  assert.equal(dockForecast({...car,vx:maxDrift+.01}).issue,'Drifting left')
  assert.equal(dockForecast({...car,x:-maxOffset-.01}).issue,'Left of deck')
  const late=dockForecast({...car,vz:105,s:dock+3})
  assert.ok(late.inside&&late.available===window-3)
  const clean={...car,vz:105,s:dock-20,y:4.4,vertical:-2.75}
  assert.ok(dockForecast(clean).hold)
  assert.ok(!dockForecast({...clean,y:0,vertical:-6}).hold)
  assert.ok(!dockForecast({...clean,vx:5,x:-7.8}).hold)
  assert.equal(brakeDistance(90),0)
  assert.ok(brakeDistance(95)>0&&brakeDistance(105)>brakeDistance(95))
  assert.ok(Math.abs(brakeDistance(105)-117.8)<.1)
})

test('one corrective cue for drift, attitude or low speed on a fast docking retry',()=>{
  for(const approach of ['cues','assist']){
    const race=new OrbitRace({approach,assist:false,solo:true})
    const p=Object.assign(race.player,car,{s:dock-45,ghost:2,resets:1})
    race.message='Too slow'
    const cue=()=>approachCue(race,p.s,gates,dock,'Level')
    p.vz=dockLimits.minSpeed-.01
    assert.ok(cue().warn)
    assert.equal(cue().guide,'Add thrust')
    p.vz=dockLimits.minSpeed
    assert.equal(cue().warn,false)
    for(const [change,guide] of [
      [{vx:9},'Pulse right'],[{vx:-9},'Pulse left'],[{x:9},'Move left'],[{x:-9},'Move right'],
      [{heading:-.27},'Aim right'],[{heading:.27},'Aim left'],[{y:9},'Descend'],[{y:-1},'Climb'],
      [{vertical:-8},'Pulse up'],[{vertical:8},'Pulse down']
    ]){
      Object.assign(p,car,{s:dock-45,vz:105},change)
      assert.ok(cue().warn)
      assert.equal(cue().guide,guide)
    }
  }
})

test('wheel shows closing speed, dock distance, forecast and speed-dependent touchdown',()=>{
  const labels=[]
  const ctx={save(){},restore(){},fillRect(){},fillText(text){labels.push(text)}}
  const p=Object.assign(new OrbitRace({solo:true}).player,car,{vx:2,vz:60,s:dock-100})
  assert.ok(orbitalPanel(ctx,p,265,1))
  assert.ok(labels.includes(216)&&!labels.includes(265))
  assert.ok(labels.includes(100)&&labels.includes('DOCK M')&&!labels.includes(187))
  assert.ok(labels.some(t=>/^OFFSET \d+ M L$/.test(t)))
  labels.length=0
  Object.assign(p,{vz:105,vx:-9,s:dock-55})
  assert.ok(orbitalPanel(ctx,p,378,1))
  assert.ok(labels.includes('PULSE LEFT')&&labels.includes(378))
  labels.length=0
  Object.assign(p,{capture:true,vz:105,s:length+dock+64})
  assert.ok(orbitalPanel(ctx,p,378,2))
  assert.ok(labels.includes(378)&&labels.includes('LAND M'))
  assert.ok(labels.includes(Math.ceil(captureEnd(p)-distance(p.s))))
})

// ORBIT_LAYOUT=1 node --test tests/orbit-guidance.mjs
if(process.env.ORBIT_LAYOUT)test('cockpit, chase and T-cam keep approach and retry information clear',async()=>{
  const {chromium}=await import('playwright-core')
  const {build}=await import('esbuild')
  const {readFileSync:read}=await import('node:fs')
  const {outputFiles}=await build({bundle:true,write:false,globalName:'Orbit',format:'iife',
    stdin:{resolveDir:process.cwd(),contents:`
      export {OrbitRace} from './src/orbit/race.js'
      export {orbitHud} from './src/orbit/hud.js'
      export {dock,gates,ring,sample,stationBends} from './src/orbit/course.js'
      export {captureEnd} from './src/orbit/dock.js'
      export {step} from './src/session.js'
      export {PerspectiveCamera} from 'three'`}})
  const css=['style','flight/event','orbit/hud','raceHud'].map(id=>read('src/'+id+'.css','utf8'))
  for(const [face,style] of [['barlow','normal'],['barlow-condensed','italic']]){
    const file='node_modules/@fontsource/'+face+'/files/'+face+'-latin-700-'+style+'.woff2'
    css.push('@font-face{font-family:'+face+';font-weight:700;font-style:'+style+';src:url(data:font/woff2;base64,'+read(file,'base64')+')}')
  }
  const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',args:['--no-sandbox']})
  try{
    const page=await browser.newPage()
    await page.setContent('<style>'+css.join('\n')+'</style><div id="film" hidden></div>')
    await page.addScriptTag({content:outputFiles[0].text})
    await page.evaluate(()=>{window.units={key:k=>k};window.hud=Orbit.orbitHud(units)})
    for(const [width,height] of [[800,540],[1280,720],[1920,1080],[3440,1440]]){
      await page.setViewportSize({width,height})
      await page.evaluate(async car=>{
        const node=id=>document.getElementById(id)
        const camera=new Orbit.PerspectiveCamera(68,innerWidth/innerHeight,.1,1000)
        camera.rotation.y=Math.PI
        camera.updateMatrixWorld()
        const cameraView=()=>node('orbitDock').getClientRects().length>0
        const check=(ok,why)=>{if(!ok)throw Error(innerWidth+' '+why)}
        await document.fonts.ready
        const launch=new Orbit.OrbitRace({solo:true,assist:false})
        launch.countdown=0
        const revs=node('orbitRevs')
        const gauge=view=>{
          hud.drive(launch,view,false,false,k=>k,camera)
          const visible=revs.getClientRects().length>0
          check(visible===(view===1||view===5),'chase revs only')
          if(visible){
            const fraction=revs.firstElementChild.offsetWidth/revs.offsetWidth
            check(Math.abs(fraction-launch.player.rpm)<.012,'RPM fill')
            return fraction
          }
        }
        const idle=gauge(1)
        const throttle={steer:0,pitch:0,throttle:1,brake:0}
        for(let i=0;i<20;i++)launch.tick(1/120,throttle)
        check(gauge(5)>idle+.2,'launch revs')
        gauge(0)
        gauge(2)
        for(let i=0;i<1500&&!launch.player.air;i++)launch.tick(1/120,throttle)
        check(launch.player.air,'launch')
        for(let i=0;i<90;i++)launch.tick(1/120,{...throttle,throttle:0})
        const coast=gauge(1)
        for(let i=0;i<90;i++)launch.tick(1/120,throttle)
        check(launch.player.thrust>0&&gauge(5)>coast+.2,'powered flight revs')
        for(const view of [0,1,2,5])for(const approach of ['manual','cues','assist','guided']){
          const r=new Orbit.OrbitRace({assist:approach==='guided',approach,solo:true})
          r.countdown=0
          const p=Object.assign(r.player,car,{vz:102,speed:102,x:3,vx:-5,s:Orbit.dock-395})
          const draw=(hidden=false)=>{
            r.time+=.2
            hud.drive(r,view,hidden,false,k=>k,camera)
          }
          draw()
          check(cameraView(),'missing dock readout')
          check(node('orbitTravel').getClientRects().length,'missing velocity marker')
          const speed=node('orbitSpeed'),cue=node('orbitCue'),readout=speed.parentElement
          const controls=readout.querySelector('.pilotControls')
          check(speed.textContent.toLowerCase().includes(approach),'approach label')
          check(speed.querySelector('b').getClientRects().length===Number(view!==0),'duplicate speed')
          check(node('orbitDock').textContent.includes('right'),'drift direction')
          check(speed.nextElementSibling===node('orbitDock'),'dock follows speed')
          if(approach==='assist'){
            r.overriding=true
            draw()
            check(cue.textContent.includes('Stick override'),'override')
          }
          const layout=()=>{
            const box=readout.getBoundingClientRect()
            check(box.left>innerWidth*.70&&box.top>node('orbitClock').getBoundingClientRect().bottom,'readout obscures track')
            check(cue.getBoundingClientRect().right<innerWidth*.49,'cue obscures track')
            for(const item of [readout,...readout.querySelectorAll('div,section,strong')])
              check(item.scrollWidth<=item.clientWidth+1,item.outerHTML+' overflows')
          }
          layout()
          for(const s of [Orbit.dock-170,Orbit.dock-45,Orbit.dock-2,Orbit.dock+2]){
            Object.assign(p,{s,vz:105,speed:105,vx:0,x:0})
            draw()
            // The fixed pedal label names a brake binding. Any additional
            // brake prompt anywhere in the instruments is still a failure.
            const pedals=controls.lastElementChild.textContent
            check(!controls.hidden&&pedals==='Power / brakeKeyW / KeyS','missing pedal bindings')
            check(!/Brake|187|Too fast|speed band/i.test(readout.textContent.replace(pedals,'')+cue.textContent),'speed cap')
            check(speed.textContent.includes('Aligned')&&!speed.classList.contains('risk'),'high speed warning')
            if(s===Orbit.dock-2&&(approach==='manual'||approach==='cues'))
              check(cue.textContent.includes('Hold line'),'late correction on clean approach')
            layout()
          }
          Object.assign(p,{s:Orbit.dock-45,vz:19})
          draw()
          check(speed.textContent.includes('Add thrust')&&speed.classList.contains('risk'),'low speed warning')
          layout()
          Object.assign(p,{vz:52,s:Orbit.dock+2,vertical:-8})
          draw()
          const closing=approach==='cues'||approach==='assist'?'Pulse up':'Descending too fast'
          check(cue.textContent.includes(closing)&&cue.textContent.includes('8 m'),'cutoff cue')
          check(speed.textContent.includes('Descending too fast'),'missing vertical speed warning')
          layout()
          Object.assign(p,{ghost:2,s:Orbit.dock-400,resets:1})
          r.message='Drifting right'
          draw()
          const reason=node('orbitRecovery'),guide=cue.querySelector('b')
          const retryLayout=()=>{
            const box=reason.getBoundingClientRect()
            check(reason.textContent===r.message&&box.height>0,'mid-air retry reason')
            check(box.top>=guide.getBoundingClientRect().bottom-1,'reason obscures live instruction')
            check(box.bottom<innerHeight*.25&&reason.scrollWidth<=reason.clientWidth+1,'retry overflow')
            layout()
          }
          retryLayout()
          if(approach==='assist')check(guide.textContent.includes('Stick override'),'override on retry')
          if(approach!=='guided'){
            // Change checkpoint within the same refresh interval. A stale
            // instruction here would send the car off the outside of turn 2.
            const s=Orbit.gates[1].s,{yaw}=Orbit.sample(s)
            Object.assign(p,{s,gates:2,resets:2,x:0,vx:-87*Math.sin(yaw),vz:-87*Math.cos(yaw),vertical:0,y:35})
            r.message='Retrying gate 3'
            hud.drive(r,view,false,false,k=>k,camera)
            check(/Right.*Climb/.test(guide.textContent),'missing first recovery burn')
            check(cue.firstElementChild.textContent.includes('Gate 03'),'missing next gate')
            retryLayout()
            p.ghost=0
            draw()
            check(!reason.getClientRects().length&&!reason.textContent,'stale retry')
          }
          hud.showReplay({frame:r,view,time:1,clip:{start:0,end:2},speed:1},false,false)
          check(!cameraView()&&!node('orbitTravel').getClientRects().length,'replay overlay')
          check(!revs.getClientRects().length,'replay revs')
          draw()
          draw(true)
          check(!cameraView(),'HUD toggle')
          check(!revs.getClientRects().length,'hidden revs')
          Object.assign(p,{capture:true,ghost:0,s:Orbit.dock+70,gates:3,vz:105})
          draw()
          check(!cameraView()&&cue.textContent.includes('Magnetic lock'),'capture')
          check(controls.hidden,'pilot inputs shown during magnetic lock')
          check(cue.textContent.includes(Math.ceil(Orbit.captureEnd(p)-p.s)+' m'),'early wheel contact')
          check(!/Brake|187/.test(cue.textContent+speed.textContent),'speed target on capture')
          Object.assign(p,{capture:false,air:false,s:Orbit.ring-240,speed:105})
          r.message=''
          draw()
          check(cue.textContent.includes('Turn 1 left'),'missing turn reference')
          check(cue.textContent.includes('Brake point · 123 m')===!r.assist,'braking preview on deck')
          layout()
          p.s=Orbit.ring-112
          draw()
          check((cue.querySelector('b').textContent==='Brake point')===!r.assist,'turn marker')
          check(!cue.classList.contains('warn'),'optional brake reference')
          p.speed=89
          draw()
          check(!cue.textContent.includes('Brake'),'brake after reaching turn speed')
          // Flight guidance and road assist can be selected independently.
          // Show the target beside the wheel and remove it at the exit.
          const vector=node('orbitVector')
          p.canopy=0
          for(const assisted of [true,false])for(const mph of [true,false]){
            r.road.cars[0].stability=assisted
            units.speedUnits=mph?'mph':'km/h'
            for(const [i,bend] of Orbit.stationBends.entries()){
              const target=mph?['199 mph','199 mph','152 mph']:['320 km/h','320 km/h','245 km/h']
              for(const s of [bend.start-35,(bend.start+bend.end)/2]){
                Object.assign(p,{s,speed:105})
                draw()
                const turn='Turn '+(i+1)
                check(cue.textContent.includes(turn),'wrong turn')
                check(vector.firstElementChild.textContent===(assisted?'Sector':turn+' target'),'stale turn target')
                check(vector.children[1].textContent===(assisted?'Station':target[i]),'turn speed or unit')
                check(vector.getClientRects().length&&vector.scrollWidth<=vector.clientWidth+1,'hidden or clipped target')
                layout()
              }
            }
            p.s=Orbit.stationBends.at(-1).end+10
            draw()
            check(vector.firstElementChild.textContent==='Sector','stale target on home straight')
          }
        }
      },car)
    }
    // Fly using only the rendered steering row. Allow 150 ms reaction
    // time and vary how often the driver reads the next instruction.
    await page.evaluate(()=>{
      const {step}=Orbit
      for(const cadence of [15,18,24]){
        const r=new Orbit.OrbitRace({assist:false,solo:true,approach:'manual'}),p=r.player
        const guide=document.querySelector('#orbitCue b')
        const queue=[]
        let input={throttle:1},next=0
        for(let i=0;i<90/step&&p.resets<=1;i++){
          if(p.air&&!p.capture&&i>=next){
            hud.drive(r,1,false,false,k=>k)
            const text=guide.textContent
            input={steer:/Right/.test(text)?1:/Left/.test(text)?-1:0,
              pitch:/Climb/.test(text)?1:/Descend/.test(text)?-1:0,
              brake:+/Brake/.test(text),throttle:+!/Brake|Coast/.test(text)}
            next=i+cadence
          }
          queue.push(input)
          r.tick(step,queue.length>18?queue.shift():{throttle:1})
          if(p.gates===2&&!p.resets){
            r.recover()
            queue.length=next=0
          }
          if(!p.air&&p.gates===3)break
        }
        if(p.resets!==1||p.air||p.gates!==3)throw Error('gate 2 retry '+cadence+' ticks: '+r.message)
      }
    })
  }finally{await browser.close()}
})
