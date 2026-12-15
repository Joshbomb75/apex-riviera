// "Night Ferry" — original score for Riviera. All six arrangements share a
// 120 bpm clock, a common set of open voicings and a four-note pickup.
export const barSeconds = 2
export const cueBars = {menu:32, circuit:16, garage:16, intro:4, results:16, replay:24}

// MIDI bass note, then four voices. Keep the third out of the sub octave.
const F = [30,54,57,61,68]  // F#m(add9)
const D = [38,50,57,61,64]  // Dmaj9
const A = [33,52,57,59,61]  // A(add9)
const E = [40,52,56,59,64]
const B = [35,54,57,62,66]  // Bm7
const C = [37,52,56,59,64]  // C#m7
const G = [32,52,56,59,66]  // E/G#
const V = [37,49,56,59,65]  // C#7
const H = [37,52,57,59,64]  // A/C#
const S = [40,52,57,59,66]  // E9sus
const chords = {
  menu:    [F,D,A,E,F,D,B,S, F,D,A,G,F,D,B,V,
            D,D,A,A,B,H,S,E, F,D,H,E,F,D,B,V],
  circuit: [D,A,F,S,D,H,B,S, D,A,G,F,B,C,D,E],
  garage:  [F,F,C,C,D,D,B,C, F,F,C,C,D,H,B,V],
  intro:   [D,S,V,F],
  results: [A,E,F,D,A,E,D,S, A,G,F,E,D,H,B,E],
  replay:  [B,D,A,E,B,D,F,C, F,D,H,E,F,D,B,S, D,F,A,C,B,H,D,E]
}

// Each group is one bar. Notes are [sixteenth, pitch, duration, accent].
// Leave room for the echo to answer the lead between phrases.
const hook = [
  [[0,73,4],[6,69,1.5,.7],[8,68,1.5,.65],[10,66,5]],
  [[2,64,2],[5,66,2,.8],[8,69,6]],
  [[0,76,5],[6,73,1.5,.85],[9,71,4],[14,69,1.5,.65]],
  [[0,68,7],[10,66,2,.7],[13,68,1.5,.75]],
  [[0,73,5],[6,76,1.5,.75],[9,78,6]],
  [[0,76,3],[4,73,4],[10,69,4,.8]],
  [[0,71,6],[7,69,1.5,.85],[10,66,4]],
  [[0,68,6],[9,68,1.5,.65],[12,71,2.5,.82]]
]
const podium = [
  [[0,69,3],[4,73,2.5],[7,76,8]],
  [[2,71,2],[5,68,2.5],[8,71,6]],
  [[0,73,5],[6,76,2],[10,78,5]],
  [[0,76,8],[11,73,3,.8]],
  [[0,81,6],[6,80,2,.7],[9,76,6]],
  [[0,71,3],[4,73,2],[7,76,4],[12,71,3,.85]],
  [[0,69,8],[9,66,4,.75]],
  [[0,71,6],[8,68,6,.85]]
]
const crossing = [
  [[0,66,6],[10,61,3,.64]], [[4,64,6]],
  [[0,73,4],[7,69,5,.72]], [[5,68,8]],
  [[0,66,4],[8,71,4,.8]], [[2,69,6],[10,64,4,.7]],
  [[0,61,6],[12,64,3,.6]], [[0,68,7]]
]

