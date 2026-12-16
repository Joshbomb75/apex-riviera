// OfflineAudioContext tests measure the samples. Only a live context can
// prove the engine, event and optional replay music clocks actually stop.
import assert from 'node:assert/strict'
import {build} from 'esbuild'
import {chromium} from 'playwright-core'

const bundle=await build({stdin:{resolveDir:process.cwd(),contents:`
  export {RaceAudio} from './src/audio.js'
  export {Music} from './src/music.js'
  export {FlightAudio} from './src/flight/audio.js'
  export {CanyonRace} from './src/flight/race.js'
  export {OrbitAudio} from './src/orbit/audio.js'
  export {OrbitRace} from './src/orbit/race.js'
  export {DiveAudio} from './src/dive/audio.js'
  export {DiveRace} from './src/dive/race.js'`},
  write:false,bundle:true,format:'iife',globalName:'Game'})
const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',
  args:['--no-sandbox','--autoplay-policy=no-user-gesture-required']})
try{
  const page=await browser.newPage(),errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.addScriptTag({content:bundle.outputFiles[0].text})
  const states=await page.evaluate(async()=>{
    const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms))
    const wait=async(ctx,state)=>{
      const until=performance.now()+5000
      while(ctx.state!==state){
        if(performance.now()>until)throw Error('Expected '+state+', found '+ctx.state)
        await delay(20)
      }
    }
    const road=new Game.RaceAudio(),music=new Game.Music()
    const settings={volume:70,music:60,replayMusic:true}
    road.start()
    const engine=road.ctx
    await wait(engine,'running')
    road.fadeFinish()
    await wait(engine,'suspended')
    const events=[]
    for(const [Sound,Race] of [[Game.FlightAudio,Game.CanyonRace],[Game.OrbitAudio,Game.OrbitRace],[Game.DiveAudio,Game.DiveRace]]){
      const audio=new Sound(),race=new Race()
      const tick=()=>{
        race.tick(1/120,{throttle:1})
        audio.update(1/120,race)
      }
      audio.start()
      const ctx=audio.mix.ctx
      tick()
      await wait(ctx,'running')
      events.push(engine.state)
      audio.mute()
      await wait(ctx,'suspended')
      audio.start()
      tick()
      await wait(ctx,'running')
      audio.dispose()
      await wait(ctx,'closed')
    }
    const playing=async()=>{
      music.update('replay',settings)
      await wait(music.ctx,'running')
      music.update('replay',settings)
      if(!music.current)throw Error('Missing replay cue')
    }
    road.setVolume(.7)
    await wait(engine,'running')
    await playing()
    const score=music.ctx
    music.update('off',settings)
    road.setVolume(0)
    await Promise.all([wait(engine,'suspended'),wait(score,'suspended')])
    const stopped=[engine.currentTime,score.currentTime]
    dispatchEvent(new KeyboardEvent('keydown',{code:'ArrowDown'}))
    await delay(100)
    const clocksStopped=engine.currentTime===stopped[0]&&score.currentTime===stopped[1]
    road.start()
    road.setVolume(.7)
    await wait(engine,'running')
    await playing()
    const reused=engine===road.ctx&&score===music.ctx
    road.dispose()
    music.dispose()
    await Promise.all([wait(engine,'closed'),wait(score,'closed')])
    return {events,clocksStopped,reused}
  })
  assert.deepEqual(states,{events:Array(3).fill('suspended'),clocksStopped:true,reused:true})
  assert.deepEqual(errors,[])
  console.log('Road, flight, orbit, dive and replay audio stopped while idle, resumed and closed.')
}finally{await browser.close()}
