import {seriesReview} from './seriesReview.js';
import {calendar,createSeason,eventFor,seasonStandings} from './championship.js';
import {racePoints} from './weekend.js';
import {drivers,duration} from './session.js';
import {preview,venueName} from './paddock.js';
import {circuits} from './circuits.js';

// A completed invalid lap replaces a grid. Leaving before the flag does not.
export const qualifyingBrief='One flying lap. Finishing replaces your grid. An invalid lap puts you last.';
export const qualifyingTime=q=>!q?'No time':q.time===null?'Invalid':duration(q.time);

const pad=n=>String(n).padStart(2,'0');
const weather=wet=>wet?'Night rain':'Sunny day';
const tone=id=>circuits.find(c=>c.id===id).accent;
const medal=p=>p===1?'gold':p===2?'silver':p===3?'bronze':'';
const heading=(left,right)=>'<header><small>'+left+'</small><small>'+right+'</small></header>';
const stats=entries=>'<section class="seasonStats">'+entries.map(([k,v])=>'<div><small>'+k+'</small><strong>'+v+'</strong></div>').join('')+'</section>';
const titles=['Mixed','Sunny day','Night rain'];
const trophy='<svg class="trophy" viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"><path d="M10 5H30V12Q30 27 20 27Q10 27 10 12Z M10 8H4Q4 20 12 20M30 8H36Q36 20 28 20M20 27V34M12 35H28"/><path fill="currentColor" stroke="none" d="M20 9L21.7 13L26 13.5L22.7 16.4L23.7 21L20 18.5L16.3 21L17.3 16.4L14 13.5L18.3 13Z"/></svg>';

function calendarBoard(s,icon,select=s.results.length){
  const rounds=calendar(s).map(({venue,wet},i)=>{
    const result=s.results[i],place=result?result.order.indexOf(0)+1:null;
    const current=i===select;
    const status=result?'P'+place:current?'Next':'—';
    return '<div class="calendarEntry '+(current?'current':'')+'" style="--tone:'+tone(venue)+'">'+
      '<small>'+pad(i+1)+'</small>'+preview(venue).outline+'<b>'+venueName(venue)+'</b>'+
      '<span>'+icon(wet?'rain':'sun')+weather(wet)+'</span><strong class="'+medal(place)+'">'+status+'</strong></div>';
  }).join('');
  return '<aside class="seasonBoard" id="calendar">'+heading('Season calendar',s.distance+' laps per race')+
    '<div class="weekendPlan">Practice <span>→</span> Qualifying <span>→</span> Race</div>'+rounds+
    '<footer>Race points <b>'+racePoints.join('　')+'</b></footer></aside>';
}
function championshipTable(s,table){
  const cells=rows=>rows.map(v=>'<span>'+v+'</span>').join('');
  const head=['Pos','Driver','Wins','Top 3','Poles','Gap','Pts'];
  return '<aside class="seasonBoard" id="classification">'+heading('Drivers',s.results.length+' / '+s.rounds+' rounds')+
    '<div class="driverLine labels">'+cells(head)+'</div>'+
    table.map(({id,wins,podiums,poles,points},i)=>'<div class="driverLine'+(id===0?' player':'')+'" data-id="'+id+'">'+
      '<strong class="'+(s.results.length?medal(i+1):'')+'">'+(s.results.length?pad(i+1):'–')+'</strong>'+
      '<b>'+drivers[id]+'</b>'+cells([wins,podiums,poles,i&&points!==table[0].points?'−'+(table[0].points-points):'—'])+
      '<strong class="driverPoints">'+points+'</strong></div>').join('')+
      '<footer>Race points <b>'+racePoints.join('　')+'</b></footer></aside>';
}
function seasonRecord(r){
  const head=['Pos','Driver','Grid','Time','Pts'];
  return '<aside class="seasonBoard" id="roundRecord">'+heading('Classification',weather(r.wet))+
    '<div class="resultLine labels">'+head.map(v=>'<span>'+v+'</span>').join('')+'</div>'+
    r.order.map((id,i)=>'<div class="resultLine'+(!id?' player':'')+'"><strong class="'+medal(i+1)+'">'+pad(i+1)+'</strong>'+
      '<b>'+drivers[id]+'</b><span>P'+(r.grid.indexOf(id)+1)+'</span><span>'+(r.times[id]?duration(r.times[id]):'On track')+'</span><strong>'+racePoints[i]+'</strong></div>').join('')+
    '<footer><span>Race winner</span><b>'+drivers[r.order[0]]+'</b></footer></aside>';
}