// Four bars at 120 BPM. The first three travel with the flyover, the
// fourth lands at 6 s. A held final chord leaves the last second clear for
// the grid. In the browser the same finale overlaps the first menu bar.
const scenes={
  azur:   ['pan',   [D,S,V,F], [[69,73,76],[71,69,68],[68,71,77],78], [0,3,6,10,13]],
  summit: ['stack', [B,D,V,F], [[59,66,71],[62,69,66],[61,65,68],66], [0,6,8,14]],
  dune:   ['fret',  [F,D,V,F], [[66,69,73],[69,66,62],[65,68,71],73], [0,3,7,10,14]],
  canyon: ['brass', [A,B,S,E], [[64,69,73],[66,71,74],[69,71,76],80], [0,4,6,12]],
  fjord:  ['bell',  [D,F,B,D], [[74,81,78],[78,76,73],[71,74,78],81], [0,4,7,11,14]],
  orbit:  ['flute', [A,H,D,A], [[64,69,71],[73,71,76],[78,76,73],81], [0,8,12]],
  dive:   ['felt',  [B,F,D,B], [[59,62,66],[61,64,69],[62,66,69],71], [0,5,10,13]]
}
export const hasFanfare=id=>Object.hasOwn(scenes,id)
function fanfare(id,index,add,chordAt,drums,swell){
  const [voice,changes,line,steps]=scenes[id]
  const [root,...notes]=changes[index]
  if(index===3){
    drums('kick',[0],.96)
    drums('crash',[0],.68,-.33)
    chordAt(id==='fjord'||id==='orbit'?'keys':'brass',0,3,.94)
    add('sub',0,root,4,.92)
    add(voice,0,line[3],4,1.05)
    return
  }
  const soft=id==='fjord'||id==='orbit'||id==='dive'
  const beat=id==='summit'||id==='canyon'
  chordAt(soft?'bow':'pad',0,15,.87)
  add('sub',0,root,14,.88)
  if(beat)chordAt('brass',6,3,.47)
  const figure=line[index]
  steps.forEach((t,i)=>{
    const accent=i===0||i===2
    const key=figure[[0,1,2,1,0][i]]
    add(voice,t,key,Math.min((steps[i+1]??16)-t-.1,5.8),accent?1.09:.81,i%2?-.17:.15)
  })
  // Pickups grow from three notes into running sixteenths before the hit.
  const pickup=[[3,9,14],[2,5,8,11,14],[0,2,4,6,8,10,12,13,14,15]][index]
  pickup.forEach((t,i)=>add(id==='orbit'?'bell':'pluck',t,
    notes[[0,2,1,3][i%4]]+12,1.85,soft ? .54 : .67,i%2?-.48:.41))
  drums(soft?'rim':'tom',index===2?[0,6,10,12,14,15]:[0,6,12],soft ? .58 : .85)
  if(beat)drums('kick',index===0?[0,8]:[0,4,8,12],.73)
  if(id==='azur'||id==='dune')drums('conga',[3.1,9.1,11.1,14],.59,.4)
  if(index===2)swell(soft ? .73 : 1.09)
}

