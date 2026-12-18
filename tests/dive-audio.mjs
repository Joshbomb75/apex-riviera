// With PCM=/tmp/borealis.raw, save signed 16-bit stereo at 48 kHz.
import {chromium} from 'playwright-core'
import {build} from 'esbuild'
import assert from 'node:assert/strict'
import {writeFileSync} from 'node:fs'
import {DiveAudio} from '../src/dive/audio.js'

const silent=new DiveAudio()
silent.start()
silent.update(1/60,null)
silent.dispose()
assert.ok(!silent.mix)

const bundle=await build({stdin:{resolveDir:process.cwd(),contents:`
  export {length} from './src/dive/course.js'
  export {DiveAudio} from './src/dive/audio.js'
  export {FlightReplay} from './src/flight/replay.js'
  export {DiveRace} from './src/dive/race.js'`},
  write:false,bundle:true,format:'iife',globalName:'Sound'})
const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',args:['--no-sandbox']})
try{
  const page=await browser.newPage()
  await page.addScriptTag({content:bundle.outputFiles[0].text})
  const {pcm,...result}=await page.evaluate(async save=>{
    const seconds=52,hz=48000,fps=30
    const ctx=new OfflineAudioContext(2,hz*seconds,hz)
    const resume=ctx.resume.bind(ctx)
    ctx.resume=()=>{}
    window.AudioContext=function(){return ctx}
    const race=new Sound.DiveRace({solo:false}),audio=new Sound.DiveAudio()
    const phases=[],clip=window.clip=new Sound.FlightReplay()
    let error='',outside=0,peak=0
    // Observe actual Web Audio sources, including a loop created on start.
    const sources=[],bursts=[]
    const make=ctx.createBufferSource.bind(ctx)
    ctx.createBufferSource=()=>{
      const source=make()
      sources.push(source)
      return source
    }
    audio.start()
    const bubbles=audio.cabin.bubbles.source?.buffer??audio.cabin.bubbles
    const pulse=audio.pulse.bind(audio)
    audio.pulse=(buf,...args)=>{
      if(buf===bubbles){
        const [,level,pan,,duration,,,delay]=args
        bursts.push({enter:race.player.depth>1,level,pan,duration,delay})
      }
      pulse(buf,...args)
    }
    function drive(frame){
      const p=race.player
      const coast=p.air&&p.s>850&&p.s<945
      for(let i=0;i<120/fps;i++)race.tick(1/120,{throttle:coast?0:1,pitch:p.air&&p.s<665?-1:0})
      if(!race.countdown)clip.record(race)
      const muted=frame>(seconds-1)*fps
      audio.update(1/fps,race,0,muted?0:.8)
      if(p.air&&p.s>580)outside=Math.max(outside,audio.cabin.outside.gain.value)
      phases.push(muted?'muted':!p.air?(p.s>1500?'return':'approach'):
        p.depth<10?'waterline':coast?'coasting':p.thrust>.8?'jets':'trim')
    }
    drive(0)
    for(let i=1;i<seconds*fps;i++)ctx.suspend(i/fps).then(()=>{
      try{drive(i)}catch(e){error=e.stack}
      return resume()
    })
    const buffer=await ctx.startRendering()
    if(error)throw Error(error)
    const sums={},rms={}
    const left=buffer.getChannelData(0),right=buffer.getChannelData(1)
    const samples=save?new Int16Array(buffer.length*2):null
    for(let i=0;i<buffer.length;i++){
      const phase=phases[Math.floor(i*fps/hz)]
      const a=left[i],b=right[i]
      peak=Math.max(peak,Math.abs(a),Math.abs(b))
      if(phase!=='muted'||i>hz*(seconds-.25)){
        const group=sums[phase]??={n:0,power:0}
        group.n++
        group.power+=a*a+b*b
      }
      if(samples){
        samples[i*2]=Math.round(a*32767)
        samples[i*2+1]=Math.round(b*32767)
      }
    }
    for(const [k,{power,n}] of Object.entries(sums))rms[k]=Math.sqrt(power/(2*n))
    let bytes=''
    if(samples){
      const arr=new Uint8Array(samples.buffer)
      for(let i=0;i<arr.length;i+=4096)bytes+=String.fromCharCode(...arr.subarray(i,i+4096))
    }
    const loops=sources.filter(s=>s.buffer===bubbles).map(s=>s.loop)
    audio.dispose()
    return {outside,peak,rms,loops,bursts,pcm:btoa(bytes)}
  },!!process.env.PCM)
  console.log(result)
  if(process.env.PCM)writeFileSync(process.env.PCM,Buffer.from(pcm,'base64'))
  const {outside,peak,rms}=result
  assert.deepEqual(result.loops,[false,false,false],'one bow burst and two drains, no continuous loop')
  assert.deepEqual(result.bursts.map(b=>b.enter),[true,false,false])
  assert.ok(result.bursts.every(b=>b.level>0&&b.level<.65&&b.duration>0&&b.delay+b.duration<.9))
  assert.ok(result.bursts[1].pan<0&&result.bursts[2].pan>0&&result.bursts[1].delay<result.bursts[2].delay)
  assert.ok(peak>.12&&peak<.9)
  assert.ok(outside<.00001&&rms.muted<.00001)
  assert.ok(rms.approach>.02&&rms.return>.02&&rms.waterline>.01)
  assert.ok(rms.coasting>.005&&rms.coasting<rms.jets)
  // A nearby car can be a lap ahead or behind. Feed the same recorded
  // pass at all three offsets. Check the actual Web Audio gain targets.
  const passes=await page.evaluate(()=>{
    const ctx=new OfflineAudioContext(2,48000,48000)
    ctx.resume=()=>{}
    window.AudioContext=function(){return ctx}
    const audio=new Sound.DiveAudio()
    audio.start()
    const frame=window.clip.at(21),p=frame.player
    const car={...p,id:1,x:p.x+1,vx:0,vertical:0,ghost:0,finishTime:null}
    frame.cars=[p,car]
    const gain={}
    for(const key of ['passing','wake']){
      const param=audio.cabin[key].gain.gain
      const target=param.setTargetAtTime.bind(param)
      param.setTargetAtTime=(v,...rest)=>{
        gain[key]=v
        return target(v,...rest)
      }
    }
    const read=offset=>{
      car.s=p.s+offset
      audio.update(1/30,frame,0,.8,1)
      return {...gain}
    }
    const result=[8,8+Sound.length,8-Sound.length,80].map(read)
    audio.dispose()
    return result
  })
  const [same,ahead,behind,far]=passes
  assert.ok(same.passing>.1&&far.passing===0&&same.wake>far.wake)
  for(const target of [ahead,behind])for(const key of ['passing','wake'])
    assert.ok(Math.abs(target[key]-same[key])<1e-9,'lapped '+key)

  // Feed fresh interpolated frames, without a road solver. Cross both
  // slipways at 2x, seek into the channel, pause, then seek straight onto
  // the road. A discontinuous camera cut must never invent a splash.
  const replay=await page.evaluate(async()=>{
    const seconds=21,hz=24000,fps=30
    const ctx=new OfflineAudioContext(2,hz*seconds,hz)
    const resume=ctx.resume.bind(ctx)
    ctx.resume=()=>{}
    window.AudioContext=function(){return ctx}
    const audio=new Sound.DiveAudio(),crossings=[],bursts=[]
    audio.start()
    let error='',flex=0,current=0,seal=Infinity,half=0,quarter=0
    const pulse=audio.pulse.bind(audio),wash=audio.wash.bind(audio)
    audio.pulse=(buffer,...args)=>{
      if(buffer===audio.cabin.flex)flex++
      if(buffer===audio.cabin.bubbles)bursts.push(ctx.currentTime)
      pulse(buffer,...args)
    }
    audio.wash=(entering,p)=>{crossings.push(entering);wash(entering,p)}
    function sample(i){
      const t=i/fps
      const speed=t<17?2:t<18?.5:t<19?0:t<20?.25:1
      const time=t<17?4+t*2:t<18?21+(t-17)*.5:t<20?21+(t-19)*.25:4+t-20
      const frame=window.clip.at(time)
      audio.update(1/fps,frame,0,.8,speed)
      if(frame.player.current>.95)current=Math.max(current,audio.cabin.shear.gain.gain.value)
      seal=Math.min(seal,audio.cabin.seal.frequency.value)
      if(i===18*fps-1)half=audio.cabin.motor.source.playbackRate.value
      if(i===20*fps-1)quarter=audio.cabin.motor.source.playbackRate.value
    }
    sample(0)
    for(let i=1;i<seconds*fps;i++)ctx.suspend(i/fps).then(()=>{
      try{sample(i)}catch(e){error=e.stack}
      return resume()
    })
    const buffer=await ctx.startRendering()
    if(error)throw Error(error)
    const left=buffer.getChannelData(0),right=buffer.getChannelData(1)
    const rms=(a,b)=>{
      let power=0
      for(let i=a*hz;i<b*hz;i++)power+=left[i]**2+right[i]**2
      return Math.sqrt(power/(2*hz*(b-a)))
    }
    audio.dispose()
    return {crossings,bursts,flex,current,seal,half,quarter,road:rms(0,1),water:rms(5,11),
      paused:rms(18.5,19),slow:rms(19,20),return:rms(20,21)}
  })
  console.log({replay})
  assert.deepEqual(replay.crossings,[true,false])
  assert.equal(replay.bursts.length,3)
  assert.ok(replay.bursts.every(t=>t<17),'no bubbles on a replay cut or resume')
  assert.ok(replay.flex>=3&&replay.flex<=6&&replay.current>.1&&replay.seal<320)
  assert.ok(replay.road>.01&&replay.water>.01&&replay.slow>.01&&replay.return>.01)
  assert.ok(replay.half>1.8*replay.quarter&&replay.quarter>.1)
  assert.ok(replay.paused<.00001)
}finally{await browser.close()}
