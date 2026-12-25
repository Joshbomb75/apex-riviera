import {trialBook} from './trial.js';
import {standingRace,gridRecords} from './grid.js';
import {sectorMap} from '../lab/sectorMap.js';
import {speedText} from '../speed.js';
import {gridSignal,gridDelta,showSignals} from '../countdown.js';
import {awaitingThrottle} from '../firstDrive.js';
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
export function eventSave(orbital,dive,storage,standing=false){
  const slot=dive?'riviera-borealis-19':orbital?'riviera-earthrise-16':'riviera-flight-11';
  const {config,records}=restoreEvent(slot,orbital,dive,storage);
  const layout=standing?gridRecords(orbital,dive):dive?layouts.dive:orbital?layouts.orbit:layouts.canyon;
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
  // Frostfjord shares Canyon's settings. Only its old start uses that table.
  const table=options=>standing||dive||orbital||options.course==='canyon'?revised:records;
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

export function flightEvent({exitChoice,trialExits,trialDestinations,playFilm,graphicsLost=()=>false,settings,key,panel,home,onStart,swap,activate,keys,readInput,showCourse,openSettings,openControls,saveDriver,tearOff,groundForce,tyrePanel,toggleTelemetry,orbital=false,dive=false}){
  const standing=typeof RIVIERA_OPENING!=='undefined'&&RIVIERA_OPENING;
  const progress=eventSave(orbital,dive,undefined,standing);
  const {config}=progress;
  if(dive){
    config.course='dive';
    config.hasField=true;
  }
  const hud=dive?diveHud(settings):orbital?orbitHud(settings):instruments(settings);
  const rumble=new EventRumble();
  const sound=dive?new DiveAudio():orbital?new OrbitAudio():new FlightAudio();
  const Race=dive?DiveRace:orbital?OrbitRace:CanyonRace;
  const newRace=options=>standing?standingRace(Race,options):new Race(options);
  const create=dive?createDiveGraphics:orbital?createOrbitGraphics:createFlightGraphics;
  const indicator=document.getElementById('flightSample');
  const thrust={steer:0,pitch:0,throttle:1,brake:0,digital:true};
  let sample=null,survey=null;
  const pilot=new PilotInput();
  let live;
  const kind=dive?'dive':orbital?'orbit':'flight';
  const instrumentsPanel=document.getElementById(kind+'HUD');
  const books=new Map();
  let book,trial,attempt,section,submitting;
  const channelName=id=>id===2?'Current Channel':id===1?'Ice Slot':'No channel';
  function lockManager(){
    try{return navigator.locks}catch{return null}
  }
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
  // Only Grand Prix pools Manual and Cues. World Tour saves the
  // individual choice and Time trial reports each flying lap.
  function recordClass(driven){
    if(race.assistHistory.roadOnly)return 'Assisted · road aids';
    if(!round&&!driven.assist&&driven.approach!=='assist')return 'Direct · Manual/Cues';
    return drivingMode(driven);
  }
  const conditions=()=>dive?(config.wet?'Aurora':'Polar day'):orbital?'Orbital station':config.wet?'Night rain':'Sunny day';
  const finalName=dive?'slipway':orbital?'dock':'runway';
  const landingAssist=()=>!config.assist&&config.approach==='assist';
  const finalHint=()=>config.approach==='assist'?
    'After the last gate, centre to line up with the '+finalName+'. Move the stick firmly to take over each axis.':
    config.approach==='cues'?'Prompts only. Share Manual times in Grand Prix. Separate best in Time trial.':
    dive?'Control the fins yourself. Choose Cues for alerts or Assist for steering and pitch correction.':
    orbital?'Line up over the deck at racing speed. Keep the nose straight and cancel sideways drift.':
    'You line up for landing. Centre the stick to level the wings and glide. Wind can still push you off course.';
  let round=null,trace=null,outing=null;
  // The optional Campaign exhibition uses a real race, with no entry
  // in the Grand Prix book, remembered starts, Tour or timed trials.
  function exhibition(restore,done){
    if(!standing||orbital||dive||round||survey||focused||outing||graphics)
      throw Error('Canyon exhibition unavailable');
    outing={original:{...config},restore,done};
    Object.assign(config,field(2),{course:'canyon',laps:1,wet:false});
    syncDriver(config,settings);
    start(false);
  }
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
    if(round||survey||focused||outing)return;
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
  function trialFor(id){
    if(!books.has(id))books.set(id,trialBook(undefined,id));
    return books.get(id);
  }
  function trialNote(options){
    const scores=trialFor(options.course);
    const best=path=>duration(scores.best(options,settings,path)?.time);
    const prior=dive?'Ice '+best(1)+' · Current '+best(2):'Flying best '+best();
    const saveNote=!lockManager()?.request?'No save lock · session only.':
      scores.pending?'Local save unavailable.':'Finish both to save.';
    return 'Solo · 1 out lap, then 2 flying laps. '+saveNote+' '+prior;
  }
  function summary(id,timed=false){
    const preview={...config,course:courseId(id)};
    syncDriver(preview,settings);
    if(timed)return {conditions:conditions(),lighting:lighting(),trial:true,format:'Time trial',
      field:'Solo',distance:'1 out + 2 flying',controls:'Solo · 1 out lap, then 2 flying laps.',
      trialNote:trialNote(preview)};
    return {conditions:conditions(),lighting:lighting(),best:personal(projected(preview)),field:fieldLabel(config.cars),
      controls:brief(preview),format:'Grand Prix',distance:config.laps===1?'1 lap':'3 laps'};
  }
  function cycleWeather(){
    if(orbital)return;
    config.wet=!config.wet;
    save();
  }
  function selectCourse(id,launch=false,timed=false){
    config.course=courseId(id);
    syncDriver(config,settings);
    if(launch)start(false,timed);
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
    if(index==='trial')index=items.length;
    items.push(['Time trial',()=>start(false,true),'time',undefined,trialNote(config)]);
    items.push(['Distance',change('laps',[1,3]),null,config.laps===1?'1 lap':'3 laps',dive?'Each lap combines a dive, the wet hairpin and a run along the seawall.':'Each lap combines one flight with a road section.']);
    if(!orbital)items.push(['Conditions',change('wet'),null,conditions(),dive?'Drive in polar daylight or follow the station lights under the aurora.':'Night rain reduces grip on the road and strengthens crosswinds.']);
    const guidanceRow=items.length,choice=guidanceIndex(config);
    const scope='Flight, orbit and dive. ';
    const guideHelp=config.followRoad?'Road assist on gives Assisted. Off gives Direct + Manual.':
      config.assist?(dive||orbital?'Guidance helps you line up with the gates. Your road aids stay separate.':
        'With wings, guidance steers and adjusts pitch. You control throttle and brake.'):
      'You steer and control pitch. Approach sets how much help you get after the last gate.';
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
    items.push(['Back',()=>home(),'back',undefined,'Return to circuit selection.']);
    panel('hangar',name,'Race setup   /   '+(length/1000).toFixed(2)+' km   /   '+gates.length+' gates',items,row('Gearbox',gearbox())+row('Guidance',drivingMode(config))+row(bestLabel(settings.assist&&!config.assist),personal(projected(config))),'',index);
    decorate();
    document.getElementById('panel').classList.toggle('assisted',config.assist);
    const pending=standing||layouts[config.course]?progress.pending:!saved;
    if(pending||!saved)document.getElementById('note').textContent=!saved&&pending?
      'Storage unavailable. Choices and times last only for this session.':
      pending?'Your '+(layouts[config.course]?.name??name)+' best lasts only for this session.':'Race settings could not be saved.';
  }
  function briefing(){menu((orbital?6:7)+Number(!config.assist))}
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
      (dive?(config.assist?
      '<p>Ice Slot is the default each lap. When the route appears, tap Dive before Gate 1 for Current Channel. Your choice holds after release. Tap Rise to switch back. Gate 1 locks your route.</p>':
      '<p>In Direct, enter Gate 1 at 18 m. Turn early for Ice Slot. For Current Channel, dive at the gate. Sweep right at 50 m. Rise to 18 m for the merge.</p>')+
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
    if(timed)book=trialFor(config.course);
    swap('Preparing '+(timed?'Time trial · ':'')+route().name,async (canvas,current)=>{
      live={...settings,golden:false,course:config.course,wet:config.wet,view:config.view,tear:settings.tear};
      // Look up the current tape lazily. Restart replaces it without
      // rebuilding the cockpit. Benchmarks keep the standard controls.
      graphics=create(canvas,live,test?null:()=>clip);
      const playable=()=>current()&&!graphics.renderer?.getContext?.()?.isContextLost();
      const prepared=await graphics.prepare?.({current,traffic:!!test||(!timed&&!config.solo)});
      if(prepared===false||!playable())return false;
      if(test){
        runTest(test);
        graphics.draw(0,race,drivingView(config.view));
      }else restart(settings.films,timed);
      // A failed shader warmup or first draw must keep the last playable race.
      if(!playable())return false;
      if(!test&&!round&&!outing){
        if(!timed)save();
        onStart?.(config.course,timed);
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
    race=newRace({...config,...fullGrid,assist:true,laps:1});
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
    race=newRace(timed?{...config,...field(1),laps:3}:config);
    if(outing){
      race.waiting=true;
      outing.landed=false;
    }
    trial=timed?book.start(race,settings):null;
    if(trial)instrumentsPanel.classList.add('trialTiming');
    race.assistHistory=new AssistHistory();
    race.tourRound=!!round;
    trace=dive&&!trial?new DiveGhost(race,!!round):null;
    clip=new FlightReplay();
    record=false;
    resume(intro===true,true);
    clip.record(race);
  }
  function resume(intro=false,fresh=false){
    if(race.waiting)race.lift=null;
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
    // The flyover and grid share the same engine. The first countdown
    // tone still belongs to the live grid, never the opening camera.
    if(sound.mix&&(fresh||race.waiting)){
      sound.mix.primeEngine(race.player,drivingView(config.view),settings.volume/100,race.waiting);
      // A silent waiting grid still owns the device until pause or launch.
      sound.muted=!(settings.volume>0);
      sound.cabin?.outside.gain.setTargetAtTime(1,sound.mix.ctx.currentTime,.04);
    }
    if(intro===true)playFilm('intro',trial?'Time trial':round?'World Tour':undefined);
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
    if(trial)instrumentsPanel.classList.remove('trialTiming');
    trial?.cancel();
    trial=null;
  }
  function leave(){
    clearTrial();
    photo.close();
    const testing=!!sample;
    stopTest();
    hud.hide();
    rumble.stop();sound.dispose(testing);
    graphics?.dispose();
    if(trace)document.getElementById('diveDelta')?.remove();
    live=graphics=clip=race=replay=trace=null;
  }
  function failed(){returnToMenu('Unable to load this course. Try a lower graphics preset.')}
  function exit(){
    if(submitting)return;
    if(trial&&race?.finishTime!=null)return trialDestinations(config.course,leave).browse();
    returnToMenu('');
  }
  function returnToMenu(message){
    if(survey){completeSurvey(null,message);return}
    const opener=trial&&!message?'trial':0;
    leave();
    if(outing){
      const {original,restore,done}=outing;
      outing=null;
      Object.assign(config,original);
      restore();
      swap('Returning to Campaign',()=>done(message),null,true);
      return;
    }
    if(focused){
      const {original,done}=focused;
      focused=null;
      Object.assign(config,original);
      swap('Returning to graphics',()=>done(message),null,true);
      return;
    }
    const event=round;
    if(event){Object.assign(config,event.original);round=null}
    swap(event?'Returning to World Tour':'Returning to the paddock',
      ()=>event?event.done(message):menu(opener,message),null,true);
  }
  function trialAdvice(best){
    const {lap,invalid}=trial.current;
    if(!invalid)return 'Finish both flying laps. Recovery voids the current lap.';
    if(lap===1)return 'Practice only. Both flying laps can still count.';
    if(lap===2)return invalid+' · Your second flying lap can still count.';
    if(best)return invalid+' · Finish to try to save your first flying lap.';
    return trial.laps[1]?.invalid?'Both flying laps invalid. Restart to set a time.':
      invalid+' · Your first flying lap still counts.';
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
    // A manual recovery takes effect before the next recorded tick.
    // Keep the landing frame and say where this replay actually ends.
    const replayChoice=clip.end-clip.start>.25?[[
      clip.recordedResets===race.player.resets?'Instant replay':'Replay before reset',
      ()=>watch(2),'film'
    ]]:[];
    if(outing){
      panel('skyPause','Paused','Canyon Flight   /   Exhibition',[
        ['Resume',resume,'go'],['Restart',restart,'retry'],
        ...replayChoice,
        exitChoice(['Campaign',exit,'back'])
      ],row('Flight','Assisted')+row('Camera',views[config.view])+row('Time',duration(race.time)),
      'One lap with Marchi. No records or campaign progress.',index);
      return;
    }
    if(round)round.signature=pilotSettings();
    // The completed flyer owns its class and channel even if lap three
    // has different settings or a recovery.
    const flyer=trial?.laps[1];
    const best=flyer?.record?
      duration(flyer.time)+(dive?' · '+channelName(flyer.channel):''):'';
    const retry=['Restart',restart,'retry'];
    panel('skyPause','Paused',(trial?'Time trial':round?'World Tour':'Grand Prix')+'   /   '+route().name,[
      ['Resume',resume,'go'],best?exitChoice(retry,{best,restart:true}):retry,
      ...replayChoice,
      ['Settings',openSettings,'tune',undefined,'Change gearbox, guidance, camera or controls without leaving this race.'],
      ...(trial?[['Controls',openControls,'help']]:[]),
      ...(trial?trialExits(config.course,leave,best):[exitChoice([round?'World Tour':'Leave race',exit,'back'])])
    ],row('Gearbox',gearbox())+row('Guidance',drivingMode(config))+row('Camera',views[config.view])+
      (trial?row('Lap',race.lap===1?'Out lap · Practice':'Flying '+(race.lap-1)+' / 2')+
        (dive?row('Channel',channelName(trial.current.channel)):'')+
        row('Lap time',duration(trial.current.time))+
        (best?row('Unsaved best',best):row('Flying best',duration(trial.best?.time))):
      row('Lap',race.lap+' / '+race.totalLaps)+row('Time',duration(race.time))+
      (round?'':row('Record',race.player.resets?'Ineligible after recovery':recordClass(race.assistHistory.classify(projected(config)))))),trial?
        trialAdvice(best):brief(config),index);
    if(trial)document.getElementById('panel').classList.add('trialPause');
  }
  function finish(){
    hud.hide();rumble.stop();keys.clear();
    if(outing)return results();
    if(trial){
      // Keep the finish frame while the local record lock is queued.
      // A disposed run must never reopen the results over a newer race.
      const completed=submitting=trial;
      indicator.textContent='Checking flying laps';
      indicator.hidden=false;
      completed.submit(()=>{
        if(trial!==completed)return;
        submitting=null;
        indicator.hidden=true;
        attempt=trial.laps[2].invalid&&!trial.laps[1].invalid?1:2;
        section=0;
        results();
      },lockManager());
      return;
    }
    trace?.save();
    const driven=race.assistHistory.classify(config);
    if(round)round.receipt=round.award(race,driven);
    else{
      record=!race.player.resets&&progress.improve(driven,race.finishTime);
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
    const part=parts[section],map=sectorMap(route(),part,0,lap.channel);
    const layout=layouts[config.course]?.name;
    const course=route().name+(layout?' · '+layout:'');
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
    const note=!lockManager()?.request?'No save lock. Times last only for this session.':
      book.pending?'Local save unavailable. Check times before leaving.':
      dive?'Depth profile from entry to exit. Compare only the same channel and aids.':
      orbital?'Ascent to ring two · Docking to station bends · Station to line.':
      fjord()?'Flight to north bend · Coast to south bend · Return to line.':
      'Flight to north bend · Descent to bridge · Return to line.';
    panel('skyResults','Time trial',course+'   /   '+conditions()+'   /   Out lap unscored',[
      ['Retry',()=>restart(),'retry'],
      ['Lap',()=>{attempt=3-attempt;results(1)},null,'Flying '+attempt+' / 2'],
      ['Section',dir=>{section=(section+dir+parts.length)%parts.length;results(2)},null,part.name],
      ['Watch replay',()=>watch(3),'film'],...trialDestinations(config.course,leave).choices
    ],'<div class="trialLine"><b>Flying '+attempt+' · '+(dive?channelName(lap.channel)+' · ':'')+status+'</b><span>'+setup+'</span></div>'+
      '<div class="trialReview">'+map.html+'<table><thead><tr><th>Section</th><th>Lap '+attempt+
      '</th><th>Prior best</th><th>Delta (s)</th></tr></thead><tbody>'+legs.join('')+'</tbody></table></div>',note,index);
    document.getElementById('panel').classList.add('ridgeTrial');
    map.move(part.start);
  }
  function results(index=0){
    hud.hide();rumble.stop();sound.fadeFinish();keys.clear();
    if(trial)return trialResults(index);
    if(outing){
      panel('skyResults','P'+race.position+'  /  2','Canyon Flight   /   Exhibition',[
        ['Campaign map',exit,'campaign'],['Watch replay',()=>watch(1),'film'],['Fly again',restart,'retry']
      ],row('Lap time',duration(race.finishTime))+row('Recoveries',race.player.resets),
      (outing.landed?'Both rings and touchdown. ':'')+'No records or campaign progress.',index);
      return;
    }
    const headline=race.cars.length===1?'Solo complete':'P'+race.position+'  /  '+race.cars.length;
    const reason=race.player.resets?'Recovered '+race.player.resets+(race.player.resets===1?' time':' times')+'. Complete a clean race to set a record.':'';
    const pending=standing||layouts[config.course]?progress.pending:!saved;
    // Preserve the storage warning on ineligible runs. A new layout best
    // can still reach its own slot when only the settings write fails.
    const status=pending||(!saved&&!record)?'Storage unavailable. '+(reason||(record?'This time is kept in memory.':'Personal best unchanged.')):
      (!saved?'Race settings could not be saved. ':'')+
      (reason||(record?'New personal best for this field, distance, weather and record class.':'All gates cleared on every lap.'));
    const replayButton=['Watch replay',()=>watch(round?1:0),'film'];
    const buttons=round?[['World Tour',exit,'trophy'],replayButton]:
      [replayButton,['Race again',restart,'retry'],['Leave race',exit,'back']];
    const driven=race.assistHistory.classify(config);
    panel('skyResults',headline,(round?'World Tour':'Grand Prix')+'   /   '+route().name+'   /   '+conditions(),buttons,
      row('Race time',duration(race.finishTime))+row(round?'Tour class':'Record class',recordClass(driven))+(round?'':row(bestLabel(),personal(driven)))+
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
    if(outing&&race.waiting&&(!dt||awaitingThrottle(race,input))){
      graphics.draw(dt,race,view);
      showSignals('SET',padUsed,key,input.wheel);
      if(race.lift)document.getElementById('hint').textContent='Release '+race.release;
      return;
    }
    acc+=sample?dt:gridDelta(race,delta,dt,acc,step);
    while(acc+stepTolerance>=step&&race.finishTime===null){
      race.assistHistory?.tick(race,input);
      const {air,resets}=race.player;
      (trial??race).tick(step,sample?input:pilot.tick(input,air,race));
      // A missed ring also changes air to road. Report touchdown only
      // when the live race stamps contact at the end of this exact tick.
      if(outing&&air&&!race.player.air&&resets===race.player.resets&&
        race.player.gates===race.route.gates.length&&race.player.contactTime===race.time)
        outing.landed=true;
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
    hud.drive(race,rear?'rear':view,hidden,padUsed,key,rear?null:graphics.camera,input.wheel);
    if(trial&&!hidden){
      const place=document.getElementById(kind+'Place');
      const clock=document.getElementById(kind+(kind==='flight'?'Time':'Clock'));
      const lap=trial.current;
      place.children[1].textContent=lap.lap===1?'Out lap':'Fly '+(lap.lap-1)+'/2';
      place.children[2].textContent=trial.sections[lap.splits.length]?.name??'Finish';
      clock.children[0].textContent=lap.lap===1?'Practice':lap.invalid?'Invalid':'Flying lap';
      clock.children[1].textContent=duration(lap.time);
    }
    tyrePanel(race.player,settings.telemetry&&!hidden&&!sample,performance.now(),race.road.surface,race);
    trace?.show(race);
    if(!sample&&race.finishTime!==null)finish();
  }
  return {interrupt(){clearTrial();stopTest();rumble.stop();sound.dispose()},menu,selectCourse,cycleWeather,measure,summary,briefing,surveyLap,startRound,exhibition,home,press,exit,pause,resume,frame,failed,frameFilm,frameOpening,results,conditions,get race(){return race},get onGrid(){return !sample&&!!gridSignal(race)},get course(){return config.course},get active(){return !!graphics},get replayRunning(){return !!replay&&!replay.paused}};
}
