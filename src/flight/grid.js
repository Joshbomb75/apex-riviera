// Keep the timing plane. The wings need room to unfold even when the
// whole field accelerates at the green. Only the out lap of a three-lap
// trial changes, leaving the two flying laps intact.
export const frontSlot=-6
const rowSpacing={canyon:16,fjord:19,orbit:15,dive:13}
export function standingRace(Race,options){
  const race=new Race(options)
  const spacing=rowSpacing[race.course]
  for(const c of race.cars){
    c.s=frontSlot-(race.cars.length-1-c.id)*spacing
    race.road.cars[c.id].s=c.s
  }
  race.gridStart=race.player.s
  race.alignGrid?.()
  return race
}

// A physical car behind the line sits on the end of the preceding lap.
// Before it has started, the next objective is launch, never the finish.
export function guideStation(race,distance){
  const s=race.player.s
  return race.gridStart<0&&s<0&&s>=race.gridStart-5?s:distance(s)
}

// Flight and Frostfjord still use one preferences slot. Their event keys
// distinguish venues. Put longer grid-to-flag times in separate tables so
// players can return to their original builds without mixing race lengths.
export function gridRecords(orbital,dive){
  const field=dive?'borealis':orbital?'earthrise':'flight'
  const id=field+(field==='flight'?'-grid-4':'-grid-2')
  return {id,slot:'riviera-'+id}
}
