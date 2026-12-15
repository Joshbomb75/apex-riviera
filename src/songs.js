// Four original arrangements. Time and note lengths are sixteenths inside
// each measure. Offsets, swing and rolled chords are written into the part,
// so the live score and the album take use exactly the same performances.
import {score} from './score.js'

// Per-track trim matches integrated loudness across the running order.
export const songs=[
  {name:'Night Ferry',bpm:120,bars:68,arrange:nightFerry},
  {name:'Coastline Radio',bpm:104,bars:60,trim:.75,arrange:coastline},
  {name:'Polar Signal',bpm:84,bars:52,trim:1.07,arrange:polar},
  {name:'Redline Relay',bpm:172,bars:96,arrange:relay},
]
export const songNames=songs.map(s=>s.name)
export const songLength=index=>songs[index].bars*240/songs[index].bpm

export function songBar(index,bar) {
  const song=songs[index]
  if(!song || bar<0 || bar>=song.bars)return []
  const unit=15/song.bpm,notes=[]
  const note=(voice,time,key,length,level=1,pan=0)=>{
    notes.push({voice,at:time*unit,key,duration:length*unit,level,pan})
  }
  const hit=(voice,times,level=1,pan=0,key=60)=>{
    for(const t of times)note(voice,t,key,1,level,pan)
  }
  const line=(voice,part,level=1,transpose=0,pan=0)=>{
    for(const [t,key,length,weight=1] of part)
      note(voice,t,key+transpose,length,level*weight,pan)
  }
  const chord=(voice,time,length,voicing,level=1,roll=.028,pan=0)=>{
    voicing.forEach((key,i)=>note(voice,time+roll*i,key,length,
      level*[1,.88,.92,.79,.7][i],pan+[.34,-.33,.23,-.4,.12][i]))
  }
  const swell=(level=.72)=>note('sweep',0,60,16,level)
  song.arrange(bar,{notes,note,hit,line,chord,swell})
  return notes.sort((a,b)=>a.at-b.at)
}

// NIGHT FERRY • F# minor. Preserve the first minute of the original 3.6
// menu theme. Answer it with a half-time middle eight, rebuild the backbeat
// and return via a high countermelody. The last C#7 resolves to F#m(add9).
const ferryBridge=[
  [35,54,57,61,62],[37,52,57,59,64],[38,50,57,61,64],[33,52,57,59,61],
  [35,54,57,62,66],[37,52,57,61,64],[40,52,57,59,66],[37,53,56,59,61]
]
const ferryAnswer=[
  [[0,71,5],[8,73,2],[11,74,4]],
  [[3,73,3],[8,69,6]],
  [[0,66,3],[6,64,2],[9,61,6]],
  [[3,64,4],[12,69,2]],
  [[0,74,6],[7,73,1],[10,71,5]],
  [[2,69,6],[12,64,3]],
  [[0,68,6],[8,71,5]],
  [[0,68,4],[6,65,5],[13,68,2]]
]
function nightFerry(bar,{notes,note,hit,line,chord,swell}) {
  const j=bar%8
  if(bar<32 || (bar>=48 && bar<64)){
    const original=bar<32?bar:bar<56?bar-40:bar-32
    notes.push(...score('menu',original))
    if(bar>=56){
      const upper=[78,76,76,71,73,76,74,73][j]
      note('bell',4,upper,5,.44,.43)
      note('bell',12,upper-12,3,.46,-.4)
    }
    return
  }
  if(bar<48){
    const [root,...voices]=ferryBridge[j], build=bar>=40
    chord('pad',0,15.8,voices,.92)
    note('sub',0,root,14,.81)
    line(build?'lead':'felt',ferryAnswer[j],build ? .79 : 1.06)
    hit('kick',build?[0,4,8,12]:[0,6],.87)
    hit('rim',[8],.62)
    hit('hat',[2,6,10,14],build ? .74 : .49,-.38)
    if(!j)hit('crash',[0],.6)
    if(build){
      hit('snare',j===7?[4,8,10,12,13,14,15]:[4,12],j===7 ? .69 : .83)
      hit('clap',[4.08,12.08],.6,.16)
      for(let k=0;k<8;k++)note('pluck',2*k,voices[(k*3)%4]+(k%2)*12,2.2,k%2 ? .49 : .6,k%2 ? .45 : -.42)
    }
    if(j===7)swell()
    return
  }
  const [root,...voices]=[ferryBridge[2],ferryBridge[0],ferryBridge[7],[30,54,57,61,68]][bar-64]
  const coda=bar-64
  chord('pad',0,15,voices,.87)
  note('sub',0,root,13,.78)
  line('keys',[
    [[0,73,4],[6,69,1.5],[8,68,1.5],[10,66,5]],
    [[2,62,2],[5,66,2],[8,71,5]],
    [[0,68,5],[6,65,5],[12,61,3]],
    [[0,66,12],[3,73,8,.6],[6,78,6,.49]]
  ][coda],1.09)
  hit('kick',coda<2?[0,4,8,12]:[0],.95)
  if(coda<2){
    hit('hat',[2,6,10,14],.67,-.35)
    hit('snare',[4,12],.77)
  }
  if(coda===2)hit('tom',[6,9,12],.68)
  if(coda===3)hit('crash',[0],.66)
}

