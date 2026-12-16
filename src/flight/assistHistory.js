// Keep the legacy record classes. Cues adds prompts but has Manual's
// controls. Assisted flight takes precedence over final approach trim.
const manual=0,cues=1,trim=2,assisted=3
const level=({assist,approach})=>assist?assisted:
  approach==='assist'?trim:approach==='cues'?cues:manual

export class AssistHistory {
  constructor(){
    this.laps=[]
    this.highest=undefined
  }

  // Sample only immediately before a live simulation step. The crossing
  // step belongs to the outgoing lap. Menu edits alone never count.
  tick(race,input){
    if(race.countdown>0||race.finishTime!=null)return
    // Road steering and braking can now be selected independently of the
    // pilot. Count them only when the car actually uses its road controls.
    // Gearbox, ABS and traction control were never separate record classes.
    const pavementHelp=!race.player?.air&&input?.assist
    const lap=race.lap,value=pavementHelp?assisted:level(race)
    this.laps[lap]=Math.max(value,this.laps[lap]??manual)
    this.highest=Math.max(value,this.highest??manual)
  }

  get assisted(){
    return this.highest==null?undefined:this.highest===assisted
  }

  // Supply the race setup, plus a one-based lap number for a lap summary.
  // Never replace the driver's current settings with a past mode.
  classify(config,lap){
    const value=lap==null?this.highest:this.laps[lap]
    if(value==null)return {...config}
    return {...config,assist:value===assisted,
      approach:value===trim?'assist':value===cues?'cues':'manual'}
  }
}
