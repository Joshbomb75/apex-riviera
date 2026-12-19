import {trialBook} from './trial.js';
import {sectorMap} from '../lab/sectorMap.js';
import {speedText} from '../speed.js';
import {gridSignal,showSignals} from '../countdown.js';
import {photo} from '../photo.js';
import {mechanismFraming} from '../photoLens.js';
import {EventRumble} from './rumble.js';
import {AssistHistory} from './assistHistory.js';
import {drivingView,eventViews} from './camera.js';
import {guidanceValues,syncDriver,preserveDriver} from '../driverProfile.js';
import {PilotInput} from './pilotInput.js';
import {pilotKeys,pilotSummary} from '../keyboard.js';
export {flightInput} from './pilotInput.js';
import {disarmReverse,setDrivingMode} from './ground.js';
import {approaches,eventKey} from './approach.js';
import {layouts} from './layout.js';
import {followsRoad,guidanceOptions,guidanceIndex,approachLabels,drivingMode} from './guidance.js';
import {DiveRace} from '../dive/race.js';
import * as strait from '../dive/course.js';
import {DiveAudio} from '../dive/audio.js';
import {diveHud} from '../dive/hud.js';
import {createDiveGraphics} from '../dive/render.js';
import {LapTest,lapReport} from './lapTest.js';
import {Benchmark} from '../benchmark.js';
import {performanceReport} from '../report.js';
import {OrbitRace,launchSpeed as orbitLaunch} from '../orbit/race.js';
import * as orbit from '../orbit/course.js';
import {OrbitAudio} from '../orbit/audio.js';
import {orbitHud} from '../orbit/hud.js';
import {createOrbitGraphics} from '../orbit/render.js';
import {CanyonRace,launchSpeed as flightLaunch} from './race.js';
import {flightCourse} from './course.js';
import {nextSpeed} from '../replayControls.js';
import {exportResults,exportButton} from '../exports.js';
import {FlightReplay,stepTolerance} from './replay.js';
import {finishFrame} from '../finishCamera.js';
import {createFlightGraphics} from './render.js';
import {instruments} from './instruments.js';
import {FlightAudio} from './audio.js';
import {DiveGhost} from '../tour/trace.js';
import {step,duration} from '../session.js';
import {object,readSlot,writeProgress} from '../storage.js';
import {eventFields,eventSize,fieldItem,fieldLabel} from '../field.js';

const station={...orbit,name:'Earthrise'};
// Keep the old Solo flag in saves for earlier builds. World Tour and
// performance tests always borrow the full grid, even on a Solo profile.
const field=cars=>({cars,solo:cars===1});
const fullGrid=field(eventFields.at(-1));
const defaults={course:'canyon',approach:'manual',wet:false,assist:true,followRoad:true,...fullGrid,laps:1,view:1};
const views=[0,1,2,3].map(view=>eventViews[drivingView(view)]);
const clamp=(x,min,max)=>Math.max(min,Math.min(max,x));
const row=(name,value)=>'<div class="row"><span>'+name+'</span><b>'+value+'</b></div>';
const presets=['wet','assist','laps','view'];
const eventLimit=16*1024;
function validTime(t){
  if(!Number.isFinite(t))return false;
  const ms=Math.round(t*1000);
  return ms>0&&Number.isSafeInteger(ms);
}

// Keep the quickest valid time per weather, guidance, field and distance.
// Only Direct times with active approach trim can carry the -land suffix.
function mergeTimes(records,stored){
  if(!object(stored))return;
  for(const [k,t] of Object.entries(stored)){
    if(!/^(?:fjord-)?[01](?:[01][0-4][13]|0[0-4][13]-land)$/.test(k)||!validTime(t))continue;
    if(!records[k]||t<records[k])records[k]=t;
  }
}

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
      if(k==='view'?[0,1,2,3].includes(v):k==='laps'?[1,3].includes(v):typeof v==='boolean')config[k]=v;
    }
    // 1.9 stored a forced solo field. Keep its records and other choices,
    // but introduce the full grid once, until a driver picks a field.
    const solo=dive&&saved.hasField!==true?false:saved.solo;
    Object.assign(config,field(eventSize({cars:saved.cars,solo})));
    mergeTimes(records,data?.records);
  }catch{}
  if(orbital){config.wet=false;config.course='orbit'}
  return {config,records};
}

