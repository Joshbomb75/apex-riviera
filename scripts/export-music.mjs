// CHROME=/usr/bin/chromium node scripts/export-music.mjs dist/soundtrack
// Optionally append one or more track numbers (1 to 10). No sound card,
// external samples or ffmpeg required. Writes stereo 24-bit 48 kHz PCM WAV.
import {chromium} from 'playwright-core'
import {build} from 'esbuild'
import {mkdir} from 'node:fs/promises'
import {resolve} from 'node:path'
import assert from 'node:assert/strict'
import {songs} from '../src/songs.js'

const [, ,outDir='dist/soundtrack',...args]=process.argv
const tracks=args.length?args.map(n=>Number(n)-1):songs.map((_,i)=>i)
assert.ok(tracks.every(index=>songs[index]),'Specify track numbers 1 to '+songs.length)
await mkdir(outDir,{recursive:true})
const {outputFiles}=await build({entryPoints:['src/music.js'],write:false,bundle:true,format:'iife',globalName:'Album'})
const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',args:['--no-sandbox']})
try{
  for(const index of tracks){
    const page=await browser.newPage({acceptDownloads:true})
    await page.addScriptTag({content:outputFiles[0].text})
    const name=String(index+1).padStart(2,'0')+'-'+songs[index].name.replaceAll(' ','-')+'.wav'
    const path=resolve(outDir,name)
    console.log('Rendering '+name)
    const [stats,download]=await Promise.all([
      page.evaluate(async ({index,name})=>{
        const audio=await Album.renderSong(index)
        const hz=audio.sampleRate
        const left=audio.getChannelData(0),right=audio.getChannelData(1)
        const size=audio.length*6
        const bytes=new Uint8Array(44+size)
        const view=new DataView(bytes.buffer)
        const tag=(at,text)=>bytes.set(new TextEncoder().encode(text),at)
        const word=(at,n)=>view.setUint16(at,n,true)
        const dword=(at,n)=>view.setUint32(at,n,true)
        tag(0,'RIFF');dword(4,size+36);tag(8,'WAVEfmt ');dword(16,16)
        word(20,1);word(22,2);dword(24,hz);dword(28,hz*6)
        word(32,6);word(34,24);tag(36,'data');dword(40,size)
        let offset=44,peak=0,power=0,tail=0,lastChord=0
        function write(value,i){
          if(!Number.isFinite(value))throw Error('Non-finite sample at frame '+i)
          peak=Math.max(Math.abs(value),peak)
          power+=value*value
          if(i>=audio.length-hz*.1) tail=Math.max(tail,Math.abs(value))
          if(i>=audio.length-hz*4 && i<audio.length-hz*2)lastChord=Math.max(lastChord,Math.abs(value))
          const sample=Math.round(value*8388607)
          bytes[offset++]=sample
          bytes[offset++]=sample>>8
          bytes[offset++]=sample>>16
        }
        for(let i=0;i<audio.length;i++){
          write(left[i],i)
          write(right[i],i)
        }
        const a=document.createElement('a')
        a.download=name
        a.href=URL.createObjectURL(new Blob([bytes],{type:'audio/wav'}))
        a.click()
        return {seconds:audio.duration,peak,rms:Math.sqrt(power/(audio.length*2)),lastChord,tail}
      },{index,name}),
      page.waitForEvent('download',{timeout:300000})
    ])
    console.log(stats)
    assert.ok(stats.rms>.06 && stats.rms<.25 && stats.peak<.9)
    assert.ok(stats.lastChord>.12 && stats.tail<.0001,'Song should resolve to silence')
    await download.saveAs(path)
    await page.close()
  }
}finally{await browser.close()}
