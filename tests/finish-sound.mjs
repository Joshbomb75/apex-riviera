// Exercise the real finish, results buttons and replay controls in Chromium.
// Replace the GPU renderer only. Run the early laps on the physics clock
// and bring up the audio clock for the last 175 metres through Race again.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {build} from 'esbuild'
import {chromium} from 'playwright-core'

const source=readFileSync('src/main.js','utf8').replace("import {createGraphics} from './graphics.js';",`
  import {createTrack} from './track.js'
  function createGraphics(el,settings){
    const track=createTrack(null,settings.venue)
    track.setLights=()=>{}
    return {renderer:{domElement:el},track,updateSettings(){},dispose(){},draw(){}}
  }
`)+`
  function steering(){
    const p=session.player
    const error=p.x+.3*p.speed*p.heading
    const bend=g.track.curvature(p.s+.22*p.speed)
    return Math.abs(error)>3.5?-Math.sign(error):Math.abs(bend)>.004?Math.sign(bend):0
  }
  window.fixture={
    run(){
      start(false,true)
      const input={assist:true,abs:true,tc:true,digital:true,throttle:1,brake:0,steer:0}
      for(let i=0;i<260/step;i++){
        if(!(i%30))input.steer=steering()
        session.tick(input,{beep(){}})
        if(session.race.time>0)recording.record(session.race)
        if(session.player.s>session.finish-175)return
      }
      throw Error('Could not reach the final straight')
    },
    steering,
    throttleHeld:()=>keys.has('KeyW'),
    scene(){return mode==='film'?(film.paused?'paused':film.kind):mode==='finish'?'standings':mode},
    status(){return {laps:session.laps.length,time:session.finishTime,speed:session.player.speed}}
  }
`
const bundle=await build({stdin:{contents:source,resolveDir:process.cwd()+'/src'},bundle:true,write:false})
const html=readFileSync('src/index.html','utf8').replace(/<meta http-equiv=.*?>/,'')
  .replace('<!--bundle-->',()=>'<script>'+bundle.outputFiles[0].text+'</script>')

function init(settings){
  localStorage.setItem('riviera-08',JSON.stringify({settings}))
  let now=1000,id=0
  const queue=new Map()
  performance.now=()=>now
  window.requestAnimationFrame=fn=>{queue.set(++id,fn);return id}
  window.cancelAnimationFrame=key=>queue.delete(key)
  window.frame=ms=>{
    now+=ms
    const pending=Array.from(queue.values())
    queue.clear()
    for(const fn of pending)fn(now)
  }
}

async function render({skip,films}){
  const hz=32000,fps=40,seconds=!films?11:skip?17:21
  const ctx=new OfflineAudioContext(4,hz*seconds,hz)
  const merger=ctx.createChannelMerger(4)
  merger.connect(ctx.destination)
  // Map the two live Web Audio contexts to separate stereo pairs on the
  // same clock. Suspending this clock between frames is invisible to the game.
  window.AudioContext=function(options){
    const stem=options?.latencyHint==='interactive'?0:2
    const dest=ctx.createGain(),splitter=ctx.createChannelSplitter(2)
    dest.channelCount=2
    dest.channelCountMode='explicit'
    dest.connect(splitter)
    for(let j=0;j<2;j++)splitter.connect(merger,j,stem+j)
    return new Proxy(ctx,{get(target,k){
      if(k==='destination')return dest
      if(k==='resume'||k==='close')return async()=>{}
      if(k==='state')return 'running'
      const value=target[k]
      return typeof value==='function'?value.bind(target):value
    }})
  }
  const events=[]
  const key=(code,down)=>dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',{code,bubbles:true}))
  const tap=code=>{key(code,true);key(code,false)}
  const click=name=>{
    const btn=Array.from(document.querySelectorAll('#choices button')).find(b=>b.textContent.startsWith(name))
    if(!btn||document.getElementById('panel').hidden)throw Error('Missing '+name)
    btn.click()
  }
  let error,steer=0,played=false,paused=false
  function step(i){
    if(error)return
    const t=i/fps,state=fixture.scene(),age=t-(events.at(-1)?.t||0)
    if(state==='drive'&&!events[1]&&i%(fps/4)===0){
      if(steer)key(steer>0?'KeyD':'KeyA',false)
      steer=fixture.steering()
      if(steer)key(steer>0?'KeyD':'KeyA',true)
    }
    if(state==='finish'&&skip&&age>=.8)tap('Enter')
    if(state==='standings'&&age>=1.1){
      if(films&&!played){click('Instant replay');played=true}
      else {
        click('Race again')
        // The previous lap's held key must not launch a new race.
        if(fixture.throttleHeld())throw Error('Throttle carried over from the previous race')
        key('KeyW',false)
        key('KeyW',true)
      }
    }
    if(state==='replay'&&!paused&&age>=2.2){tap('Space');paused=true}
    else if(state==='paused'&&age>=.7)tap('Space')
    else if(state==='replay'&&paused&&age>=1.1)tap('Escape')
    frame(1000/fps)
    const name=fixture.scene()
    if(name!==events.at(-1)?.name)events.push({name,t,...fixture.status()})
  }
  frame(0)
  fixture.run()
  key('KeyW',true)
  step(0)
  for(let i=1;i<seconds*fps;i++)ctx.suspend(i/fps).then(()=>{
    try{step(i)}catch(e){error=e.stack}
    return ctx.resume()
  })
  const audio=await ctx.startRendering()
  if(error)throw Error(error)
  for(const [i,event] of events.entries()){
    const end=events[i+1]?.t||seconds
    // Give the existing short fades 200 ms, then measure each channel.
    const peak=channel=>audio.getChannelData(channel)
      .subarray(Math.round((event.t+.2)*hz),Math.round((end-.025)*hz))
      .reduce((p,v)=>Math.max(p,Math.abs(v)),0)
    event.engine=Math.max(peak(0),peak(1))
    event.music=Math.max(peak(2),peak(3))
    event.duration=end-event.t
  }
  return {events,after:fixture.status()}
}

const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',args:['--no-sandbox']})
try{
  for(const [films,skip,replayMusic] of [[true,false,false],[true,true,true],[false,false,false]]){
    const page=await browser.newPage(),errors=[]
    page.on('pageerror',err=>errors.push(err.message))
    await page.addInitScript(init,{films,replayMusic,wet:!films})
    await page.route('**/*',r=>r.fulfill({body:html,contentType:'text/html'}))
    await page.goto('http://localhost/finish')
    await page.evaluate(()=>document.fonts.ready)
    const {events,after}=await page.evaluate(render,{films,skip})
    await page.close()
    assert.deepEqual(errors,[])
    assert.deepEqual(events.map(e=>e.name),['drive',...(films?['finish','standings','replay','paused','replay']:[]),'standings','drive'])
    assert.ok(events[1].time>100&&events[1].laps===3)
    if(films)assert.ok(skip?events[1].duration<1:events[1].duration>5)
    assert.ok(after.laps===0&&after.time===null&&after.speed>2)
    for(const e of events){
      const audible=e.name==='drive'||e.name==='replay'
      const music=replayMusic&&e.name==='replay'
      assert.ok(audible?e.engine>.01:e.engine<.0001,e.name+' engine peak '+e.engine)
      assert.ok(music?e.music>.01:e.music<.0001,e.name+' music peak '+e.music)
    }
    console.log('Finish audio passed',{films,skip,replayMusic})
  }
}finally{await browser.close()}
