import {photo} from '../photo.js';
import {mechanismFraming} from '../photoLens.js';
import {EventRumble} from './rumble.js';
import {disarmReverse} from './ground.js';
import {approaches,eventKey} from './approach.js';
import {followsRoad,needsChoice,syncGuidance,guidanceOptions,guidanceIndex,chooseGuidance,approachLabels,drivingMode} from './guidance.js';
import {DiveRace} from '../dive/race.js';
import * as strait from '../dive/course.js';
import {DiveAudio} from '../dive/audio.js';
import {diveHud} from '../dive/hud.js';
import {createDiveGraphics} from '../dive/render.js';
import {LapTest,lapReport} from './lapTest.js';
import {Benchmark} from '../benchmark.js';
import {performanceReport} from '../report.js';
import {OrbitRace} from '../orbit/race.js';
import {launch,landing,gates as orbitalGates,length as orbitalLength} from '../orbit/course.js';
import {OrbitAudio} from '../orbit/audio.js';
import {orbitHud} from '../orbit/hud.js';
import {createOrbitGraphics} from '../orbit/render.js';
import {CanyonRace} from './race.js';
import {flightCourse} from './course.js';
import {nextSpeed} from '../replayControls.js';
import {exportResults,exportButton} from '../exports.js';
import {FlightReplay} from './replay.js';
import {createFlightGraphics} from './render.js';
import {instruments} from './instruments.js';
import {FlightAudio} from './audio.js';
import {DiveGhost} from '../tour/trace.js';
import {step,duration} from '../session.js';
import {object,readSlot,writeProgress} from '../storage.js';

const station={name:'Earthrise',launch,landing,length:orbitalLength,gates:orbitalGates};
const defaults={course:'canyon',approach:'manual',wet:false,assist:true,followRoad:true,solo:false,laps:1,view:1};
const views=['Cockpit','Chase','T-cam'];
const clamp=(x,min,max)=>Math.max(min,Math.min(max,x));
const row=(name,value)=>'<div class="row"><span>'+name+'</span><b>'+value+'</b></div>';
const presets=['wet','assist','solo','laps','view'];
const eventLimit=16*1024;
export function restoreEvent(slot,orbital,dive,storage){
  const config={...defaults,view:orbital||dive?0:1},records={};
  try{
    const data=readSlot(storage??localStorage,slot,eventLimit);
    const saved=object(data?.config)?data.config:{};
    config.followRoad=followsRoad(saved);
    if(saved.course==='fjord')config.course='fjord';
    if(approaches.includes(saved.approach))config.approach=saved.approach;
    if(config.followRoad===false)config.assist=false;
    for(const k of presets){
      const v=saved[k];
      if(k==='view'?[0,1,2].includes(v):k==='laps'?[1,3].includes(v):typeof v==='boolean')config[k]=v;
    }
    // 1.9 stored a forced solo field. Keep its records and other choices,
    // but introduce the full grid once, until a driver picks a field.
    if(dive&&saved.hasField!==true)config.solo=false;
    // Old records encode weather, guidance, field and laps. Only Direct
    // times with active approach trim can carry the -land suffix.
    if(object(data?.records))for(const [k,t] of Object.entries(data.records)){
      if(!/^(?:fjord-)?[01](?:[01][01][13]|0[01][13]-land)$/.test(k)||!Number.isFinite(t))continue;
      const ms=Math.round(t*1000);
      if(ms>0&&Number.isSafeInteger(ms))records[k]=t;
    }
  }catch{}
  if(orbital){config.wet=false;config.course='orbit'}
  return {config,records};
}

// The driver retains the same controls on the ground and in the air.
// Pull the left stick back to climb. A wheel can use its two paddles.
export function flightInput(input,pad,analog,keys,deadzone){
  const y=pad?.axes[1]||0;
  const pitch=Math.sign(y)*Math.max(0,Math.abs(y)-deadzone)/(1-deadzone);
  const up=keys.has('KeyE')||analog?.upshift,down=keys.has('KeyQ')||analog?.downshift;
  return {steer:input.steer,brake:input.brake,throttle:input.throttle,digital:input.digital,wheel:input.wheel,
    pitch:up||down?Number(!!up)-Number(!!down):pitch};
}

