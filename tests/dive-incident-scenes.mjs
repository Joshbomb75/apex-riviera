// The 4.11.1 Direct + Manual upper-channel comparison, extended from
// 90 to 360 ticks. Run on a new five-car DiveRace with assist disabled.
export function setupSubmerged(race,name){
  if(name!=='rear'&&name!=='clear')throw new Error('Unknown submerged scene '+name)
  race.countdown=0
  const [p,q]=race.cars
  for(const c of race.cars){
    Object.assign(c,{air:true,s:778-50*c.id,x:0,y:-18,gear:5,vz:-30,speed:30,
      heading:.012,route:1,gates:1,canopy:1,jets:1,deploy:1,covers:1,fins:1})
  }
  Object.assign(p,{x:.3,vx:1.7})
  Object.assign(q,{s:p.s-5.54,x:name==='rear'?-.75:-5,vz:-46,speed:46})
  // Release the stick for a quarter second before recentering. Turning
  // back immediately can steer across the rival in the clear control.
  return i=>({assist:false,manual:true,tc:false,abs:false,digital:false,throttle:.64,
    steer:i<90?.32:i<120?0:Math.max(-1,Math.min(1,-.45*p.x-.1*p.vx))})
}
