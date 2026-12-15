import test from 'node:test'
import assert from 'node:assert/strict'
import {dock,gates,length,distance} from '../src/orbit/course.js'
import {OrbitRace} from '../src/orbit/race.js'
import {dockSpeed,dockLimits} from '../src/orbit/dock.js'
import {approachCue} from '../src/flight/approach.js'
import {onFinal,dockForecast} from '../src/orbit/guidance.js'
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

test('the speed scale, brake marker and cutoff use deck-relative motion and shared limits',()=>{
  const {minSpeed,maxSpeed,maxDrift,maxOffset,window}=dockLimits
  for(const vz of [minSpeed,dockSpeed,maxSpeed])assert.equal(dockForecast({...car,vz}).issue,'')
  assert.equal(dockForecast({...car,vz:maxSpeed+.01}).issue,'Too fast')
  assert.equal(dockForecast({...car,vz:minSpeed-.01}).issue,'Too slow')
  assert.equal(dockForecast({...car,vx:-maxDrift-.01}).issue,'Drifting right')
  assert.equal(dockForecast({...car,vx:maxDrift+.01}).issue,'Drifting left')
  assert.equal(dockForecast({...car,x:-maxOffset-.01}).issue,'Left of deck')
  const fast={...car,vz:105,speed:106,s:gates.at(-1).s}
  const early=dockForecast(fast)
  assert.ok(early.brakeIn>100&&!early.brake&&!burnCue(fast).brake)
  fast.s+=early.brakeIn+1
  assert.ok(dockForecast(fast).brake&&burnCue(fast).brake)
  const late=dockForecast({...fast,s:dock+3})
  assert.ok(late.inside&&late.available===window-3)
  assert.ok(!burnCue({...car,s:dock-5,vz:19}).coast)
})

test('speed warnings agree with the actual lower capture limit, including after a retry',()=>{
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
  }
})

test('wheel shows closing speed and forecast even with the overlay hidden',()=>{
  const labels=[]
  const ctx={save(){},restore(){},fillRect(){},fillText(text){labels.push(text)}}
  const p=Object.assign(new OrbitRace({solo:true}).player,car,{vx:2,vz:60,s:dock-100})
  assert.ok(orbitalPanel(ctx,p,265,1))
  assert.ok(labels.includes(216)&&!labels.includes(265))
  assert.ok(labels.some(t=>/^DOCK \d+ M L$/.test(t)))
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
      export {dock,gates} from './src/orbit/course.js'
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
    await page.evaluate(()=>{window.hud=Orbit.orbitHud()})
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
        for(const view of [0,1,2])for(const approach of ['manual','cues','assist','guided']){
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
          check(speed.textContent.toLowerCase().includes(approach),'approach label')
          check(speed.querySelector('b').getClientRects().length===Number(view!==0),'duplicate speed')
          check(node('orbitDock').textContent.includes('right'),'drift direction')
          if(approach==='manual'||approach==='cues'){
            check(speed.textContent.includes('Brake in'),'braking preview')
            p.s=Orbit.dock-170
            draw()
            check(speed.textContent.includes('Brake now'),'braking prompt')
          }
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
          Object.assign(p,{vz:52,s:Orbit.dock+2,vertical:-8})
          draw()
          check(cue.textContent.includes('Descending too fast')&&cue.textContent.includes('8 m'),'cutoff cue')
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
            Object.assign(p,{s:Orbit.gates[1].s,gates:2,resets:2,x:0,vx:87,vz:0,vertical:0,y:35})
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
          draw()
          draw(true)
          check(!cameraView(),'HUD toggle')
          Object.assign(p,{capture:true,ghost:0,s:Orbit.dock,gates:3})
          draw()
          check(!cameraView()&&cue.textContent.includes('Magnetic lock'),'capture')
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
        for(let i=0;i<75/step&&p.resets<=1;i++){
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
