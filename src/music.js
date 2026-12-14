import {barSeconds, cueBars, score} from './score.js'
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
  constructor(scene,ctx,palette,now,level) {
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
    this.synth=palette.cue(highpass)
    this.level=level
    this.gain.gain.setTargetAtTime(level,now,scene==='intro'||scene==='results' ? .025 : .08)
    this.start=now+.032
    this.queue=[]
    this.bar=-1
    this.next=0
  }
  fill(now,level) {
    if(level!==this.level) {
      this.level=level
      this.gain.gain.setTargetAtTime(level,now,.044)
    }
    // Skip expired notes following a long load or a paused tab.
    const bar=Math.floor((now-this.start)/barSeconds)
    if(bar>this.bar) { this.bar=bar-1; this.next=this.queue.length }
    const until=now+.42
    while(true) {
      if(this.next===this.queue.length) {
        if(this.start+(this.bar+1)*barSeconds>until) return
        if(this.scene==='intro' && this.bar>=cueBars.intro-1) return
        this.queue=score(this.scene,++this.bar)
        this.next=0
      }
      const note=this.queue[this.next], at=this.start+this.bar*barSeconds+note.at
      if(at>until) return
      if(at>=now-.028) this.synth.play(note,Math.max(now,at))
      this.next++
    }
  }
  fade(now,quick) {
    const length=quick ? .17 : .42
    this.gain.gain.setTargetAtTime(0,now,length/7)
    this.gain.gain.setValueAtTime(0,now+length)
    this.synth.stop(now+length)
    this.end=now+length
  }
  dispose() { this.gain.disconnect() }
}

export class Music {
  constructor(ctx=null) {
    this.ctx=ctx
    this.ownsContext=!ctx
    this.fading=[]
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
  silence(quick=true) {
    if(!this.current) return
    this.current.fade(this.ctx.currentTime,quick)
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
    if(this.current?.scene!==scene) {
      this.silence(false)
      this.current=new Cue(scene,this.ctx,this.palette,this.ctx.currentTime,level)
    }
    this.current.fill(this.ctx.currentTime,level)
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
