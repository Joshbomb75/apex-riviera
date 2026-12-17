// Use the same wrap-around speed envelope as the driving aids. A guide only,
// with no control authority. Reduce the suggested apex speed as grip drops.
export function nextCorner(track,race,p){
  const s=p.s-Math.floor(p.s/track.length)*track.length;
  let i=track.turns.findIndex(t=>t.end>s);
  const nextLap=i===-1;
  if(nextLap)i=0;
  const t=track.turns[i],distance=t.start-s+(nextLap?track.length:0);
  if(distance>Math.max(170,p.speed*5.5))return null;
  const grip=Math.sqrt(Math.min(1,Math.max(.46,Math.min(...p.grip)+.042)));
  const apex=(t.start+t.end)*.5;
  const speed=s=>race.surface?.weather?
    race.limitFor(p,s,Math.max(.4,Math.min(1,Math.min(...p.grip)+.015)))*p.pace:
    race.limitFor(p,s)*p.pace*grip;
  const apexSpeed=Math.min(94,speed(apex));
  const target=Math.round(apexSpeed*3.6);
  const early=speed(p.s+p.speed*.22);
  const brake=p.speed>early+.45&&p.speed*3.6>target+3;
  const range=distance>0?Math.ceil(distance/5)*5+' m':'In turn';
  const phase=brake?'Brake':distance>0?range:distance>-(t.end-t.start)/2?'Turn in':'Exit';
  return {number:i+1,range,side:t.dir>0?'Right':'Left',apexSpeed,target,brake,phase};
}

// The optional racing line and the unassisted speed warning must agree
// even when the driver reaches a planned acceleration zone too quickly.
export function brakeWarning(p, assist){
  return p.gear>0&&!p.pitting&&!assist&&p.speed>p.targetSpeed+.25&&p.brake<.36;
}
