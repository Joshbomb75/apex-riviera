import {raceMap} from './raceMap.js';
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
  const drawMap=raceMap(el('hud'),el('map'));
  const lamps=Array.from(el('lamps').children);
  let drawReplay;
  let projectedSession,lastOrder,guideTime=-1;
  const coach=el('coach');
  function guide(s,settings){
    const p=s.player;
    if(!el('toast').hidden||s.countdown>0||p.pitting||s.solo&&p.invalidLap&&p.speed<1){coach.hidden=true;return}
    const now=s.race.time;
    if(!coach.hidden&&now>=guideTime&&now-guideTime<.05)return;
    guideTime=now;
    const turn=nextCorner(track,s.race,p);
    coach.hidden=!turn;
    if(!turn)return;
    coach.firstElementChild.textContent='T'+turn.number+'  /  '+turn.side;
    coach.children[1].textContent=settings.coach?turn.phase:turn.range;
    coach.lastElementChild.hidden=!settings.coach;
    coach.lastElementChild.textContent=turn.target+' km/h';
    coach.classList.toggle('braking',settings.coach&&turn.brake);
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
  function display(s,settings,pad,best){
    const {player:p,race,solo}=s;
    el('field').hidden=solo;
    print('rankLabel',solo?'Session':'Position');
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
    print('rank',solo?'Solo':'P'+s.position); print('lap',s.lap);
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
    el('toast').hidden=s.countdown>0||!active&&!brake&&!shift;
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
    drawMap(track,race);
  }
  // Keep the review map inside the film overlay. H, photo mode and menu
  // transitions then hide it together with the other replay controls.
  display.replay=race=>{
    drawReplay??=raceMap(el('film'));
    drawReplay(track,race);
  };
  return display;
}