// Keep shared settings and the original times where earlier games expect
// them. A new table in that same slot would be lost on downgrade.
export function eventSave(orbital,dive,storage){
  const slot=dive?'riviera-borealis-19':orbital?'riviera-earthrise-16':'riviera-flight-11';
  const {config,records}=restoreEvent(slot,orbital,dive,storage);
  const layout=dive?layouts.dive:orbital?layouts.orbit:layouts.canyon;
  const revised={};
  let pending=false;
  function mergeLayout(data){
    if(data?.layout!==layout.id||!object(data.records))return false;
    mergeTimes(revised,data.records);
    return true;
  }
  function refresh(){
    try{mergeLayout(readSlot(storage??localStorage,layout.slot,eventLimit))}
    catch{} // A failed read must never fall back to the original times.
  }
  refresh();
  // Frostfjord shares Canyon's settings and still uses its original table.
  const table=options=>dive||orbital||options.course==='canyon'?revised:records;
  const best=options=>table(options)[eventKey(options)];
  function improve(options,time){
    const id=eventKey(options),times=table(options);
    if(times===revised)refresh();
    if(!validTime(time)||times[id]&&times[id]<=time)return false;
    times[id]=time;
    if(times===revised)pending=true;
    return true;
  }
  function save(){
    // Merge the latest times at the write, including faster results from
    // another window or the original game while this one was running.
    let settingsSaved=true;
    try{
      const db=storage??localStorage;
      preserveDriver(db);
      writeProgress(db,slot,{config,records,sharedProfile:true},eventLimit,data=>{
        mergeTimes(records,data.records);
        return true;
      });
    }catch{settingsSaved=false}
    // A damaged settings slot must not cost the driver a clean result.
    if(pending){
      try{
        writeProgress(storage??localStorage,layout.slot,{layout:layout.id,records:revised},eventLimit,mergeLayout);
        pending=false;
      }catch{} // Keep pending until the write succeeds.
    }
    return settingsSaved;
  }
  return {config,best,improve,save,get pending(){return pending}};
}

