// Follow each simulation's release test at every numbered boundary.
// Roads keep the positive remainder on tick 474, so 115/235/355/475.
// The gate events clamp below 1e-8, giving 0/120/240/360. Both clocks
// keep the full 120 ticks per number. Neither is advanced here.
const greenTime=.72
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
