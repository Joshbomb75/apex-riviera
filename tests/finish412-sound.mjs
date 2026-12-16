// Full race and UI, including the real Web Audio graphs. Only replace the
// renderer, frame clock and audio destination. Use AUDIO_DIR to keep stereo
// float PCM of each mix and the exact cue times for offline comparisons.
import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {chromium} from 'playwright-core'
import {hudGame} from './hud-browser.mjs'

const out=process.env.AUDIO_DIR
const html=await hudGame(`
window.approach=()=>{
  const road=!flight.active,r=road?session:flight.race
  if(road){
    const pilot=new Benchmark(),tick=r.tick.bind(r)
    r.tick=(_,audio)=>tick(pilot.control(r),audio)
  }
  // The offline clock is stopped on the fast-forwarded laps. Keep them
  // muted so old gear changes cannot all play on the first recorded frame.
  const line=road?r.finish:r.road.track.length*r.totalLaps
  for(let i=0;i<3200&&line-r.player.s>175;i++)window.advance(.125)
  if(line-r.player.s>175)throw Error('Unable to reach final straight')
  settings.volume=100
  if(road)audio.setVolume(1)
  return {line,position:r.position,lap:r.lap,cars:(r.race??r).cars.length}
}
window.phase=()=>{
  if(mode==='film')return film.paused?'paused':film.kind
  if(mode==='skyReplay')return flight.replayRunning?'replay':'paused'
  if(mode==='skyResults'||mode==='finish')return 'results'
  return mode==='drive'||mode==='sky'?'drive':mode
}
window.snapshot=()=>{
  const race=flight.active?flight.race:session
  return {speed:race.player.speed,time:race.finishTime,lap:race.lap,countdown:race.countdown,
    position:race.position,stance:film?.plan?.chase||null,active:mode}
}
`)

function install({films,replayMusic,wet,course}){
  localStorage.setItem('riviera-08',JSON.stringify({settings:{
    volume:0,music:100,radio:true,wet,films,replayMusic,hud:course!=='dive'
  }}))
  const id=course==='dive'?'borealis-19':'flight-11'
  localStorage.setItem('riviera-'+id,JSON.stringify({config:{course,wet,hasField:true}}))
  const rate=48000
  const ctx=window.audioClock=new OfflineAudioContext(4,rate*19,rate)
  const bus=ctx.createChannelMerger(4)
  bus.connect(ctx.destination)
  window.AudioContext=function(options){
    const offset=options?.latencyHint==='interactive'?0:2
    const dest=ctx.createGain(),split=ctx.createChannelSplitter(2)
    dest.channelCount=2
    dest.channelCountMode='explicit'
    dest.connect(split)
    for(let side=0;side<2;side++)split.connect(bus,side,offset+side)
    return new Proxy(ctx,{get(target,key){
      if(key==='destination')return dest
      if(key==='state')return 'running'
      if(key==='close'||key==='resume')return async()=>{}
      const member=target[key]
      return typeof member==='function'?member.bind(target):member
    }})
  }
}

