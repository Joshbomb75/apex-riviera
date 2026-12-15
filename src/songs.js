import {coastalThemes} from './coastal.js'

// Original arrangements. Time and note lengths are sixteenths inside
// each measure. Offsets, swing and rolled chords are written into the part,
// so the live score and the album take use exactly the same performances.
import {score} from './score.js'

// Per-track trim matches integrated loudness across the running order.
export const songs=[
  {name:'Night Ferry',bpm:120,bars:68,arrange:nightFerry},
  {name:'Coastline Radio',bpm:104,bars:60,trim:.75,arrange:coastline},
  {name:'Polar Signal',bpm:84,bars:52,trim:1.07,arrange:polar},
  {name:'Redline Relay',bpm:172,bars:96,arrange:relay},
  {name:'Glass Harbour',bpm:122,bars:68,trim:.97,arrange:harbour},
  {name:'Switchback',bpm:110,bars:64,trim:.93,arrange:switchback},
  {name:'Sea of Tranquility',bpm:76,bars:44,trim:1.06,arrange:tranquility},
  {name:'Afterburn',bpm:138,bars:84,trim:.95,arrange:afterburn},
  ...coastalThemes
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

// GLASS HARBOUR • D minor. At first the steel pan plays only the head
// of each phrase. The second pass adds an answering line, pushed against
// the beat by a sixteenth. The middle eight rests on the F major side.
const wharf=[
  [38,53,57,60,64],[34,53,57,62,65],[29,53,57,60,67],[36,52,55,60,62],
  [31,53,58,62,65],[34,53,57,62,65],[33,52,55,62,64],[33,52,55,61,64]
]
const tide=[
  [29,53,57,60,64],[33,53,57,60,67],[34,53,57,62,65],[36,52,55,60,62],
  [38,53,57,60,64],[36,52,55,60,62],[31,53,58,62,65],[33,52,55,61,64]
]
const harbourCall=[
  [[0,69,2],[3,72,1.3],[6,74,3],[11,76,1.5,.8],[14,77,1.65]],
  [[1,74,3],[6,69,1.5],[9,70,4],[14,69,1.5,.68]],
  [[0,72,4],[6,69,2.5],[10,67,2],[13,69,2.4]],
  [[0,67,3.5],[5,64,2],[8,62,5]],
  [[1,65,1.6],[4,67,2],[7,70,4],[13,74,2]],
  [[0,77,3.5],[6,74,2.4],[10,69,4]],
  [[1,67,2],[5,69,2],[8,74,2.6],[13,76,1.8]],
  [[0,73,5],[7,69,1.4],[10,67,2],[13,64,1.6,.8]]
]
const harbourLift=[
  [[0,77,7],[9,76,3]],[[2,72,4],[8,69,6]],[[0,70,5],[6,74,5]],
  [[1,72,5],[10,67,3]],[[0,69,4],[6,72,2],[9,77,6]],[[2,76,4],[8,72,5]],
  [[0,74,4],[7,70,2],[10,67,3]],[[0,69,4],[5,73,4],[12,76,3]]
]
function harbour(bar,{note,line,chord,hit,swell}){
  const j=bar%8, lift=bar>=24&&bar<40
  const quiet=bar<4||bar>=24&&bar<32||bar>=48&&bar<52
  const full=bar>=8&&bar<16||bar>=40&&bar<48||bar>=56&&bar<64
  const [root,...voicing]=bar>=64?[wharf[4],wharf[5],wharf[7],wharf[0]][bar-64]:(lift?tide:wharf)[j]
  if(bar===67){
    note('sub',0,38,14,.97)
    chord('keys',0,13,[53,57,62,64,69],.98,.18)
    line('pan',[[0,74,4],[4,81,3,.63],[7,86,5,.5]],1.03)
    hit('kick',[0],.98)
    hit('crash',[0],.62)
    return
  }
  const phrase=bar>=64?harbourCall[[4,5,7][bar-64]]:(lift?harbourLift:harbourCall)[j]
  if(lift){
    line('fret',phrase,1,-12,-.23)
    chord('bow',0,15,voicing,.81)
    if(bar>=32)line('pan',phrase,.98,0,.16)
  }else{
    line('pan',bar<8?phrase.slice(0,2):phrase,1.17,0,.13)
    chord('keys',0,5.2,voicing,.71,.085,-.17)
    if(full){
      chord('pad',0,15,voicing,.68)
      const answer=voicing.map(n=>n+12)
      for(const t of (j%2?[3,7,14]:[2,8,12]))note('pluck',t,
        answer[(j+t)%4],1.7,.84,-.47)
      if(bar>=56)line('keys',phrase,.59,-12,-.31)
    }
  }
  if(quiet||bar>=64)note('sub',0,root,14,.92)
  else{
    line('round',[[1.85,0,1.7],[5.9,0,1.2],[7.15,12,.65,.55],
      [9.9,0,1.6],[13.9,j%2?7:0,1.6]],.97,root)
    for(const t of j%2?[2,6,10]:[2,6,10,14])chord('keys',t,1.52,voicing.slice(1),.56,.025,.24)
  }
  if(bar<66){
    if(!quiet||bar<4)hit('kick',quiet?[0,8]:[0,4,8,12],.99,0,61)
    hit('rim',[4.04,12.04],.98,-.18)
    if(!quiet)hit('clap',[4.13,12.13],.89,.13)
    hit('shaker',[0,1.12,3.12,5.12,8,9.12,11.12,13.12,15.12],.78,-.39)
    hit('hat',[2,6,10,14],quiet ? .49 : .86,.38)
    hit('conga',j%2?[3,8,10,15]:[3,7,10],quiet ? .54 : .69,.32,57)
    hit('conga',j%2?[6,13]:[6,14],.58,-.33,64)
  }else hit('tom',[0,6,12],.76)
  if(!j&&bar)hit('crash',[0],full ? .72 : .43)
  if([7,31,39,55].includes(bar)){
    hit('snare',[8,10,12,13,14,15],.57)
    swell(.77)
  }
}

// SWITCHBACK • E Dorian. Pairs of low strings hammer the 3 + 3 + 2
// figure in unison. The horn answer moves a minor third above the riff
// before the guitars take over. A suspended B falls to B7 on the way home.
const climb=[
  [40,52,55,59,62],[38,54,57,62,64],[33,52,57,61,64],[40,52,55,59,64],
  [31,50,55,59,64],[33,52,57,61,64],[35,54,57,59,64],[35,54,57,59,63]
]
const ridge=[
  [31,50,55,59,62],[38,54,57,62,64],[40,52,55,59,62],[33,52,57,61,64],
  [31,50,55,59,62],[33,52,57,61,64],[40,52,55,59,62],[35,54,57,59,63]
]
const climbAnswer=[
  [[0,64,3],[4,67,2],[7,71,4],[13,69,2.5]],
  [[0,66,5],[6,64,3],[11,62,4]],
  [[0,61,3],[3,64,2.5],[8,69,4],[14,71,1.6]],
  [[0,67,5],[6,64,5],[13,59,2]],
  [[0,62,2],[3,67,2],[6,71,4],[11,74,3]],
  [[0,73,4],[6,69,2],[10,64,4]],
  [[0,66,3],[4,69,3],[9,71,5]],
  [[0,75,6],[7,71,2],[11,69,3]]
]
const ridgeAnswer=[
  [[0,79,6],[7,78,2],[11,74,4]],[[0,76,3],[4,74,2],[8,69,6]],
  [[0,71,6],[9,76,4]],[[0,73,4],[6,69,6]],
  [[0,71,3],[4,74,2],[7,79,7]],[[0,81,4],[5,76,4],[10,73,4]],
  [[0,76,5],[6,74,3],[10,71,4]],[[0,69,4],[8,75,5]]
]
function switchback(bar,{note,line,chord,hit,swell}){
  const j=bar%8
  const summit=bar>=16&&bar<24||bar>=40&&bar<56
  const drop=bar>=24&&bar<32
  const final=bar>=60
  const [root,...v]=bar===63?climb[0]:bar===62?climb[7]:(summit?ridge:climb)[j]
  if(bar===63){
    note('round',0,40,14,1.04)
    chord('stack',0,9,[52,59,64],.83,.07,-.16)
    chord('keys',1,12,[55,59,62,66],.8,.18,.31)
    hit('kick',[0],1)
    hit('crash',[0],.85)
    return
  }
  if(drop){
    chord('felt',0,11,v,.78,.28)
    line('felt',climbAnswer[j],.95)
    note('sub',0,root,14,.91)
    for(const t of [0,3,6,8,11,14])note('fret',t,v[(j+t)%4],1.65,.74,t%2 ? .32 : -.32)
  }else{
    const stabs=summit?[0,6,8,14]:j===7||final?[0,3,6,8,12]:[0,3,6,8,11,14]
    for(const t of stabs){
      const accent=t===0||t===8
      const length=summit&&accent?5.4:accent?2.2:t===6||t===14?1.55:.84
      note('round',t,root,length+.12,accent?1.08:.86)
      // The hard left pick is followed by a quieter fifth on the right.
      note('stack',t,root+12,length,accent ? .89 : .61,-.49)
      note('stack',t+.077,root+19,length,accent ? .71 : .52,.52)
    }
    if(summit){
      chord('pad',0,14,v,.7)
      line('lead',ridgeAnswer[j],1.06)
      if(bar>=48)line('stack',ridgeAnswer[j],.68,-12,.27)
    }else if(bar>=8&&bar<16 || bar>=32&&bar<40 || final){
      line(bar<16?'brass':'stack',climbAnswer[bar===62?7:j],bar<16?1.42:.91,0,.06)
    }else{
      hit('metal',[2,7,10,15],.62,.44,58)
      chord('brass',j%2?6:14,1.6,v,.69)
    }
  }
  if(!drop||j>=4){
    hit('kick',summit?[0,4,8,11,14]:j%2?[0,3,6,10,14]:[0,6,8,11],1,0,60)
    hit('snare',[4.04,12.04],1.11,0,58)
    hit('clap',[4.14,12.14],.73,.22,58)
    hit('snare',[3,9,15],.26,-.15,62)
  }
  hit('hat',[2,6,10,14],summit ? .97 : .78,-.36,56)
  hit('tick',[0,4,8,12],.77,.38,61)
  if(j===3||j===7||bar===62){
    hit('tom',[10,12],.66,-.34,64)
    hit('tom',[13,14,15],.68,.36,57)
  }
  if(!j)hit('crash',[0],drop ? .44 : .75)
  if([15,31,39,47].includes(bar))swell(.7)
}

// SEA OF TRANQUILITY • G major. The slow flute entrance spans the phrase
// before the strings catch up with it. Four groups of three harp notes
// create a rolling pulse under the triplet figure. At the midpoint the
// bass walks down a fourth and the tune passes to unaccompanied keys.
const lunar=[
  [31,50,55,59,66],[35,50,55,59,62],[36,52,55,59,62],[38,54,57,62,64],
  [40,52,55,59,62],[35,50,54,59,66],[36,52,55,59,64],[38,54,57,60,64]
]
const earth=[
  [40,52,55,59,62],[38,54,57,62,64],[36,52,55,59,64],[35,50,54,59,62],
  [33,52,57,60,64],[35,50,55,59,62],[36,52,55,57,62],[38,54,57,60,64]
]
const lunarAir=[
  [[0,71,7],[8,74,6]],
  [[0,78,5],[6,79,2],[9,74,6]],
  [[0,76,6],[8,71,3],[12,67,3]],
  [[0,69,9],[12,66,3]],
  [[0,67,4],[5,71,2],[8,76,7]],
  [[0,74,3],[4,71,4],[9,66,6]],
  [[0,67,5],[6,64,6]],
  [[0,66,5],[7,69,3],[12,74,3]]
]
const earthAir=[
  [[0,64,8],[10,67,4]],[[0,69,7],[8,66,6]],
  [[0,64,6],[8,67,7]],[[0,62,8],[10,59,4]],
  [[0,60,6],[9,64,5]],[[0,67,6],[7,71,5]],
  [[0,69,4],[5,67,4],[11,64,4]],[[0,66,8],[10,62,4]]
]
function tranquility(bar,{note,line,chord,hit,swell}){
  const j=bar%8, low=bar>=16&&bar<24
  const high=bar>=8&&bar<16||bar>=28&&bar<40
  const closing=bar>=40
  const [root,...v]=closing?[lunar[2],lunar[1],lunar[7],[31,50,55,59,64,69]][bar-40]:(low?earth:lunar)[j]
  if(bar===43){
    note('sub',0,31,13,.96)
    chord('bow',0,13,v,.87,.21)
    chord('felt',0,10,[43,50,55,59,62],1,.3)
    line('bell',[[3,67,5],[7,74,4,.72],[10,79,3,.5]],.86)
    return
  }
  const part=closing?lunarAir[[2,1,7][bar-40]]:(low?earthAir:lunarAir)[j]
  if(low&&j<2){
    chord('felt',0,14,v,.94,.39)
    note('felt',0,root+12,10,1)
    line('keys',part,1.18,12,.14)
    return
  }
  note('sub',0,root,14,high ? .97 : .81)
  chord('bow',0,15,v,high ? .92 : .73,.09)
  line(low||closing?'felt':'flute',part,low?1.13:1.04,0,.08)
  if(high){
    line('felt',part,.92,-12,-.21)
    chord('pad',0,15,v,.61)
    if(bar>=32)note('bell',11.5,v[3]+12,4,.73,.32)
  }
  const order=j%2?[0,1,3,2,1,0,1,2,3,4,3,2]:[0,1,2,3,2,1,2,3,4,5,3,1]
  for(let i=0;i<12;i++){
    if(!high&&i%3===1 || closing&&i%3!==0)continue
    const k=order[i]
    note('pluck',i*4/3,v[k%4]+12*Math.floor(k/4),2.19,i%3===0 ? .83 : .58,i%2 ? .49 : -.46)
  }
  if(high||low&&j>=4){
    hit('kick',[0,10.67],.87,0,56)
    hit('rim',[8],.92,.27,55)
    hit('hat',[2.67,6.67,10.67,14.67],.6,-.27,54)
    hit('shaker',[0,1.33,4,5.33,8,9.33,12,13.33],.75,.43)
    if(bar>=32){
      hit('tom',[0,5.33,9.33],.67,-.28,56)
      hit('clap',[8.14],.63,.16,54)
    }
  }
  if(j===0||bar===28)hit('crash',[0],.54,-.31,58)
  if([7,23,27,31].includes(bar))swell(.49)
}

// AFTERBURN • C# minor. A galloping bass and open hats frame the tune.
// The long break starts with just keys and a low pedal. Reintroduce the
// triplets, then carry the complete chorus through the four-bar cadence.
const thrust=[
  [37,52,56,61,63],[33,52,57,61,64],[40,52,56,59,66],[35,51,54,59,63],
  [30,54,57,61,64],[33,52,57,61,64],[35,51,54,59,63],[32,51,54,60,63]
]
const vapor=[
  [33,52,57,59,64],[35,51,54,59,63],[37,52,56,61,64],[40,52,56,59,66],
  [30,54,57,61,64],[37,52,56,61,64],[33,52,57,61,64],[32,51,54,60,63]
]
const thrustHook=[
  [[0,76,2],[3,73,1.5],[6,68,3],[10,71,1.35],[12,73,3]],
  [[0,69,5],[6,73,2.5],[10,76,4.5]],
  [[0,80,3],[5,76,2],[8,71,4],[14,68,1.4]],
  [[0,71,6],[8,75,3],[13,78,2]],
  [[0,81,4],[6,78,2],[9,76,4],[14,73,1.35]],
  [[0,76,3],[4,73,3],[9,69,5]],
  [[0,71,4],[6,75,3],[11,78,3]],
  [[0,80,5],[6,75,1.8],[10,72,4.8]]
]
const vaporHook=[
  [[0,76,6],[9,73,5]],[[0,71,3],[5,75,3],[10,78,5]],
  [[0,80,7],[9,76,6]],[[0,76,4],[5,71,6]],
  [[0,73,5],[7,78,5]],[[0,80,5],[6,76,2],[10,73,4]],
  [[0,76,3],[4,81,4],[10,76,5]],[[0,75,7],[8,72,4],[14,68,1.5]]
]
function afterburn(bar,{note,line,chord,hit,swell}){
  const j=bar%8, lift=bar>=24&&bar<48||bar>=64&&bar<72
  const rest=bar>=32&&bar<40
  const build=bar>=40&&bar<48
  const full=bar>=8&&bar<32||bar>=48&&bar<80
  const last=bar>=80
  const [root,...v]=last?[thrust[5],thrust[6],thrust[7],thrust[0]][bar-80]:(lift?vapor:thrust)[j]
  if(bar===83){
    note('sub',0,37,13,.94)
    chord('pad',0,15,v,.9)
    chord('prism',0,8,[56,61,64,68],.69)
    hit('kick',[0],1)
    hit('crash',[0],.87)
    note('bell',4,85,6,.66,.29)
    return
  }
  const phrase=last?thrustHook[bar-75]:(lift?vaporHook:thrustHook)[j]
  if(rest||build||bar<8||last){
    note('sub',0,root,14,.91)
    chord(rest&&j<4?'keys':'pad',0,14,v,.89)
    line(build?'lead':'felt',phrase,1.02,rest?-12:0)
  }
  if(full){
    // The bass leaves the first sixteenth clear for the kick.
    for(let k=0;k<16;k+=4){
      note('bass',k+1,root,.81,.88)
      note('bass',k+2,root,.87,1.12)
      note('bass',k+3,root+12,.74,.72)
    }
    line('prism',phrase,1.06)
    chord('pad',0,14.6,v,.74)
    if(bar>=56)line('flare',phrase,.59,-12,-.1)
    for(const step of [2,6,10,14]){
      if(j%2||bar>=56)chord('brass',step,1.47,v.slice(1),.62,.015,.23)
    }
  }
  if(!last&&(!rest||j>=4)){
    const arp=lift?[0,4/3,8/3,4,16/3,20/3,8,28/3,32/3,12,40/3,44/3]:[0,2,4,6,8,10,12,14]
    arp.forEach((t,i)=>{
      const pick=[0,1,3,2,1,3,0,2][i%8]
      note('pluck',t,v[pick]+12,1.98,full ? .47 : .62,i%2 ? .49 : -.46)
    })
  }
  if(full||bar<8||build&&j<6||last){
    hit('kick',bar===82?[0]:[0,4,8,12],1.02,0,62)
    if(bar!==82){
      hit('snare',[4,12],.89,0,64)
      hit('clap',[4.12,12.12],.73,.23)
      hit('hat',[2,6,10,14],.9,-.32)
      hit('tick',[1,3,5,7,9,11,13,15],.72,.38)
    }
  }
  if([7,23,47,63,71].includes(bar)){
    hit('snare',[0,2,6,8,10,12,13,14,15],.72)
    swell(.82)
  }
  if(bar===46)hit('tom',[0,3,6,8,10,12,14],.72)
  if(bar===82)hit('tom',[4,7,10,13],.77)
  if(!j&&!rest)hit('crash',[0],.74)
}
