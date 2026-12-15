import {barSeconds, cueBars, score, hasFanfare} from './score.js'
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

// A switch contact and two short, damped housing resonances. Cache one
// 38 ms strike so moving through a long list always has the same weight.
function switchSound(ctx) {
  const hz=48000
  const buffer=ctx.createBuffer(1,Math.round(.038*hz),hz)
  const samples=buffer.getChannelData(0)
  let seed=126, noise=0
  for(let i=0;i<samples.length;i++){
    const t=i/hz, phase=2*Math.PI*t
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    noise+=.45*(seed/2147483648-1-noise)
    const contact=(.12*noise+.069*Math.sin(phase*2780))*Math.exp(-t/.002)
    const body=.093*Math.sin(phase*860)*Math.exp(-t/.0046)+.045*Math.sin(phase*364)*Math.exp(-t/.0052)
    const edge=Math.min(1,t/.00038,(samples.length-1-i)/(.002*hz))
    samples[i]=(contact+body)*edge
  }
  return buffer
}

class Cue {
  constructor(scene,ctx,palette,now,level,songIndex=null,start=now+.032,course=null) {
    this.course=course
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
        this.queue=this.songIndex===null?score(this.scene,this.bar,this.course):songBar(this.songIndex,this.bar)
        this.next=0
      }
      const note=this.queue[this.next], at=this.start+this.bar*this.seconds+note.at
      if(at>until) return
      if(at>=now-.028) this.synth.play(note,Math.max(now,at))
      else if(resuming && at+note.duration>now+.2 && ['bow','pad','sub','reese','flute','stack','prism','coast'].includes(note.voice)){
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

// 4.2 stored the first eight titles as 1–8 and reserved 9 and 10 for
// Shuffle and Favourites. Append new selections after those two IDs.
// Favourite bits and album numbers continue to follow the track index.
const all=songs.map((_,i)=>i)
export const shuffle=9, favourites=10
export const trackChoices=all.map(i=>i<8?i+1:i+3)
const opener=8 // Coastal Run starts the playlist. Original album order wraps after track 10.

export class RunningOrder {
  constructor(random=Math.random){
    this.random=random
    this.mode=0
    this.mask=0
    this.list=all
  }
  deal(previous){
    const bag=all.slice()
    for(let j=bag.length-1;j>0;j--){
      const i=Math.floor(this.random()*(j+1))
      const temp=bag[i]
      bag[i]=bag[j]
      bag[j]=temp
    }
    if(bag[0]===previous){
      const i=1+Math.floor(this.random()*(bag.length-1))
      bag[0]=bag[i]
      bag[i]=previous
    }
    this.list=bag
  }
  select(song,mask,playing){
    const repeat=trackChoices.indexOf(song)
    const mode=repeat>=0||song===shuffle||song===favourites?song:0
    mask=mode===favourites&&Number.isInteger(mask)&&mask>0&&mask<(1<<all.length)?mask:0
    if(this.mode===mode&&this.mask===mask)return null
    this.mode=mode
    this.mask=mask
    this.previousList=this.nextList=null
    if(mode===shuffle)this.deal(playing)
    else if(mode===favourites){
      this.list=mask?all.filter(i=>mask&(1<<i)):all
      // Starring the current track should never cut the phrase short.
      if(this.list.includes(playing))return null
    }else this.list=repeat>=0?[repeat]:all
    return mode===0?opener:this.list[0]
  }
  move(playing,direction=1){
    const i=this.list.indexOf(playing), n=this.list.length
    if(i<0)return this.list[0]
    // Keep one previous set so Previous and Next can cross a shuffle
    // boundary without silently picking a different song in either direction.
    if(this.mode===shuffle&&i===n-1&&direction>0){
      this.previousList=this.list
      if(this.nextList)this.list=this.nextList
      else this.deal(playing)
      this.nextList=null
    }else if(this.mode===shuffle&&i===0&&direction<0&&this.previousList){
      this.nextList=this.list
      this.list=this.previousList
      this.previousList=null
    }
    return this.list[(i+(direction<0?-1:1)+n)%n]
  }
}

export class Music {
  constructor(ctx=null) {
    this.ctx=ctx
    this.ownsContext=!ctx
    this.fading=[]
    this.order=new RunningOrder()
    this.resumeSong=opener
    this.resumeTime=0
    this.away=false
    this.unlock=()=>{
      if(this.ownsContext && this.ctx?.state==='suspended') this.ctx.resume().catch(()=>{})
    }
    this.blur=()=>{ this.away=true; this.silence(); this.muteTicks() }
    this.focus=()=>{ this.away=false; this.unlock() }
    this.visibility=()=>{ if(document.hidden){ this.silence(); this.muteTicks() } }
    if(this.ownsContext) {
      for(const name of ['pointerdown','keydown']) globalThis.window?.addEventListener(name,this.unlock,true)
      globalThis.window?.addEventListener('blur',this.blur)
      globalThis.window?.addEventListener('focus',this.focus)
      globalThis.document?.addEventListener('visibilitychange',this.visibility)
    }
  }
  context() {
    if(!this.ctx) {
      try {
        this.ctx=new AudioContext()
        this.unlock()
      } catch {
        this.failed=true
        return
      }
    }
    // Never queue old highlights for the next gesture that unlocks audio.
    if(this.ownsContext && this.ctx.state!=='running')return
    return this.ctx
  }
  selectionTick(settings) {
    const level=percent(settings.volume??70)
    if(!level||this.failed||this.away||globalThis.document?.hidden)return
    const ctx=this.context()
    if(!ctx)return
    if(!this.tickBuffer){
      this.tickBuffer=switchSound(ctx)
      this.tickGain=ctx.createGain()
      this.tickGain.connect(ctx.destination)
    }
    this.tickGain.gain.value=level
    const hit=ctx.createBufferSource()
    hit.buffer=this.tickBuffer
    hit.connect(this.tickGain)
    hit.start()
  }
  muteTicks(){
    if(this.tickGain?.gain.value)this.tickGain.gain.value=0
  }
  get activeCue(){
    if(this.current?.scene!=='menu')return null
    const now=this.ctx.currentTime
    const prior=this.fading.find(cue=>cue.scene==='menu' && cue.finish===this.current.start && cue.finish>now)
    return prior??this.current
  }
  get track(){ return this.activeCue?.songIndex??this.resumeSong }
  get currentName(){ return this.activeCue?songs[this.track].name:'' }
  get duration(){ return this.activeCue?songLength(this.track):0 }
  get elapsed(){
    const cue=this.activeCue
    return cue?Math.max(0,Math.min(this.ctx.currentTime-cue.start,songLength(cue.songIndex))):0
  }
  skip(direction=1){
    if(trackChoices.includes(this.order.mode))return false
    const playing=this.track, scheduled=this.current?.songIndex
    // During a prepared 420 ms handoff the visible title is still the old
    // song. Pressing Next should hear the queued track without skipping it.
    const queued=scheduled!=null&&scheduled!==playing
    // Previous must first undo a shuffle wrap prepared ahead of the beat.
    if(queued&&direction<0&&this.order.mode===shuffle)this.order.move(scheduled,-1)
    const next=queued&&direction>0?scheduled:this.order.move(playing,direction)
    if(this.current?.scene==='menu')this.silence(false)
    this.resumeSong=next
    this.resumeTime=0
    return true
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
  update(scene,settings,course=settings.venue) {
    if(this.failed) return
    if(settings.volume===0)this.muteTicks()
    const level=cueVolume(scene,settings)
    if(this.fading.length) {
      for(let i=this.fading.length-1;i>=0;i--) {
        if(this.fading[i].end<=this.ctx.currentTime) this.fading.splice(i,1)[0].dispose()
      }
    }
    // Update the player while muted, before creating an AudioContext. A
    // selection made at zero volume should be the one heard on unmute.
    const playing=scene==='menu'?this.activeCue:null
    const first=scene==='menu'?this.order.select(settings.song,settings.favourites,playing?.songIndex??this.resumeSong):null
    if(first!==null){
      this.silence(false)
      this.resumeSong=first
      this.resumeTime=0
    }else if(playing&&playing!==this.current&&this.order.mode===favourites){
      // A favourite can change during the 420 ms handoff. Keep the audible
      // ending and replace only the queued downbeat if the order changed.
      const next=this.order.move(playing.songIndex)
      if(next!==this.current.songIndex){
        const now=this.ctx.currentTime
        this.current.synth.stop(now)
        this.current.dispose()
        this.current=new Cue(scene,this.ctx,this.palette,now,level,next,playing.finish)
      }
    }
    if(!level || this.away || globalThis.document?.hidden) return this.silence()
    if(!this.context())return
    if(!this.palette) this.palette=new Instruments(this.ctx)
    const now=this.ctx.currentTime
    if((scene!=='intro'&&scene!=='circuit')||!hasFanfare(course))course=null
    const venueChange=scene===this.current?.scene&&course!==this.current.course
    if(this.current?.scene!==scene || venueChange) {
      this.silence(venueChange)
      if(scene==='menu') {
        this.current=new Cue(scene,this.ctx,this.palette,now,level,this.resumeSong,now+.032-this.resumeTime)
      }else this.current=new Cue(scene,this.ctx,this.palette,now,level,null,now+.032,course)
    }
    this.current.fill(now,level)
    if(scene==='menu'&&now+.42>=this.current.finish){
      const prior=this.current
      const index=this.order.move(prior.songIndex)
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
    this.tickGain?.disconnect()
    this.tickGain=this.tickBuffer=null
    for(const cue of this.fading) cue.dispose()
    this.fading=[]
    if(this.ownsContext && this.ctx && this.ctx.state!=='closed') this.ctx.close().catch(()=>{})
    this.ctx=this.palette=null
    this.failed=true
  }
}
