import {roadProximity} from './roadProximity.js';
import {driveCue} from './firstDrive.js';
import {speedUnit,speedValue,speedText,pitControl,pitLimit} from './speed.js';
import {showSignals} from './countdown.js';
import {raceMap} from './raceMap.js';
import {brakeWarning,nextCorner} from './coach.js';
import {standings,racePoints} from './weekend.js';
import {duration} from './session.js';
const el=id=>document.getElementById(id);
function print(id,msg){
  const n=el(id);
  if(n.textContent!==String(msg))n.textContent=msg;
}
function bar(id,f){el(id).style.width=Math.max(0,Math.min(100,100*f))+'%'}

// Limit ends at the yellow exit line. The game still steers the car
// until the release notice, including a wait for traffic at the merge.
function pitStatus(p,settings){
  if(p.pitPhase==='service')return 'Service  '+p.serviceLeft.toFixed(1)+' s';
  if(p.pitPhase==='queue')return p.pitServiced?'Pit exit   /   Wait':'Pit lane   /   Wait';
  if(p.pitPhase==='merge')return 'Pit exit   /   Auto merge';
  return 'Pit lane   /   '+pitLimit(settings);
}

export function createHud(track){
  const proximity=roadProximity();
  const drawMap=raceMap(el('hud'),el('map'));
  let drawReplay;
  let projectedOrders,lastOrder,guideTime=-1,guideUnits;
  const coach=el('coach');
  // Teach the gesture at a stop, never over the grid instructions. Once
  // the driver has used reverse, leave the normal turn cues alone.
  let reverseUsed=false,driven=false;
  function reverseHint(s,settings,pad){
    const p=s.player;
    if(p.pitting||s.countdown>0)return '';
    if(p.gear<0){
      reverseUsed=true;
      if(p.speed>.25)return 'Reverse';
      return settings.manual?'R  ·  Shift up for first':'R  ·  Throttle for first';
    }
    if(p.speed>2)driven=true;
    if(reverseUsed||p.speed>.25||!driven)return '';
    if(settings.manual)return p.gear>1?'Shift down to first for R':
      'Shift down for R  ·  '+(pad?'B':settings.key('KeyQ'));
    if(p.reverseReady)return 'Brake again for R';
    return p.reverseHeld?'Release brake, then brake again for R':'Brake twice for R';
  }
  function teach(s,settings,pad,wheel,stick){
    const cue=el('toast').hidden&&driveCue(s,settings,pad,wheel&&stick==null);
    coach.hidden=!cue;
    const gauge=coach.lastElementChild;
    gauge.hidden=!cue||cue[2]==null||!Number.isFinite(stick);
    if(!cue)return;
    if(cue[3])cue[0]+='  /  '+cue[3];
    coach.classList.remove('braking');
    if(!gauge.hidden){
      if(gauge.textContent)gauge.textContent='';
      gauge.style.setProperty('--aim',50+50*cue[2]+'%');
      gauge.style.setProperty('--stick',Math.round(50+50*Math.max(-1,Math.min(1,stick)))+'%');
    }
    for(let i=0;i<2;i++)if(coach.children[i].textContent!==cue[i])coach.children[i].textContent=cue[i];
  }
  function guide(s,settings){
    const p=s.player;
    if(!el('toast').hidden||s.countdown>0||p.pitting||p.gear<0||s.solo&&p.invalidLap&&p.speed<1){coach.hidden=true;return}
    const now=s.race.time;
    if(!coach.hidden&&now>=guideTime&&now-guideTime<.05&&guideUnits===settings.speedUnits)return;
    guideUnits=settings.speedUnits;
    guideTime=now;
    const turn=nextCorner(track,s.race,p);
    coach.hidden=!turn;
    if(!turn)return;
    coach.firstElementChild.textContent='T'+turn.number+'  /  '+turn.side;
    coach.children[1].textContent=settings.coach?turn.phase:turn.range;
    coach.lastElementChild.hidden=!settings.coach;
    coach.lastElementChild.textContent=speedText(turn.apexSpeed,settings);
    coach.classList.toggle('braking',settings.coach&&turn.brake);
  }
  function championship(s){
    const active=!!s.priorOrders;
    el('projection').hidden=!active;
    if(!active||s.countdown>0)projectedOrders=lastOrder=null;
    if(!active)return;
    if(s.countdown>0){
      print('liveLabel','Round '+(s.round+1)+' / '+s.rounds);
      print('liveRank','Grid P'+(s.grid.indexOf(0)+1));
      return;
    }
    print('liveLabel','Live title');
    const order=s.order.map(c=>c.id);
    // The round history contains driver IDs. Keeping the whole session here
    // would also keep its race surface alive behind the next event.
    if(projectedOrders===s.priorOrders&&lastOrder.every((id,i)=>id===order[i]))return;
    lastOrder=order;
    projectedOrders=s.priorOrders;
    const rounds=[...s.priorOrders,order];
    const rank=standings(rounds,rounds.length).findIndex(r=>r.id===0)+1;
    print('liveRank','P'+rank+'  /  +'+racePoints[order.indexOf(0)]+' pts');
  }
  function display(s,settings,pad,best,behind=false,wheel=false,stick=null){
    const {player:p,race,solo}=s;
    el('clock').hidden=s.stage==='freeDrive';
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
    print('stint',p.pitting?pitStatus(p,settings):
      s.pitsOpen&&p.pitRequested?'Box   /   '+s.nextCompound:(s.stage==='qualifying'?'Quali':s.stage==='practice'?'Practice':p.compound||'')+'   /   '+Math.round(100*Math.max(...p.wear))+'% wear');
    el('wingHealth').hidden=!p.wingDamage;
    if(p.wingDamage){
      const tip=Math.abs(p.wingLeft-p.wingRight)<.05?'Wing':p.wingLeft>p.wingRight?'Wing L':'Wing R';
      const action=(p.pitting?p.wingChange:p.pitRequested&&p.repairWing)?'Replace':'+'+race.wingDelta(p).toFixed(1)+' s/lap';
      print('wingHealth',tip+'  ·  '+action);
    }
    // A shift, radio call or lap split can occupy the ordinary message.
    // Retain the invalidation reason over the line for either session.
    const previous=race.time<s.lastLapUntil&&s.lastLapReason?'Last lap · '+s.lastLapReason:'';
    const recovered=race.time-race.recoveryTime<4;
    const notice=s.stage==='freeDrive'?'':solo?(p.invalidLap&&s.start!==null?'Lap invalid · '+s.lapReason:previous):
      [recovered?'Recovery +5 s':previous,p.warnings?'Limits '+p.warnings%3+'/3':'',
        p.penalty&&(!recovered||p.penalty>5)?'+'+p.penalty+' s total':''].filter(Boolean).join(' · ');
    const ruled=race.time<s.rulingUntil;
    el('ruling').hidden=!ruled;
    if(ruled)print('decision',s.decision);
    el('officials').hidden=!notice;
    print('officials',notice);
    championship(s);
    print('rank',s.stage==='freeDrive'?'Free':solo?'Solo':'P'+s.position); print('lap',s.lap);
    print('time',duration(s.elapsed));print('best',duration(best));
    el('dash').hidden=settings.view===0&&!behind;
    print('speedUnit',speedUnit(settings).toUpperCase());
    print('speed',speedValue(p.speed,settings));print('gear',p.gear<0?'R':p.gear);
    bar('tach',p.rpm);bar('throttle',p.throttle);bar('brake',p.brake);
    showSignals(s.onGrid?s.signal:'',pad,settings.key,wheel);
    const active=race.time<s.messageTime;
    if(s.countdown>0)driven=false;
    const lesson=s.stage==='firstDrive'||(s.stage==='freeDrive'&&s.waiting);
    // After a stationary recovery, teach acceleration before reverse.
    const help=lesson&&(s.stuck>.9||s.hints&&p.gear>0&&p.speed<4);
    const reverse=help?'':reverseHint(s,settings,pad);
    const brake=brakeWarning(p,settings.assist);
    const shift=p.shiftDenied>0?(p.gear<0?'Stop to shift':'Downshift blocked'):
      p.limiter&&p.gear>0&&p.gear<8?(pad?'Shift up  ·  A':'Shift up  ·  '+settings.key('KeyE')):'';
    const update=s.message===pitControl?pitControl+'   /   '+pitLimit(settings):s.message;
    const message=shift||(active?update:reverse||(brake?'Brake':''));
    el('toast').hidden=s.countdown>0||!message;
    el('toast').style.color=active||reverse?'':'#ff795e';
    print('toast',message);
    const visible=!behind&&settings.hud!==false&&!document.hidden&&!el('hud').hidden&&s.countdown<=0&&!s.waiting;
    const sides=proximity(race,p,visible);
    el('left').hidden=!(sides&1);el('right').hidden=!(sides&2);
    coach.classList.toggle('lesson',lesson);
    if(lesson)teach(s,settings,pad,wheel,stick);
    else guide(s,settings);
    drawMap(track,race);
  }
  // Keep the review map inside the film overlay. H, photo mode and menu
  // transitions then hide it together with the other replay controls.
  display.replay=race=>{
    proximity.reset();
    drawReplay??=raceMap(el('film'));
    drawReplay(track,race);
  };
  display.reset=()=>{
    proximity.reset();
    projectedOrders=lastOrder=null;
    guideTime=-1;
    driven=false;
    coach.classList.remove('lesson');
    coach.hidden=true;
  };
  return display;
}