export function flightEvent({graphicsLost=()=>false,settings,key,panel,home,onStart,swap,activate,keys,orbital=false,dive=false}){
  const slot=dive?'riviera-borealis-19':orbital?'riviera-earthrise-16':'riviera-flight-11';
  const {config,records}=restoreEvent(slot,orbital,dive);
  if(dive){
    config.course='dive';
    config.hasField=true;
  }
  const hud=dive?diveHud():orbital?orbitHud():instruments();
  const rumble=new EventRumble();
  const sound=dive?new DiveAudio():orbital?new OrbitAudio():new FlightAudio();
  const Race=dive?DiveRace:orbital?OrbitRace:CanyonRace;
  const create=dive?createDiveGraphics:orbital?createOrbitGraphics:createFlightGraphics;
  const indicator=document.getElementById('flightSample');
  const thrust={steer:0,pitch:0,throttle:1,brake:0,digital:true};
  let sample=null,survey=null;
  let race,graphics,clip,replay,acc=0,hidden=false,saved=true,record=false;
  const route=()=>dive?{...strait,name:'Borealis Sound'}:orbital?station:flightCourse(config.course);
  const fjord=()=>config.course==='fjord';
  const lighting=()=>orbital?'station':config.wet?(dive?'aurora':'wet'):'day';
  function decorate(){
    const {dataset}=document.getElementById('panel');
    dataset.course=config.course;
    dataset.condition=lighting();
  }
  const personal=(options=config)=>duration(records[eventKey(options)]);
  const conditions=()=>dive?(config.wet?'Aurora':'Polar day'):orbital?'Orbital station':config.wet?'Night rain':'Sunny day';
  const finalName=dive?'slipway':orbital?'dock':'runway';
  const landingAssist=()=>!config.assist&&config.approach==='assist';
  const finalHint=()=>config.approach==='assist'?
    'After the last gate, centre the stick to line up with the '+finalName+'. Push firmly to override. Separate best time.':
    config.approach==='cues'?'Final approach prompts only. You control the car and keep your Manual record.':
    dive?'Control the fins yourself. Choose Cues for alerts or Assist for steering and pitch correction.':
    orbital?'Line up over the deck at racing speed. Keep the nose straight and cancel sideways drift.':
    'Fly the approach yourself. The distance counts down to the end of the landing zone.';
  const hint=()=>landingAssist()?finalHint():dive?(config.assist?'Hold '+key('KeyW')+' or RT. Stay shallow or tap '+key('KeyQ')+' underwater to pass in the deep current.':
    'Follow the depth cues. Use '+key('KeyE')+' to rise, '+key('KeyQ')+' to dive. Brake early after the ramp.'):config.assist?'Hold '+key('KeyW')+' or RT. Keep steering and pitch neutral for a guided first lap.':
    orbital?'Steer even while coasting. Fly through all three rings and line up over the deck at racing speed.':
    'Clear each ring. Aim for the touchdown marks and land before the end stripe.';
  let round=null,trace=null;
  function startRound(request,award,done){
    // Temporary tour settings must never replace the standalone event.
    round={original:{...config},award,done};
    Object.assign(config,request,{approach:'manual'});
    start(false);
  }
  function surveyLap(options,number,done){
    survey={original:{...config},number,done};
    Object.assign(config,options,{assist:true,solo:false,view:0,laps:1});
    start('lap');
  }
  function completeSurvey(rows,message=''){
    const {original,done}=survey;
    survey=null;
    leave();
    Object.assign(config,original);
    done(rows,message);
  }
  function save(){
    if(round||survey||focused)return;
    syncGuidance(config,settings.assist);
    try{writeProgress(localStorage,slot,{config,records},eventLimit);saved=true}catch{saved=false}
  }
  // Previewing a circuit in the picker must not replace the saved choice.
  const courseId=id=>dive?'dive':orbital?'orbit':id==='fjord'?'fjord':'canyon';
  const depthTip=()=>'Automatic gears. Use '+key('KeyQ')+' / '+key('KeyE')+' or the shift paddles to dive and rise.';
  function summary(id){
    const preview={...config,course:courseId(id)};
    syncGuidance(preview,settings.assist);
    return {conditions:conditions(),lighting:lighting(),best:personal(preview),field:config.solo?'Solo':'5 cars',
      controls:dive?depthTip():null,format:preview.assist?'Assisted':'Direct',distance:config.laps===1?'1 lap':'3 laps'};
  }
  function cycleWeather(){
    if(orbital)return;
    config.wet=!config.wet;
    save();
  }
  function selectCourse(id,launch=false){
    config.course=courseId(id);
    syncGuidance(config,settings.assist);
    if(launch)launchEvent(true);
    else menu();
  }
  // A targeted run borrows the same camera and weather as that event.
  // Restore the selected event even if the test exits during loading.
  let focused=null;
  function measure(id,test,done){
    focused={original:{...config},done};
    config.course=courseId(id);
    start(test);
  }
  // Both Start buttons pass through here. A Tour or a graphics test borrows
  // its own settings and never resolves a standalone preference.
  function launchEvent(quick=false){
    if(!needsChoice(config,settings.assist)){start(false);return}
    const choose=index=>{
      // Commit this choice with the rest of the setup after the first draw.
      chooseGuidance(config,index,settings.assist);
      start(false);
    };
    const scope=orbital||dive?route().name:'Canyon Flight + Frostfjord';
    panel('guidance','Choose guidance',scope,[
      ['Follow road settings',()=>choose(0),'go',undefined,'Start in Direct with Manual approach. Future starts follow your road assist setting.'],
      ['Keep Assisted',()=>choose(2),'go',undefined,'Start with guidance on, even when road assists are off. Change this later in Race setup.'],
      ['Back',()=>quick?home(true):menu(),'back',undefined,'Return without changing your saved settings.']
    ],row('Road braking & steering','Off')+row('Saved guidance','Assisted'));
    decorate();
  }
  function menu(index=0,error=''){
    syncGuidance(config,settings.assist);
    const items=[];
    const change=(k,values,index=items.length)=>dir=>{
      if(k==='approach')config.followRoad=false;
      config[k]=values?values[(values.indexOf(config[k])+dir+values.length)%values.length]:!config[k];
      save();menu(index);
    };
    const {length,name,gates}=route();
    items.push(['Start event',()=>launchEvent(),'go',undefined,error||(dive?depthTip():hint())]);
    items.push(['Field',change('solo'),null,config.solo?'Solo':'5 cars','Race four rivals or practise alone. Each field has its own records.']);
    items.push(['Distance',change('laps',[1,3]),null,config.laps===1?'1 lap':'3 laps',dive?'Each lap combines a dive, the wet hairpin and a run along the seawall.':'Each lap combines one flight with a road section.']);
    if(!orbital)items.push(['Conditions',change('wet'),null,conditions(),dive?'Drive in polar daylight or follow the station lights under the aurora.':'Night rain reduces grip on the road and strengthens crosswinds.']);
    const guidanceRow=items.length,choice=guidanceIndex(config);
    const scope=orbital||dive?'':'Both flights share this. ';
    const guideHelp=config.followRoad?'Road assist on gives Assisted. Off gives Direct + Manual.':
      config.assist?'Assisted guides steering and speed regardless of your road setting.':
      'Steer and control pitch yourself. Approach sets help for the final section.';
    items.push(['Guidance',dir=>{
      chooseGuidance(config,(choice+dir+guidanceOptions.length)%guidanceOptions.length,settings.assist);
      save();menu(guidanceRow);
    },null,guidanceOptions[choice],scope+guideHelp]);
    if(!config.assist)items.push(['Approach',change('approach',approaches),null,
      approachLabels[config.approach],finalHint()]);
    items.push(['Camera',change('view',[0,1,2]),null,views[config.view],dive?'Watch the pressure canopy from inside or see the waterjets and fins unfold in chase view.':orbital?'See the canopy seal from the cockpit or watch the jets swing out in chase view.':'Chase shows the wing deployment. You can change views throughout the race.']);
    const controls=dive?'Dive controls':'Flight controls';
    items.push([controls,help,'help',undefined,'Review the controls and guidance for '+name+'.'],
      ['Back',()=>home(),'back',undefined,'Return to circuit selection.']);
    panel('hangar',name,(dive?'Arctic Grand Prix':orbital?'Orbital station':'Flight')+'   /   '+(length/1000).toFixed(2)+' km   /   '+gates.length+' gates',items,row('In use',drivingMode(config))+row('Best event',personal()),'',index);
    decorate();
    document.getElementById('panel').classList.toggle('assisted',config.assist);
    if(!saved)document.getElementById('note').textContent='Storage unavailable. Choices and times last only for this session.';
  }
  function briefing(){menu((orbital?5:6)+Number(!config.assist))}
  function help(){
    const lines=[
      ['Throttle / brake',key('KeyW')+' / '+key('KeyS')+'   ·   RT / LT'],
      ['Reverse on road','Stop, release brake, brake again'],
      [dive?'Steer / fins':orbital?'Steer / jets':'Steer / bank',key('KeyA')+' / '+key('KeyD')+'   ·   Left stick or wheel'],
      [dive?'Rise':'Climb',key('KeyE')+'   ·   Pull left stick or upshift'],
      [dive?'Dive':'Descend',key('KeyQ')+'   ·   Push left stick or downshift'],
      ['Look around','Right stick'],
      ['View / recover',key('KeyC')+' / '+key('KeyR')+'   ·   Y / X'],
      ['Hide HUD / pause',key('KeyH')+' / Esc   ·   D-pad left / Start']
    ];
    const finalInstructions=landingAssist()?
      (dive?'Let the fins guide you up to the slipway.':orbital?'The jets line you up over the deck.':'Keep speed up while the wings level for touchdown.'):
      (dive?'Follow the depth cues up to the ramp.':orbital?'Line up over the deck, stop sideways drift and land at racing speed.':'Level the wings and touch down before the end stripe.');
    panel('flightHelp',dive?'Dive controls':'Flight controls',route().name+(dive?'   /   Briefing':'   /   Pilot briefing'),[
      ['Back',briefing,'back']
    ],lines.map(([l,r])=>row(l,r)).join('')+
      (dive?'<p>Hold throttle down the slipway. The canopy seals and the wheels retract. Take the first gate at 18 m.</p>'+
      '<p>Stay at 18 m for the mint Ice Slot. For the amber Current Channel, tap Dive before gate one in Assisted. In Direct, dive at gate one to 50 m, then climb to 18 m for the merge. '+finalInstructions+' Brake before the wet hairpin.</p>':
      orbital?'<p>Launch at 160 km/h or more. The jets extend automatically. The white chevron marks your nose. The mint circle shows where you’re going.</p>'+
      '<p>In Direct, steer to fire the side jets, even while coasting. Clear all three gates. '+finalInstructions+' Watch for the Turn 1 brake marker on the road.</p>':
      fjord()?'<p>Reach 188 km/h. Follow the gates left, right, then left. Keep both wing tips inside each ring. Watch the crosswind and allow room behind another car.</p>'+
      '<p>'+finalInstructions+' Brake for the left sweeper, follow the viaduct through the double bend and slow down for the last hairpin.</p>':
      '<p>Stay straight and reach 188 km/h before the ramp. The wings extend automatically. Clear both rings with both wing tips.</p>'+
      '<p>In Direct, tap climb as you leave the ramp, then aim right and left. '+finalInstructions+'</p>'),
      dive?(config.assist?'Recovery keeps the clock running. Only clean events set records.':finalHint()):
        key('KeyR')+' or X retries from your last ring in flight. The clock runs on. Only clean events set records.');
    decorate();
  }
  function start(test){
    sound.start();
    swap('Preparing '+route().name,async canvas=>{
      graphics=create(canvas,{...settings,golden:false,course:config.course,wet:config.wet,view:config.view,tear:0});
      await graphics.prepare?.();
      if(graphicsLost())return;
      if(test)runTest(test);else restart();
      graphics.draw(0,race,config.view);
      // A failed shader warmup or first draw must keep the last playable race.
      if(!test&&!round){
        save();
        onStart?.(config.course);
      }
    },failed);
  }
  function stopTest(){
    sample?.dispose();
    sample=null;
    indicator.hidden=true;
  }
  function runTest(test){
    stopTest();
    const renderer=graphics.renderer;
    const labels=dive?['Water entry','Under ice','Resurfacing','Coast road']:orbital?['Launch deck','Zero-g','Docking','Station bend']:['Takeoff','Flight','Landing','Road']
    sample=test==='lap'?new LapTest(renderer.getContext(),settings.goal,route(),labels):new Benchmark(renderer.getContext(),settings.goal);
    sample.kind=test;
    sample.width=renderer.domElement.width;
    sample.height=renderer.domElement.height;
    race=new Race({...config,assist:true,solo:false,laps:1});
    race.countdown=0;
    clip=null;
    hidden=false;
    indicator.hidden=false;
    resume();
  }
  function testResult(){
    if(sample.incomplete){returnToMenu(sample.incomplete);return}
    const test=sample.kind,full=test==='lap';
    const stats=sample.result();
    if(survey){completeSurvey(stats);return}
    stopTest();
    sound.mute();hud.hide();keys.clear();
    const prefs={...settings,view:config.view,wet:config.wet,eventName:route().name,golden:false,orbital};
    const {statsHtml,advice}=full?lapReport(stats,prefs,graphics.renderer.domElement,conditions(),views[config.view]):performanceReport(stats,prefs,graphics.renderer.domElement,views[config.view]);
    const csv=exportResults([{name:route().name,label:conditions(),stats:full?stats.at(-1):stats,
      sectors:full?stats.slice(0,-1):[]}],prefs,graphics.renderer.domElement,views[config.view]);
    panel('skyReport',full?'Full lap':'Test flight',(full?'Section times':'20 second sample')+'   /   '+settings.goal+' FPS target',[
      ['Run again',()=>runTest(test),'retry'],exportButton(csv),['Back',exit,'back']
    ],statsHtml,advice);
    document.getElementById('panel').classList.add('benchmark');
    if(full)document.getElementById('panel').classList.add('comparison');
  }
  function restart(){
    race=new Race(config);
    race.tourRound=!!round;
    trace=dive?new DiveGhost(race,!!round):null;
    clip=new FlightReplay();
    clip.record(race);
    record=false;hidden=!settings.hud;
    resume();
  }
  function resume(){
    disarmReverse(race);
    replay=null;acc=0;
    sound.start();
    activate('sky');
  }
  function leave(){
    photo.close();
    stopTest();
    hud.hide();
    rumble.stop();sound.dispose();
    graphics?.dispose();
    if(trace)document.getElementById('diveDelta')?.remove();
    graphics=clip=race=replay=trace=null;
  }
  function failed(){returnToMenu('Unable to load this course. Try a lower graphics preset.')}
  function exit(){returnToMenu('')}
  function returnToMenu(message){
    if(survey){completeSurvey(null,message);return}
    leave();
    if(focused){
      const {original,done}=focused;
      focused=null;
      Object.assign(config,original);
      swap('Returning to graphics',()=>done(message),null,true);
      return;
    }
    const event=round;
    if(event){Object.assign(config,event.original);round=null}
    swap('Returning to the paddock',()=>event?event.done(message):menu(0,message),null,true);
  }
  function pause(){
    if(sample){exit();return}
    disarmReverse(race);
    replay=null;
    photo.close();
    hud.hide();rumble.stop();sound.mute();keys.clear();
    if(race.finishTime!==null){results();return}
    panel('skyPause','Paused',route().name+'   /   '+conditions(),[
      ['Resume',resume,'go'],['Restart',restart,'retry'],
      ...(clip.end-clip.start>.25?[['Instant replay',watch,'film']]:[]),
      [round?'World Tour':'Leave event',exit,'back']
    ],row('Guidance',drivingMode(race))+row('Lap',race.lap+' / '+race.totalLaps)+row('Time',duration(race.time))+
      (round?'':row('Event record',race.player.resets?'Ineligible after recovery':'Eligible')),hint());
  }
  function finish(){
    trace?.save();
    if(round){
      round.receipt=round.award(race);
      results();
      return;
    }
    const id=eventKey(config);
    if(!race.player.resets&&(!records[id]||race.finishTime<records[id])){
      records[id]=race.finishTime;record=true;
    }
    save();
    results();
  }
  function results(){
    hud.hide();rumble.stop();sound.mute();keys.clear();
    const headline=config.solo?'Event complete':'P'+race.position+'  /  '+race.cars.length;
    const status=!saved?'Storage unavailable. This time is kept in memory.':race.player.resets?'Recovered '+race.player.resets+(race.player.resets===1?' time':' times')+'. Complete a clean event to set a record.':
      record?'New personal best for this field, distance, weather and guidance level.':'All gates cleared on every lap.';
    const replayButton=['Watch replay',watch,'film'];
    const buttons=round?[['World Tour',exit,'trophy'],replayButton]:
      [replayButton,['Race again',restart,'retry'],['Leave event',exit,'back']];
    panel('skyResults',headline,route().name+'   /   '+conditions(),buttons,
      row('Event time',duration(race.finishTime))+(round?'':row('Best event',personal()))+
      race.laps.map((t,i)=>row('Lap '+(i+1),duration(t))).join('')+(trace?.report(row)??''),
      round?.receipt??status);
  }
  function watch(){
    sound.start();
    replay={clip,time:clip.start,view:1,speed:1,paused:false,hidden:false,frame:{}};
    activate('skyReplay');
  }
  function press(mode,code,padUsed=false){
    if(sample){if(code==='Escape'||code==='KeyP')exit();return}
    if(mode==='skyReplay'){
      const r=replay;
      if(code==='Escape'||code==='KeyP'){pause();return}
      if(code==='KeyF'){
        r.paused=true;
        sound.mute();
        const p=clip.at(r.time).player;
        const kind=dive?'dive':orbital?'orbit':'flight';
        photo.open(padUsed,kind==='flight'?p.deploy:0,
          r.view===4?mechanismFraming(kind,p,innerWidth/innerHeight):null);
        return;
      }
      if(code==='KeyH')r.hidden=!r.hidden;
      if(code==='Space'){
        if(r.paused&&r.time===clip.end)r.time=clip.start;
        r.paused=!r.paused;
        if(r.paused)sound.mute();else sound.start();
      }
      if(code==='Enter')r.speed=nextSpeed(r.speed);
      if(code==='KeyC')r.view=(r.view+1)%5;
      if(code==='ArrowLeft'||code==='ArrowRight'){
        sound.mute();
        r.time=clamp(r.time+(code==='ArrowLeft'?-3:3),clip.start,clip.end);
      }
      return;
    }
    if(code==='Escape'||code==='KeyP')pause();
    else if(code==='KeyR')race.recover();
    else if(code==='KeyC'){config.view=(config.view+1)%3;save()}
    else if(code==='KeyH')hidden=!hidden;
  }
  function frame(dt,input,padUsed,refresh,delta=dt,pad){
    if(replay){
      if(!replay.paused){
        replay.time+=dt*replay.speed;
        if(replay.time>=clip.end){replay.time=clip.end;replay.paused=true;sound.mute()}
      }
      // Keep a stable race identity between cuts so the temporal AA history
      // survives consecutive frames. Seeks reset it via the renderer clock.
      if(!replay.paused||refresh||replay.lastTime!==replay.time||replay.lastView!==replay.view){
        Object.assign(replay.frame,clip.at(replay.time));
        if(!replay.paused)sound.update(dt,replay.frame,replay.view,settings.volume/100,replay.speed);
        graphics.draw(dt,replay.frame,replay.view);
        replay.lastTime=replay.time;
        replay.lastView=replay.view;
      }
      hud.showReplay(replay,replay.hidden,padUsed);
      return;
    }
    if(!input){if(refresh)graphics.draw(0,race,config.view);return}
    if(sample){
      const canvas=graphics.renderer.domElement;
      if(sample.width!==canvas.width||sample.height!==canvas.height)runTest(sample.kind);
      if(sample.update(delta,race)){testResult();return}
      indicator.textContent=sample.kind==='lap'?sample.status(race):'Test flight   /   '+Math.ceil(22-sample.elapsed)+' s';
      if(survey)indicator.textContent=survey.number+' / 7   '+route().name+'   /   '+indicator.textContent;
      if(sample.kind==='lap'&&!sample.ready){
        graphics.draw(dt,race,config.view);
        return;
      }
      input=thrust;
    }
    acc+=dt;
    while(acc+1e-10>=step&&race.finishTime===null){
      race.tick(step,input);
      trace?.tick(race);
      clip?.record(race);
      acc-=step;
    }
    trace?.pose(race,!hidden);
    if(!sample)rumble.update(pad,race.player,performance.now(),settings.rumble);
    sound.update(dt,race,config.view,settings.volume/100);
    sample?.beginFrame(race);
    graphics.draw(dt,race,config.view,sample?null:pad);
    sample?.endFrame();
    hud.drive(race,config.view,hidden,padUsed,key,graphics.camera);
    trace?.show(race);
    if(!sample&&race.finishTime!==null)finish();
  }
  return {interrupt(){stopTest();rumble.stop();sound.dispose()},menu,selectCourse,cycleWeather,measure,summary,briefing,surveyLap,startRound,home,press,exit,pause,resume,frame,failed,get course(){return config.course},get active(){return !!graphics},get replayRunning(){return !!replay&&!replay.paused}};
}
