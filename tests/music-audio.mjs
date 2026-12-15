// Offline Web Audio test. MUSIC_PCM optionally captures the test sequence
// in stereo 48 kHz s16le. For full songs use scripts/export-music.mjs.
import {songLength,songNames} from '../src/songs.js'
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
  // Exercise real handoffs at all four tempos. Start near each written
  // ending rather than waiting through a second full soundtrack render.
  for(const [index,title] of songNames.entries()){
    const sample=await page.evaluate(async ({index,length})=>{
      const hz=32000
      const ctx=new OfflineAudioContext(2,7*hz,hz)
      const music=new Riviera.Music(ctx)
      music.resumeSong=index
      music.resumeTime=length-3
      const names=[],stamps=[]
      const step=t=>{
        const song=t>=4.2?1:0
        const scene=t<5?'menu':t<5.6?'garage':t<6.5?'menu':'off'
        music.update(scene,{song,volume:100,music:100})
        names.push(music.currentName)
        stamps.push(music.resumeTime)
      }
      step(0)
      let error
      for(let i=1;i<70;i++)ctx.suspend(i/10).then(()=>{
        try{step(i/10)}catch(e){error=e.stack}
        return ctx.resume()
      })
      const buffer=await ctx.startRendering()
      music.dispose()
      if(error)throw Error(error)
      const left=buffer.getChannelData(0)
      const peak=(a,b)=>left.subarray(a*hz,b*hz).reduce((p,n)=>Math.max(p,Math.abs(n)),0)
      return {names,stamps,ending:peak(1,2.8),opening:peak(3.04,3.65),muted:peak(6.9,7)}
    },{index,length:songLength(index)})
    assert.equal(sample.names[28],title)
    assert.equal(sample.names[31],songNames[(index+1)%songNames.length])
    assert.equal(sample.names[44],songNames[0])
    assert.equal(sample.names[52],'')
    assert.equal(sample.names[58],songNames[0])
    assert.ok(sample.stamps[58]>.6 && sample.stamps[58]<.9)
    assert.ok(sample.ending>.06 && sample.opening>.06 && sample.muted<.00001)
    console.log(title,'resolved into',sample.names[31])
  }
}finally{await browser.close()}
