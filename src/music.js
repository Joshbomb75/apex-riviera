import {barSeconds, cueBars, score} from './score.js'
import {songs, songBar, songLength} from './songs.js'
export {songNames} from './songs.js'
import {Instruments} from './instruments.js'

// Use the audio clock for notes. Graphics frames only replenish a short
// queue. Replay can run at any speed without pitching or stretching the music.
const levels={menu:1, circuit:1, garage:.97, results:.94, intro:.76, replay:.53}
const percent=x=>Number.isFinite(x)?Math.max(0,Math.min(1,x/100)):0
export function cueVolume(scene,settings) {
  if(!Object.hasOwn(levels,scene) || (scene==='replay'&&!settings.replayMusic)) return 0
  return levels[scene]*percent(settings.volume??70)*percent(settings.music??60)
}

class Cue {
  constructor(scene,ctx,palette,now,level,songIndex=null,start=now+.032) {
    this.scene=scene
    this.gain=ctx.createGain()
    this.gain.gain.value=0
    const highpass=ctx.createBiquadFilter()
    highpass.type='highpass'
    highpass.frequency.value=28
    highpass.Q.value=.72
    const soft=ctx.createWaveShaper()
    soft.curve=Float32Array.from({length:2049},(_,i)=>.85*Math.tanh(1.26*(i/1024-1)))
    highpass.connect(soft).connect(this.gain).connect(ctx.destination)
    this.songIndex=songIndex
    const song=songs[songIndex]
    this.trim=song?.trim??1
    this.seconds=song?240/song.bpm:barSeconds
    this.bars=song?.bars??(scene==='intro'?cueBars.intro:Infinity)
    this.synth=palette.cue(highpass,song?.bpm)
    this.level=level
    this.gain.gain.setTargetAtTime(level*this.trim,now,scene==='intro'||scene==='results' ? .025 : .08)
    this.start=start
    this.finish=start+this.bars*this.seconds
    this.queue=[]
    this.bar=-1
    this.next=0
  }
  fill(now,level,until=now+.42) {
    if(level!==this.level) {
      this.level=level
      this.gain.gain.setTargetAtTime(level*this.trim,now,.044)
    }
    // Skip expired notes following a long load or a paused tab.
    const resuming=this.bar===-1&&this.start<now
    const bar=Math.floor((now-this.start)/this.seconds)
    if(bar>this.bar) { this.bar=bar-1; this.next=this.queue.length }
    while(true) {
      if(this.next===this.queue.length) {
        if(this.bar+1>=this.bars || this.start+(this.bar+1)*this.seconds>until) return
        this.bar++
        this.queue=this.songIndex===null?score(this.scene,this.bar):songBar(this.songIndex,this.bar)
        this.next=0
      }
      const note=this.queue[this.next], at=this.start+this.bar*this.seconds+note.at
      if(at>until) return
      if(at>=now-.028) this.synth.play(note,Math.max(now,at))
      else if(resuming && at+note.duration>now+.2 && ['bow','pad','sub','reese'].includes(note.voice)){
        // Returning from another menu halfway through a sustained chord
        // should restore its harmony without retriggering the old drums.
        this.synth.play({...note,duration:at+note.duration-now},now)
      }
      this.next++
    }
  }
  fade(now,quick) {
    const length=quick ? .17 : .42
    this.gain.gain.cancelScheduledValues(now)
    this.gain.gain.setTargetAtTime(0,now,length/7)
    this.gain.gain.setValueAtTime(0,now+length)
    this.synth.stop(now+length)
    this.end=now+length
  }
  dispose() { this.gain.disconnect() }
}

// Render the actual performance with the same instrument graph as the game.
// Chunk scheduling keeps the hundreds of bars out of the Web Audio graph
// until needed, even on the export path. Allow the final room tail to decay.
export async function renderSong(index,hz=48000) {
  const length=songLength(index)
  const ctx=new OfflineAudioContext(2,Math.ceil((length+2.15)*hz),hz)
  const cue=new Cue('menu',ctx,new Instruments(ctx),0,1,index)
  let error
  const schedule=()=>cue.fill(ctx.currentTime,1,ctx.currentTime+6.5)
  schedule()
  for(let t=6;t<length;t+=6)ctx.suspend(t).then(()=>{
    try { schedule() } catch(e) { error=e }
    return ctx.resume()
  })
  const buffer=await ctx.startRendering()
  cue.dispose()
  if(error)throw error
  return buffer
}