export function flightEvent({exitChoice,playFilm,graphicsLost=()=>false,settings,key,panel,home,onStart,swap,activate,keys,readInput,showCourse,openSettings,saveDriver,tearOff,groundForce,tyrePanel,toggleTelemetry,orbital=false,dive=false}){
  const progress=eventSave(orbital,dive);
  const {config}=progress;
  if(dive){
    config.course='dive';
    config.hasField=true;
  }
  const hud=dive?diveHud(settings):orbital?orbitHud(settings):instruments(settings);
  const rumble=new EventRumble();
  const sound=dive?new DiveAudio():orbital?new OrbitAudio():new FlightAudio();
  const Race=dive?DiveRace:orbital?OrbitRace:CanyonRace;
  const create=dive?createDiveGraphics:orbital?createOrbitGraphics:createFlightGraphics;
  const indicator=document.getElementById('flightSample');
  const thrust={steer:0,pitch:0,throttle:1,brake:0,digital:true};
  let sample=null,survey=null;
  const pilot=new PilotInput();
  let live;
  let book,trial,attempt,section,submitting;
  let race,graphics,clip,replay,acc=0,hidden=false,saved=true,record=false;
  const route=()=>dive?{...strait,name:'Borealis Sound'}:orbital?station:flightCourse(config.course);
  const fjord=()=>config.course==='fjord';
  const lighting=()=>orbital?'station':config.wet?(dive?'aurora':'wet'):'day';
  function decorate(){showCourse(config.course,{lighting:lighting()})}
  const personal=options=>duration(progress.best(options));
  const bestLabel=(aids=false)=>{
    const layout=layouts[config.course];
    const label=layout?layout.name+' best':aids?'Best':'Best time';
    return label+(aids?' · road aids':'');
  };
  const projected=options=>settings.assist?{...options,assist:true}:options;
  const conditions=()=>dive?(config.wet?'Aurora':'Polar day'):orbital?'Orbital station':config.wet?'Night rain':'Sunny day';
  const finalName=dive?'slipway':orbital?'dock':'runway';
  const landingAssist=()=>!config.assist&&config.approach==='assist';
  const finalHint=()=>config.approach==='assist'?
    'After the last gate, centre the stick to line up with the '+finalName+'. Push firmly to override. Separate best time.':
    config.approach==='cues'&&config.course==='canyon'?'Prompts only. Share Manual times in Grand Prix. Separate best in Time trial.':
    config.approach==='cues'?'Final approach prompts only. You control the car and keep your Manual record.':
    dive?'Control the fins yourself. Choose Cues for alerts or Assist for steering and pitch correction.':
    orbital?'Line up over the deck at racing speed. Keep the nose straight and cancel sideways drift.':
    'Fly the approach yourself. The distance counts down to the end of the landing zone.';
  let round=null,trace=null;
  function startRound(request,award,done){
    // Temporary tour settings must never replace the standalone event.
    const {followProfile,...options}=request;
    round={original:{...config},award,done,override:!followProfile};
    Object.assign(config,options,fullGrid);
    config.view=settings.view;
    start(false);
  }
  function surveyLap(options,number,done){
    survey={original:{...config},number,done};
    Object.assign(config,options,fullGrid,{assist:true,view:0,laps:1});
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
    syncDriver(config,settings);
    saved=progress.save();
  }
  // Previewing a circuit in the picker must not replace the saved choice.
  const courseId=id=>dive?'dive':orbital?'orbit':id==='fjord'?'fjord':'canyon';
  const gearbox=()=>settings.manual?'Manual':'Automatic';
  function brief(options){
    const shift=settings.manual&&settings.pilotArrows?' ('+key('KeyQ')+' / '+key('KeyE')+')':'';
    return gearbox()+' gears on road'+shift+' · '+drivingMode(options)+'. '+
      pilotSummary(settings,dive?'dive':orbital?'orbit':'air');
  }
  function summary(id){
    const preview={...config,course:courseId(id)};
    syncDriver(preview,settings);
    return {conditions:conditions(),lighting:lighting(),best:personal(projected(preview)),field:fieldLabel(config.cars),
      controls:brief(preview),format:'Grand Prix',distance:config.laps===1?'1 lap':'3 laps'};
  }
  function cycleWeather(){
    if(orbital)return;
    config.wet=!config.wet;
    save();
  }
  function selectCourse(id,launch=false){
    config.course=courseId(id);
    syncDriver(config,settings);
    if(launch)start(false);
    else menu();
  }
  // A targeted run borrows the same camera and weather as that event.
  // Restore the selected event even if the test exits during loading.
  let focused=null;
  function measure(id,test,done){
    focused={original:{...config},done};
    config.course=courseId(id);
    syncDriver(config,settings);
    start(test);
  }
  function menu(index=0,error=''){
    syncDriver(config,settings);
    const items=[];
    const change=(k,values,index=items.length)=>dir=>{
      const value=values?values[(values.indexOf(config[k])+dir+values.length)%values.length]:!config[k];
      if(k==='view'||k==='approach'){
        if(k==='approach')settings.guidance='direct';
        settings[k]=value;
        saveDriver();
      }else config[k]=value;
      save();menu(index);
    };
    const {length,name,gates}=route();
    items.push(['Start Grand Prix',()=>start(false),'go',undefined,error||brief(config)]);
    items.push(fieldItem(eventFields,config.cars,cars=>{
      Object.assign(config,field(cars));
      save();menu(1);
    }));
    items.push(['Distance',change('laps',[1,3]),null,config.laps===1?'1 lap':'3 laps',dive?'Each lap combines a dive, the wet hairpin and a run along the seawall.':'Each lap combines one flight with a road section.']);
    if(!orbital)items.push(['Conditions',change('wet'),null,conditions(),dive?'Drive in polar daylight or follow the station lights under the aurora.':'Night rain reduces grip on the road and strengthens crosswinds.']);
    const guidanceRow=items.length,choice=guidanceIndex(config);
    const scope='Flight, orbit and dive. ';
    const guideHelp=config.followRoad?'Road assist on gives Assisted. Off gives Direct + Manual.':
      config.assist?'Assisted guides steering and speed regardless of your road setting.':
      'Steer and control pitch yourself. Approach sets help for the final section.';
    items.push(['Guidance',dir=>{
      settings.guidance=guidanceValues[(choice+dir+guidanceValues.length)%guidanceValues.length];
      saveDriver();
      save();menu(guidanceRow);
    },null,guidanceOptions[choice],scope+guideHelp]);
    if(!config.assist)items.push(['Approach',change('approach',approaches),null,
      approachLabels[config.approach],finalHint()]);
    items.push(['Camera',change('view',[0,1,2,3]),null,views[config.view],dive?'Watch the pressure canopy from inside or see the waterjets and fins unfold in chase view.':orbital?'See the canopy seal from the cockpit or watch the jets swing out in chase view.':'Chase shows the wing deployment. You can change views throughout the race.']);
    const controls=dive?'Dive controls':'Flight controls';
    items.push([controls,help,'help',undefined,'Review the controls and guidance for '+name+'.']);
    if(config.course==='canyon'){
      book??=trialBook();
      const best=book.best(config,settings);
      if(index==='trial')index=items.length;
      items.push(['Time trial',()=>start(false,true),'gauge',undefined,
        'Ridge solo · 1 out lap, then 2 flying laps. '+(book.pending?'Session only.':'Finish both to save.')+
        (best?' Flying best '+duration(best.time)+'.':'')]);
    }
    items.push(['Back',()=>home(),'back',undefined,'Return to circuit selection.']);
    panel('hangar',name,'Race setup   /   Grand Prix'+'   /   '+(length/1000).toFixed(2)+' km   /   '+gates.length+' gates',items,row('Gearbox',gearbox())+row('Guidance',drivingMode(config))+row(bestLabel(settings.assist&&!config.assist),personal(projected(config))),'',index);
    decorate();
    document.getElementById('panel').classList.toggle('assisted',config.assist);
    const pending=layouts[config.course]?progress.pending:!saved;
    if(pending||!saved)document.getElementById('note').textContent=!saved&&pending?
      'Storage unavailable. Choices and times last only for this session.':
      pending?'Your '+layouts[config.course].name+' best lasts only for this session.':'Race settings could not be saved.';
  }
  function briefing(){menu((orbital?5:6)+Number(!config.assist))}
  function help(){
    const {throttle,brake}=pilotKeys(settings);
    const arrows=settings.pilotArrows;
    const lines=[
      ['Throttle / brake',throttle+' / '+brake+(arrows?' (↑ ↓ on road)':' or ↑ / ↓')+'   ·   RT / LT'],
      ['Road gears',gearbox()+' · '+key('KeyQ')+' / '+key('KeyE')+' · B / A'],
      ['Reverse on road',settings.manual?'Stop in first, shift down':'Stop, release brake, brake again'],
      [dive?'Steer / fins':orbital?'Steer / jets':'Steer / bank',key('KeyA')+' / '+key('KeyD')+' or ← / →   ·   Stick or wheel'],
      [dive?'Rise':'Climb',key('KeyE')+(arrows?' or ↑':'')+'   ·   Pull left stick or upshift'],
      [dive?'Dive':'Descend',key('KeyQ')+(arrows?' or ↓':'')+'   ·   Push left stick or downshift'],
      ['Look around / back','Right stick / '+key('Space')+' · LB'],
      ['Telemetry',key('KeyT')+'   ·   D-pad down'],
      ['View / recover',key('KeyC')+' / '+key('KeyR')+'   ·   Y / X'],
      ['Hide HUD / pause',key('KeyH')+' / Esc   ·   D-pad left / Start']
    ];
    const launch=speedText(orbital?orbitLaunch:flightLaunch,settings,Math.ceil);
    const finalInstructions=landingAssist()?
      (dive?'Let the fins guide you up to the slipway.':orbital?'The jets line you up over the deck.':'Keep speed up while the wings level for touchdown.'):
      (dive?'Follow the depth cues up to the ramp.':orbital?'Line up over the deck, stop sideways drift and land at racing speed.':'Level the wings and touch down before the end stripe.');
    panel('flightHelp',dive?'Dive controls':'Flight controls',route().name+(dive?'   /   Briefing':'   /   Pilot briefing'),[
      ['Back',briefing,'back']
    ],lines.map(([l,r])=>row(l,r)).join('')+
      (dive?'<p>Enter Gate 1 at 18 m. Turn early for Ice Slot. For Current Channel, tap Dive before the gate in Assisted or dive at the gate in Direct. Sweep right at 50 m. Rise to 18 m for the merge.</p>'+
      '<p>To reverse underwater, stop, release the brake and brake again. Use throttle to go forward. '+finalInstructions+' Brake before the wet hairpin.</p>':
      orbital?'<p>Launch at '+launch+' or more. The jets extend automatically. The white chevron marks your nose. The mint circle shows where you’re going.</p>'+
      '<p>In Direct, steer to fire the side jets, even while coasting. Climb into the bend. Descend through the last ring. '+finalInstructions+' Brake for the left, then turn right through the station.</p>':
      fjord()?'<p>Reach '+launch+'. Follow the gates left, right, then left. Keep both wing tips inside each ring. Watch the crosswind and allow room behind another car.</p>'+
      '<p>'+finalInstructions+' Brake for the left sweeper, follow the viaduct through the double bend and slow down for the last hairpin.</p>':
      '<p>Stay straight and reach '+launch+' before the ramp. The wings extend automatically. Clear both rings with both wing tips.</p>'+
      '<p>In Direct, tap climb as you leave the ramp, then aim right and left. '+finalInstructions+'</p>'),
      dive?(config.assist?'Recovery keeps the clock running. Only clean races set records.':finalHint()):
        key('KeyR')+' or X retries from your last ring in flight. The clock runs on. Only clean races set records.');
    decorate();
  }
  function start(test,timed=false){
    sound.start();
    swap('Preparing '+route().name,async canvas=>{
      live={...settings,golden:false,course:config.course,wet:config.wet,view:config.view,tear:settings.tear};
      graphics=create(canvas,live);
      await graphics.prepare?.({traffic:!!test||(!timed&&!config.solo)});
      if(graphicsLost())return;
      if(test){
        runTest(test);
        graphics.draw(0,race,drivingView(config.view));
      }else restart(settings.films,timed);
      // A failed shader warmup or first draw must keep the last playable race.
      if(!test&&!round&&!timed){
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
    const labels=dive?['Water entry','Under ice','Resurfacing','Coast road']:orbital?['Launch deck','Zero-g','Docking','Station bends']:['Takeoff','Flight','Landing','Road']
    sample=test==='lap'?new LapTest(renderer.getContext(),settings.goal,route(),labels):new Benchmark(renderer.getContext(),settings.goal);
    sample.kind=test;
    sample.width=renderer.domElement.width;
    sample.height=renderer.domElement.height;
    race=new Race({...config,...fullGrid,assist:true,laps:1});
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
  function refreshDriver(){
    // An explicit series rule applies to this round only. Editing pilot
    // settings in pause deliberately takes over for the remainder of it.
    if(round?.override&&round.signature!==undefined&&round.signature!==pilotSettings())round.override=false;
    if(round?.override)config.view=settings.view;
    else syncDriver(config,settings);
  }
  const pilotSettings=()=>[settings.guidance,settings.approach].join('/');
  function updateCamera(){
    for(const k of ['helmet','seat','reach','apex','halo','motion','dirt','fov','view','deadzone','tear','blur','speedUnits'])live[k]=settings[k];
  }
  function restart(intro=false,timed=!!trial){
    refreshDriver();
    // Only this race receives the out lap and empty grid. Never borrow
    // the persisted field, distance or recent Grand Prix for practice.
    race=new Race(timed?{...config,...field(1),laps:3}:config);
    trial=timed?book.start(race,settings):null;
    race.assistHistory=new AssistHistory();
    race.tourRound=!!round;
    trace=dive?new DiveGhost(race,!!round):null;
    clip=new FlightReplay();
    record=false;
    resume(intro===true);
    clip.record(race);
  }
  function resume(intro=false){
    pilot.reset(keys,false,race);
    if(!sample){
      refreshDriver();
      updateCamera();
      setDrivingMode(race,config,settings);
      hidden=!settings.hud;
    }
    disarmReverse(race);
    replay=null;acc=0;
    sound.start();
    if(intro===true)playFilm('intro',trial?'Time trial':undefined);
    else activate('sky');
  }
  function frameOpening(film,advance){
    // Keep the clock and the gate logic still. The same view function and
    // renderer draw both sides of the handoff (including visor and mirrors).
    graphics.draw(advance,race,film?-1:drivingView(config.view),null,false,film);
  }
  function clearTrial(){
    if(submitting)indicator.hidden=true;
    submitting=null;
    trial?.cancel();
    trial=null;
  }
  function leave(){
    clearTrial();
    photo.close();
    stopTest();
    hud.hide();
    rumble.stop();sound.dispose();
    graphics?.dispose();
    if(trace)document.getElementById('diveDelta')?.remove();
    live=graphics=clip=race=replay=trace=null;
  }
  function failed(){returnToMenu('Unable to load this course. Try a lower graphics preset.')}
  function exit(){returnToMenu('')}
  function returnToMenu(message){
    if(survey){completeSurvey(null,message);return}
    const opener=trial&&!message?'trial':0;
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
    swap('Returning to the paddock',()=>event?event.done(message):menu(opener,message),null,true);
  }
  function pause(index=replay?.opener??0){
    if(submitting)return;
    graphics?.resetLook?.();
    if(sample){exit();return}
    disarmReverse(race);
    replay=null;
    photo.close();
    if(race.finishTime!==null){results(index);return}
    hud.hide();rumble.stop();sound.mute();keys.clear();
    refreshDriver();
    if(round)round.signature=pilotSettings();
    panel('skyPause','Paused',(trial?'Time trial':round?'World Tour':'Grand Prix')+'   /   '+route().name,[
      ['Resume',resume,'go'],['Restart',restart,'retry'],
      ...(clip.end-clip.start>.25?[['Instant replay',()=>watch(2),'film']]:[]),
      ['Settings',openSettings,'tune',undefined,'Change gearbox, guidance, camera or controls without leaving this race.'],
      exitChoice([round?'World Tour':'Leave race',exit,'back'])
    ],row('Gearbox',gearbox())+row('Guidance',drivingMode(config))+row('Camera',views[config.view])+
      (trial?row('Lap',race.lap===1?'Out lap · Practice':'Flying '+(race.lap-1)+' / 2')+
        row('Lap time',duration(trial.current.time))+row('Flying best',duration(trial.best?.time)):
      row('Lap',race.lap+' / '+race.totalLaps)+row('Time',duration(race.time))+
      (round?'':row('Record',race.player.resets?'Ineligible after recovery':race.reversed?'Ineligible after reverse':drivingMode(race.assistHistory.classify(projected(config)))))),trial?
        (trial.current.invalid||'Finish both flying laps. Recovery voids one lap, powered reverse voids the run.'):brief(config),index);
  }
  function finish(){
    hud.hide();rumble.stop();keys.clear();
    if(trial){
      // Keep the finish frame while the local record lock is queued.
      // A disposed run must never reopen the results over a newer race.
      const completed=submitting=trial;
      indicator.textContent='Checking flying laps';
      indicator.hidden=false;
      let locks;
      try{locks=navigator.locks}catch{}
      completed.submit(()=>{
        if(trial!==completed)return;
        submitting=null;
        indicator.hidden=true;
        attempt=trial.laps[2].invalid&&!trial.laps[1].invalid?1:2;
        section=0;
        results();
      },locks);
      return;
    }
    trace?.save();
    const driven=race.assistHistory.classify(config);
    if(round)round.receipt=round.award(race,driven);
    else{
      record=!race.player.resets&&!race.reversed&&progress.improve(driven,race.finishTime);
      save();
      // Another game may have supplied a quicker time during the save.
      if(record&&progress.best(driven)!==race.finishTime)record=false;
    }
    if(settings.films)playFilm('finish');
    else results();
  }
  function frameFilm(film,advance){
    const frame=film.frame??={};
    Object.assign(frame,finishFrame(route(),clip,film));
    graphics.draw(advance,frame,-1,null,false,film);
  }
  function trialResults(index){
    const lap=trial.laps[attempt],m=lap.mode;
    const parts=[{name:'Full lap',start:0,end:route().length},...trial.sections];
    const part=parts[section],map=sectorMap(route(),part);
    const legs=parts.map(({name},i)=>{
      const value=i?lap.splits[i-1]:lap.time;
      const ref=i?lap.best?.splits[i-1]:lap.best?.time;
      const diff=Math.round(value*1000)-Math.round(ref*1000);
      const delta=ref==null||lap.invalid?'—':(diff<0?'−':diff>0?'+':'')+(Math.abs(diff)/1000).toFixed(3);
      return '<tr'+(i===section?' class="chosen"':'')+'><th>'+name+'</th><td>'+duration(value)+
        '</td><td>'+duration(ref)+'</td><td>'+delta+'</td></tr>';
    });
    const status=lap.invalid?'Invalid · '+lap.invalid:lap.record?'New best':'Clean lap';
    const setup=drivingMode(m)+' · Road '+(m.road?'on':'off')+' · ABS '+(m.abs?'on':'off')+
      ' · TC '+(m.tc?'on':'off')+' · '+(m.manual?'Manual':'Auto');
    const note=book.pending?'Storage unavailable. Check times before leaving.':
      'Flight to north bend · Descent to bridge · Return to line. Compare with your prior best on the same aids.';
    panel('skyResults','Time trial',route().name+' · Ridge   /   '+conditions()+'   /   Out lap unscored',[
      ['Retry',()=>restart(),'retry'],
      ['Lap',()=>{attempt=3-attempt;results(1)},null,'Flying '+attempt+' / 2'],
      ['Section',dir=>{section=(section+dir+parts.length)%parts.length;results(2)},null,part.name],
      ['Watch replay',()=>watch(3),'film'],['Leave race',exit,'back']
    ],'<div class="trialLine"><b>Flying '+attempt+' · '+status+'</b><span>'+setup+'</span></div>'+
      '<div class="trialReview">'+map.html+'<table><thead><tr><th>Section</th><th>Lap '+attempt+
      '</th><th>Prior best</th><th>Delta (s)</th></tr></thead><tbody>'+legs.join('')+'</tbody></table></div>',note,index);
    document.getElementById('panel').classList.add('ridgeTrial');
    map.move(part.start);
  }
  function results(index=0){
    hud.hide();rumble.stop();sound.fadeFinish();keys.clear();
    if(trial)return trialResults(index);
    const headline=race.cars.length===1?'Solo complete':'P'+race.position+'  /  '+race.cars.length;
    const reason=race.player.resets?'Recovered '+race.player.resets+(race.player.resets===1?' time':' times')+'. Complete a clean race to set a record.':
      race.reversed?'Reversing rules out a personal best for this race.':'';
    const pending=layouts[config.course]?progress.pending:!saved;
    // Preserve the storage warning on ineligible runs. A new layout best
    // can still reach its own slot when only the settings write fails.
    const status=pending||(!saved&&!record)?'Storage unavailable. '+(reason||(record?'This time is kept in memory.':'Personal best unchanged.')):
      (!saved?'Race settings could not be saved. ':'')+
      (reason||(record?'New personal best for this field, distance, weather and guidance level.':'All gates cleared on every lap.'));
    const replayButton=['Watch replay',()=>watch(round?1:0),'film'];
    const buttons=round?[['World Tour',exit,'trophy'],replayButton]:
      [replayButton,['Race again',restart,'retry'],['Leave race',exit,'back']];
    const driven=race.assistHistory.classify(config);
    panel('skyResults',headline,(round?'World Tour':'Grand Prix')+'   /   '+route().name+'   /   '+conditions(),buttons,
      row('Race time',duration(race.finishTime))+row('Guidance',drivingMode(driven))+(round?'':row(bestLabel(),personal(driven)))+
      race.laps.map((t,i)=>row('Lap '+(i+1)+' · '+drivingMode(race.assistHistory.classify(config,i+1)),duration(t))).join('')+(trace?.report(row)??''),
      round?.receipt??status,index);
  }
  function watch(opener){
    live.speedUnits=settings.speedUnits;
    sound.start();
    const clock=clip.playhead();
    replay={clip,clock,opener,view:1,speed:1,paused:false,hidden:false,
      frame:{},recorded:{},get time(){return clock.presentationTime}};
    activate('skyReplay');
  }
  function press(mode,code,padUsed=false){
    if(submitting)return;
    if(sample){if(code==='Escape'||code==='KeyP')exit();return}
    if(mode==='skyReplay'){
      const r=replay;
      if(code==='Escape'||code==='KeyP'){pause();return}
      if(code==='KeyF'){
        r.paused=true;
        sound.mute();
        const p=clip.at(r.clock.time).player;
        const kind=dive?'dive':orbital?'orbit':'flight';
        photo.open(padUsed,kind==='flight'?p.deploy:0,
          r.view===4?mechanismFraming(kind,p,innerWidth/innerHeight,clip.count):null);
        return;
      }
      if(code==='KeyH')r.hidden=!r.hidden;
      if(code==='Space'){
        if(r.paused&&r.clock.time===clip.end)r.clock.reset();
        r.paused=!r.paused;
        if(r.paused)sound.mute();else sound.start();
      }
      if(code==='Enter')r.speed=nextSpeed(r.speed);
      if(code==='KeyC')r.view=(r.view+1)%eventViews.length;
      if(code==='ArrowLeft'||code==='ArrowRight'){
        sound.mute();
        r.clock.advance(code==='ArrowLeft'?-3:3);
      }
      return;
    }
    if(code==='Escape'||code==='KeyP')pause();
    else if(code==='KeyR'){if(race.recover())pilot.reset(keys,true)}
    else if(code==='KeyE'||code==='KeyQ')pilot.press(code,race);
    else if(code==='KeyV'&&config.view===0&&live.quality)live.tear=tearOff();
    else if(code==='KeyC'){
      settings.view=config.view=live.view=(config.view+1)%views.length;
      saveDriver();
    }else if(code==='KeyH'){hidden=!hidden;settings.hud=!hidden;saveDriver()}
    else if(code==='KeyT'){toggleTelemetry();hidden=false}
  }
  function frame(dt,input,padUsed,refresh,delta=dt,pad,preview=null,behind=false){
    if(submitting)return;
    if(replay){
      const {clock,frame,recorded}=replay;
      if(!replay.paused){
        clock.advance(dt*replay.speed);
        if(clock.time===clip.end){replay.paused=true;sound.mute()}
      }
      // Keep a stable race identity between cuts so the temporal AA history
      // survives consecutive frames. Seeks reset it via the renderer clock.
      if(!replay.paused||refresh||frame.sampleTime!==clock.time||frame.time!==replay.time||replay.lastView!==replay.view){
        clock.read(frame,recorded);
        if(!replay.paused)sound.update(dt,recorded,replay.view,settings.volume/100,replay.speed);
        graphics.draw(dt,frame,replay.view);
        replay.lastView=replay.view;
      }
      hud.showReplay(replay,replay.hidden,padUsed);
      return;
    }
    if(!input){
      if(refresh){
        updateCamera();
        graphics.draw(0,race,drivingView(preview??settings.view));
      }
      return;
    }
    const view=drivingView(config.view);
    if(sample){
      const canvas=graphics.renderer.domElement;
      if(sample.width!==canvas.width||sample.height!==canvas.height)runTest(sample.kind);
      if(sample.update(delta,race)){testResult();return}
      indicator.textContent=sample.kind==='lap'?sample.status(race):'Test flight   /   '+Math.ceil(22-sample.elapsed)+' s';
      if(survey)indicator.textContent=survey.number+' / 7   '+route().name+'   /   '+indicator.textContent;
      if(sample.kind==='lap'&&!sample.ready){
        graphics.draw(dt,race,view);
        return;
      }
      input=thrust;
    }
    acc+=dt;
    while(acc+stepTolerance>=step&&race.finishTime===null){
      race.assistHistory?.tick(race,input);
      const {air,resets}=race.player;
      (trial??race).tick(step,sample?input:pilot.tick(input,air,race));
      if(!sample&&(air!==race.player.air||resets!==race.player.resets)){
        // A single display frame can straddle a launch, touchdown or
        // automatic retry. Refresh before the first step in the new role.
        pilot.reset(keys,settings.pilotArrows||resets!==race.player.resets);
        input=readInput();
        if(!air&&race.player.air&&resets===race.player.resets)pilot.takeoff(input,race);
      }
      trace?.tick(race);
      clip?.record(race);
      acc-=step;
    }
    trace?.pose(race,!hidden);
    if(!sample){
      rumble.update(pad,race.player,performance.now(),settings.rumble);
      const onRoad=input.wheel&&race.countdown<=0&&race.finishTime===null&&
        !race.player.air&&!race.player.capture&&!race.player.ghost;
      groundForce?.(onRoad?race.road.cars[0]:null,delta);
    }
    if(!sample&&race.finishTime!==null){
      sound.fadeFinish();
      if(settings.films){finish();return}
    }
    else sound.update(dt,race,view,settings.volume/100);
    const rear=!sample&&behind;
    sample?.beginFrame(race);
    graphics.draw(dt,race,view,sample?null:pad,rear);
    sample?.endFrame();
    // Looking aft hides the steering wheel and its instruments. Use the
    // full HUD until the driver releases the button, without changing view.
    if(!sample)showSignals(gridSignal(race),padUsed,key,input.wheel);
    hud.drive(race,rear?'rear':view,hidden,padUsed,key,rear?null:graphics.camera,input.wheel,trial);
    tyrePanel(race.player,settings.telemetry&&!hidden&&!sample,performance.now(),race.road.surface,race);
    trace?.show(race);
    if(!sample&&race.finishTime!==null)finish();
  }
  return {interrupt(){clearTrial();stopTest();rumble.stop();sound.dispose()},menu,selectCourse,cycleWeather,measure,summary,briefing,surveyLap,startRound,home,press,exit,pause,resume,frame,failed,frameFilm,frameOpening,results,conditions,get race(){return race},get onGrid(){return !sample&&!!gridSignal(race)},get course(){return config.course},get active(){return !!graphics},get replayRunning(){return !!replay&&!replay.paused}};
}