// Construct at most one bar at a time, independent of the display rate.
// Drum pitches are MIDI notes too, so a fill can play a tuned sample down.
export function score(scene, index, course) {
  const out = []
  if (!Object.hasOwn(chords,scene)) return out
  const local=hasFanfare(course)
  if(scene==='circuit' && local){
    if(index<cueBars.intro)return score('intro',index,course)
    index-=cueBars.intro
  }
  const bar = index % cueBars[scene]
  if (scene === 'intro' && index >= cueBars.intro) return out
  const phrase = bar % 8, fourth = bar % 4
  const chord = local&&scene==='intro'?scenes[course][1][bar]:chords[scene][bar]
  const [root] = chord
  const add = (voice,step,key,length,level=1,pan=0) => {
    out.push({voice, at:step*barSeconds/16, key, duration:length*barSeconds/16, level, pan})
  }
  const drums = (voice,steps,level=1,pan=0) => {
    for(const step of steps) add(voice,step,60,1,level,pan)
  }
  const tune = (voice,notes,level=1,transpose=0) => {
    for(const [step,key,length,accent=1] of notes)
      add(voice,step,key+transpose,length,accent*level)
  }
  const chordAt = (voice,step,length,level,transpose=0) => {
    for (let i=1;i<=4;i++) add(voice,step+.026*(i-1),chord[i]+transpose,length,
      level*[0,1,.88,.92,.72][i],[0,-.45,.38,-.28,.53][i])
  }
  const arp = (steps,order,level) => {
    steps.forEach((s,i)=>{
      const voice = order[i%order.length]
      add('pluck',s,chord[voice%4+1]+12*Math.floor(voice/4),2.25,
        level*[1,.67,.85,.71][i%4],i%2===0?-.32:.32)
    })
  }
  const bass = (steps,level=1) => {
    for(const [s,length,octave=0] of steps) add('bass',s,root+octave*12,length,level*(octave ? .66 : 1))
  }
  const swell = (level=1) => add('sweep',0,60,16,level)
  const chime = level => drums('crash',[0],level)
  const snap = (steps,level) => {
    drums('snare',steps,level)
    drums('clap',steps.map(t=>t+.086),level*.76,.18)
  }
  const hats = level => {
    drums('hat',[2,6,10,14],level,-.36)
    drums('tick',[3.1,7.1,11.1,15.1],level*.52,.43)
    if (fourth%2) drums('tick',[5.1,12,13.1],level*.31,.43)
  }

  if(scene==='intro' && local){
    fanfare(course,bar,add,chordAt,drums,swell)
  } else if (scene==='intro') {
    // Three bars for the flyover, impact at 6.0 s as the camera settles.
    if (bar<3) {
      chordAt('pad',0,15,.87)
      add('sub',0,root,14,.85)
      drums('tom',[[0,6],[0,6,12],[0,4,8,11,13,14,15]][bar],.84)
      arp(bar===0?[0,6,12]:bar===1?[0,3,6,9,12,14]:[0,2,4,6,8,10,12,13,14,15],
        [1,2,3,4,5,6,7,6],.77)
      if(bar===2) swell(1.2)
    } else {
      drums('kick',[0])
      chime(.85)
      chordAt('brass',0,3,1)
      add('sub',0,root,3,.98)
    }
  } else if (scene==='circuit') {
    // Sparse syncopated piano over the unbroken pad.
    chordAt('pad',0,15.9,.89)
    add('sub',0,root,13,.64)
    tune('keys',crossing[phrase],1.22)
    arp([2,5,8,14],bar<8?[1,2,4,3]:[3,1,2,6],.45)
    if(bar>=4){
      drums('kick',[0,10],.53)
      drums('rim',[8],.58)
      drums('tick',[2,6,10,14],.71,.38)
    }
    if(!phrase) chime(.34)
    if(phrase===7) swell(.52)
  } else if (scene==='garage') {
    // The ratchet runs in threes against the half-time backbeat.
    chordAt('keys',0,7,.54)
    if(fourth!==3) chordAt('keys',10,4,.41)
    bass([[0,3.3],[4,1.2,1],[6,4.5],[12,1.4],[15,.6,1]],.81)
    drums('kick',[0,6,11],.79)
    drums('rim',[8],1.25)
    drums('clap',[8.09],.57)
    drums('tick',[0,3.12,6,9.12,12,15.12],.9,-.48)
    drums('metal',fourth===3?[2,5,10,13,14.5]:[2,5,10],.68,.49)
    if(bar>=8) arp([1,3.1,4,7.1,9,13.1],[2,3,1,2,5,4],.61)
    if(fourth===3) drums('tom',[12,15],.51)
  } else if (scene==='results') {
    chordAt('pad',0,15,.78)
    chordAt('brass',0,5,.65)
    if(fourth===0 || fourth===2) chordAt('brass',7,3.5,.51)
    tune('lead',podium[phrase],.95)
    bass([[0,5.5],[6,1.3,1],[8,3],[11,2.3],[14,1.5,1]])
    drums('kick',[0,4,8,12])
    hats(.92)
    snap([4,12],.95)
    if(!fourth) chime(.7)
    if(fourth===3) drums('tom',[10,13,14.5],.71)
    if(phrase===7) swell(.57)
  } else if (scene==='replay') {
    chordAt('pad',0,15,.8)
    add('sub',0,root,15,.57)
    const build=bar>=8 && bar<16
    if(build) tune('keys',hook[phrase],.86,-12)
    arp([0,3,6,8,11,14],[1,2,5,4,3,5],.85)
    drums('kick',build?[0,4,8,12]:[0,6,12],.88)
    drums('snare',[8],.65)
    drums('tom',fourth===3?[6,10,13,15]:[6],.57)
    if(bar>=4 && bar<20) hats(.66)
    if(!phrase) chime(.42)
    if(phrase===7) swell(.67)
  } else {
    // Eight bars of pickup, statement, an open bridge and a final return.
    const bridge=bar>=16 && bar<24
    const full=bar>=8 && !bridge
    chordAt('pad',0,15.5,.82)
    if(bridge){
      chordAt('keys',0,10,.65)
      add('sub',0,root,14,.72)
      tune('keys',crossing[phrase],1.1)
      if(phrase>=4) {
        drums('kick',[0,6,10],.84)
        arp([0,3,6,9,12,14],[1,2,3,5,6,4],.73)
      }
      if(phrase===7) drums('snare',[4,8,10,12,13,14,15],.58)
    } else {
      drums('kick',phrase===7?[0,4,8]:[0,4,8,12],.98)
      snap([4,12],.9)
      hats(bar<4 ? .62 : .87)
      if(!phrase) chime(.69)
      if(fourth===3) drums('tom',[10,13,14.5],.58)
      if(full){
        tune('lead',hook[phrase],.96)
        chordAt('brass',6,2,.41)
        chordAt('brass',14,1.7,.38)
      } else {
        tune('keys',hook[phrase],.94)
      }
      bass([[0,1.55],[2,1.3,1],[3.5,2.3],[6,1.55],[8,1.6],[10,1.4,1],[11.5,2.15],[14,1.4]])
      arp(bar>=24?[0,2,4,6,8,10,12,14]:[0,3,6,8,11,14],
        phrase%2?[0,2,3,5,1,3,6,5]:[1,2,5,4,3,5,6,3],full ? .57 : .76)
    }
    if(phrase===7) swell(.93)
  }
  return out.sort((a,b)=>a.at-b.at)
}
