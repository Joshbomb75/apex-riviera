// Render the same fixed-step clips used by the special-event replay UI.
// This exercises the real Web Audio signal path without speakers or a GPU.
import {chromium} from 'playwright-core'
import {build} from 'esbuild'
import assert from 'node:assert/strict'

const bundle=await build({stdin:{resolveDir:process.cwd(),contents:`
  export {FlightReplay} from './src/flight/replay.js'
  export {FlightAudio} from './src/flight/audio.js'
  export {OrbitAudio} from './src/orbit/audio.js'
  export {CanyonRace} from './src/flight/race.js'
  export {OrbitRace} from './src/orbit/race.js'`},
  write:false,bundle:true,format:'iife',globalName:'Reel'})
const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',args:['--no-sandbox']})
try{
  const page=await browser.newPage()
  await page.addScriptTag({content:bundle.outputFiles[0].text})
  for(const course of ['canyon','fjord','orbit']){
    const result=await page.evaluate(async course=>{
      const orbit=course==='orbit'
      const race=orbit?new Reel.OrbitRace():new Reel.CanyonRace({course,wet:true})
      const audio=orbit?new Reel.OrbitAudio():new Reel.FlightAudio()
      const clip=new Reel.FlightReplay(),frame={}
      let latch=0,gate=0,contact=0
      // Allow for the countdown, the longer orbit and two seconds on deck.
      const limit=120*(orbit?70:45)
      for(let i=0;i<limit;i++){
        race.tick(1/120,{throttle:1})
        clip.record(race)
        const p=race.player
        if(!latch&&p.deploy>=(orbit?.66:.785))latch=race.time
        if(!gate&&p.gates)gate=race.time
        if(!contact&&p.gates&&!p.air)contact=race.time
        if(contact&&race.time>contact+2)break
      }
      if(!latch||!gate||!contact||race.time<=contact+2||race.player.resets)
        throw Error(course+' replay did not reach an uninterrupted landing and rollout')
      const rates=[.25,.5,1,2],hz=48000,fps=30
      // One second per shot. Abrupt forward and backward seeks must not
      // trigger lock, touchdown, or gate events across the cut.
      const shots=rates.map(rate=>({time:1,rate,name:'engine'+rate}))
      shots.push({time:latch-.24,rate:.5,name:'deploy'},
        {time:gate-.41,rate:1,name:'flight'},
        {time:gate+.19,rate:0,name:'paused'},
        {time:contact-.64,rate:2,name:'contact'},
        {time:latch-.5,rate:1,name:'seek'},
        {time:gate-.44,rate:.5,name:'muted'})
      const ctx=new OfflineAudioContext(2,hz*shots.length,hz)
      const resume=ctx.resume.bind(ctx)
      ctx.resume=()=>{}
      window.AudioContext=function(){return ctx}
      audio.start()
      let error='',falseHits=0,locks=0,cues=0,motion=0,cut=false,traffic=0,pan=0
      const pitch=[],rpm=[],relative=[]
      for(const [owner,method] of [[audio.mix,'latch'],[audio,orbit?'cue':'tone'],[audio.mix,'knock']]){
        const original=owner[method].bind(owner)
        owner[method]=(...args)=>{
          if(cut)falseHits++
          if(method==='latch')locks++
          if(owner===audio)cues++
          return original(...args)
        }
      }
      function play(i){
        const j=Math.floor(i/fps),k=i%fps
        const {time,rate,name}=shots[j]
        cut=!k
        if(!rate){audio.mute();return}
        if(cut&&name==='seek')audio.mute()
        Object.assign(frame,clip.at(time+k*rate/fps))
        for(const car of frame.cars)Object.freeze(car)
        audio.update(1/fps,frame,j%4,name==='muted'?0:.8,rate)
        if(name==='deploy')motion=Math.max(motion,orbit?audio.travel:Math.abs(audio.motion))
        if(j<4&&k===fps-1){
          pitch.push(audio.mix.power.source.playbackRate.value)
          rpm.push(frame.player.rpm)
          const rival=orbit?audio.mix.traffic.get(1):audio.rivals[0]
          relative.push(rival.voice.source.playbackRate.value)
          traffic=Math.max(traffic,rival.voice.gain.gain.value)
          pan=Math.max(pan,Math.abs(rival.pan.pan.value))
        }
      }
      play(0)
      for(let i=1;i<shots.length*fps;i++)ctx.suspend(i/fps).then(()=>{
        try{play(i)}catch(e){error=e.stack}
        return resume()
      })
      const output=await ctx.startRendering()
      if(error)throw Error(error)
      const rms={}
      for(const [i,shot] of shots.entries()){
        let sum=0
        for(const ch of [0,1]){
          const samples=output.getChannelData(ch)
          for(let j=i*hz+hz/2;j<(i+1)*hz;j++)sum+=samples[j]**2
        }
        rms[shot.name]=Math.sqrt(sum/hz)
      }
      audio.dispose()
      return {rms,falseHits,locks,cues,pitch,rpm,relative,motion,traffic,pan}
    },course)
    console.log(course,result)
    assert.equal(result.falseHits,0)
    assert.ok(result.locks>=2&&result.cues>=2&&result.motion>.15)
    assert.ok(result.traffic>.001&&result.pan>.01)
    for(const [i,rate] of [.25,.5,1,2].entries()){
      const expected=Math.max(.24,result.rpm[i])*rate*15000/9000
      assert.ok(Math.abs(result.pitch[i]-expected)<expected*.18)
      assert.ok(result.relative[i]>0&&Number.isFinite(result.relative[i]))
    }
    assert.ok(result.relative[3]>3*result.relative[0])
    for(const [shot,level] of Object.entries(result.rms))
      assert.ok(['paused','muted'].includes(shot)?level<.00001:level>.001&&level<.8,shot)
  }
}finally{await browser.close()}
