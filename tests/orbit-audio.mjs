// Real Web Audio render of the assisted run, with no sound device required.
// PCM=/tmp/earth.raw writes stereo signed 16-bit samples at 48 kHz.
import {chromium} from 'playwright-core'
import {build} from 'esbuild'
import assert from 'node:assert/strict'
import {writeFileSync} from 'node:fs'
import {OrbitAudio} from '../src/orbit/audio.js'

const silent=new OrbitAudio()
silent.start()
silent.update(1/60,null)
silent.dispose()
assert.ok(!silent.mix)

const bundle=await build({stdin:{resolveDir:process.cwd(),contents:`
  export {OrbitAudio} from './src/orbit/audio.js'
  export {OrbitRace} from './src/orbit/race.js'`},
  write:false,bundle:true,format:'iife',globalName:'Earthrise'})
const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',args:['--no-sandbox']})
try{
  const page=await browser.newPage()
  await page.addScriptTag({content:bundle.outputFiles[0].text})
  const {pcm,...result}=await page.evaluate(async save=>{
    // Include the countdown, Arc touchdown at 63 s, deck and final mute.
    const seconds=70,hz=48000,fps=30
    const ctx=new OfflineAudioContext(2,hz*seconds,hz)
    const resume=ctx.resume.bind(ctx)
    ctx.resume=()=>{}
    window.AudioContext=function(){return ctx}
    const race=new Earthrise.OrbitRace(),audio=new Earthrise.OrbitAudio()
    const phases=[]
    let error='',outside=0,peak=0
    audio.start()
    function drive(frame){
      for(let i=0;i<120/fps;i++)race.tick(1/120,{throttle:1})
      const p=race.player
      const muted=frame>(seconds-1)*fps
      audio.update(1/fps,race,0,muted?0:.8)
      if(p.air&&p.s>560)outside=Math.max(outside,audio.cabin.outside.gain.value)
      phases.push(muted?'muted':!p.air?(p.gates?'deck':'grid'):
        p.capture?'capture':p.thrust>.6?'burn':p.reverse>.3?'retro':
        Math.abs(p.jetX)>.4?'trim':'coast')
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
    audio.dispose()
    return {outside,peak,rms,pcm:btoa(bytes)}
  },!!process.env.PCM)
  console.log(result)
  if(process.env.PCM)writeFileSync(process.env.PCM,Buffer.from(pcm,'base64'))
  const {outside,peak,rms}=result
  assert.ok(peak>.12&&peak<.9)
  assert.ok(outside<.00001&&rms.muted<.00001)
  assert.ok(rms.grid>.02&&rms.deck>.02&&rms.capture>.01)
  assert.ok(rms.coast>.002&&rms.coast<rms.trim&&rms.coast<rms.burn&&rms.coast<rms.retro)
}finally{await browser.close()}
