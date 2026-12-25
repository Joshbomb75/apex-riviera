// Follow each simulation's release test at every numbered boundary.
// Roads keep the positive remainder on tick 474, so 115/235/355/475.
// The gate events clamp below 1e-8, giving 0/120/240/360. Both clocks
// keep the full 120 ticks per number. Neither is advanced here.
const greenTime=.72
// Unlike a moving car the staged grid can safely tick through a slow
// render. Count real elapsed time here instead of losing everything over
// the driving frame cap. After a longer stall stop at the next light, so
// no cue is skipped and no backlog can launch a car past GO.
export function gridDelta(clock,elapsed,capped,acc,step){
  if(!(clock.countdown>0)||elapsed<=capped)return capped
  const second=Math.round(1/step)
  const ticks=Math.round(clock.countdown/step)+Number(!!clock.race)
  const remaining=((ticks-1)%second+1)*step-acc
  // Keep ordinary slow-frame overshoot on the next numbered light so a
  // variable frame rate cannot accumulate drift. Retire a long freeze at
  // the boundary, and never allow more than a driving frame after green.
  const carry=ticks<=second?capped:.3
  return elapsed>remaining+carry?remaining+1e-9:elapsed
}

export function gridSignal(clock){
  if(clock.countdown<=0)return (clock.race??clock).time<greenTime?'GO':''
  const left=clock.countdown-(clock.race?0:1e-8)
  return left>3?'SET':String(Math.max(1,Math.ceil(left)))
}

// A muted frame still consumes its beat. Remember the last beat per event
// across pauses, including the handoff frame with no simulation time elapsed.
const played=new WeakMap()
export function gridTone(sound,race,volume){
  if(!race||race.replay||race.paused||race.time>=greenTime)return
  const beat=gridSignal(race)
  const previous=played.get(race)
  if(beat===previous||(!previous&&beat==='GO'))return
  played.set(race,beat)
  if(volume>0&&beat!=='SET'){
    if(sound.mix.volume!==volume)sound.mix.setVolume(volume)
    sound.muted=false
    sound.mix.beep(beat==='GO')
  }
}

// Grid signals remain visible with H off. All five lamps change on the
// same attribute as the numeral, without a colour transition or animation.
export function showSignals(beat,pad,key,wheel){
  const panel=document.getElementById('signals')
  if(!beat){
    if(!panel.hidden)panel.hidden=true
    return
  }
  if(panel.dataset.beat!==beat){
    panel.dataset.beat=beat
    document.getElementById('count').textContent=beat
  }
  const hint=document.getElementById('hint')
  const action=wheel?'throttle':pad?'RT':key('KeyW')
  const text='Hold '+action+(beat==='GO'?'':' to launch')
  if(hint.textContent!==text)hint.textContent=text
  if(panel.hidden)panel.hidden=false
}
