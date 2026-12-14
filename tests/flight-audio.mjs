// Render both wing latches, the airborne cabin and return to tyre contact.
// Use a controlled timeline, including a muted tail, with no audio hardware.
import {chromium} from 'playwright-core'
import {build} from 'esbuild'
import assert from 'node:assert/strict'

const bundle=await build({stdin:{resolveDir:process.cwd(),contents:`
  export {FlightAudio} from './src/flight/audio.js'
  export {CanyonRace} from './src/flight/race.js'`},
  write:false,bundle:true,format:'iife',globalName:'Canyon'})
const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',args:['--no-sandbox']})
try{
  const page=await browser.newPage()
  await page.addScriptTag({content:bundle.outputFiles[0].text})
  const {ground,peak,rms}=await page.evaluate(async()=>{
    const seconds=32,hz=48000,fps=30
    const ctx=new OfflineAudioContext(2,hz*seconds,hz)
    const resume=ctx.resume.bind(ctx)
    ctx.resume=()=>{}
    window.AudioContext=function(){return ctx}
    const race=new Canyon.CanyonRace(),audio=new Canyon.FlightAudio()
    const phases=[]
    let error='',ground=0,peak=0
    audio.start()
    function drive(frame){
      for(let i=0;i<120/fps;i++)race.tick(1/120,{throttle:1})
      const p=race.player
      const muted=frame>(seconds-1)*fps
      audio.update(1/fps,race,0,muted?0:.8)
      if(p.air&&p.s>560)ground=Math.max(ground,audio.ground.gain.value)
      phases.push(muted?'muted':p.air?'flight':p.deploy>0?'deploy':p.gates?'landing':'grid')
    }
    drive(0)
    for(let i=1;i<seconds*fps;i++)ctx.suspend(i/fps).then(()=>{
      try{drive(i)}catch(e){error=e.stack}
      return resume()
    })
    const buffer=await ctx.startRendering()
    if(error)throw Error(error)
    const sums={},rms={}
    for(let channel=0;channel<2;channel++){
      const samples=buffer.getChannelData(channel)
      for(let i=0;i<samples.length;i++){
        const phase=phases[Math.floor(i*fps/hz)]
        const value=samples[i]
        peak=Math.max(peak,Math.abs(value))
        if(phase==='muted'&&i<hz*(seconds-.25))continue
        const group=sums[phase]??={n:0,power:0}
        group.n++
        group.power+=value*value
      }
    }
    for(const [k,{power,n}] of Object.entries(sums))rms[k]=Math.sqrt(power/n)
    audio.dispose()
    return {ground,peak,rms}
  })
  console.log({ground,peak,rms})
  assert.ok(peak>.12&&peak<.9)
  assert.ok(ground<.00001&&rms.muted<.00001)
  assert.ok(rms.flight>.02&&rms.deploy>.02&&rms.grid>.01&&rms.landing>.01)
}finally{await browser.close()}
