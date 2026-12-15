// Coastal Run. Two performances of the same eight-bar D major melody.
// Pitches are MIDI notes, the timing grid is sixteenths. The bass is
// independent of the four upper parts so it can walk through inversions.
const D=[38,54,57,59,64], AC=[37,52,57,61,64], Bm=[35,50,54,57,62]
const G=[31,50,54,59,69], DF=[30,50,57,62,64], Em=[40,52,55,59,62]
const A=[33,52,55,59,61], sus=[33,52,57,59,62], Fsm=[30,52,57,61,66]
const coast=[D,AC,Bm,G,DF,Em,G,A]
const inland=[Fsm,Bm,G,sus,Em,G,sus,A]
const home=[G,AC,Bm,G,Em,sus,A,D]
const hook=[
  [[0,66,2.7],[3,69,1.8,.83],[6,71,4.6],[11,69,1.7,.84],[13,64,2.6,.8]],
  [[0,61,4.6],[6,64,1.8,.8],[9,66,2.4],[12,64,3.7,.78]],
  [[0,66,2.7],[3,69,1.8,.84],[6,71,3.7],[10,74,5.6]],
  [[1,71,5.6],[7,69,2.4,.74],[10,66,4.5,.9]],
  [[0,66,2.7],[3,69,1.8,.84],[6,71,2.5],[9,74,2.6],[12,76,3.6]],
  [[0,74,4.5],[5,71,2.6,.8],[8,67,4.3],[13,64,2.6,.73]],
  [[0,66,4.3],[6,67,2.5,.86],[9,69,5.6]],
  [[0,71,3],[3,69,2.6,.8],[6,64,5.2],[12,61,2.3,.83],[15,64,.86,.62]]
]
const answer=[
  [[2,61,3.7],[6,64,3.6],[11,69,4]],
  [[0,66,8],[10,62,3.6]],
  [[1,59,4.5],[6,62,2.2],[9,66,5.6]],
  [[0,64,4.6],[7,62,3],[11,59,4]],
  [[0,59,2],[3,62,3.6],[7,64,6]],
  [[0,67,4],[5,66,2.5,.87],[8,62,5.6]],
  [[2,64,4],[6,69,3.6],[10,71,5]],
  [[0,73,4.4],[6,69,4],[11,64,2.4],[14,61,1.7,.7]]
]
const ending=[
  [[0,71,5],[6,69,2],[9,67,3.5],[13,64,2.5]],
  [[0,64,5],[6,69,2],[9,74,6]],
  [[0,73,4],[5,71,2.7],[8,69,4],[13,64,2.6]],
  [[0,62,12],[4,66,7,.71],[7,69,4,.55]]
]

// The score uses the same hook for the finish and a half-time variation
// for replay. Keep space for tyres, airflow and engine transients.
export function coastalCue(scene,bar,add){
  const replay=scene==='replay', j=bar%8
  const middle=replay&&bar>=8&&bar<16
  const [root,...chord]=(middle?inland:coast)[j]
  chord.forEach((key,i)=>add(replay?'bow':'pad',i*.04,key,15,.71,i%2?-.55:.55))
  add('sub',0,root,14,replay ? .58 : .73)
  const part=middle?answer[j]:hook[j]
  for(const [t,key,len,accent=1] of part){
    add(replay?'felt':'coast',t,key-(replay&&!middle?12:0),len,accent*(replay ? .88 : 1.02))
  }
  if(replay){
    for(const [i,t] of [0,3,6,10,14].entries())
      add('keys',t,chord[[0,2,3,1,2][i]]+12,2.8,.46,i%2?-.5:.5)
    for(const t of middle?[0,7,12]:[0,6])add('kick',t,60,1,.78)
    add('rim',8.08,60,1,.73)
    if(bar<16)for(const t of [2,6,10,14])add('shaker',t,60,1,.65,.38)
  }else{
    for(const t of bar<8?[0,6,11]:[0,10]){
      chord.slice(0,3).forEach((key,i)=>add('brass',t,key,t?2:4,t ? .49 : .68,i%2 ? .4 : -.4))
    }
    if(bar>=8){
      add('bell',2,chord[3]+12,4,.61,-.43)
      add('bell',10,chord[1]+12,4,.52,.43)
    }
    for(const t of [0,4,8,12])add('kick',t,60,1,.95)
    for(const t of [4.05,12.05])add('snare',t,60,1,.94)
    for(const t of [2,6,10,14])add('hat',t,60,1,.83,-.29)
    if(j===0)add('crash',0,60,1,.69,.45)
    if(j===7)for(const t of [10,13,14.5])add('tom',t,60,1,.72)
  }
}

