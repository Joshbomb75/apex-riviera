// Standalone DOM and canvas checks, with real fixed-step races and replay
// frames over the game's venue stills. SHOTS=dist/hud writes the contact views.
// Run node tests/race-hud.mjs from the repository root.
import {readFileSync,mkdirSync} from 'node:fs'
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {build} from 'esbuild'
import {courses} from '../src/courseCards.js'

const {SHOTS,CHROME}=process.env
if(SHOTS)mkdirSync(SHOTS,{recursive:true})
const read=file=>readFileSync(file,'utf8')
const url=file=>readFileSync(file,'base64')
const css=['style','flight/event','lab/lab','orbit/hud','dive/hud','raceMenu','raceHud'].map(file=>read('src/'+file+'.css'))
for(const [name,weight,style] of [['barlow',500],['barlow',700],['barlow',900,'italic'],['barlow-condensed',600],['barlow-condensed',700,'italic']]){
  const face=style||'normal'
  const data=url('node_modules/@fontsource/'+name+'/files/'+name+'-latin-'+weight+'-'+face+'.woff2')
  css.push('@font-face{font-family:'+name+';font-weight:'+weight+';font-style:'+face+';src:url(data:font/woff2;base64,'+data+')}')
}
const html=read('src/index.html').replace(/<meta http-equiv="Content-Security-Policy".*>/,'')
  .replace('<!--style-->',()=>'<style>'+css.join('\n')+'</style>')
const {outputFiles}=await build({bundle:true,write:false,format:'iife',globalName:'Test',stdin:{resolveDir:process.cwd(),contents:`
  export {createHud} from './src/hud.js'
  export {trackLimits} from './src/stewards.js'
  export {gripDisplay} from './src/feedback.js'
  export {lapLab} from './src/lab/lab.js'
  export {Session,step} from './src/session.js'
  export {Recorder} from './src/film.js'
  export {createTrack} from './src/track.js'
  export {instruments} from './src/flight/instruments.js'
  export {CanyonRace} from './src/flight/race.js'
  export {OrbitRace} from './src/orbit/race.js'
  export {orbitHud} from './src/orbit/hud.js'
  export {DiveRace} from './src/dive/race.js'
  export {diveHud} from './src/dive/hud.js'
  export {DiveGhost} from './src/tour/trace.js'
  export {FlightReplay} from './src/flight/replay.js'
  export * as orbit from './src/orbit/course.js'
  export * as dive from './src/dive/course.js'
  export {coursePlot} from './src/raceMap.js'
  export {courseCard} from './src/courseCards.js'
  export {photo} from './src/photo.js'`}})