// COASTLINE RADIO • A major. Sixteenth-note funk with swung ghost notes,
// a clipped clavinet on the left and a picked octave answer on the right.
// The bridge turns through B minor and a descending bass line.
const radioA=[
  [33,52,56,59,61],[37,52,56,59,64],[30,52,57,61,64],[35,50,54,57,61],
  [38,54,57,61,64],[37,52,56,59,64],[35,54,57,61,62],[40,50,56,59,66]
]
const radioB=[
  [35,50,54,57,61],[33,52,57,61,64],[32,52,56,59,66],[30,52,57,61,64],
  [38,54,57,61,64],[37,52,56,59,64],[35,54,57,61,62],[40,50,57,59,66]
]
const radioHook=[
  [[0,73,2],[3.12,76,1.4],[6,78,2.7],[10,76,3.4],[14,73,1.5]],
  [[1.14,71,2.4],[4,68,2],[7.12,64,3],[12,68,2.3]],
  [[0,69,2.7],[4,73,1.5],[6,76,2],[9.12,73,3.1],[13.12,69,1.6]],
  [[0,66,3.4],[6,64,1.4],[8,62,3.2],[14,61,1.4]],
  [[0,62,1.6],[2,66,2.6],[6,69,3.5],[10,73,2.6],[14,76,1.4]],
  [[0,76,3.1],[4,73,1.7],[7.12,71,4],[13.12,68,2]],
  [[0,69,1.6],[3.12,71,2.3],[7.12,74,3.5],[12,73,2]],
  [[0,71,3],[4,68,2.2],[7.12,64,3.4],[14,68,1.7]]
]
const radioMiddle=[
  [[2,62,3.7],[7,66,6]],[[1,64,4],[10,61,4]],
  [[0,59,6],[9,64,4]],[[1,61,3],[7,57,6]],
  [[0,66,4],[6,64,3],[11,62,3]],[[2,64,6],[12,68,3]],
  [[0,69,6],[8,66,4]],[[0,64,8],[11,68,3]]
]
function coastline(bar,{note,line,chord,hit,swell}) {
  const j=bar%8
  const middle=bar>=24&&bar<40
  const breakaway=bar>=24&&bar<32
  const chorus=(bar>=8&&bar<16)||(bar>=40&&bar<56)
  const [root,...voices]=bar>=56?[radioA[4],radioA[6],radioA[7],radioA[0]][bar-56]:(middle?radioB:radioA)[j]
  if(bar===59){
    hit('kick',[0],.95)
    hit('crash',[0],.72)
    note('round',0,33,10,1.1)
    chord('keys',0,12,voices,.94,.28)
    line('fret',[[0,69,4],[5,73,2],[8,76,2],[11,81,4,.63]],.9)
    return
  }
  // Muted sixteenths anticipate the second and fourth beats.
  line('round',[[0,0,2.6],[3.13,12,.62,.64],[5.14,7,.64,.78],[6,12,1.23,.88],
    [8,0,2.67],[11.11,7,.67,.79],[13.13,12,.58,.74],[14,j===7?4:7,1.23,.8]],.98,root)
  chord('keys',0,5.5,voices,.56,.039,.19)
  chord('keys',10,3.3,voices,.46,.041,.24)
  for(const t of (breakaway?[6,14]:j%2?[2,5.12,10,14]:[2,6,9.12,14]))
    chord('clav',t,.84,voices.slice(1),t%2 ? .38 : .61,.06,-.38)
  if(middle)line('felt',radioMiddle[j],1.03)
  else if(bar<56){
    line('fret',radioHook[j],.99,bar>=16&&bar<24?-12:0,.09)
    if(chorus){
      chord('pad',0,15,voices,.65)
      chord('brass',6,1.8,voices,.64)
      if(j%2)chord('brass',11.11,2.3,voices,.59)
      if(bar>=48)line('keys',radioHook[j],.47,-12,-.23)
    }
  }else line('fret',radioHook[[4,6,7][bar-56]],.94)
  hit('kick',breakaway?[0,6,10]:j%2?[0,4,8,11.1,12]:[0,4,6,8,12],.92,0,62)
  hit('rim',[4.08,12.08],.96)
  if(!breakaway){
    hit('snare',[4.08,12.08],.77,0,62)
    hit('clap',[4.18,12.18],.51,.24)
    hit('snare',[3.09,10.04],.21,0,63)
  }
  hit('hat',[2,6,10,14],.84,-.4,62)
  hit('shaker',[0,1.13,3.13,4,5.13,7.13,8,9.13,11.13,12,13.13,15.13],.85,.46)
  if(j%2){
    hit('conga',[7.12,13.14],.62,.44,57)
    hit('conga',[10,15.13],.63,.29,62)
  }
  if(!j)hit('crash',[0],.55)
  if(j===7||bar===58){
    hit('tom',[10,13.14,14],.58,-.12,65)
    if(bar===7||bar===39)swell(.53)
  }
}