function arrange(bar,{note,chord,hit,line,swell},arcade){
  const j=bar%8, section=Math.floor(bar/8)
  // A short verse and chorus, then a breakdown. The arcade mix inserts a
  // sixteen-bar bass solo and a rising chip sequence before the reprise.
  const verse=section===1, bridge=section===4, build=section===5
  const solo=arcade&&section===6, rise=arcade&&section===7
  const reprise=section===(arcade?8:6), coda=section===(arcade?9:7)
  const chorus=section===2||section===3||reprise
  const [root,...voices]=(coda?home:verse||bridge||build||solo?inland:coast)[j]
  if(coda&&j===7){
    chord('pad',0,14.8,voices,.72)
    line('felt',ending[3],1.17)
    note('round',0,root,12,1)
    hit('kick',[0],.97)
    hit('crash',[0],.57,-.5)
    // A two-note pickup to the repeat, leaving the downbeat free.
    note(arcade?'pulse':'keys',13,61,1.35,.6,-.24)
    note(arcade?'pulse':'keys',14.55,64,1.15,.71,.2)
    return
  }

  const upper=voices.map(n=>n+12)
  if(!solo)chord(bridge?'bow':'pad',0,15.6,voices,chorus ? .81 : .64,.05)
  const part=coda&&j>=4?ending[j-4]:verse||bridge||build||solo?answer[j]:hook[j]
  if(arcade&&!bridge){
    // Deliberately short pulses. Echo a few long notes an octave up,
    // leaving silence between the calls even at the faster tempo.
    for(const [t,key,length,accent=1] of part){
      if(!solo||j%2)note('pulse',t,key,Math.min(2.4,length*.78),accent*(chorus?1.1:.95))
      if(length>=4.5&&!verse&&!solo)note('pulse',t+2.7,key+12,1,.48,t<8?-.44:.44)
    }
    if(chorus||rise)line('keys',part,.61,-12,.28)
  }else{
    line(bridge?'felt':verse?'fret':'coast',part,verse||bridge?1.08:1,0,.07)
    if(chorus||build)line('keys',part,.51,-12,-.28)
  }
  if(bridge){
    chord('keys',0,12,voices,.83,.18)
    note('sub',0,root,15,.74)
    if(j<4)return
    hit('kick',[0,6],.78)
    hit('rim',[8.09],.71)
    hit('shaker',[2,6,10,14],.57,-.33)
    if(j===7)swell(.68)
    return
  }

  if(arcade){
    // Octave answers on the offbeats, clipped chord stabs and a mirrored
    // arpeggio. The solo drops the high melody every other bar.
    for(const t of [0,2,4,6,8,10,12,14]){
      const up=(t%4===2)!==solo
      note(solo?'bass':'round',t,root+(up?12:0),up?1.21:1.72,up ? .7 : .91)
    }
    for(const t of [2,6,10,14])chord('clav',t,.84,voices.slice(1),.43,.025,-.24)
    const steps=rise||solo?16:8
    for(let i=0;i<steps;i++){
      const key=upper[[0,2,1,3,2,1,0,1][i%8]]
      note(i%4===0?'bell':'pluck',i*16/steps,key,1.36,solo ? .75 : .43,i%2 ? .54 : -.56)
    }
    hit('kick',verse?[0,6,8,12]:[0,4,8,12],.95)
    hit('snare',[4,12],.91)
    hit('clap',[4.08,12.08],.65,.19)
    hit('hat',[2,6,10,14],.81,-.34)
    if(chorus||rise)hit('tick',[1,3,7,9,11,15],.65,.46)
  }else{
    // A syncopated bass player steps out of the kick's way. The drummer
    // lays the backbeat behind the grid, with ghost notes and pitched hats.
    const walk=j%2?[0,3,6,8,10.5,14]:[0,3.5,6,9,11,14]
    walk.forEach((t,i)=>{
      const high=i===2||i===5
      note('round',t+.04,root+(high?12:0),walk[i+1]?walk[i+1]-t-.28:1.55,high ? .63 : .89)
    })
    chord('keys',1.52,5,voices,.51,.054,-.18)
    chord('keys',9.59,3.7,voices,.45,.064,.18)
    for(const [i,t] of [2,5,8,11,14].entries())
      note('fret',t+.08,upper[[0,2,1,3,1][i]],1.64,.48,i%2 ? .62 : -.62)
    hit('kick',j%2?[0,6,8,10.5]:[0,3.5,8,11],.94)
    hit('snare',[4.07],.97,-.07,59)
    hit('snare',[12.11],1.05,.06,60)
    hit('snare',j%2?[3.01,10.05]:[7.02,15.03],.22,-.14,62)
    for(let i=0;i<8;i++)note('hat',i*2+(i%2 ? .086 : 0),i%3===2?61:59,1,i%2 ? .78 : .39,-.32)
    if(chorus)hit('shaker',[1.06,3,5.09,7,9.04,11,13.08,15],.55,.39)
  }
  if(!j)hit('crash',[0],chorus ? .71 : .43,.43)
  if(chorus&&j%2)chord('brass',8,4,voices,.48,.052,.33)
  if(reprise)note('bow',0,upper[3],13,.66,-.41)
  if(j===7){
    hit('tom',[10.1],.63,-.34,64)
    hit('tom',[12.6,14.03],.74,.24,57)
    if(build||rise||section===1)swell(.86)
  }
}

export const coastalThemes=[
  {name:'Coastal Run',bpm:116,bars:64,trim:.72,arrange:(bar,part)=>arrange(bar,part,false)},
  {name:'Coastal Run Arcade',bpm:148,bars:80,trim:.78,arrange:(bar,part)=>arrange(bar,part,true)}
]
