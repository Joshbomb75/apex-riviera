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
  export {DiveAudio} from './src/dive/audio.js'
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
    const phases=[]
    let error='',outside=0,peak=0
    audio.start()
    function drive(frame){
      const p=race.player
      const coast=p.air&&p.s>850&&p.s<945
      for(let i=0;i<120/fps;i++)race.tick(1/120,{throttle:coast?0:1,pitch:p.air&&p.s<665?-1:0})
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
    audio.dispose()
    return {outside,peak,rms,pcm:btoa(bytes)}
  },!!process.env.PCM)
  console.log(result)
  if(process.env.PCM)writeFileSync(process.env.PCM,Buffer.from(pcm,'base64'))
  const {outside,peak,rms}=result
  assert.ok(peak>.12&&peak<.9)
  assert.ok(outside<.00001&&rms.muted<.00001)
  assert.ok(rms.approach>.02&&rms.return>.02&&rms.waterline>.01)
  assert.ok(rms.coasting>.005&&rms.coasting<rms.jets)
}finally{await browser.close()}
