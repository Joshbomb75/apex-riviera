// Offline Web Audio test. Set MUSIC_PCM to capture stereo 48 kHz s16le.
import {chromium} from 'playwright-core'
import {build} from 'esbuild'
import assert from 'node:assert/strict'
import {writeFile} from 'node:fs/promises'

const bundle=await build({entryPoints:['src/music.js'],write:false,bundle:true,format:'iife',globalName:'Riviera'})
const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',args:['--no-sandbox']})
try{
  const page=await browser.newPage()
  await page.addScriptTag({content:bundle.outputFiles[0].text})
  const {stats,pcm}=await page.evaluate(async record=>{
    const hz=48000,fps=12
    // Export a full 32-bar menu loop for listening. Keep CI short.
    // The flyover must end on its own.
    const sections=[['menu',record?65:5],['circuit',record?10:4],['garage',record?10:4],['intro',10],
      ['results',record?9:5],['replay',record?11:5],['disabled',2],['menu',2],['muted',2],['garage',1],['off',2]]
    const seconds=sections.reduce((n,[,s])=>n+s,0)
    const ctx=new OfflineAudioContext(2,hz*seconds,hz)
    const music=new Riviera.Music(ctx)
    let error=''
    const markers=sections.flatMap(([name,s])=>Array(s).fill(name))
    function step(t){
      const scene=markers[Math.floor(t)]
      const cue=scene==='disabled'?'replay':scene==='muted'?'menu':scene
      music.update(cue,{volume:100,music:scene==='muted'?0:100,replayMusic:scene==='replay'})
    }
    step(0)
    for(let i=1;i<seconds*fps;i++)ctx.suspend(i/fps).then(()=>{
      try{step(i/fps)}catch(e){error=e.stack}
      return ctx.resume()
    })
    const audio=await ctx.startRendering()
    if(error)throw Error(error)
    music.dispose()
    const left=audio.getChannelData(0),right=audio.getChannelData(1)
    const sums={},capture=record?new Int16Array(2*left.length):null
    for(let i=0;i<left.length;i++) {
      const l=left[i],r=right[i]
      if(record){
        capture[i*2]=Math.round(l*32767)
        capture[i*2+1]=Math.round(r*32767)
      }
      const t=Math.floor(i/hz)
      if(i%hz<hz*.45 && markers[t-1]!==markers[t]) continue
      const name=markers[t]==='intro'&&markers[t-9]==='intro'?'introEnd':markers[t]
      const sum=sums[name]??={power:0,width:0,peak:0,n:0}
      sum.power+=(l*l+r*r)/2
      sum.width+=(l-r)**2
      sum.peak=Math.max(sum.peak,Math.abs(l),Math.abs(r))
      sum.n++
    }
    const stats={}
    for(const [scene,{power,width,peak,n}] of Object.entries(sums))
      stats[scene]={rms:Math.sqrt(power/n),stereo:Math.sqrt(width/n),peak}
    const pcm=[]
    if(record) {
      const bytes=new Uint8Array(capture.buffer)
      for(let i=0;i<bytes.length;i+=24576)
        pcm.push(btoa(String.fromCharCode(...bytes.subarray(i,i+24576))))
    }
    return {stats,pcm}
  },!!process.env.MUSIC_PCM)
  console.table(stats)
  if(process.env.MUSIC_PCM)await writeFile(process.env.MUSIC_PCM,Buffer.from(pcm.join(''),'base64'))
  for(const [scene,{peak,rms,stereo}] of Object.entries(stats)){
    if(['disabled','off','muted','introEnd'].includes(scene)) assert.ok(peak<.0001,scene)
    else {
      assert.ok(peak>.12 && peak<.82 && rms>.033 && rms<.25,scene)
      assert.ok(stereo>.006,scene)
    }
  }
}finally{await browser.close()}