export class Music {
  constructor(ctx=null) {
    this.ctx=ctx
    this.ownsContext=!ctx
    this.fading=[]
    this.selection=0
    this.resumeSong=0
    this.resumeTime=0
    this.away=false
    this.unlock=()=>{
      if(this.ownsContext && this.ctx?.state==='suspended') this.ctx.resume().catch(()=>{})
    }
    this.blur=()=>{ this.away=true; this.silence() }
    this.focus=()=>{ this.away=false; this.unlock() }
    this.visibility=()=>{ if(document.hidden) this.silence() }
    if(this.ownsContext) {
      for(const name of ['pointerdown','keydown']) globalThis.window?.addEventListener(name,this.unlock,true)
      globalThis.window?.addEventListener('blur',this.blur)
      globalThis.window?.addEventListener('focus',this.focus)
      globalThis.document?.addEventListener('visibilitychange',this.visibility)
    }
  }
  get currentName() {
    if(this.current?.scene!=='menu')return ''
    const now=this.ctx.currentTime
    const prior=this.fading.find(cue=>cue.scene==='menu' && cue.finish===this.current.start && cue.finish>now)
    return songs[(prior??this.current).songIndex].name
  }
  silence(quick=true) {
    if(!this.current) return
    const now=this.ctx.currentTime
    if(this.current.scene==='menu') {
      this.resumeSong=this.current.songIndex
      this.resumeTime=Math.max(0,now-this.current.start)
    }
    // If the tab goes away just as one song hands over to another, also
    // release the scheduled overlap, even if its natural tail hasn't begun.
    for(const cue of this.fading)if(cue.end>now+.42)cue.fade(now,quick)
    this.current.fade(now,quick)
    this.fading.push(this.current)
    this.current=null
  }
  update(scene,settings) {
    if(this.failed) return
    const level=cueVolume(scene,settings)
    if(this.fading.length) {
      for(let i=this.fading.length-1;i>=0;i--) {
        if(this.fading[i].end<=this.ctx.currentTime) this.fading.splice(i,1)[0].dispose()
      }
    }
    if(!level || this.away || globalThis.document?.hidden) return this.silence()
    if(!this.ctx) {
      try {
        this.ctx=new AudioContext()
        this.unlock()
      } catch {
        this.failed=true
        return
      }
    }
    if(this.ownsContext && this.ctx.state!=='running') return
    if(!this.palette) this.palette=new Instruments(this.ctx)
    const now=this.ctx.currentTime
    const choice=Number.isInteger(settings.song)&&settings.song>=1&&settings.song<=songs.length?settings.song:0
    if(this.current?.scene!==scene || (scene==='menu' && choice!==this.selection)) {
      this.silence(false)
      if(scene==='menu') {
        if(choice!==this.selection){
          this.selection=choice
          this.resumeSong=Math.max(0,choice-1)
          this.resumeTime=0
        }
        this.current=new Cue(scene,this.ctx,this.palette,now,level,this.resumeSong,now+.032-this.resumeTime)
      }else this.current=new Cue(scene,this.ctx,this.palette,now,level)
    }
    this.current.fill(now,level)
    if(scene==='menu'&&now+.42>=this.current.finish){
      const prior=this.current
      const index=choice?choice-1:(prior.songIndex+1)%songs.length
      const start=Math.max(now,prior.finish)
      // Prepare the next downbeat before the frame that contains it. Leave
      // the previous chord and its dotted echoes ringing across that beat.
      prior.fade(start+1,false)
      this.fading.push(prior)
      this.current=new Cue(scene,this.ctx,this.palette,now,level,index,start)
      this.current.fill(now,level)
    }
  }
  dispose() {
    if(this.ownsContext) {
      for(const name of ['pointerdown','keydown']) globalThis.window?.removeEventListener(name,this.unlock,true)
      globalThis.window?.removeEventListener('blur',this.blur)
      globalThis.window?.removeEventListener('focus',this.focus)
      globalThis.document?.removeEventListener('visibilitychange',this.visibility)
    }
    this.silence()
    for(const cue of this.fading) cue.dispose()
    this.fading=[]
    if(this.ownsContext && this.ctx && this.ctx.state!=='closed') this.ctx.close().catch(()=>{})
    this.ctx=this.palette=null
    this.failed=true
  }
}