async function record({skip,hz,keep}){
  const key=(type,code)=>dispatchEvent(new KeyboardEvent(type,{code,bubbles:true}))
  const tap=code=>{key('keydown',code);key('keyup',code)}
  const click=name=>{
    const b=[...document.querySelectorAll('#choices button')].find(b=>b.textContent.startsWith(name))
    if(!b||document.getElementById('panel').hidden)throw Error('Missing '+name+' at '+phase())
    b.click()
  }
  if(phase()==='intro')tap('Enter')
  key('keydown','KeyW')
  const start=approach()
  const ctx=window.audioClock,rate=ctx.sampleRate
  let error,paused=false,replayed=false,maxSkew=0
  const events=[]
  function frame(t){
    const now=ctx.currentTime,prev=events.at(-1),age=t-(prev?.t||0)
    maxSkew=Math.max(maxSkew,Math.abs(now-t))
    if(prev?.phase==='finish'&&skip&&age>=.5)tap('Space')
    if(prev?.phase==='results'&&age>=.72){
      if(!replayed){
        click(start.lap===3?'Instant replay':'Watch replay')
        replayed=true
      }else{
        click('Race again')
        key('keyup','KeyW');key('keydown','KeyW')
      }
    }
    if(prev?.phase==='replay'&&age>=1.2){
      tap(paused?'Escape':'Space')
      paused=true
    }else if(prev?.phase==='paused'&&age>=.55)tap('Space')
    advance(1/hz)
    const name=phase()
    if(name!==prev?.phase)events.push({phase:name,t,now,...snapshot()})
  }
  frame(0)
  for(let i=1;i<19*hz;i++)ctx.suspend(i/hz).then(()=>{
    if(!error)try{frame(i/hz)}catch(e){error=e.stack}
    return ctx.resume()
  })
  const audio=await ctx.startRendering()
  if(error)throw Error(error)
  const channels=Array.from({length:4},(_,i)=>audio.getChannelData(i))
  function levels(from,to){
    let engine=0,music=0,maxStep=0,side=0,sum=0
    for(let i=Math.round(from*rate);i<Math.round(to*rate);i++){
      for(let s=0;s<2;s++){
        const a=channels[s][i],b=channels[s+2][i]
        engine=Math.max(engine,Math.abs(a));music=Math.max(music,Math.abs(b))
        sum+=a*a+b*b
        if(i)maxStep=Math.max(maxStep,Math.abs(a-channels[s][i-1]))
      }
      side=Math.max(side,Math.abs(channels[0][i]-channels[1][i]))
    }
    return {engine,music,side,maxStep,rms:Math.sqrt(sum/(2*rate*(to-from)))}
  }
  for(const [i,e] of events.entries()){
    e.length=(events[i+1]?.now??19)-e.now
    e.levels=levels(e.now+.2,e.now+e.length-.02)
  }
  const flag=events[1].now
  const decay=[[-.6,-.01],[-.002,.002],[0,.02],[.02,.05],[.05,.1],[.1,.2]].map(([a,b])=>levels(flag+a,flag+b))
  if(keep){
    window.pcm=()=>{
      const mix=new Float32Array(audio.length*2)
      for(let i=0;i<audio.length;i++)for(let s=0;s<2;s++)mix[i*2+s]=channels[s][i]+channels[s+2][i]
      const bytes=new Uint8Array(mix.buffer)
      let binary=''
      for(let i=0;i<bytes.length;i+=32768)binary+=String.fromCharCode(...bytes.subarray(i,i+32768))
      return btoa(binary)
    }
  }
  const grid=events.at(-1).now
  return {start,events,maxSkew,decay,end:snapshot(),rate,
    idle:levels(grid+.3,grid+.8),launched:levels(18.4,19)}
}
const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',args:['--no-sandbox']})
try{
  for(const [course,name,hz,wet,films,skip,replayMusic] of [
    ['canyon','Canyon Flight',30,false,true,false,false],
    ['fjord','Frostfjord',60,true,true,false,true],
    ['orbit','Earthrise',30,false,true,true,true],
    ['dive','Borealis Sound',60,true,false,false,false],
    ['azur','Port Azur',60,false,true,false,true],
    ['summit','Col du Vent',30,true,false,false,true],
    ['dune','Sirocco Park',60,false,true,true,false]
  ]){
    const config={course,name,hz,wet,films,skip,replayMusic}
    const page=await browser.newPage({offline:true,viewport:{width:800,height:540}})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.addInitScript(install,config)
    await page.route('http://localhost/flag',r=>r.fulfill({contentType:'text/html',body:html}))
    await page.goto('http://localhost/flag')
    await page.waitForFunction(()=>window.currentMode?.()==='home')
    for(const label of ['Race',name,'Start Grand Prix'])await page.evaluate(label=>{
      const b=[...document.querySelectorAll('#choices button')].find(b=>b.textContent.startsWith(label))
      if(!b)throw Error('Missing '+label)
      b.click()
    },label)
    await page.waitForFunction(()=>['drive','intro'].includes(window.phase()))
    assert.equal(await page.evaluate(()=>phase()),films?'intro':'drive')
    const result=await page.evaluate(record,{skip,hz,keep:!!out})
    if(out){
      mkdirSync(out,{recursive:true})
      writeFileSync(join(out,course+'.json'),JSON.stringify({config,...result},null,2))
      writeFileSync(join(out,course+'.f32le'),Buffer.from(await page.evaluate(()=>window.pcm()),'base64'))
    }
    await page.close()
    const {events,decay,end}=result
    assert.deepEqual(errors,[])
    assert.deepEqual(events.map(e=>e.phase),['drive',...(films?['finish']:[]),'results','replay','paused','replay','results','drive'])
    assert.ok(result.maxSkew<.003)
    assert.ok(events[1].time>30)
    if(films)assert.ok(Math.abs(events[1].length-(skip?.5:5.4))<.04)
    assert.ok(decay[0].engine>.03&&decay[0].side>.001)
    assert.ok(decay[1].maxStep<Math.max(.16,decay[0].maxStep*1.3))
    assert.ok(decay[4].rms<.01&&decay[5].rms<.001)
    for(const {phase,levels} of events){
      const race=phase==='drive'||phase==='replay'
      const tune=replayMusic&&phase==='replay'
      assert.ok(race?levels.engine>.01:levels.engine<.0001,course+' '+phase+' engine '+levels.engine)
      assert.ok(tune?levels.music>.01:levels.music<.0001,course+' '+phase+' music '+levels.music)
    }
    assert.ok(end.time===null&&end.lap===1&&end.countdown<=0&&end.speed>4)
    assert.ok(result.idle.rms>.005&&result.launched.rms>.01)
    console.log(course,hz+' Hz',films?skip?'skip':'full':'films off','Replay music',replayMusic,'flag',events[1].time)
  }
}finally{await browser.close()}