// The season remains live while editing a replacement. A player can back out
// without losing the current qualifying grid or previous race classifications.
export function seasonMenus({panel,icon,row,home,returnToSeries=home,current,begin,launch,tyre,cycleTyre,pitKey=()=>'X'}){
  const review=seriesReview(hub,standings,archive);
  let draft=null;
  const leave=()=>home();
  const homeLink=['Main menu',leave,'back'];
  function setup(i=0){
    const choice=(name,key,choices,labels,index,help)=>{
      const pos=choices.indexOf(draft[key]);
      return [name,d=>{draft[key]=choices[(pos+d+choices.length)%choices.length];setup(index)},null,labels[pos],help];
    };
    const start=()=>{begin(draft);draft=null;hub()};
    const confirm=()=>panel('replaceSeason','Start over?','Championship',[
      ['Keep season',()=>setup(3),'back'],['Replace season',start,'retry']
    ],'','This will replace the saved championship, including all its results. The Riviera Cup is separate.');
    const items=[
      choice('Calendar','rounds',[6,3],['6 rounds','3 rounds'],0,'One or two weekends at each road circuit. Practice and qualifying are optional.'),
      choice('Race distance','distance',[3,9],['3 laps','9 laps'],1,'Longer races reward careful tyre use and pit strategy.'),
      choice('Weather','weather',['mixed','dry','wet'],titles,2,'Mixed includes sunny days and rainy nights. Conditions stay the same through each weekend.'),
      ['Start season',current()?confirm:start,'race',undefined,'Practice and qualifying are optional. Race results and grid positions save automatically.'],
      current()?['Back',()=>hub('New season'),'back']:homeLink
    ];
    const first=eventFor(draft);
    panel('championship','Championship','New season   /   7 drivers',items,calendarBoard(draft,icon)+
      row('Round 1 of '+draft.rounds,venueName(first.venue),true),'Choose your calendar and race conditions.',i);
  }
  function hub(i=0){
    const s=current();
    if(!s){draft=createSeason();setup();return}
    draft=null;
    const next=eventFor(s),n=s.results.length,table=seasonStandings(s);
    const rank=1+table.findIndex(r=>!r.id),me=table[rank-1];
    const items=[];
    if(next)items.push(['Race weekend',()=>round(),'race',undefined,'Next up  ·  '+venueName(next.venue)+'  /  '+weather(next.wet)+
      (s.qualifying?'  /  Grid P'+(s.qualifying.grid.indexOf(0)+1):'')]);
    items.push(['Standings',()=>standings(),'trophy',undefined,'Compare points, wins, podiums and poles across the field.']);
    if(n)items.push(['Round results',()=>archive(n-1),'time',undefined,'Review your lap times, starts, finishes and strategy.']);
    items.push(['New season',()=>{draft=createSeason();setup()},'retry',undefined,'Choose another calendar. Your current season stays saved until you confirm.'],homeLink);
    if(typeof i==='string')i=items.findIndex(item=>item[0]===i);
    const winner=next?'':'<div class="seasonWinner">'+trophy+'<div><small>Drivers’ champion</small><b>'+drivers[table[0].id]+'</b></div><strong>'+table[0].points+' pts</strong></div>';
    panel('championship',next?'Championship':rank===1?'Champion':'Season complete',
      next?'Round '+pad(n+1)+' of '+pad(s.rounds)+'   /   '+venueName(next.venue):'Final standings   /   '+n+' races',
      items,calendarBoard(s,icon)+winner+
      stats([['Your rank',n?'P'+rank:'—'],['Points',me.points],['Podiums',me.podiums]])+
      row('Rounds complete',n+' / '+s.rounds),'Return to the main menu.',i);
  }
  function standings(back){
    const s=current(),table=seasonStandings(s);
    const rank=table.findIndex(r=>!r.id),me=table[rank],gap=rank?table[0].points-me.points:me.points-table[1].points;
    const summary=s.results.length?(rank?'Gap to first':'Lead'):'First race';
    const n=s.results.length;
    const rows=row(summary,n?gap+' pts':venueName(eventFor(s).venue),true)+
      row('Best result',n?'P'+Math.min(...me.places):'—')+row('Points available',(s.rounds-n)*racePoints[0]);
    panel('standings','Standings','Championship   /   '+(eventFor(s)?'Season progress':'Final results'),review.table(n,back),
      championshipTable(s,table)+rows,'Ties go to the driver with more wins, then more second places and so on. Equal records use the latest finish.');
  }
  function archive(index,back,focus=0){
    const s=current(),r=s.results[index],count=s.results.length;
    const detail=stats([['Grid','P'+(1+r.grid.indexOf(0))],['Finish','P'+(1+r.order.indexOf(0))],['Points','+'+racePoints[r.order.indexOf(0)]]])+
      row('Practice best',duration(r.practice))+row('Qualifying',duration(r.qualifying))+row('Best race lap',duration(r.bestLap),true)+
      row('Pit stops',r.stops)+row('Penalty','+'+r.penalty+' s')+
      (r.penalty?row('Raw time',duration(r.times[0]-r.penalty))+row('Adjusted',duration(r.times[0]),true):'');
    panel('archive',venueName(r.venue),'Round results   /   '+weather(r.wet),review.rounds(index,count,back),
      seasonRecord(r)+detail,(count>1?'Use left and right to review races. ':'')+
      'Times include penalties. Drivers listed as “On track” are ranked by progress.',focus);
  }
  function round(i=0){
    const s=current(),next=eventFor(s);
    if(!next)return hub();
    const q=s.qualifying,grid=q?q.grid.indexOf(0)+1:7;
    const info=row('Practice best',duration(s.practice))+row('Qualifying',qualifyingTime(q))+
      row('Starting position','P'+grid,true);
    const items=[
      ['Practice',()=>launch('practice'),'go',undefined,'Clean best saves at the line. Pause to leave or set Racing line in Settings → Driving aids.'],
      ['Qualifying',()=>launch('qualifying'),'time',undefined,qualifyingBrief],
      ['Start race',()=>launch('race'),'race',undefined,'Start from P'+grid+' on '+(next.wet?'Wet':tyre())+' tyres. Press '+pitKey()+' or D-pad right to request a stop.']
    ];
    if(!next.wet)items.push(['Start tyres',d=>{cycleTyre(d);round(3)},null,tyre(),'Soft has the most grip. Hard lasts longer in a nine-lap race.']);
    items.push(['Championship',()=>hub(),'back',undefined,'Return to the season calendar.']);
    panel('round',venueName(next.venue),'Round '+pad(s.results.length+1)+'   /   '+weather(next.wet)+'   /   '+s.distance+' laps',
      items,preview(next.venue).text+info,'',i);
  }
  function back(){
    if(draft&&current())hub('New season');
    else{draft=null;returnToSeries()}
  }
  return {hub,round,back};
}
