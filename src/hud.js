import {nextCorner} from './coach.js';
import {standings,racePoints} from './weekend.js';
import {duration} from './session.js';
const el=id=>document.getElementById(id);
function print(id,msg){
  const n=el(id);
  if(n.textContent!==String(msg))n.textContent=msg;
}
function bar(id,f){el(id).style.width=Math.max(0,Math.min(100,100*f))+'%'}

export function createHud(track){
  const circuit=new Path2D();
  const map=el('map').getContext('2d');
  const {minX,maxX,minZ,maxZ}=track.bounds;
  const zoom=Math.min(392/(maxX-minX),380/(maxZ-minZ));
  const point=s=>{
    const p=track.sample(s).pos;
    return [230+zoom*(p.x-(maxX+minX)*.5),220+zoom*(p.z-(maxZ+minZ)*.5)];
  };
  for(let i=0;i<track.length;i+=4)circuit.lineTo(...point(i));
  circuit.closePath();
  const grid=point(85);
  const lamps=Array.from(el('lamps').children);
  function drawMap(cars){
    map.clearRect(0,0,460,440);
    map.lineJoin='round';
    map.lineWidth=19;
    map.strokeStyle='#06202aab';map.stroke(circuit);
    map.lineWidth=8;
    map.strokeStyle='#fffffff2';map.stroke(circuit);
    map.fillStyle='#172129';
    map.fillRect(grid[0]-18,grid[1]-5,36,10);
    for(let i=cars.length-1;i>=0;i--){
      const c=cars[i],p=point(c.s);
      map.beginPath();
      map.arc(...p,i?9:15,0,2*Math.PI);
      map.fillStyle=i?'#ff993d':'#32f7ce';map.fill();
      map.lineWidth=i?3:5;map.strokeStyle='#091820';map.stroke();
    }
  }
  let projectedSession,lastOrder,mapRace,mapTime=-1,guideTime=-1;
  const coach=el('coach');
  function guide(s,settings){
    const p=s.player;
    if(!settings.coach||s.countdown>0||p.pitting||s.solo&&p.invalidLap&&p.speed<1){coach.hidden=true;return}
    const now=s.race.time;
    if(!coach.hidden&&now>=guideTime&&now-guideTime<.05)return;
    guideTime=now;
    const turn=nextCorner(track,s.race,p);
    coach.hidden=!turn;
    if(!turn)return;
    coach.firstElementChild.textContent='T'+turn.number+'  /  '+turn.side;
    coach.children[1].textContent=turn.phase;
    coach.lastElementChild.textContent=turn.target+' km/h';
    coach.classList.toggle('braking',turn.brake);
  }
  function championship(s){
    const active=!!s.priorOrders;
    el('projection').hidden=!active;
    if(!active)return;
    if(s.countdown>0){
      print('liveLabel','Round '+(s.round+1)+' / '+s.rounds);
      print('liveRank','Grid P'+(s.grid.indexOf(0)+1));
      projectedSession=null;
      return;
    }
    print('liveLabel','Live title');
    const order=s.order.map(c=>c.id);
    if(projectedSession===s&&lastOrder.every((id,i)=>id===order[i]))return;
    lastOrder=order;
    projectedSession=s;
    const rounds=[...s.priorOrders,order];
    const rank=standings(rounds,rounds.length).findIndex(r=>r.id===0)+1;
    print('liveRank','P'+rank+'  /  +'+racePoints[order.indexOf(0)]+' pts');
  }
  return (s,settings,pad,best)=>{
    const {player:p,race,solo}=s;
    el('position').firstElementChild.hidden=solo;
    el('laps').hidden=solo;
    print('field','/ '+race.cars.length);
    print('laps','/ '+s.totalLaps);
    const w=s.weather;
    el('weather').hidden=!w;
    if(w){
      print('skyPhase',w.phase);
      print('asphalt',w.trackTemp+' °C');
      print('forecast',w.forecast);
      print('boxAdvice',w.advice);
    }
    print('flap',w?.drsOff?'DRS off':p.drs?'DRS open':p.eligible?'DRS ready':'DRS');
    el('flap').className=p.drs?'open':p.eligible?'ready':'';
    bar('charge',p.energy??1);
    el('charge').className=p.deploying?'active':'';
    print('battery',(p.deploying?'Boost  ':'ERS  ')+Math.round(100*(p.energy??1))+'%');
    print('stint',p.pitting?(p.pitPhase==='service'?'Service  '+p.serviceLeft.toFixed(1)+' s':'Pit lane   /   60 km/h'):
      p.pitRequested?'Box   /   '+s.nextCompound:(s.stage==='qualifying'?'Quali':s.stage==='practice'?'Practice':p.compound||'')+'   /   '+Math.round(100*Math.max(...p.wear))+'% wear');
    el('wingHealth').hidden=!p.wingDamage;
    if(p.wingDamage){
      const tip=Math.abs(p.wingLeft-p.wingRight)<.05?'Wing':p.wingLeft>p.wingRight?'Wing L':'Wing R';
      const action=(p.pitting?p.wingChange:p.pitRequested&&p.repairWing)?'Replace':'+'+race.wingDelta(p).toFixed(1)+' s/lap';
      print('wingHealth',tip+'  ·  '+action);
    }
    const notice=p.invalidLap&&s.solo?'Lap invalid':p.penalty?'Penalty   +'+p.penalty+' s':p.warnings?'Limits   '+p.warnings:'';
    el('officials').hidden=!notice;
    print('officials',notice);
    championship(s);
    print('rank',s.position); print('lap',s.lap);
    print('time',duration(s.elapsed));print('best',duration(best));
    el('dash').hidden=settings.view===0;
    print('speed',Math.round(p.speed*3.6));print('gear',p.gear);
    bar('tach',p.rpm);bar('throttle',p.throttle);bar('brake',p.brake);
    el('signals').hidden=s.countdown<=0;
    lamps.forEach((lamp,i)=>lamp.classList.toggle('on',i<s.lights));
    print('hint',pad?'Hold RT to launch':'Hold '+settings.key('KeyW')+' to launch');
    const active=race.time<s.messageTime;
    const brake=!p.pitting&&!settings.assist&&p.speed>p.targetSpeed+.25&&p.brake<.36;
    const shift=p.shiftDenied>0?'Downshift blocked':p.limiter&&p.gear<8?(pad?'Shift up  ·  A':'Shift up  ·  '+settings.key('KeyE')):'';
    el('toast').hidden=!active&&!brake&&!shift;
    el('toast').style.color=active?'':'#ff795e';
    print('toast',shift||(active?s.message:'Brake'));
    let left=false,right=false;
    for(const car of race.cars){
      if(car===p)continue;
      const gap=race.gap(p,car);
      if(gap<3 && gap>-6 && Math.abs(car.x-p.x)<5){
        if(car.x<p.x)left=true;else right=true;
      }
    }
    el('left').hidden=!left;el('right').hidden=!right;
    guide(s,settings);
    // Repaint the map at most 30 times per simulation second while keeping
    // the speed, controls, flags and proximity warnings at display rate.
    if(mapRace!==race||race.time<mapTime||race.time-mapTime>=1/30-1e-6){
      drawMap(race.cars);
      mapRace=race;
      mapTime=race.time;
    }
  };
}