function prepare(){
  const by=id=>document.getElementById(id)
  by('loading').hidden=true
  const settings={coach:true,hud:true,assist:true,key:k=>k.slice(-1),chassis:0}
  const lab=Test.lapLab({settings}),tyres=Test.gripDisplay(by('grip'))
  const events={flight:Test.instruments(settings),orbit:Test.orbitHud(settings),dive:Test.diveHud(settings)}
  const insist=(v,reason)=>{if(!v)throw Error(reason)}
  const visible=node=>!!node.getClientRects().length
  function layout(root){
    const panels=[...root.children].filter(el=>visible(el)&&el.id!=='orbitAim')
    for(const el of panels){
      const a=el.getBoundingClientRect(),id=el.id||el.className
      insist(a.x>=0&&a.y>=0&&a.bottom<=innerHeight+.1&&a.right<=innerWidth+.1,id+' outside viewport')
      for(const other of panels){
        if(other===el)continue
        const b=other.getBoundingClientRect()
        insist(a.right<=b.x+.1||a.x>=b.right-.1||a.y>=b.bottom-.1||a.bottom<=b.y+.1,id+' overlaps '+(other.id||other.className))
      }
    }
    const grip=by('grip')
    insist(root.contains(grip)&&visible(grip),'missing telemetry in '+root.id)
    insist(!/NaN|Infinity|undefined/.test(grip.innerText),'invalid instrument reading')
    for(const el of [grip,...grip.querySelectorAll('*')]){
      if(visible(el))insist(el.scrollWidth<=el.clientWidth+1,el.outerHTML+' overflows telemetry')
    }
    const cue=root.querySelector('.raceCue')??by('coach')
    if(visible(cue))insist(cue.getBoundingClientRect().right<innerWidth*.49,'cue obscures track')
    for(const el of root.querySelectorAll('small,b,strong,span,em,.raceSpeed,.raceLevel')){
      if(!visible(el))continue
      insist(el.scrollWidth<=el.clientWidth+2,el.outerHTML+' overflows')
    }
  }
  window.prepareRace=(id,solo,deep)=>{
    const kind=['fjord','canyon'].includes(id)?'flight':id
    const event=events[kind]
    const Race=kind==='orbit'?Test.OrbitRace:kind==='dive'?Test.DiveRace:Test.CanyonRace
    const session=event?null:new Test.Session(Test.createTrack(null,id),solo)
    const race=session?.race??new Race({course:id,solo,assist:true})
    const route=session?.track??race.route??Test[id]
    const root=by(event?kind+'HUD':'hud')
    const road=session&&Test.createHud(route)
    const trace=id==='dive'?new Test.DiveGhost(race):null
    const clip=event?new Test.FlightReplay():new Test.Recorder(race)
    const p=race.cars[0],input={assist:true,throttle:1,steer:0,brake:0,digital:true},sound={beep(){}}
    // Match the live menu-to-grid handoff before comparing cold pressures.
    if(session)race.configureCar(p,input)
    const plot=Test.coursePlot(route)
    const card=Test.courseCard(id)
    insist(card.outline.includes('M'+plot.line.join(' ')+' Z'),'picker and map outlines differ')
    const start=plot.point(event?0:85)
    insist(start.x===plot.grid.x&&start.y===plot.grid.y,'line mismatch')
    const map=root.querySelector('.raceMap canvas')
    const context=map.getContext('2d')
    let updates=0
    context.drawImage=function(...args){updates++;return CanvasRenderingContext2D.prototype.drawImage.apply(this,args)}
    function match(map,p){
      const {x,y}=plot.point(p.s,p.x)
      const [r,g,b,a]=map.getContext('2d').getImageData(Math.round(x*2),Math.round(y*2),1,1).data
      insist(a===255&&r<85&&g>228&&b>180,'player off line at '+p.s+' '+[r,g,b,a])
    }
    let tapped=false
    function tick(){
      if(session){
        session.tick(input,sound)
        lab.tick(session)
      }else{
        // One input tick selects the channel. Keep driving after release.
        input.pitch=deep&&p.air&&!tapped&&p.s<route.split?-1:0
        if(input.pitch)tapped=true
        race.tick(Test.step,input)
        trace?.tick(race)
      }
      if(race.time>0)clip.record(race)
    }
    window.live=(view=1,hidden=false)=>{
      if(event){
        event.drive(race,view,hidden,false,settings.key)
        trace?.show(race)
        tyres(p,!hidden,performance.now(),race.road.surface,race)
      }else{
        by('film').hidden=true
        root.hidden=hidden
        road(session,{...settings,view},false,90.5)
        lab.hud(session)
        tyres(p,true,performance.now(),race.surface)
      }
    }
    for(const hud of Object.values(events))hud.hide()
    by('hud').hidden=by('film').hidden=true
    by('radio').hidden=true
    lab.start(session)
    live()
    layout(root)
    insist(visible(by('rubber'))&&!visible(by('offGround')),'missing grid tyre data')
    insist(visible(by('rotors')),'tyre columns shifted on '+id)
    const discs=[...by('rotors').querySelectorAll('span')]
    insist(discs.length===4&&discs.every(el=>session?/^\d+°$/.test(el.textContent):el.textContent==='—'&&!el.style.color),'incorrect brake telemetry')
    const layoutKey=[innerWidth,innerHeight].join('x')
    const spans=['#grip','#rubber','#rotors','#coldPressure','#rubber b','#rubber em','#rubber i','#roadReadout']
      .map(k=>{const {x,width,y}=document.querySelector(k).getBoundingClientRect();return [x,width,y]})
    window.groundPanels??={}
    const expected=window.groundPanels[layoutKey]??=spans
    insist(spans.every((rect,i)=>rect.every((n,j)=>Math.abs(n-expected[i][j])<.1)),'tyre geometry differs on '+id+' '+JSON.stringify({spans,expected}))
    const gridPixels=context.getImageData(0,0,map.width,map.height).data
    let rivals=false
    for(let j=0;j<gridPixels.length;j+=4){
      if(gridPixels[j]===255&&gridPixels[j+1]===154&&gridPixels[j+2]===69){rivals=true;break}
    }
    insist(rivals===!solo,'incorrect rival markers')
    const goal=session?Math.max(150,route.turns[0].start-82):route.gates[id==='dive'?1:0].s-162
    let i=0
    let fork=0
    while(p.s<goal&&++i<5600){
      tick()
      if(trace&&fork<3&&p.air){
        const cue=by('diveCue'),branch=cue.querySelector('strong')
        if(fork===0||fork===1&&p.s>=610){
          live()
          const chosen=fork===1&&deep
          if(chosen)insist(input.pitch===0,'request still held')
          insist(visible(branch)&&branch.textContent===(chosen?'Current Channel':'Ice Slot'),'pre-gate route')
          insist(p.selection===(chosen?2:0)&&!p.gates,'unexpected split request')
          fork++
        }else if(fork===2&&p.gates){
          live()
          insist(p.route===(deep?2:1)&&!visible(branch)&&!branch.textContent,'route did not commit')
          insist(cue.textContent.includes('Gate 02'),'missing next gate')
          fork++
        }
      }
    }
    if(trace)insist(fork===3,'missed a fork phase')
    insist(i<5600,'failed to launch '+id)
    updates=0
    for(let i=0;i<120;i++){
      tick()
      live()
    }
    insist(updates===30,'expected 30 map draws in 120 ticks, saw '+updates)
    live(0)
    layout(root)
    insist(visible(by('offGround'))===!!event&&visible(by('rubber'))===!!session,'stale launch readings')
    const speed=root.querySelector('.raceSpeed b')??by('speed')
    insist(!visible(speed),'duplicate cockpit speed')
    live(1,true)
    insist(!visible(map),'HUD not hidden')
    live()
    insist(visible(speed)&&visible(map),'missing chase instruments')
    match(map,p)
    if(session&&solo)insist(visible(by('labDelta')),'missing trial delta')
    if(trace){
      const channel=map.nextElementSibling
      insist(visible(channel)&&channel.textContent.includes(deep?'Deep':'Shallow'),'wrong dive branch')
      insist(visible(by('diveDelta')),'missing ghost split')
    }
    window.check=()=>{
      if(kind==='flight'){
        // Fixed approach speed. Probe just outside and inside the first
        // braking call on the second lap, with each pair of driving aids.
        const probe=new Test.CanyonRace({course:id,solo:true,wet:!solo,laps:3})
        const cue=by('flightCue')
        const range=id==='fjord'?(solo?79:168):(solo?121:222)
        probe.countdown=0
        for(const pilot of [false,true])for(const assist of [false,true]){
          probe.assist=pilot
          probe.road.cars[0].stability=assist
          for(const d of [range+1,range]){
            Object.assign(probe.player,{s:route.length+route.north-d,lap:2,
              gear:8,speed:88,air:false,gates:route.gates.length})
            event.drive(probe,1,false,false,settings.key)
            const brake=!assist&&d===range
            insist(visible(cue)&&cue.classList.contains('warn')===brake,'first hairpin '+id+' at '+d)
            insist(cue.children[1].textContent===(brake?'Brake':'Approach'),'hairpin advice')
            layout(root)
          }
        }
        // The retry reason belongs to the previous approach. Do not
        // repeat a stale pitch command beside the live one.
        probe.assist=false
        probe.approach='manual'
        const recovery=by('flightRecovery')
        Object.assign(probe.player,{s:route.gates.at(-1).s+12,lap:1,air:true,ghost:1,
          gates:route.gates.length,stall:false,x:0,y:14,vertical:0})
        for(const [reason,prior,vertical,liveCue] of [
          ['Short landing','Raise the nose',0,'Descend'],
          ['Missed runway','Descend sooner',-8,'Raise nose'],
          ['Descending too fast','Flare sooner',0,'Descend']
        ]){
          probe.player.vertical=vertical
          probe.message=reason+'  /  '+prior
          event.drive(probe,1,false,false,settings.key)
          insist(visible(recovery)&&recovery.textContent==='Last try · '+reason,'retry cause')
          insist(cue.children[1].textContent===liveCue&&!cue.textContent.includes(prior),'conflicting flight advice')
          layout(root)
        }
        probe.player.ghost=0
        event.drive(probe,1,false,false,settings.key)
        insist(!visible(recovery)&&!recovery.textContent,'stale retry')
        live()
      }
      if(trace){
        // Inspect cues without advancing or changing the recorded race.
        const cue=by('diveCue'),speed=by('diveSpeed').lastElementChild
        const copy={...p},[driver]=race.road.cars
        const assisted=driver.stability,seat=race.assist,msg=race.message
        const show=()=>{
          event.drive(race,1,false,false,settings.key)
          layout(root)
          return cue.textContent
        }
        for(const road of [true,false]){
          driver.stability=road
          race.assist=!road
          Object.assign(p,{air:false,canopy:0,s:route.hairpin+300,speed:55,targetSpeed:30})
          show()
          insist(speed.textContent===(road?'Road aids':'Driver'),'road assist comes from pavement')
          insist((cue.lastElementChild.textContent==='Brake')===!road,'independent brake advice')
          insist(cue.classList.contains('warn')===!road,'independent brake warning')
        }
        Object.assign(p,copy,{s:route.gates[1].s,route:1,y:-11,vz:-42,vx:0,vertical:0,gates:1,aided:false})
        race.assist=false
        for(const [x,arrow] of [[-5,'→'],[20,'←']]){
          Object.assign(p,{x,ghost:0})
          insist(show().includes(arrow)&&cue.textContent.includes('Dive'),'Direct guidance')
          p.ghost=1
          race.message='Missed gate 02'
          insist(show().includes('Recovery')&&cue.textContent.includes(arrow)&&cue.textContent.includes(race.message),'recovery direction')
        }
        // Before the split the most prominent route is the current
        // selection. Changing devices must only change the switch hint.
        Object.assign(p,copy,{s:route.split-130,air:true,aided:true,gates:0,route:0,ghost:0,selection:0})
        race.assist=true
        const branch=cue.querySelector('strong'),swap=cue.lastElementChild
        const oldKey=settings.key,oldArrows=settings.pilotArrows
        for(const selection of [0,2,1]){
          p.selection=selection
          const deep=selection===2
          for(const [pad,wheel,remap,up,down] of [
            [false,false,false,'E','Q'],[false,false,true,'Numpad9','Numpad7'],
            [false,false,'arrows','↑','↓'],[true,false,false,'Stick ↓','Stick ↑'],[false,true,false,'Paddle +','Paddle −']
          ]){
            settings.pilotArrows=remap==='arrows'
            settings.key=remap?k=>({KeyE:'Numpad9',KeyQ:'Numpad7'}[k]??oldKey(k)):oldKey
            event.drive(race,1,false,pad,settings.key,null,wheel)
            layout(root)
            insist(visible(branch)&&branch.textContent===(deep?'Current Channel':'Ice Slot'),'wrong chosen route')
            const label=cue.firstElementChild.textContent
            insist(label.endsWith('130 m')&&(label.startsWith(selection?'Selected':'Default')||
              !deep&&label.startsWith('Traffic in Ice Slot')),'stale selection or distance')
            insist(swap.textContent===(deep?up+'  for Ice Slot':down+'  for Current Channel'),'wrong route switch')
            insist(parseFloat(getComputedStyle(branch).fontSize)>parseFloat(getComputedStyle(swap).fontSize),'route lost priority')
          }
        }
        settings.pilotArrows=oldArrows
        settings.key=oldKey
        if(!solo){
          const car=race.cars[1],save={...car}
          Object.assign(car,{s:p.s+21,air:true,route:1})
          insist(show().includes('Traffic in Ice Slot')&&branch.textContent==='Ice Slot','traffic masked the choice')
          p.selection=2
          insist(!show().includes('Traffic in Ice Slot')&&branch.textContent==='Current Channel','stale traffic')
          Object.assign(car,save)
        }
        p.waterReverse=true
        insist(show().includes('Waterjet reverse')&&!visible(branch)&&!branch.textContent,'stale choice in reverse')
        p.waterReverse=false
        race.assist=false
        p.aided=false
        show()
        insist(!visible(branch)&&!branch.textContent,'Direct shows automatic choice')
        Object.assign(p,{ghost:1})
        // On a fork retry the driver has only 92 m for a fresh choice.
        Object.assign(p,{s:route.split-92,x:0,y:-17,route:0,gates:0,retryFork:true,selection:0})
        race.message='Missed gate 2   /   Retry'
        for(const assist of [true,false]){
          race.assist=assist
          insist(show().includes('for deep')&&cue.textContent.includes(race.message),'fork retry lost choice or reason')
          insist(!visible(branch)&&!branch.textContent,'stale choice on retry')
        }
        if(!solo){
          Object.assign(p,copy,{s:route.merge-90,route:2,gates:2,ghost:0})
          race.assist=true
          const other=race.cars[1],saved={...other}
          Object.assign(other,{s:p.s+route.length+9,air:true,route:1})
          insist(show().includes('Merge traffic'),'lapped driver on the other route')
          insist(!visible(branch)&&!branch.textContent,'stale choice on merge')
          other.s=p.s+route.length-9
          insist(!show().includes('Merge traffic'),'lapped driver behind')
          Object.assign(other,saved)
        }
        driver.stability=assisted
        race.assist=seat
        race.message=msg
        Object.assign(p,copy)
        live()
      }
      live(1)
      layout(root)
      if(event){
        const keys={KeyA:4,KeyD:6,KeyQ:7,KeyE:9,KeyW:8,KeyS:5}
        const legend=root.querySelector('.pilotControls')
        const original=settings.key
        const panels=[legend.parentElement,legend,...legend.children]
        const driving=panels.map(el=>el.getBoundingClientRect())
        const controls=(arrows,pad,wheel,pairs)=>{
          settings.pilotArrows=arrows
          event.drive(race,1,false,pad,settings.key,null,wheel)
          insist(visible(legend),'missing pilot controls')
          for(const [i,el] of panels.entries()){
            const a=driving[i],b=el.getBoundingClientRect()
            insist(a.x===b.x&&a.y===b.y&&a.width===b.width&&a.height===b.height,'pilot panel moved or resized '+i)
          }
          for(const [i,row] of Array.from(legend.children).entries()){
            const label=getComputedStyle(row),pair=row.querySelector('strong')
            const text=pair.textContent,style=getComputedStyle(pair)
            const size=parseFloat(style.fontSize),stroke=parseFloat(style.webkitTextStrokeWidth)
            insist(text===pairs[i],text+' instead of '+pairs[i])
            const base=parseFloat(label.fontSize)
            if(arrows&&!pad&&!wheel&&i<2){
              insist(size>=12&&size>=1.3*base,'small pilot arrows '+text)
              insist(stroke>=.025*size,'thin pilot arrows '+text)
            }else insist(Math.abs(size-base)<.01&&stroke===0,'unexpected key style '+text)
            insist(row.offsetHeight<=parseFloat(label.lineHeight)+1&&row.scrollWidth<=row.clientWidth+1,'wrapped pilot control '+row.textContent)
          }
          layout(root)
        }
        settings.key=k=>'Numpad'+keys[k]
        const power='Numpad8 / Numpad5'
        controls(false,false,false,['Numpad4 / Numpad6','Numpad9 / Numpad7',power])
        controls(true,false,false,['← / →','↑ / ↓',power])
        controls(true,true,false,['Stick ← →','Pull / push','RT / LT'])
        controls(true,false,false,['← / →','↑ / ↓',power])
        controls(true,false,true,['Wheel','Paddles + / −','Pedals'])
        settings.key=original
        controls(true,false,false,['← / →','↑ / ↓','W / S'])
        controls(false,false,false,['A / D','E / Q','W / S'])
        live(1)
      }
      // The three road venue stills use cockpit framing. Their steering
      // wheels carry the speed so keep the overlay in cockpit mode there.
      if(session){
        // Keep all brake, damage and tyre columns legible in the smallest
        // layout as well as with the time-trial delta above them.
        const worn={...p,wear:[1,1,1,1],temps:[131,131,126,126],loads:[10000,10500,11000,11200],
          brakeTemp:[1310,1350,1100,1090],brakeFade:.25,flat:[1,0,0,0],bent:[0,1,0,0],
          pressure:26,water:[1,1,1,1],dirtyAir:1}
        tyres(worn,true,performance.now()+50,race.surface)
        insist(by('condition').innerText.split('\n').length===3,'missing damage warnings')
        layout(root)
        tyres(p,false)
        live(0)
        layout(root)
      }
    }
    window.review=()=>{
      if(trace){
        let steps=0
        while(p.s<route.merge+10&&++steps<2500)tick()
        insist(steps<2500,'failed to reach the merge')
        live()
        insist(map.nextElementSibling.textContent.includes(deep?'Deep':'Shallow'),'route lost at merge')
        insist(map.nextElementSibling.textContent.includes(p.depth.toFixed(1)),'depth lag at merge')
        insist(by('diveDelta').textContent.includes('merge'),'missing merge split')
        layout(root)
      }
      if(session){
        session.weather={phase:'Shower',trackTemp:28,forecast:'Heavy rain in 2 laps',advice:'Box for wet tyres',drsOff:true}
        p.wingDamage=.31
        p.warnings=2
        session.notify('Unsafe entry   /   Pit window closed')
        by('radio').hidden=false
        by('transcript').textContent='The rain is getting heavier. Box for wet tyres.'
        live()
        insist(!visible(by('coach'))&&visible(by('toast')),'two road priority cues')
        layout(root)
        const {x,yaw}=p
        p.warnings=1
        p.x=7.99
        p.yaw=0
        for(let i=0;i<10;i++)Test.trackLimits(session,1/120)
        Object.assign(p,{x,yaw,shiftDenied:.4})
        live()
        insist(visible(by('ruling'))&&by('ruling').textContent.includes('Track limits'),'missing reason')
        const ruling=solo?'Lap invalid':'2/3 · next +3 s'
        insist(by('decision').textContent===ruling,'wrong ruling')
        insist(visible(by('officials'))&&visible(by('toast'))&&visible(by('radio')),'concurrent notices')
        layout(root)
        session.recover()
      }else{
        race.reversed=true
        live()
        insist(root.querySelector('.raceClock small').textContent==='Race time','reverse changed record status')
        layout(root)
        race.recover()
        live()
        insist(root.querySelector('.raceClock small').textContent==='No record · Recovery','missing recovery status')
      }
      live()
      layout(root)
      match(map,p)
      const film=by('film')
      const replay={clip,paused:true,speed:.25,view:1,frame:{}}
      for(const time of [clip.end,clip.start,clip.end*.74,clip.start,clip.end]){
        const state=clip.at(time)
        if(event){
          replay.time=time
          Object.assign(replay.frame,state)
          event.showReplay(replay,false,false)
        }else{
          root.hidden=true
          film.hidden=false
          film.className='replay'
          road.replay(state)
        }
        const review=event?root:film
        const mini=review.querySelector('.raceMap canvas')
        insist(visible(mini),'missing replay map')
        insist(!visible(by('grip')),'live telemetry over replay')
        match(mini,state.cars[0])
      }
      Test.photo.open()
      insist(!Array.from(document.querySelectorAll('.raceMap canvas')).some(visible),'photo contains map')
      Test.photo.close()
      if(event){
        // Drive up to the landing cues, through magnetic capture or ramp
        // alignment, then check the very first tick of wheel contact.
        let final=false,steps=0
        while(!p.air&&++steps<3000)tick()
        while(p.air&&++steps<12000){
          if(p.gates===route.gates.length&&(!final||steps%60===0)){
            final=true
            live()
            layout(root)
            insist(visible(by('offGround')),'premature wheel contact')
          }
          tick()
        }
        insist(final&&!p.air,'approach did not finish '+id)
        live()
        layout(root)
        insist(visible(by('rubber'))&&!visible(by('offGround')),'stale landing readings')
      }
    }
    return {updates,field:race.cars.length,s:p.s,branch:p.route}
  }
}