// POLAR SIGNAL • C minor. A 12/8 bell figure drifts across a half-time
// kit. Cellos and violas trade the rising figure with felt piano. The
// middle section opens into the relative major, then thins to a duet.
const polarA=[
  [36,48,55,62,63],[32,51,55,58,60],[39,51,55,58,65],[34,50,53,58,60],
  [29,48,53,56,63],[32,51,55,58,60],[34,50,53,58,65],[31,50,53,59,62]
]
const polarB=[
  [39,51,55,58,65],[34,50,53,58,60],[36,51,55,60,62],[32,51,55,58,60],
  [29,48,53,56,63],[39,51,55,58,65],[32,51,55,58,60],[34,50,53,58,65]
]
const polarCall=[
  [[0,67,5],[6,70,1.8],[8,72,6.8]],
  [[0,70,3.7],[4,67,6],[12,63,3.8]],
  [[0,65,3.6],[5,67,2.1],[8,70,6.5]],
  [[2,65,4.7],[8,62,5.5]],
  [[0,60,5],[6,63,1.8],[8,65,6.8]],
  [[0,67,7],[8,63,4],[13,60,2]],
  [[0,62,3],[4,65,3],[8,70,6]],
  [[0,67,5],[6,62,2],[9,59,6]]
]
const polarSky=[
  [[0,70,7],[10,75,4]],[[0,74,5],[6,70,3],[10,65,4]],
  [[0,67,7],[10,72,4]],[[0,75,6],[8,72,6]],
  [[0,68,6],[8,65,5]],[[0,67,5],[7,70,6]],
  [[0,72,6],[8,67,3],[12,63,3]],[[0,65,8],[9,62,5]]
]
function polar(bar,{note,line,chord,hit,swell}) {
  const j=bar%8, air=bar>=16&&bar<32, high=bar>=16&&bar<24||bar>=40&&bar<48
  const hush=bar<4||bar>=32&&bar<36||bar>=48
  const [root,...voices]=bar>=48?[polarA[5],polarA[6],polarA[7],polarA[0]][bar-48]:(air?polarB:polarA)[j]
  const part=air?polarSky[j]:polarCall[j]
  chord('bow',0,15,voices,high ? .9 : .73,.059)
  note('sub',0,root,14.4,hush ? .65 : .89)
  if(bar===51){
    chord('felt',0,12,[48,55,60,63,67],.83,.43)
    note('bell',3,72,8,.65,.35)
    hit('tom',[0],.65,0,64)
    return
  }
  if(bar<48){
    line(high?'bow':'felt',part,high?1.58:.96,0,.04)
    if(high)line('felt',part,.95,-12,.15)
    if(bar>=8&&bar<16 || bar>=40){
      chord('pad',0,14,voices,.65)
      note('felt',0,root+12,7,.79)
    }
  }else line('felt',polarCall[bar-43],.92)
  const steps=hush?[0,5,9]:high?[0,1,3,5,6,7,9,11]:[0,2,4,5,7,9,11]
  steps.forEach((step,i)=>{
    const degree=[0,2,3,1,2,3,1,2][i]
    const key=voices[degree]+12+(degree===0&&j%2?12:0)
    note('bell',step*4/3,key,2.9,(i%3 ? .42 : .61)*(high?1.05:.88),i%2 ? .52 : -.41)
  })
  if(!hush){
    hit('kick',high?[0,6,10,13.33]:[0,10.66],.96,0,58)
    hit('rim',[8.09],1.01,.16,56)
    hit('clap',[8.14],.8,.14,54)
    hit('hat',[2.67,6.67,10.67,14.67],.67,-.37,57)
    if(high){
      hit('snare',[8.06],.92,0,57)
      hit('tom',[4,6.67,12],.56,-.13,58)
      hit('tick',[0,1.33,4,5.33,8,9.33,12,13.33],.73,.39)
    }
  }
  if(!j)hit('crash',[0],high ? .89 : .42,-.32,56)
  if(j===7&&bar<47){
    hit('tom',[5.33,8,10.67,13.33,14.67],.61,-.18,60)
    swell(high ? .37 : .78)
  }
}

// REDLINE RELAY • A minor. A two-step break at 172 bpm trades places
// with a slower pulse. Hold the sub steady under a beating pair of saws.
// The false finish releases to solo keys before the final 16-bar sprint.
const relayVerse=[
  [33,52,57,60,64],[33,52,57,59,64],[29,53,57,60,64],[29,53,57,60,64],
  [36,52,55,60,64],[31,50,55,59,62],[38,53,57,60,65],[40,52,56,59,62]
]
const relayLift=[
  [29,53,57,60,64],[31,50,55,59,62],[33,52,57,60,64],[36,52,55,60,64],
  [29,53,57,60,64],[31,50,55,59,62],[40,52,57,59,64],[40,52,56,59,64]
]
const relayHook=[
  [[0,76,3],[5,72,1.5],[7,69,5],[14,72,1.4]],
  [[0,71,5],[6,69,3],[11,64,3]],
  [[0,69,4],[6,72,2],[9,76,5]],
  [[0,77,5],[6,76,2],[10,72,5]],
  [[0,79,5],[6,76,3],[11,72,4]],
  [[0,71,6],[8,74,3],[12,71,2]],
  [[0,69,3],[4,65,3],[9,69,4]],
  [[0,68,6],[8,71,4],[14,68,1.6]]
]
const relayAnswer=[
  [[0,69,7],[8,72,5]],[[0,74,6],[8,71,6]],
  [[0,72,6],[8,76,5]],[[0,79,4],[6,76,5],[13,72,2]],
  [[0,77,7],[9,72,5]],[[0,74,5],[6,71,2],[10,67,4]],
  [[0,69,7],[9,71,5]],[[0,68,6],[8,64,5]]
]
function relay(bar,{line,note,chord,hit,swell}) {
  const j=bar%8, lift=bar>=24&&bar<40||bar>=56&&bar<72
  const rest=bar>=40&&bar<48||bar>=72&&bar<76
  const fast=bar>=8&&bar<40||bar>=48&&bar<72||bar>=80&&bar<92
  const solo=bar>=8&&bar<24||bar>=32&&bar<40||bar>=56&&bar<72||bar>=80&&bar<88
  const [root,...voices]=bar>=92?[relayVerse[2],relayVerse[6],relayVerse[7],relayVerse[0]][bar-92]:
    (lift?relayLift:relayVerse)[j]
  chord('pad',0,15,voices,fast ? .64 : .88)
  if(bar===95){
    note('sub',0,33,13,.94)
    hit('kick',[0],1.03)
    hit('crash',[0],.82)
    chord('flare',0,5,[57,64,69],.57)
    note('bell',4,81,9,.63)
    return
  }
  const part=lift?relayAnswer[j]:relayHook[j]
  if(bar<92){
    line(solo?'flare':'keys',part,solo ? .82 : 1,rest?-12:0)
    if(solo&&bar>=64)line('keys',part,.81,-12,-.18)
  }else line('flare',relayHook[[2,6,7][bar-92]],.81)
  if(fast){
    line('reese',j%2===0?[[0,0,6.6],[7,12,1.5,.69],[10,0,5.6]]:
      [[0,0,3.4],[5,0,4.7],[11,7,2,.69],[14,0,1.6]],.95,root)
    chord('brass',2,1.6,voices,.56)
    if(!solo||j%2)chord('brass',9,2.2,voices,.63)
  }else note('sub',0,root,14,.91)
  if(!rest && bar<92){
    const pattern=lift?[0,3,5,7,10,12,14]:[0,3,6,8,11,14]
    pattern.forEach((step,i)=>note('pluck',step,voices[(3*i)%4]+12,2.4,
      (i%2 ? .55 : .72)*(solo ? .68 : 1),i%2?-.51:.47))
  }
  if(!rest){
    hit('kick',fast?(j%2?[0,7,10]:[0,10]):[0,6],1,0,64)
    hit('break',fast?[4,12]:[8],1.07)
    hit('snare',fast?[4.08,12.08]:[8.08],.67,0,65)
    hit('hat',[2,6,10,14],.76,-.32,63)
    if(fast) {
      hit('tick',[0,3,4,7,8,9,11,12,15],.77,.39,65)
      hit('break',j%2?[3,6,9,13,15]:[5,7,9,14],.33,-.24,65)
    }
  }
  if(bar===7||bar===47||bar===79)hit('break',[6,8,10,12,13,14,15],.79)
  if(!j&&bar!==72)hit('crash',[0],.72)
  if(j===7&&bar<87)swell(.79)
  if(bar===94)hit('tom',[10,12,14],.77,0,63)
}