const browser=await chromium.launch({executablePath:CHROME||'/usr/bin/chromium',args:['--no-sandbox']})
try{
  const page=await browser.newPage({viewport:{width:800,height:540}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.setContent(html)
  await page.addScriptTag({content:outputFiles[0].text})
  // Load even the faces used only by later venues. Otherwise opening a
  // single course first can measure the system fallback mid-layout.
  await page.evaluate(async()=>{
    await Promise.all([...document.fonts].map(face=>face.load()))
    await document.fonts.ready
  })
  await page.evaluate(prepare)
  for(const [i,id] of courses.entries()){
    const img=['port-azur','col-du-vent','sirocco-park','canyon','frostfjord','earthrise','borealis'][i]
    if(SHOTS){
      const data=url('media/venues/'+img+'.jpg')
      await page.evaluate(async d=>{
        const image=new Image()
        image.src='data:image/jpeg;base64,'+d
        await image.decode()
        document.getElementById('world').style.background='center / cover url('+image.src+')'
      },data)
    }
    for(const solo of [false,true]){
      const state=await page.evaluate(([id,solo])=>prepareRace(id,solo,id==='dive'&&!solo),[id,solo])
      assert.equal(state.field,solo?1:i<3?7:5)
      console.log(id,solo?'solo':'grid',state)
      for(const [width,height] of [[800,450],[800,540],[1024,768],[1280,720],[1920,1080],[2560,1440],[3440,1440]]){
        await page.setViewportSize({width,height})
        await page.evaluate(async()=>{await document.fonts.ready;check()})
        if(SHOTS&&height!==450&&(!solo||width===800)){
          await page.screenshot({path:SHOTS+'/'+id+'-'+(solo?'solo-':'')+width+'.jpg',quality:90})
        }
      }
      await page.setViewportSize({width:800,height:540})
      await page.evaluate(()=>review())
    }
  }
  assert.deepEqual(errors,[])
}finally{await browser.close()}
