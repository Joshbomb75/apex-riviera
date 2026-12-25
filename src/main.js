import {FirstDrive,drivePrompts} from './firstDrive.js';
import {gridDelta} from './countdown.js';
import {campaign,campaignConditions,campaignFinish,campaignResult,campaignHeading,campaignMargin,gearPractice,summitReveal} from './campaign.js';
import {campaignWriting} from './campaignWriting.js';
import {campaignChart} from './campaignChart.js';
import {leaveRace} from './leaveRace.js';
import {primary,setupRow,garageRow,backRow,formatRow,weatherRow,highlight,menuInput,pickerInput} from './menuFocus.js';
import {icon,buttonLabel,clickOption,settingsOptions} from './menuOptions.js';
import {photo} from './photo.js';
import {driverDefaults,driverProfile,speedUnits,guidanceValues,approachValues,motionValues} from './driverProfile.js';
import {guidanceOptions,approachLabels} from './flight/guidance.js';
import {reducedMotion,setMenuMotion,onMenuMotionChange} from './menuCamera.js';
import {fieldItem,fieldLabel,roadFields} from './field.js';
import {raceMemory,discipline,launchLabel,homeCaption,describeCircuit,formats,weekendFormat,roadDetails} from './raceMenu.js';
import {courses,courseCard} from './courseCards.js';
import {Gamepads,repeatDelay,repeatInterval,instruments,monitor,pulse} from './gamepad.js';
import {roadLabel,roadKey,cycleConditions} from './golden.js';
import {lapLab} from './lab/lab.js';
import {flightEvent,flightInput} from './flight/event.js';
import {worldTour} from './tour/menu.js';
import {seasonMenus,qualifyingBrief,qualifyingTime} from './seasonMenu.js';
import {watchGraphics} from './recovery.js';
import {loadSave,saveRoad} from './saves.js';
import {speedText,pitLimit} from './speed.js';
import {Keyboard,bindings,drivingKeys,pilotKeys,releaseDirections} from './keyboard.js';
import {eventFor,practice,qualify,classify} from './championship.js';
import {DrivingWheel,wheelDefaults,wheelMenus} from './drivingWheel.js';
import {venues,venueName,swatches} from './paddock.js';
import {chassis,liveries,getChassis,getLivery} from './constructor.js';
import {standings,racePoints,WeekendSession,qualifyingGrid,validGrid} from './weekend.js';
import {baseline,tuning,setupSheet} from './setup.js';
import {presetName,cyclePreset,activeProfile} from './profile.js';
import {performanceReport,tourReport} from './report.js';
import {Feedback,gripDisplay} from './feedback.js';
import {Recorder,introLength,finishLength} from './film.js';
import {drawOpening,endOpening} from './opening.js';
import {finishFrame} from './finishCamera.js';
import {Benchmark} from './benchmark.js';
import {createGraphics} from './graphics.js';
import {Music} from './music.js';
import {RaceAudio,filmAudio} from './audio.js';
import {Session,duration,drivers,step,gridWindow} from './session.js';
import {createHud} from './hud.js';
import {activeLine,racingLines} from './practiceLine.js';
import {exportResults,exportButton} from './exports.js';
import {playLabel,nextSpeed} from './replayControls.js';
import {wingReport} from './wingReport.js';
import {wingTime} from './damage.js';
import {nextPitLap} from './stewards.js';
import {arrival} from './arrival.js';
import {setTransformingControls} from './flight/transform.js';

const el=id=>document.getElementById(id);
const openingStudy=typeof RIVIERA_OPENING!=='undefined'&&RIVIERA_OPENING;
const openRoad=typeof RIVIERA_OPEN_ROAD!=='undefined'&&RIVIERA_OPEN_ROAD;
// An explicit, session-only prototype. A race or a pause menu never
// replaces moving controls under the driver's hands.
const comparison=typeof RIVIERA_PLAYER_BUILD!=='undefined'&&RIVIERA_PLAYER_BUILD?'':location.hash;
let changeRig=openRoad&&comparison==='#cockpit';
if(openRoad)setTransformingControls(changeRig);
const seriesFirst=typeof RIVIERA_SERIES_FIRST!=='undefined'&&RIVIERA_SERIES_FIRST;
const writing=openingStudy?campaignWriting(comparison):null;
const wingStudy=openingStudy&&comparison==='#wings';
const story=writing?campaign(undefined,writing.index,wingStudy):null;
let chart=null;
const app=navigator.userAgent.includes('Electron/');
// Keep the original 0.7 records available if the player returns to that release.
const prefs='riviera-08';
const music=new Music();
addEventListener('pagehide',()=>{music.dispose();audio?.dispose()},{once:true});
const feedback=new Feedback(),tyrePanel=gripDisplay(el('grip'));
const defaults={...driverDefaults,...wheelDefaults,...baseline,roadCars:7,lastRoad:null,venue:"azur",chassis:0,livery:0,distance:3,golden:false,dynamic:false,startingTyre:"Medium",manual:false,coach:false,racingLine:'Off',radio:true,helmet:false,dirt:true,hud:true,
  damage:false,sprintStops:true,preset:2,shadows:-1,mirrors:-1,reflections:-1,taa:true,goal:60,quality:2,profile5060:true,scale:1,seat:0,reach:0,apex:1,abs:true,tc:true,nintendo:false,rumble:.5,telemetry:false,deadzone:.08,view:0,motion:1,fov:63,assist:true,halo:0,volume:70,music:60,song:0,favourites:0,replayMusic:false,fps:false,wet:true,blur:.65,films:true};
const loaded=loadSave({getItem:k=>localStorage.getItem(k)},prefs,defaults);
const {settings,records,qualifications}=loaded;
const driver=driverProfile({getItem:k=>localStorage.getItem(k)},prefs,settings);
setMenuMotion(settings.menuMotion);
onMenuMotionChange(()=>{
  dirty=true;
  if(mode==='display'&&settings.menuMotion==='system')setup('display',selected);
});
let {cup:history,season}=loaded;
const keyboard=new Keyboard(),key=k=>keyboard.name(k);
Object.defineProperty(settings,'key',{value:key});
let shift=0,tear=0;
// Tear-offs belong to the current drive and are excluded from saved settings.
Object.defineProperty(settings,'tear',{get:()=>tear});
const cameras=['Cockpit','Low chase','T-cam','High chase'];
const replayCameras=[...cameras,'Trackside'];
const conditions=()=>roadLabel(settings);
// A visit can load another road without starting a race. Older saves
// without a shortcut must retain their original road across relaunches.
const recent=raceMemory(settings.lastRoad??settings.venue,{
  getItem:key=>localStorage.getItem(key),setItem:(key,value)=>localStorage.setItem(key,value)
});
let venueIndex=0,browseIndex=0;
const surface=()=>settings.venue+'-'+roadKey(settings);
let best=records[surface()]??null,benchmark=null,tour=null,lesson=null;
const stageName=()=>({
  qualifying:'Qualifying',practice:'Practice',cup:'Riviera Cup',world:'World Tour',
  race:session.round!=null?'Championship':weekendFormat
})[session.stage]||(session.solo?'Time trial':'Grand Prix');
let saveFailed=false,worldConditions=null,seasonConditions=null;
function save(){
  if(tour||lesson)return; // Temporary conditions never change the player's save.
  if(best!=null&&!worldConditions)records[surface()]=best;
  settings.lastRoad=recent.road;
  const temporary=worldConditions??seasonConditions;
  const current=temporary?{...settings,...temporary}:settings;
  try{saveRoad(localStorage,prefs,{settings:current,records,qualifications,cup:history,season});saveFailed=false}
  catch{saveFailed=true}
  el('saveWarning').hidden=!saveFailed;
}
const wheel=new DrivingWheel(settings,window.rivieraWheel);
const wheelUI=wheelMenus(wheel,{panel,save,back:()=>settingsMenu(6)});
const row=(name,val,me=false)=>'<div class="row'+(me?' me':'')+'"><span>'+name+'</span><b>'+val+'</b></div>';
const hint=(...items)=>items.map(([name,...keys])=>'<div>'+keys.map(k=>'<kbd>'+k+'</kbd>').join('')+' '+name+'</div>').join('');
const commands=el('choices');
const keys=new Set();
const menuSelectKeys=new Set(),menuSelectPads=new Map();
const menuBackKeys=new Set(),menuBackPads=new Map(),menuPausePads=new Map();
// A remapper may report one skip through two receivers. Stop guarding
// on release. A lost keyup or a latching switch can't lock another
// input out of Home past the menu's normal first repeat interval.
let arrivalHold=null,arrivalUntil=0;
function heldArrivalButton(devices){
  if(!arrivalHold)return false;
  if(mode!=='home'||performance.now()>=arrivalUntil){
    arrivalHold=null;
    return false;
  }
  const native=performance.now()-wheel.received<450?wheel.nativeFrame:null;
  if(arrivalHold.stillPressed(devices,native))return true;
  if(!arrivalHold.held.size)arrivalHold=null;
  return false;
}
for(const event of ['pointerup','pointercancel']){
  addEventListener(event,e=>{
    if(arrivalHold?.held.delete('pointer'+e.pointerId))trackMenuPads(true);
  },true);
}
const selectKey=code=>code==='Enter'||code==='Space'||code==='NumpadEnter';
// Only a routed button can have a mirrored Escape. A held level alone
// must not block keyboard navigation after connection or a new choice.
let padBack=false,downshiftPad=null;
const holdingSelect=()=>menuSelectKeys.size>0||menuSelectPads.size>0;
const holdingPadBack=()=>menuBackPads.size>0||menuPausePads.size>0;
// A second controller can mirror the first without producing a routed
// edge. Remember Select and Back separately until released.
function trackMenuPads(fresh=false){
  const devices=fresh&&navigator.getGamepads?.();
  const button=settings.nintendo?1:0;
  for(const {key,index,pad} of pads.devices){
    if(pads.manual&&key!==pads.manual)continue;
    const current=devices?devices[index]:pad;
    if(!current||current.id!==pad.id||current.connected===false)continue;
    if(current.buttons[button]?.pressed)menuSelectPads.set(key,button);
    if(current.buttons[1-button]?.pressed)menuBackPads.set(key,1-button);
    if(current.buttons[9]?.pressed)menuPausePads.set(key,9);
  }
}
// A pad can change between the last menu poll and a click, or while
// loading. Sample display choices and pit calls at handoff. A press
// after reveal, even before the next frame, still counts. Keep Start
// and driving inputs live.
function sampleGridControls(){
  if((mode!=='drive'&&mode!=='sky')||!pads.devices.length)return;
  const devices=navigator.getGamepads?.()||[];
  const actions=[settings.nintendo?2:3,13,14];
  if(mode==='drive')actions.push(15);
  for(const {key,index,pad,buttons} of pads.devices){
    const current=devices[index];
    if(!current||current.connected===false||current.mapping!=='standard'||current.id!==pad.id){
      // A receiver can return in the same slot before the next poll.
      // Its first report is a baseline, even when its name matches.
      pads.states.delete(key);
      continue;
    }
    for(const i of actions)buttons[i]=!!current.buttons[i]?.pressed;
  }
}
// LB also hides the replay HUD. Require a fresh driving press when
// returning from pause, a controller change, or playback.
let padRear=false;
const lookingBack=()=>padRear||keys.has('Space');
let g,hud,audio,session,mode='loading',prev='home',list=[],selected=0,acc=0,last=0,clock=0,dirty=true;
let pad=null,padState=[],padUsed=false,frames=0,frameTime=0;
let pausedRow=0,lastHome=0,defaultNote='',lastTests=0;
// Chromium can send a click if Start was disabled at pointerdown and
// enabled before release. A held pointer belongs to one row in one menu
// state, even when Browse and Ready reuse the same DOM buttons.
let menuPress;
function cancelMenuPress(){menuPress=null}
addEventListener('pointerdown',cancelMenuPress,true);
addEventListener('pointercancel',cancelMenuPress,true);
// Keep the highlighted car on screen outside the list. When heading down
// toward Garage, skip rows the pointer is only crossing. A click is immediate.
let routeHover,keyRepeat,scrollPixels=0,scrollTime=0;
function stopRepeat(){
  routeHover=keyRepeat=null;
  scrollPixels=0;
  pads.suspendRepeat();
}
function crossingToGarage(e,i){
  if(i<=selected||i>=primary||e.pointerType!=='mouse'||e.movementY<=0)return false;
  // Whole-row vertical moves should preview at once. A fast diagonal
  // toward Garage can still cross several rows in a single sample.
  if(e.movementY>=e.currentTarget.offsetHeight&&Math.abs(e.movementX)<.15*e.movementY)return false;
  const garage=commands.children[garageRow].getBoundingClientRect();
  const x=e.clientX+e.movementX*(garage.top-e.clientY)/e.movementY;
  return x>=garage.left-12&&x<=garage.right+12;
}
function focus(index,column){
  routeHover=null;
  scrollPixels=0;
  if(index!==selected&&(mode==='venues'||mode==='leaveRace'))cancelMenuPress();
  // Holding Down reaches Garage. Wrapping requires a fresh tap.
  if(mode==='venues'&&!circuitReady&&index===garageRow)stopRepeat();
  if(mode==='seating')dirty=true;
  selected=(index+list.length)%list.length;
  if(mode==='venues'&&column!==undefined)rightColumn=column;
  else if(mode==='venues'&&[primary,setupRow,garageRow,backRow].includes(selected)){
    rightColumn=selected===setupRow||selected===backRow;
  }
  if(mode==='pause'||mode==='skyPause')pausedRow=selected;
  else if(mode==='home')lastHome=selected;
  else if(mode==='tests')lastTests=selected;
  else if(mode==='venues'){
    if(!circuitReady&&selected<primary&&selected!==browseIndex){
      browseIndex=selected;
      previewCircuit(browseIndex);
    }else if(circuitReady&&openingStudy&&el('panel').hasAttribute('data-ready')){
      // Previewing another course must never replace the Start target
      // (or an option arrow) between pointer-down and activation.
      const i=selected<primary?selected:venueIndex;
      if(i!==browseIndex){
        browseIndex=i;
        showPreview(i);
      }
    }
  }
  if(list.some(item=>item[4]))el('note').textContent=list[selected]?.[4]??defaultNote;
  if(mode==='home'&&story&&!story.completed&&list[selected]?.[0]==='Campaign'){
    const line=document.createElement('span');
    line.className='campaignHook';
    line.textContent=writing.opening;
    el('note').append(line);
  }
  if(mode==='driving'&&list[selected][0]==='Racing line'){
    el('note').insertAdjacentHTML('beforeend','<div class="lineLegend"><span>Brake</span><span>Coast</span><span>Accelerate</span></div>');
  }
  if(mode==='garage')document.querySelectorAll('#sheet .setting').forEach((n,i)=>n.classList.toggle('focused',i===selected));
  if(chart)chart.focus(list[selected]?.destination);
  highlight(commands,selected);
}
function footer(){
  if(mode==='film')return updateFilmHints();
  if(mode==='flightHelp'){
    const underwater=flight===diveEvent,control=flight===airEvent?'Bank':underwater?'Steer':'Jets';
    const {up,down,left,right,throttle}=pilotKeys(settings);
    el('footer').innerHTML=padUsed?hint([control,'LS'],[underwater?'Depth':'Pitch','LS ↕'],['Throttle','RT'],['Select','A'],['Back','B']):
      hint([control,left,right],[underwater?'Rise':'Climb',up],[underwater?'Dive':'Descend',down],['Throttle',throttle],['Back','Esc']);
    return;
  }
  const picker=mode==='venues',extra=[];
  if(mode!=='keyboard'&&commands.querySelector('button.option:enabled:not([hidden])'))extra.push(['Adjust','←','→']);
  if(picker)extra.push(['Garage',padUsed?'Y':'G']);
  const action=picker&&!circuitReady?'Confirm':'Select';
  const grid=mode==='keyboard'||picker||el('panel').classList.contains('benchmark');
  const movement=mode==='leaveRace'?['←','→']:grid?['↑','↓','←','→']:['↑','↓'];
  el('footer').innerHTML=padUsed?hint(['Navigate','LS / D-pad'],...extra,[action,'A'],['Back','B']):
    hint(['Navigate',...movement],...extra,[action,'Enter'],['Back','Esc']);
}
const inPicker=id=>['venues','raceSetup','hangar','flightHelp','guidance'].includes(id)||inRaceGarage(id);
const menuScene=id=>inPicker(id)||id==='home'||id==='gearTest'||id==='car'||(id==='garage'&&prev==='car');
function panel(id,title,sub,options,extra='',note='',which=0){
  chart=null;
  cancelMenuPress();
  if(id!==mode)stopRepeat();
  // A lap save can finish between pad polls. Mirrored Enter or Escape
  // from a held shift must not choose Retry or dismiss a save warning.
  if(id==='skyResults'&&mode!==id){
    trackMenuPads(true);
    if(mode!=='sky'||!downshiftPad||menuBackPads.get(downshiftPad.key)!==downshiftPad.button)downshiftPad=null;
  }else downshiftPad=null;
  if(!menuScene(id)&&menuScene(mode))g?.preview?.clear();
  const livePanel=menuScene(mode)&&menuScene(id)&&id!==mode;
  shift=0;
  mode=id;
  dirty=true;
  list=options;
  audio.setVolume(0);
  feedback.stop();
  wheel.stop();
  document.body.classList.toggle('tuning',id==='seating');
  document.body.classList.remove('driving');
  el('film').hidden=true;
  el('panel').hidden=false;el('panel').className=id;
  el('panel').onmousedown=null;
  const panelData=el('panel').dataset;
  for(const attr of ['preview','ready'])delete panelData[attr];
  if(!inRaceGarage(id)){
    delete panelData.course;
    delete panelData.condition;
    if(!inPicker(id))delete panelData.live;
  }
  // Keep the canvas showing between the input event and the next frame.
  if(inPicker(id)&&g?.preview&&!panelData.live)panelData.live='pending';
  if(livePanel&&!reducedMotion()){
    const sheet=el('panel').querySelector('.sheet');
    sheet.animate([{opacity:.72},{opacity:1}],{duration:150,easing:'ease-out'});
  }
  el('hud').hidden=el('signals').hidden=true;
  el('grip').hidden=true;
  el('brand').hidden=id!=='home';
  el('event').hidden=id!=='home';
  el('heading').textContent=title;
  el('subtitle').textContent=sub;
  el('extra').innerHTML=extra;
  el('note').dataset.index='';
  defaultNote=note;
  el('note').textContent=note;
  const detail=(id==='pause'||id==='finish')&&(session?.stage==='qualifying'||session?.stage==='firstDrive');
  el('note').className=groups.includes(id)||detail?'explain':'';
  commands.replaceChildren();
  options.forEach(([name,,art,value],i)=>{
    const b=document.createElement('button');
    if(value!==undefined)b.className='option';
    if(name==='Field')b.classList.add('fieldSize');
    buttonLabel(b,name,art,value);
    const available=()=>b.isConnected&&!b.disabled&&!b.hidden&&!el('panel').hidden;
    const pointerFocus=()=>{
      if(!available())return;
      stopRepeat();
      if(i!==selected)focus(i);
    };
    b.onpointermove=e=>{
      if(!available())return;
      if(id==='venues'&&crossingToGarage(e,i)){
        stopRepeat();
        // Let queued pointer moves arrive before deciding the user
        // stopped here. A busy frame must not count as a deliberate hover.
        routeHover={after:performance.now()+150,frames:0,apply:pointerFocus};
        return;
      }
      pointerFocus();
    };
    if(id==='venues')b.onpointerleave=()=>{if(b.isConnected)routeHover=null};
    let pressedArrow;
    b.onpointerdown=e=>{
      if(!available()||e.button!==0||!e.isPrimary||holdingSelect())return;
      pressedArrow=value!==undefined&&e.target.closest('i svg');
      pointerFocus();
      menuPress={row:i,pointer:e.pointerId};
    };
    // Touch may generate a compatibility mousedown after touchend.
    // A cancelled gesture must not steal focus back before its click.
    b.onmousedown=e=>{if(menuPress?.row!==i)e.preventDefault()};
    b.onfocus=()=>{if(i!==selected&&available())focus(i)};
    b.onclick=e=>{
      if(!available())return;
      const pressed=menuPress?.row===i&&menuPress.pointer===e.pointerId;
      cancelMenuPress();
      // Keyboard and assistive activations have no pointer gesture.
      if(holdingSelect()||(e.detail||e.pointerType)&&!pressed)return;
      // A drag off an arrow must not become an opposite adjustment.
      if(e.detail&&pressedArrow&&!pressedArrow.contains(e.target))return;
      pointerFocus();
      // A click and a gamepad press can both arrive between two frames.
      trackMenuPads(true);
      padBack=false;
      downshiftPad=null;
      // A detached focus target can outlive the session. Do not retain
      // the original action list on each button.
      clickOption(list[i],e.target);
    };
    commands.append(b);
  });
  focus(which);
  footer();
}
const lab=lapLab({panel,settings,back:returnToPause});
const linkSettings=['Settings',()=>settingsMenu(),'tune'];
const linkHelp=['Controls',()=>help(false),'help'];
const linkHome=['Main menu',()=>home(),'back'];
function restoreRoadWeather(){
  // Calendar weather is temporary, including a quit during a session.
  if(seasonConditions){
    Object.assign(settings,seasonConditions);
    seasonConditions=null;
    best=records[surface()];
    g.updateSettings();
    audio.setWet(settings.wet);
  }
}
function parkRoad(){
  restoreRoadWeather();
  refreshRoad();
  hud.reset();
  audio.releaseSession();
  lab.start(null);
  // Returning from the selector keeps the parked grid and its surface.
  if(!menuScene(mode)||!session||session.track!==g.track||session.race.wet!==settings.wet){
    session=new Session(g.track,false,settings.wet);
  }
  film=recording=null;
  audio.setWet(settings.wet);
  g.track.setLights(0);
  stopBenchmark();
  prev='home';
}
let trialBrowse=false;
function home(which=lastHome,staging=false){
  if(!staging){
    trialBrowse=false;
    directRace=false;
  }
  parkRoad();
  const {course}=recent.last,road=venues.includes(course);
  const details=raceDetails(course,rememberedFormat(course));
  if(g.preview?.preload){
    g.preview.preload(course,details.lighting);
    for(const id of courses)if(id!==course)g.preview.preload(id,raceDetails(id,rememberedFormat(id)).lighting);
  }
  const next=season&&eventFor(season);
  const raceNote=details.trial?'Time trial   /   '+(road?'Best   '+details.best:details.distance):
    [details.format,details.distance,road?details.field:details.conditions].join('   /   ');
  const buttons=[];
  if(story){
    const note=story.completed===0?'Port Azur · Night rain · Brake assist':
      story.completed===1?'One race finished. Next up, a full lap at Col du Vent.':
        openRoad?'Both races finished. Explore all seven circuits or pick a rematch.':
          'Both races finished. Revisit the coast or head back to the mountains.';
    const temporary=['Port Azur · Brake assist','Next up · Col du Vent','Both races finished'];
    buttons.push(['Campaign',enterCampaign,'campaign',undefined,
      story.notice?'This session only · '+temporary[story.completed]:note]);
  }
  buttons.push(['Race',openRace,'race',undefined,raceNote+(story&&road&&!details.trial?'   /   '+details.conditions:'')]);
  if(road&&!story)buttons.push(['Conditions',dir=>{
    changeWeather(dir,details.weekend);
    home('Conditions');
  },settings.wet?'rain':'sun',details.conditions,weatherNote(details)]);
  buttons.push(
    ['Series',()=>series(),'trophy',undefined,next?'Next   /   '+venueName(next.venue)+'   /   Round '+(season.results.length+1)+' of '+season.rounds:
      season?'Season complete   /   View standings':history.length?'Riviera Cup   /   '+history.length+' of 3 complete':'Riviera Cup   /   Championship   /   World Tour'],
    ['Garage',()=>garage(false),'garage',undefined,getChassis(settings.chassis).name+'   /   '+getLivery(settings.livery).name],
    ['Settings',()=>settingsMenu(),'tune',undefined,'Controls   /   Driving aids   /   Graphics   /   Sound']
  );
  if(!story)buttons.push(['First drive',firstDrive,'go',undefined,'Race Marchi through three turns at Port Azur. Braking help is on.']);
  else if(!seriesFirst)[buttons[2],buttons[3]]=[buttons[3],buttons[2]];
  if(app)buttons.push(['Quit',()=>window.close(),'exit',undefined,'Return to Windows']);
  if(typeof which==='string')which=buttons.findIndex(item=>item[0]===which);
  panel('home','','',buttons,'','',Math.max(0,which));
  // The road in view and the quick repeat can differ after a series or a flight.
  el('event').innerHTML=homeCaption(g.track);
  const describe=(name,text)=>commands.children[buttons.findIndex(item=>item[0]===name)].querySelector('i').prepend(text);
  describe('Race',(road||story?'':'Last race · ')+courseCard(course).name);
  if(story)describe('Campaign',['First drive','Continue · 1/2','Complete · 2/2'][story.completed]);
  else describe('First drive','Tutorial');
  if(app)commands.lastElementChild.classList.add('quit');
}
function series(index=0){
  restoreRoadWeather();
  const next=season&&eventFor(season);
  panel('series','Series','Race calendar',[
    ['Riviera Cup',()=>cup(),'trophy',undefined,'Three road rounds. '+history.length+' of 3 complete.'],
    ['Championship',()=>championship.hub(),'trophy',undefined,season?
      next?'Round '+(season.results.length+1)+' of '+season.rounds+' · '+venueName(next.venue):'Season complete. Review the final standings.':
      'Practice → Qualifying → Race. Score points over three or six road weekends.'],
    ['World Tour',()=>resolveProfile(()=>world.hub(),()=>series(2)),'trophy',undefined,world.description()],
    ['Back',()=>home('Series'),'back']
  ],'','',index);
  ['3 road races',season?season.rounds+' weekends':'3 or 6 weekends','7 circuits'].forEach((text,i)=>{
    commands.children[i].querySelector('i').prepend(text);
  });
}
// On a venue change release the old renderer before allocating the next
// set of shadow maps, temporal history buffers and scenery. Keep menus,
// audio, keyboard/gamepad bindings and the animation loop alive.
let sceneRequest=0;
// The context can already be lost while the browser still owes us its
// loss event. Block the next draw and the last-race shortcut in that gap.
function roadInterrupted(){
  if(graphicsLost())return true;
  if(!g?.renderer?.getContext?.()?.isContextLost?.())return false;
  mode='loading';
  el('loading').hidden=false;
  return true;
}
function visit(venue,ready,{trial=false,returnLabel='',launch=false}={}){
  const request=++sceneRequest;
  if(roadInterrupted())return;
  g.preview?.clear();
  if(venue===g.track.id){
    refreshRoad();
    ready();
    // A superseded venue callback can no longer dismiss its overlay.
    if(request===sceneRequest&&!roadInterrupted())el('loading').hidden=true;
    return;
  }
  save();
  mode='loading';
  keys.clear();
  el('loading').hidden=false;
  // The circuit restored behind a menu is not the event the player chose.
  el('status').textContent=returnLabel||'Preparing '+(trial?'Time trial · ':'')+venueName(venue);
  el('panel').hidden=true;
  requestAnimationFrame(()=>requestAnimationFrame(()=>{
    if(request!==sceneRequest||roadInterrupted())return;
    try{
      recording=film=null;
      audio.releaseSession();
      g.dispose();
      const world=document.createElement('canvas');
      world.id='world';
      el('world').replaceWith(world);
      settings.venue=venue;
      g=createGraphics(world,settings);
      if(roadInterrupted())return;
      pendingWeather=false;
      hud=createHud(g.track);
      audio.trackLength=g.track.length;
      best=records[surface()];
      // Preserve the old venue until the selected grid actually opens.
      if(!launch)save();
      home(lastHome,true);
      ready();
      if(request!==sceneRequest||roadInterrupted())return;
      if(launch)save();
      sampleGridControls();
      last=performance.now();
      el('loading').hidden=true;
      if(tour&&(document.hidden||tour.cancelled))pause();
    }catch(error){
      console.error(error);
      el('status').textContent='Unable to load the venue. Restart the game to return to the previous circuit.';
    }
  }));
}
// The highlighted course drives the preview and Garage. Only confirmation
// changes the course and format used by Start.
const specialEvent=id=>({canyon:airEvent,fjord:airEvent,orbit:orbitEvent,dive:diveEvent})[id];
let raceFormat=formats[0],circuitReady=false,rightColumn=false;
function rememberedFormat(id){
  const last=recent.last;
  if(last.course!==id)return formats[0];
  return last.weekend?weekendFormat:formats[last.trial?1:0];
}
function raceDetails(id,format=raceFormat){
  const special=specialEvent(id);
  if(special)return special.summary(id,format===formats[1]);
  return {...roadDetails(format,settings),best:duration(records[id+'-'+roadKey(settings)])};
}
function weatherNote(info){
  if(info.lighting==='changing')return 'Sun → Rain → Sun   /   Dry qualifying';
  return settings.wet?'Wet tyres   /   Reduced grip':settings.golden?'Slick tyres   /   Late afternoon to sunset':'Slick tyres   /   Full grip';
}
// Do not rebuild a hidden track's lighting probes while browsing circuits.
let pendingWeather=false;
function refreshRoad(){
  if(!pendingWeather)return;
  g.updateSettings();
  pendingWeather=false;
}
function changeWeather(dir,weekendRace){
  save();
  cycleConditions(settings,dir,weekendRace);
  best=records[surface()];
  save();
  pendingWeather=true;
  if(mode!=='raceSetup'&&mode!=='venues')refreshRoad();
  audio.setWet(settings.wet);
  // Update the tyres and rain on the live grid as well as the sky.
  if(mode!=='home')session=new Session(g.track,false,settings.wet);
}
function showCourse(id,info){
  const panel=el('panel');
  panel.dataset.course=id;
  panel.dataset.condition=info.lighting;
  if(inPicker(mode)&&g.preview){
    g.preview.select(id,info.lighting);
  }else{
    if(id===g.track.id)refreshRoad();
    panel.toggleAttribute('data-live',id===g.track.id);
  }
}
function previewFormat(i){
  return trialBrowse||i===venueIndex||directRace&&raceFormat!==weekendFormat?
    raceFormat:rememberedFormat(courses[i]);
}
function showPreview(i){
  const id=courses[i],special=specialEvent(id),format=previewFormat(i);
  const info=raceDetails(id,format);
  showCourse(id,info);
  const browsing=!circuitReady||i!==venueIndex;
  el('extra').innerHTML=describeCircuit(i,info,browsing);
  // Keep a quiet marker on the preview when focus moves below the list.
  // Only an explicit confirmation earns the check mark.
  for(let row=0;row<primary;row++)commands.children[row].toggleAttribute('data-preview',browsing&&row===i);
  defaultNote=circuitReady&&browsing?'Select '+courseCard(id).name+' to switch circuits.':
    !circuitReady?courseCard(id).description:
    info.trial?info.controls||'Solo laps · Unlimited · Ghost and analysis':
    info.lighting==='changing'?'Dry qualifying. A shower and a drying line during the race.':info.controls||courseCard(id).description;
  return {id,format,info,special};
}
function previewCircuit(i){
  const {id,format,info,special}=showPreview(i);
  list[garageRow][4]=circuitReady?'Change your car or paint. '+courseCard(id).name+' stays selected.':
    'Change your car or paint. Press Up to return to '+courseCard(id).name+'.';
  list[backRow][4]=circuitReady&&!directRace?'Return to the circuit list on '+courseCard(id).name+'.':
    'Return to the main menu. Your last race stays the same.';
  list[setupRow][4]=info.trial?'Review Time trial rules and choose a camera.':special?'Change the field, distance and driving settings.':
    'Change the field or conditions. Choose Sessions for a race weekend.';
  el('note').textContent=list[selected]?.[4]??defaultNote;
  // Keep even the dimmed actions consistent with the course in view.
  const start=commands.children[primary],type=commands.children[formatRow],weather=commands.children[weatherRow];
  buttonLabel(start,launchLabel(info),'race');
  start.querySelector('i').prepend(info.trial&&special?'3 laps':info.distance);
  buttonLabel(type,'Format','time',info.weekend?'Weekend race':format);
  weather.hidden=id==='orbit';
  if(weather.hidden)weather.replaceChildren();
  else buttonLabel(weather,'Conditions',info.lighting==='wet'?'rain':'sun',info.conditions);
}
// Retain the buttons through confirmation and Back. Their opacity can then
// transition in place, and an unmoved pointer can't steal the new focus.
function pickerState(ready,index){
  cancelMenuPress();
  // A direction held while entering the picker must not move focus on
  // the next screen, even if another device made the selection.
  stopRepeat();
  circuitReady=ready;
  if(ready)browseIndex=venueIndex;
  else if(index<primary)browseIndex=index;
  el('panel').toggleAttribute('data-ready',ready);
  el('panel').toggleAttribute('data-preview',!ready);
  Array.from(commands.children).forEach((button,i)=>{
    button.disabled=i!==backRow&&i!==garageRow&&(i<primary?ready&&!openingStudy:!ready);
    if(i>=primary)return;
    list[i][4]=ready&&i===venueIndex?'Selected. Press → to go to Start, or keep browsing.':undefined;
    button.setAttribute('aria-pressed',String(ready&&i===venueIndex));
    button.querySelector('i').textContent=discipline[i];
  });
  focus(index);
  previewCircuit(browseIndex);
  // Only the current weather per track. A late decode can never select it.
  if(g.preview)for(const [i,id] of courses.entries()){
    g.preview.warm(id,raceDetails(id,previewFormat(i)).lighting);
  }
  footer();
}
// Scroll the list without wrapping at either end. A trackpad can keep
// sending small deltas after release. Never turn these into adjustments.
el('panel').addEventListener('wheel',e=>{
  if(mode!=='venues'||(circuitReady&&!openingStudy)||!document.hasFocus()||e.ctrlKey||e.metaKey||e.altKey||e.shiftKey)return;
  if(Math.abs(e.deltaY)<=Math.abs(e.deltaX))return;
  e.preventDefault();
  cancelMenuPress();
  routeHover=null;
  if(e.timeStamp-scrollTime>200||scrollPixels*e.deltaY<0)scrollPixels=0;
  scrollTime=e.timeStamp;
  scrollPixels+=e.deltaY;
  if(!e.deltaMode&&Math.abs(scrollPixels)<40)return;
  stopRepeat();
  if(e.deltaY>0?(circuitReady?selected===primary||selected===setupRow:selected>=primary):selected===0)return;
  if(padUsed){padUsed=false;footer()}
  press(e.deltaY>0?'ArrowDown':'ArrowUp');
},{passive:false});
let directRace=false;
function openRace(){
  if(!openingStudy)return paddock();
  directRace=true;
  venueIndex=courses.indexOf(recent.last.course);
  raceFormat=rememberedFormat(courses[venueIndex]);
  paddock(primary,true);
}
function explore(){
  // Preview the first flight. No circuit is confirmed, no start is
  // recorded and the standalone shortcut still belongs to the driver.
  trialBrowse=false;
  venueIndex=courses.indexOf(recent.last.course);
  raceFormat=rememberedFormat(courses[venueIndex]);
  paddock(courses.indexOf('canyon'),false);
}
function paddock(index,ready=index>=primary){
  prev='home';
  if(!ready)directRace=false;
  // Home opens Browse on the last actual start. Returning from setup or
  // the garage keeps the current selection, including an unstarted format.
  if(index===undefined){
    venueIndex=courses.indexOf(recent.last.course);
    raceFormat=rememberedFormat(courses[venueIndex]);
  }
  const items=courses.map((id,i)=>[courseCard(id).name,()=>{
    // Preserve a deliberate format choice across circuits in the same visit.
    // Weekend starts depend on a specific road, so never transfer that grid.
    raceFormat=previewFormat(i);
    venueIndex=i;
    pickerState(true,openingStudy?i:primary);
  }]);
  items.push(['Start',()=>enterCircuit(true),'race'],['Race setup',()=>enterCircuit(false),'tune'],
    ['Garage',()=>garage(true),'garage'],['Back',back,'back'],
    ['Format',dir=>{
      // A weekend race can be resumed here, but is set up only in Sessions.
      trialBrowse=false;
      const current=formats.indexOf(raceFormat);
      raceFormat=current<0?formats[dir>0?0:1]:formats[(current+dir+formats.length)%formats.length];
      previewCircuit(venueIndex);
    },'time',''],
    ['Conditions',dir=>{
      const special=specialEvent(courses[venueIndex]);
      if(special)special.cycleWeather();
      else changeWeather(dir,raceFormat===weekendFormat);
      previewCircuit(venueIndex);
    },'sun','']);
  const target=index??venueIndex;
  if(target<primary)browseIndex=target;
  else if(ready)browseIndex=venueIndex;
  panel('venues','Choose circuit','Race',items,'','',target);
  for(let i=0;i<primary;i++)commands.children[i].classList.add('route');
  ['launch','configure','customize','close'].forEach((name,i)=>commands.children[primary+i].classList.add(name));
  commands.children[garageRow].setAttribute('aria-keyshortcuts','G');
  pickerState(ready,target);
}
// Resolve old conflicting views and pilot settings only on explicit entry.
// Browsing, cancelling and running a performance test leave the save intact.
function resolveProfile(proceed,cancel,id){
  const choices=driver.choices;
  if(!choices.length){proceed();return}
  const items=choices.map(({sources,view,guidance,approach},i)=>{
    const aid=guidance==='follow'?'Follow road':guidance==='assisted'?'Assisted':'Direct';
    const guided=guidance==='follow'?settings.assist:guidance==='assisted';
    const effective=guided?'Assisted':'Direct · '+approachLabels[approach];
    const choose=()=>{driver.choose(i);save();proceed()};
    const details=cameras[view]+'   /   '+aid+(guidance==='direct'?' · '+approachLabels[approach]:'');
    return [details,choose,'go',undefined,sources.join(' + ')+'   /   '+effective+'. Change any time in Settings.'];
  });
  items.push(['Back',cancel,'back',undefined,'Return without choosing a profile.']);
  panel(id?'guidance':'tourProfile','One driver','Saved preferences',items,
    id?'<p>Which camera and pilot guidance should every circuit use? Guidance applies to flight, space and diving. Road assists stay unchanged.</p>':
    '<p>Older saves use different cameras or guidance. Choose one combination for every circuit. Your previous choices and times are kept.</p>');
  if(id)showCourse(id,raceDetails(id));
}
function enterCircuit(launch){
  const id=courses[venueIndex];
  resolveProfile(()=>{
    const special=specialEvent(id),timed=raceFormat===formats[1];
    if(special)flight=special;
    if(timed&&!launch)return trialSetup();
    if(special)flight.selectCourse(id,launch,timed);
    else if(launch){
      const {trial,weekend}=raceDetails(id);
      startRoad(trial,weekend);
    }else roadSetup(raceFormat===weekendFormat?3:0);
  },()=>paddock(launch?primary:setupRow),id);
}
function trialSetup(index=0){
  const id=courses[venueIndex],info=raceDetails(id);
  const rules=info.controls||'Unlimited laps · Ghost and lap analysis';
  panel('raceSetup',courseCard(id).name,'Race setup   /   Time trial',[
    ['Time trial',()=>enterCircuit(true),'time',undefined,info.trialNote||rules],
    option('Camera','view',[0,1,2,3],cameras,()=>trialSetup(1)),
    ['Back',back,'back',undefined,'Return to the circuit and format choices.']
  ],row('Field','Solo')+row('Conditions',info.conditions)+row('Laps',info.distance)+
    (info.best?row('Best lap',info.best):''),rules,index);
  el('panel').classList.add('trialSetup');
  showCourse(id,info);
}
function startRoad(solo,weekendRace=false){
  visit(courses[venueIndex],()=>start(solo,false,weekendRace?'race':undefined),{trial:solo,launch:true});
}
function roadSetup(index=0){
  const stops=option('Pit stops','sprintStops',[false,true],['Off','On'],()=>roadSetup(5));
  stops[4]='Off mutes the engineer. Everyone stays on their starting tyres. Only for three-lap Grands Prix without damage.';
  const id=courses[venueIndex],info=raceDetails(id);
  const changing=info.lighting==='changing';
  const controls=row('Power / brake',key('KeyW')+' / '+key('KeyS')+' or ↑ / ↓')+
    row('Steer',key('KeyA')+' / '+key('KeyD')+' or ← / →')+
    row('Gearbox',settings.manual?'Manual · '+key('KeyQ')+' / '+key('KeyE'):'Automatic');
  panel('raceSetup',venueName(id),'Race setup',[
    ['Grand Prix',()=>startRoad(false),'race',undefined,'Three-lap sprint. Start from P'+settings.roadCars+'. '+
      (settings.damage?'Pit stops stay on for repairs.':settings.sprintStops?'Pit stops available.':'No stops or radio.')],
    fieldItem(roadFields,settings.roadCars,cars=>{
      settings.roadCars=cars;
      raceFormat=formats[0];
      save();
      roadSetup(1);
    }),
    ['Time trial',()=>startRoad(true),'time',undefined,'Solo laps, ghost and analysis. Find Racing line in Settings → Driving aids.'],
    ['Sessions',()=>{raceFormat=weekendFormat;visit(id,()=>weekend())},'trophy',undefined,
      'One weekend with practice, qualifying and a seven-car race. For a season, choose Series → Championship.'],
    ['Conditions',dir=>{
      changeWeather(dir,info.weekend);
      roadSetup(4);
    },settings.wet?'rain':'sun',info.conditions,weatherNote(info)],
    ...(!settings.damage?[stops]:[]),
    ['Back',back,'back']
  ],controls+row('Best lap',info.best),'Return to circuit selection.',index);
  if(changing)commands.children[2].querySelector('i').prepend('Sunny day');
  const labels=changing?['Sunny day','Changing']:['3 laps','Single weekend'];
  [0,3].forEach((i,n)=>commands.children[i].querySelector('i').prepend(labels[n]));
  showCourse(id,info);
}
function garageSheet(){
  if(prev!=='car'||!garageFromRace)return setupSheet(settings);
  const id=courses[browseIndex],info=raceDetails(id,previewFormat(browseIndex));
  return setupSheet(settings,{name:courseCard(id).name,conditions:info.conditions,special:!!specialEvent(id)});
}
let garageFromRace=false,garageOpener;
function inRaceGarage(id=mode){
  return garageFromRace&&(id==='car'||id==='garage');
}
function garage(fromRace){
  pads.suspendRepeat();
  if(!fromRace)refreshRoad();
  garageFromRace=fromRace;
  garageOpener=circuitReady?garageRow:selected;
  g.warmGarage?.();
  customize();
}
function closeGarage(){
  if(!garageFromRace){home('Garage');return}
  paddock(garageOpener,circuitReady);
  garageFromRace=false;
}
function customize(index=0){
  const items=[
    option('Chassis','chassis',chassis.map((_,i)=>i),chassis.map(c=>c.name),()=>{g.changeCar();customize()}),
    option('Livery','livery',liveries.map((_,i)=>i),liveries.map(c=>c.name),()=>{g.changeCar();customize(1)}),
    ['Car setup',()=>{prev='car';setup('garage')},'tune',undefined,'Tune wings, brake bias, springs and tyre pressure.'],
    ['Done',closeGarage,'go',undefined,'The selected car is saved for all circuits.']
  ];
  items[0][4]=getChassis(settings.chassis).description;
  items[1][4]='Paint, driver suit and trim change together.';
  if(openRoad){
    const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
    const note=!changeRig?'Try moving controls for flight, diving and space in Cockpit view. This session only.':
      reduced?'Reduced motion is on. The standard wheel stays in place.':
      settings.motion<1?'The standard wheel stays in place until Head movement is Full in Camera & seat.':
      'In Cockpit view, the wheel folds away as you leave the road. Press '+key('KeyC')+' to change view.';
    items.splice(3,0,['Cockpit',()=>{
      changeRig=!changeRig;
      setTransformingControls(changeRig);
      customize(3);
    },null,changeRig?'Transforming':'Standard',note]);
  }
  prev='home';
  panel('car','Garage','Car & livery',items,swatches(settings),items[0][4],index);
}
const championship=seasonMenus({
  panel,icon,row,home:()=>home('Series'),returnToSeries:()=>series(1),current:()=>season,
  begin:value=>{season=value;save()},
  tyre:()=>settings.startingTyre,pitKey:()=>key('KeyX'),
  cycleTyre:dir=>{
    const tyres=['Soft','Medium','Hard'];
    settings.startingTyre=tyres[(tyres.indexOf(settings.startingTyre)+dir+tyres.length)%tyres.length];
    save();
  },
  launch:stage=>{
    const event=eventFor(season);
    if(!event)return;
    visit(event.venue,()=>{
      const {wet,golden,dynamic}=settings;
      seasonConditions??={wet,golden,dynamic};
      if(settings.wet!==event.wet||settings.golden){
        save();
        settings.wet=event.wet;
        settings.golden=false;
        best=records[surface()];
        g.updateSettings();
        audio.setWet(settings.wet);
        save();
      }
      start(stage!=='race',stage!=='race',stage,season.results.length);
    });
  }
});
// Only road races borrow the current venue. Restore the player's normal
// weather, qualifying category and circuit on every path out of the tour.
const world=worldTour({settings,
  panel,row,icon,home:()=>home('Series'),
  launchRoad(event){
    const {venue,wet,golden,dynamic}=settings;
    worldConditions={venue,wet,golden,dynamic};
    Object.assign(settings,{wet:event.wet,golden:!!event.golden,dynamic:false});
    visit(event.course,()=>{
      g.updateSettings();
      start(false,false,'world');
    });
  },
  launchSpecial(type,config,award,done){
    flight={air:airEvent,orbit:orbitEvent,dive:diveEvent}[type];
    flight.startRound(config,award,done);
  }
});
function returnToWorld(){
  Object.assign(settings,worldConditions);
  visit(settings.venue,()=>{
    worldConditions=null;
    best=records[surface()];
    g.updateSettings();
    home();
    world.hub();
  },{returnLabel:'Returning to World Tour'});
}
const tourLink=['World Tour',returnToWorld,'trophy'];
function cup(restore=false){
  const rank=standings(history),round=history.length,next=venues[round];
  const rows=rank.map(({id,points},i)=>row((i+1)+'　'+drivers[id],points+' pts',!id)).join('');
  const buttons=[];
  if(next)buttons.push(['Race '+venueName(next),()=>visit(next,()=>start(false,false,'cup')),'race']);
  if(round)buttons.push(['New cup',()=>panel('resetCup','New cup','Riviera Cup',[
    ['Keep standings',()=>cup(true),'back'],['Reset standings',()=>{history=[];save();cup()},'retry']
  ],'','This clears the saved cup on this device.'),'retry']);
  buttons.push(linkHome);
  panel('cup',next?'Riviera Cup':'P'+(rank.findIndex(d=>d.id===0)+1)+' / 7',
    next?'Round '+(round+1)+' of 3   /   '+conditions():'Riviera Cup   /   Final standings',buttons,rows,
    next?'Three laps per venue. Results save after the flag.':'Champion   /   '+drivers[rank[0].id],restore&&next?1:0);
}
function weekend(index=0){
  // Leaving the results can reuse this track in the picker. Never let
  // an unfinished review publish over a later graphics report.
  if(session?.stage==='race'&&session.pendingResults)session.pendingResults=null;
  const previous=qualifications[surface()];
  const qualified=previous&&validGrid(previous.grid);
  const grid=qualified?previous.grid:null;
  const rank=qualified?grid.indexOf(0)+1:7;
  const position='P'+rank+'   /   '+qualifyingTime(qualified?previous:null);
  const stats=row('Grid position',position,true)+row('Race field',fieldLabel(7))+row('Start tyres',settings.wet?'Wet':settings.startingTyre);
  const items=[
    ['Practice',()=>start(true,true,'practice'),'go',undefined,'Unlimited laps. Pause to leave or choose Settings → Driving aids → Racing line.'],
    ['Qualifying',()=>start(true,true,'qualifying'),'time',undefined,qualifyingBrief],
    ['Start race',()=>start(false,false,'race'),'race',undefined,'Starting P'+rank+'. Press '+key('KeyX')+' or D-pad right to call for tyres.'],
    option('Race distance','distance',[3,9],['3 laps','9 laps'],()=>weekend(3))
  ];
  items[3][4]='Longer races reward tyre management and a well-timed stop.';
  if(!settings.wet){
    items.push(option('Start tyres','startingTyre',['Soft','Medium','Hard'],null,()=>weekend(4)));
    items.at(-1)[4]='Soft has more grip. Hard resists wear on long runs.';
  }
  const changing=settings.dynamic&&!settings.wet;
  items.push(['Race weather',dir=>{
    changeWeather(dir,true);
    weekend(settings.wet?4:5);
  },null,changing?'Changing':conditions(),settings.golden?'Dry race from late afternoon to sunset. Expect moving shadows and low sun.':changing?'Qualify in the sun. Expect a shower and a drying line during the race.':'Select Changing for a daytime shower during the race.']);
  const damageIndex=items.length;
  items.push(option('Collision damage','damage',[false,true],['Off','On'],()=>weekend(damageIndex)));
  items.at(-1)[4]='Race only. Tyre stops fix bent suspension. A new front wing adds '+wingTime+' s.';
  items.push(['Back',back,'back',undefined,'Return to Race setup.'],linkHome);
  panel('weekend','Race weekend',g.track.name+'   /   '+(changing?'Sun · Rain · Sun':conditions()),items,stats,'Return to the main menu.',index);
}
function invalidReason(reason){
  if(reason==='Recovery')return 'Recovery reset your car during the timed lap.';
  if(reason==='Track limits')return 'All four wheels crossed the white line.';
  return 'Lap invalid.';
}
function qualifyingResults(){
  const s=session;
  const clean=s.lapValid[0]!==false;
  const time=clean?s.laps[0]:null;
  const q=qualifyingGrid(g.track,settings.wet,time);
  let applied=true;
  if(s.round!=null)applied=s.round===season?.results.length&&qualify(season,time);
  else qualifications[surface()]={grid:q.grid,time};
  if(applied)save();
  const reason=clean?'':invalidReason(s.lastLapReason)+' ';
  const note=!applied?'This round has changed. Grid unchanged.':
    saveFailed?reason+'Grid in memory only. Save failed.':
    !clean?reason+'Retry for a better grid.':
    s.round!=null?'Starting grid saved for championship round '+(s.round+1)+'.':'Grid saved for this circuit and weather.';
  const grid=q.grid.map((id,i)=>row('P'+(i+1)+'　'+drivers[id],id===0&&!clean?'Invalid':duration(q.times[id]),!id)).join('');
  panel('finish','P'+(1+q.grid.indexOf(0))+' / 7','Qualifying   /   '+g.track.name,[
    ['Race weekend',()=>s.round!=null?championship.round(2):weekend(2),'race'],['Retry',()=>start(true,true,'qualifying',s.round),'retry'],linkHome
  ],grid,note);
}
function pitMenu(index=0){
  const s=session,p=s.player;
  const lap=nextPitLap(s);
  if(!p.pitRequested&&lap===null){
    panel('strategy','Pit strategy',g.track.name+'   /   Lap '+s.lap+' of '+s.totalLaps,
      [['Back',returnToPause,'back']],row('On the car',p.compound)+row('Stops',p.stops)+
      row('Time penalty','+'+p.penalty+' s'),'Pit window closed. Finish this race on the current set.');
    return;
  }
  const items=[[p.pitRequested?'Cancel stop':'Request stop',()=>{s.requestPit();drive()},'race']];
  if(!settings.wet)items.push(['Next tyres',d=>{s.cycleCompound(d);pitMenu(1)},null,s.nextCompound]);
  const assessment=(s.race.damageEnabled?wingReport(s,row):'');
  items[0][4]=p.pitRequested?'Box on lap '+p.pitLap+'   /   '+s.nextCompound+'. Select to cancel.':
    lap>s.lap?'Entry line passed. A request now books lap '+lap+'.':'Box on lap '+lap+'   /   '+s.nextCompound+'   /   '+pitLimit(settings)+' pit limiter.';
  if(p.wingDamage){
    const slot=items.length;
    items.push(['Front wing',()=>{p.repairWing=!p.repairWing;pitMenu(slot)},null,
      p.repairWing?'Replace  +'+wingTime+' s':'Keep']);
  }
  items.push(['Back',returnToPause,'back']);
  panel('strategy','Pit strategy',g.track.name+'   /   Lap '+s.lap+' of '+s.totalLaps,items,
    assessment+(s.weather?row('Forecast',s.weather.forecast)+row('Tyre advice',s.weather.advice,true):'')+
    row('On the car',p.compound)+row('Next set',s.nextCompound,true)+row('Tyre wear',Math.round(Math.max(...p.wear)*100)+'%')+
    row('Stops',p.stops)+row('Track limits',p.warnings%3+'/3')+row('Time penalty','+'+p.penalty+' s'),
    p.wingDamage?'Choose whether to fit a fresh wing at your tyre stop. Request a stop before pit entry.':
    'Call before the pit entry. The crew takes over at '+pitLimit(settings)+'. Choose a new compound before entry.',index);
}
function pause(){
  if(graphicsLost())return;
  photo.close();
  if(mode==='sky'||mode==='skyReplay'){flight.pause();return}
  if(mode==='film'){
    if(film.kind==='intro'){
      endOpening(film);
      keys.clear();
      music.stop();
      if(flight.active)flight.pause();
      else pauseMenu();
    }
    else stopFilm();
    return;
  }
  if(mode!=='drive')return;
  keys.clear();
  if(benchmark){if(tour)endTour(false);else{home();testMenu()}return}
  pauseMenu();
}
// Child panels leave the simulation suspended. Return to the row that
// opened the panel, even when replay or pit strategy was available.
function returnToPause(){
  if(flight.active)flight.pause(pausedRow);
  else pauseMenu(pausedRow);
}
function exitChoice(item,warning){
  return [item[0],()=>{
    leaveRace(panel,item,{
      session:flight.active?flight.race:session,special:flight.active,stay:returnToPause,warning
    });
    // A second click on the old pause row can land on the new dialog.
    if(warning&&!warning.restart){
      el('panel').classList.add('trialExit');
      el('panel').onmousedown=e=>{
        if(e.detail>1){
          e.preventDefault();
          cancelMenuPress();
          focus(0);
        }
      };
    }
  },item[2]];
}
// Browse follows the trial just left, without replacing the Home shortcut.
function trialDestinations(course,leave){
  function finish(destination){
    if(graphicsLost())return;
    const open=()=>{
      if(destination!=='home'){
        const workshop=destination==='garage';
        parkRoad();
        directRace=false;
        trialBrowse=true;
        raceFormat=formats[1];
        venueIndex=courses.indexOf(course);
        // Prepare the usual circuit selection before opening the garage.
        // Done can then return to this course, weather and Time trial.
        paddock(workshop?garageRow:venueIndex);
        if(workshop)garage(true);
      }else home('Race');
      if(g.preview)drawPicker(0);
    };
    if(!leave)return open();
    leave();
    flightOptions.swap('Returning to the paddock',open,null,'trial');
  }
  const browse=()=>finish('browse');
  const choices=[['Choose circuit',browse,'race'],['Main menu',()=>finish('home'),'back']];
  return {browse,choices,workshop:['Garage',()=>finish('garage'),'garage']};
}
function trialExits(course,leave,best){
  // An unfinished lap needs confirmation. A completed result can leave directly.
  const {workshop,choices}=trialDestinations(course,leave);
  return [exitChoice(workshop,{best,workshop:true}),...choices.map(item=>exitChoice(item,{best}))];
}
// A temporary setup on the chosen car. Keep the save guard up across
// both asynchronous venue changes, including their automatic saves.
function firstDrive(){
  lesson={original:{...settings},hints:true};
  prepareDrive('azur');
}
// A private listening and driving comparison, accessible only from #gears.
// Never offer the short gearbox in a timed event or a field of rivals.
const testSetup={short:true,manual:false,course:0};
function gearTest(index=0){
  const t=testSetup;
  const start=()=>{
    lesson={original:{...settings},campaign:true,practice:true,gearTest:true,hints:false};
    prepareDrive(venues[t.course]);
  };
  const instructions=t.manual?
    'Upshift with '+key('KeyE')+' or A. Downshift with '+key('KeyQ')+' or B.':
    'Accelerate from rest. Pause to swap the ratios and try again.';
  panel('gearTest','Gearbox test','Private   /   Solo free drive',[
    ['Start',start,'go',undefined,instructions],
    ['Ratios',()=>{t.short=!t.short;gearTest(1)},null,t.short?'Short':'Standard','Listen for the first shift. Both sets keep the same eighth gear.'],
    ['Shifting',()=>{t.manual=!t.manual;gearTest(2)},null,t.manual?'Manual':'Automatic',instructions],
    ['Circuit',dir=>{t.course=(t.course+dir+venues.length)%venues.length;gearTest(3)},null,venueName(venues[t.course]),'Dry road. No rivals or timed laps.'],
    ['Main menu',()=>home('Race'),'back',undefined,'Leave the test. Your usual gearbox and records stay unchanged.']
  ],'','',index);
}
function prepareDrive(course){
  const {wet,golden}=campaignConditions(lesson.campaign&&!lesson.practice?course:null);
  Object.assign(settings,baseline,{view:3,manual:lesson.gearTest?testSetup.manual:false,assist:true,abs:true,tc:true,
    wet,golden,dynamic:false,films:false,damage:false,radio:false,racingLine:'Off'});
  pendingWeather=true;
  visit(course,()=>{
    restartDrive();
    if(lesson.paused||document.hidden||!document.hasFocus())pause();
    lesson.paused=false;
  });
}
function restartDrive(){
  settings.hud=true;
  settings.telemetry=false;
  best=null;
  start(!!lesson.practice,true,lesson.campaign?'campaign':'firstDrive');
}
function leaveDrive(browse=false,invitation=false,setupTest=false){
  const inStory=lesson.campaign,exploring=browse==='explore';
  if(inStory)story.leave();
  Object.assign(settings,lesson.original);
  pendingWeather=true;
  visit(settings.venue,()=>{
    best=records[surface()]??null;
    home(browse||lesson.gearTest?'Race':inStory?'Campaign':'First drive');
    lesson=null;
    if(setupTest)gearTest();
    else if(exploring)explore();
    else if(browse)openRace();
    else if(invitation)enterCampaign();
  },{returnLabel:setupTest?'Returning to gearbox test':exploring?'Preparing the circuits':browse?'Returning to Race':invitation?'Returning to Campaign':'Returning to the main menu'});
}

// The same temporary profile covers the complete outing, including changes
// of venue between an invitation, a rematch and a free drive.
function storyDrive(course,practice=false,rolling=false){
  if(!lesson)lesson={original:{...settings},campaign:true,hints:true};
  lesson.reveal=openRoad&&!practice&&course==='summit'&&story.completed===1&&lesson.original.films;
  lesson.practice=practice;
  lesson.rolling=rolling;
  lesson.freeRolling=false;
  story.leave();
  prepareDrive(course);
}
function enterCampaign(){
  if(!story.completed)return storyDrive('azur');
  storyMenu();
}
function wingInvitation(s){
  const back=()=>storyMenu(s,'Canyon Flight');
  function fly(){
    const original=lesson?.original??{...settings};
    lesson={original,campaign:true,exhibition:true};
    story.leave();
    Object.assign(settings,baseline,{view:3,manual:false,assist:true,abs:true,tc:true,
      guidance:'assisted',wet:false,golden:false,dynamic:false,films:false,damage:false,
      radio:false,racingLine:'Off',hud:true,telemetry:false});
    flight=airEvent;
    flight.exhibition(()=>Object.assign(settings,original),message=>{
      lesson=null;
      best=records[surface()]??null;
      storyMenu(null,message?'Canyon Flight':'Race at Col du Vent',message);
    });
  }
  panel('wingInvite','Canyon Flight','Exhibition   /   One lap with Marchi',[
    ['Fly with Marchi',fly,'go'],
    [s?'Back to the flag':'Campaign map',back,'back']
  ],row('Road','Automatic · Brake assist')+row('Flight','Assisted · High chase')+
     row('Scoring','No records or progress'),
    'Hold the throttle and launch straight. Watch Marchi take off. Guidance helps you through both rings and onto the runway.');
  showCourse('canyon',{lighting:'day'});
}
function storyMenu(s=null,highlight='',message=''){
  const done=story.completed===2,course=s?.track.id??(done?'summit':'azur');
  const complete=openRoad&&done&&course==='summit'&&(!s||campaignFinish(s));
  const actions=[];
  function add(name,where,art,note){
    const item=[name,()=>storyDrive(where),art,undefined,note];
    item.destination=where;
    actions.push(item);
  }
  const invitation=['Canyon Flight',()=>wingInvitation(s),'go',undefined,
    'See Marchi unfold his wings. Optional assisted flight. No records or progress.'];
  invitation.destination='canyon';
  if(complete)actions.push(['Explore',()=>s?leaveDrive('explore'):explore(),'go',undefined,
    'Choose from seven circuits. Take flight, dive under the ice or race above Earth.']);
  if(wingStudy&&story.completed&&!done)actions.push(invitation);
  if(story.completed&&course!=='summit'){
    add(done?'Return to Col du Vent':'Race at Col du Vent','summit','go',
      'One full lap. Climb the switchbacks and race back down.');
  }
  add(!s&&done?'Race at Col du Vent':'Race again',course,'retry',
    s&&openRoad&&course==='summit'?'One more lap. Try to beat your time.':
    s?'Push through the left or set up the last right?':
      course==='azur'?'Another run at the last three turns.':'Race a full mountain lap.');
  if(s&&recording&&recording.end>recording.start)actions.push(linkReplay());
  if(course==='summit'&&(!openRoad||!s))add(openRoad?'Race at Port Azur':'Return to Port Azur','azur','race','Race through the harbour again.');
  if(wingStudy&&done)actions.push(invitation);
  // Reuse the replay row interaction. The arrows change the launch,
  // the label starts it. Keep the choice local to this particular map.
  let rolling=!!s&&lesson.freeRolling;
  const standingNote='Solo from rest. Use the arrows for a rolling start. No clock.';
  const rollingNote='Solo in second gear. Press the throttle when ready. No clock.';
  const practice=['Free drive',()=>storyDrive(course,true,rolling),'gauge',
    rolling?'Rolling':'Standing',rolling?rollingNote:standingNote];
  practice.destination=course;
  practice.adjust=()=>{
    rolling=!rolling;
    if(s)lesson.freeRolling=rolling;
    practice[3]=rolling?'Rolling':'Standing';
    practice[4]=rolling?rollingNote:standingNote;
    buttonLabel(commands.children[selected],practice[0],practice[2],practice[3]);
    el('note').textContent=practice[4];
  };
  actions.push(practice);
  actions.push(['Main menu',()=>s?leaveDrive():home('Campaign'),'back',undefined,
    story.notice||'Leave the campaign. Your standalone race stays selected.']);
  const index=Math.max(0,actions.findIndex(item=>item[0]===highlight));
  panel(s?'finish':'campaign',s?'At the flag':done?'Both races complete':'The next race',
    s?venueName(course)+'   /   '+(complete?'Campaign complete':course==='azur'?'First drive':'Mountain duel'):'Campaign   /   Route map',
    actions,'','',index);
  chart=campaignChart(el('extra'),{
    course,cleared:story.completed,focus:actions[index].destination,oneWay:complete&&!!s,
    exhibition:wingStudy&&story.completed?courseCard('canyon'):null,
    speaker:'Race control',status:[message,story.notice].filter(Boolean).join(' '),
    message:complete?'All seven circuits are yours to explore.':done?'Both races finished. Choose a rematch.':'One race finished. Col du Vent is open.'
  });
  if(s)refreshCampaignResult(s);
}
function refreshCampaignResult(s){
  const result=campaignResult(s),mountain=s.stage==='summitDuel',valid=campaignFinish(s);
  const ranked=result==='win'||result==='loss';
  el('heading').textContent=campaignHeading(s);
  chart.rows.innerHTML=valid?finishRows(s,ranked,ranked?campaignMargin(s):''):'';
  const signedOff=openRoad&&mountain&&ranked&&valid&&story.completed===2&&writing.index<0;
  const reply=signedOff?{speaker:'Race control',message:'You’re ready to explore. Where to next?'}:
    writing.reply(result,mountain,valid);
  chart.update({...reply,status:story.notice});
}
const driveLinks=[
  ['Choose circuit',()=>leaveDrive(true),'race',undefined,'Try Canyon Flight next. Your car grows wings.'],
  ['Main menu',()=>leaveDrive(),'back']
];
function drivePause(index){
  if(lesson.gearTest){
    panel('pause','Gearbox test',g.track.name+'   /   '+(settings.manual?'Manual':'Automatic'),[
      ['Resume',()=>drive(),'go'],
      ['Restart',restartDrive,'retry'],
      ['Swap & restart',()=>{testSetup.short=!testSetup.short;restartDrive()},'retry',undefined,
        'Try the '+(testSetup.short?'standard':'short')+' ratios from the same spot.'],
      ['Gearbox setup',()=>leaveDrive(false,false,true),'tune'],
      ['Main menu',()=>leaveDrive(),'back']
    ],row('Current set',session.launchTitle),'Solo test. No times or progress saved.',index);
    return;
  }
  if(lesson.campaign){
    const practice=lesson.practice,harbour=session.stage==='firstDrive';
    const actions=[['Resume',()=>drive(),'go']];
    if(harbour)actions.push(['Driving tips',()=>{lesson.hints=session.hints=!session.hints;drivePause(1)},'help',session.hints?'On':'Off']);
    actions.push(['Restart',restartDrive,'retry']);
    if(story.completed)actions.push(['Campaign map',()=>leaveDrive(false,true),'campaign']);
    else actions.push(['Choose circuit',()=>leaveDrive(true),'race']);
    actions.push(['Main menu',()=>leaveDrive(),'back']);
    panel('pause',practice?'Free drive':harbour?'First drive':'Mountain duel',g.track.name+'   /   Automatic',
      actions,'',practice?'No times, points or records. Explore at your own pace.':
      'Finish to move on, even in second place. You can always try again.',index);
    return;
  }
  panel('pause','First drive','Port Azur   /   Brake assist   /   Automatic',[
    ['Resume',()=>drive(),'go'],
    ['Driving tips',()=>{lesson.hints=session.hints=!session.hints;drivePause(1)},'help',session.hints?'On':'Off'],
    ['Restart',restartDrive,'retry'],...driveLinks
  ],'','Three turns to the flag. Race Marchi or take it at your own pace.',index);
}
function driveFinish(s,index){
  if(lesson.campaign){
    return storyMenu(s,list[index]?.[0]==='Instant replay'?'Instant replay':'');
  }
  const fact=s.boosted?'Boost on the final straight':'930 m harbour sprint';
  panel('finish',s.position===1?'You beat Marchi':'You made it',
    'Port Azur   /   '+fact,[
      driveLinks[0],['Race again',restartDrive,'retry',undefined,'Take another run at the last three turns.'],driveLinks[1]
    ],finishRows(s),'Your usual driving settings return when you leave.');
}

function pauseMenu(index=0){
  g?.resetLook?.();
  g.track.setLights(0);
  // A brake pedal held while resuming must never complete a reverse gesture.
  session.player.reverseReady=session.player.reverseHeld=false;
  session.player.steerHold=0;
  prev='pause';
  if(lesson)return drivePause(index);
  const s=session;
  const current=s.lapReason&&s.start!==null?s.lap+' · Invalid · '+s.lapReason:s.lap;
  const last=s.lastLapReason?'Invalid · '+s.lastLapReason:duration(s.laps.at(-1));
  const stats=row('Current lap',current)+row('Best lap',duration(best))+row('Last lap',last)+
    (!s.solo&&s.player.warnings?row('Track limits',s.player.warnings%3+'/3'):'')+
    (!s.solo&&s.player.penalty?row(s.player.warnings<3?'Recovery':'Time penalties','+'+s.player.penalty+' s total'):'');
  const exits=[];
  if(s.round!=null||s.stage==='race'||s.stage==='qualifying'||s.stage==='practice'){
    const row=s.stage==='practice'?0:s.stage==='qualifying'?1:2;
    exits.push(['Race weekend',()=>session.round!=null?championship.round(row):weekend(row),'race']);
    if(s.round!=null)exits.push(['Championship',()=>championship.hub(),'trophy']);
  }else if(s.stage==='cup')exits.push(['Riviera Cup',()=>cup(),'go']);
  const qualifying=s.stage==='qualifying'&&s.start!==null&&s.player.invalidLap;
  const trial=s.solo&&!s.stage&&s.round==null;
  const retryLap=trial&&s.start!==null&&s.player.invalidLap;
  const advice=qualifying?invalidReason(s.lapReason)+' Finish for P7 or restart to try again.':
    retryLap?'Finish this lap on track, driving forward.':'';
  panel('pause','Paused',(s.round!=null?'Round '+(s.round+1)+'   /   ':'')+stageName()+(s.solo?'':'   /   P'+s.position)+'   /   '+(settings.manual?'Manual':'Automatic'),[
    ['Resume',()=>drive(),'go'],['Restart',()=>start(session.solo,true,session.stage,session.round),'retry'],
    ...lab.options(s),
    ...(s.pitsOpen&&!s.player.pitting?[['Pit strategy',()=>pitMenu(),'race']]:[]),
    ...exits.map(item=>exitChoice(item)),
    ...(recording.end>.3?[linkReplay()]:[]),linkSettings,linkHelp,
    ...(trial?trialExits(s.track.id):[exitChoice(s.stage==='world'?tourLink:linkHome)])
  ],stats,advice,index);
  if(trial){
    el('panel').classList.add('trialPause');
    el('note').classList.add('explain');
  }
}
// Group conditions by circuit to avoid building each venue twice.
function testMenu(index=lastTests){
  prev='home';
  const {width,height}=g.renderer.domElement;
  const quick=g.track.name+'   /   '+conditions()+'   /   '+cameras[settings.view];
  const options=[
    ['Quick sample',testPerformance,'time',undefined,quick+'. 2 s warm-up, then 20 s of driving.'],
    ['All seven',()=>startTour(true),'wing',undefined,'Three road samples plus full laps of Canyon Flight, Frostfjord, Earthrise and Borealis Sound.'],
    ['Road comparison',()=>startTour(false),'race',undefined,'Test Port Azur, Col du Vent and Sirocco Park in daylight and night rain.'],
    ['Circuit test',()=>focusedTests(),'gauge',undefined,'Repeat a flight, launch or dive on one circuit.']
  ];
  if(lastReport)options.push(['Last results',()=>previousReport(0),'gauge',undefined,'Review the previous test or export its results.']);
  options.push(['Back',back,'back',undefined,'Return to Graphics.']);
  const info='<div class="testSetup"><div><small>Preset</small><b>'+presetName(settings)+
    '</b></div><div><small>Render size</small><b>'+width+' × '+height+
    '</b></div><div><small>Target</small><b>'+settings.goal+' FPS</b></div></div>';
  panel('tests','Performance','Automatic driving   /   Esc cancels',options,info,'',index);
  ['22 s','~7 min','~3 min'].forEach((t,i)=>commands.children[i].querySelector('i').prepend(t));
}
let focusCourse=0,focusedRun=null;
function cancelTestLoad(){
  const run=tour??focusedRun;
  if(run)run.cancelled=true;
}
function focusedTests(index=0,message=''){
  const ids=courses.slice(venues.length),id=ids[focusCourse];
  const target=specialEvent(id),details=target.summary(id);
  const run=test=>{
    const row=selected;
    flight=target;
    focusedRun={};
    target.measure(id,test,error=>{
      focusedRun=null;
      focusedTests(row,error);
    });
  };
  panel('focusTest','Circuit test','Graphics   /   Performance',[
    ['Circuit',dir=>{focusCourse=(focusCourse+dir+ids.length)%ids.length;focusedTests()},null,courseCard(id).name],
    ...(id==='dive'?[]:[['Test flight',()=>run(true),'wing']]),
    ['Test full lap',()=>run('lap'),'gauge'],
    ['Back',back,'back']
  ],row('Conditions',details.conditions)+row('Target',settings.goal+' FPS'),
    message||'Automatic driving with five cars. Esc cancels. Change camera and conditions in Race setup.',index);
  showCourse(id,details);
}
function startTour(seven=false){
  const {venue,wet,view,golden}=settings;
  const schedule=seven?[
    ...venues.map(venue=>({venue,wet:venue==='summit'})),
    {event:airEvent,course:'canyon',name:'Canyon Flight',label:'Day flight',wet:false},
    {event:airEvent,course:'fjord',name:'Frostfjord',label:'Night flight',wet:true},
    {event:orbitEvent,course:'orbit',name:'Earthrise',label:'Zero-g',wet:false},
    {event:diveEvent,course:'dive',name:'Borealis Sound',label:'Polar dive',wet:false}
  ]:venues.flatMap(venue=>[false,true].map(wet=>({venue,wet})));
  tour={original:{venue,wet,view,golden},homeIndex:lastHome,seven,schedule,results:[]};
  settings.golden=false;
  settings.view=0;
  nextTest();
}
function nextTest(){
  const {schedule,results}=tour;
  if(results.length===schedule.length){endTour(true);return}
  const {event,course,name,label,venue,wet}=schedule[results.length];
  if(event){
    flight=event;
    flight.surveyLap({course,wet},results.length+1,(rows,message)=>{
      if(!rows){endTour(false,message);return}
      results.push({name,label,stats:rows.at(-1),sectors:rows.slice(0,-1)});
      nextTest();
    });
    return;
  }
  settings.wet=wet;
  visit(venue,()=>{
    g.updateSettings();
    audio.setWet(wet);
    best=records[surface()];
    testPerformance();
  });
}
// The road mixer survives scene replacement. Retire its loops before
// the loading overlay, including on cancellation and resize.
function stopBenchmark(){
  if(!benchmark)return;
  audio.fadeFinish();
  benchmark.dispose();
  benchmark=null;
}
function endTour(completed,message=''){
  const {original,results,seven,homeIndex}=tour;
  stopBenchmark();
  const restore=()=>{
    tour=null;
    g.updateSettings();
    audio.trackLength=g.track.length;
    audio.setWet(settings.wet);
    best=records[surface()];
    home(homeIndex);
    if(!completed){
      testMenu();
      if(message)el('note').textContent=message;
    }
    if(completed){
      lastReport={...tourReport(results,settings,g.renderer.domElement),csv:exportResults(results,settings,g.renderer.domElement),tour:true,seven,goal:settings.goal};
      previousReport(0);
    }
  };
  Object.assign(settings,original);
  if(g)visit(original.venue,restore);
  else flightOptions.swap('Returning to the paddock',restore,null,true);
}
function testPerformance(){
  start(false,true,undefined,null,true);
  benchmark=new Benchmark(g.renderer.getContext(),settings.goal);
  session.player.manual=false;
  el('hud').hidden=false;
}
function report(){
  const stats=benchmark.result();
  stopBenchmark();
  if(tour){
    tour.results.push({...tour.schedule[tour.results.length],stats});
    nextTest();
    return;
  }
  const {statsHtml,advice}=performanceReport(stats,settings,g.renderer.domElement,cameras[settings.view]);
  const csv=exportResults([{name:g.track.name,label:conditions(),stats}],settings,g.renderer.domElement,cameras[settings.view]);
  lastReport={statsHtml,advice,goal:settings.goal,csv,venue:settings.venue,weather:conditions(),view:settings.view};
  previousReport(0);
}
let lastReport;
function previousReport(index=1){
  const {statsHtml,advice,tour:multi,seven,csv}=lastReport;
  const same=multi||(lastReport.venue===settings.venue&&lastReport.weather===conditions()&&lastReport.view===settings.view);
  prev='report';
  panel('finish',multi?'Circuit comparison':'Performance',(seven?'3 road samples + 4 full laps':multi?'6 × 20 second samples':'20 second sample')+'   /   '+lastReport.goal+' FPS target',[
    [same?'Run again':'Quick sample',multi?()=>startTour(seven):testPerformance,'retry',undefined,
      same?advice:'Run with your current selection. '+g.track.name+' / '+conditions()+' / '+cameras[settings.view]],['Graphics',()=>setup('display'),'display'],
    ...(!multi||seven?[['Road comparison',()=>startTour(),'race',undefined,'Six road samples in daylight and rain. Esc cancels.']]:[]),
    ...(!seven?[['All seven',()=>startTour(true),'wing',undefined,'Three road samples and four full laps with traffic. Allow about 7 minutes. Esc cancels.']]:[]),exportButton(csv),linkHome
  ],statsHtml,advice,index);
  el('panel').classList.add('benchmark',multi?'comparison':'single');footer();
}
// Store the race as soon as the flag drops, before any optional finish film.
// Returning from a replay or viewing the results twice cannot advance a round.
function scoreSeason(s){
  if(s.stage==='world'){world.roadResult(s);return}
  if(s.stage==='cup'&&!s.scored&&g.track.id===venues[history.length]){
    history.push(s.order.map(c=>c.id));
    s.scored=true;
    save();
  }
  if(s.round==null||s.scored||s.stage!=='race')return;
  s.scored=classify(season,s.round,s);
  if(s.scored)save();
}
function finishDecision(s,ranked){
  const {player:p}=s;
  const raw=s.rawTime(p),penalty=s.finishPenalty(p);
  if(!penalty&&!p.warnings)return '';
  // Every car ahead on the road has already been timed, including
  // anyone who drops behind in the adjusted order.
  const place=1+s.race.cars.filter(c=>s.results.has(c)&&
    (s.rawTime(c)<raw||s.rawTime(c)===raw&&c.id<p.id)).length;
  const strikes=Math.floor(p.warnings/3);
  const cause=[];
  if(strikes)cause.push('Track limits · +'+3*strikes+' s applied');
  if(penalty>3*strikes)cause.push('Recovery · +'+(penalty-3*strikes)+' s');
  if(p.warnings%3)cause.push('Track limits · '+(p.warnings%3===2?'2/3 · next +3 s':'1/3'));
  const times=penalty?'<div>Raw'+(ranked?' P'+place:'')+' <b>'+duration(raw)+'</b> → Adjusted'+
    (ranked?' P'+s.position:'')+' <b>'+duration(s.finishTime)+'</b></div>':'';
  return '<aside class="decision" role="status">'+cause.join('　/　')+times+'</aside>';
}
function finishRows(s,ranked=true,margin=''){
  const missing=!s.lateWindow?'On track':s.pendingResults?'Timing…':'No time recorded';
  // Completed services are frozen when the player finishes. Any later
  // adjudication supplies times and penalties from separate car copies.
  const showStops=s.stage==='race'&&s.totalLaps===9;
  const rows=s.order.map((c,i)=>{
    const t=s.results.get(c),penalty=s.finishPenalty(c);
    const name=s.campaign&&c.id?'Rival':drivers[c.id];
    const driver=(ranked?i+1+'　':'')+name+(penalty?'  +'+penalty+'s':'')+
      (!i&&margin?'  ·  '+margin:'');
    const time=t!=null?duration(t):missing;
    if(!showStops)return row(driver,time,!c.id);
    return '<tr'+(c.id?'':' class="me"')+'><th scope="row">'+driver+'</th><td>'+c.stops+'</td><td>'+time+'</td></tr>';
  }).join('');
  const board=showStops?'<table class="pitBoard" aria-label="Race results"><thead><tr>'+
    '<th scope="col">Driver</th><th scope="col">Pit stops at your finish</th><th scope="col">Time</th>'+
    '</tr></thead><tbody>'+rows+'</tbody></table>':rows;
  return board+finishDecision(s,ranked);
}
function results(index=0){
  audio.fadeFinish();
  const s=session;
  if(lesson)return driveFinish(s,index);
  if(s.stage==='qualifying'){qualifyingResults();return}
  scoreSeason(s);
  const finish=finishRows(s);
  if(s.stage==='world'){
    panel('finish','P'+s.position+' / '+s.race.cars.length,'World Tour   /   '+g.track.name,
      [tourLink,linkReplay()],finish,s.tourReceipt,index);
    return;
  }
  const title=s.round!=null?'Round '+(s.round+1)+'   /   '+g.track.name:stageName();
  const earned=s.round==null?'':s.scored?'   /   +'+racePoints[s.position-1]+' pts':'   /   Round could not be recorded';
  panel('finish','P'+s.position+' / '+s.race.cars.length,'Chequered flag   /   '+title,[
    s.round!=null?['Championship',()=>championship.hub(),'trophy']:s.stage==='cup'?['Cup standings',()=>cup(),'go']:s.stage?['Race weekend',()=>weekend(2),'race']:['Race again',()=>start(false,true),'retry'],linkReplay(),linkHome
  ],finish,'Best lap   /   '+duration(s.bestLap)+earned,index);
}
function back(){
  if(mode==='tests')setup('display',4);
  else if(mode==='focusTest')testMenu(3);
  else if(mode==='advanced')setup('display',1);
  else if(mode==='series')home('Series');
  else if(mode==='raceSetup')paddock(setupRow);
  else if(mode==='garage'&&prev==='car')customize(2);
  else if(['confirmReset','leaveRace','replaceSeason','resetCup','worldReset'].includes(mode))list[0][1]();
  else if(['guidance','tourProfile','round','standings','archive','worldTable','worldArchive'].includes(mode))list.at(-1)[1]();
  else if(mode==='hangar')flight.home();
  else if(mode==='flightHelp')flight.briefing();
  else if(mode==='skyPause')flight.resume();
  else if(mode==='skyResults'||mode==='skyReport')flight.exit();
  else if(mode==='drive')pause();
  else if(mode==='pause')drive();
  else if(mode==='lab'||mode==='strategy')returnToPause();
  else if(mode==='gamepad')settingsMenu(8);
  else if(mode==='keyboard')settingsMenu(7);
  else if(mode==='wheel')settingsMenu(6);
  else if(mode==='calibrate')wheelUI.menu(1);
  else if(mode==='motor')wheelUI.menu(3);
  else if(mode==='venues')circuitReady&&!directRace?pickerState(false,venueIndex):home('Race');
  else if(mode==='car')closeGarage();
  else if(mode==='championship')championship.back();
  else if(mode==='worldTour')series(2);
  else if(mode==='cup')series(0);
  else if(mode==='weekend')roadSetup(3);
  else if(mode==='campaign')home('Campaign');
  else if(mode==='wingInvite')list.at(-1)[1]();
  else if(mode==='gearTest')home('Race');
  else if(mode==='finish'&&lesson)leaveDrive();
  else if(mode==='finish'&&prev==='report')testMenu();
  else if(mode==='finish'&&session.stage==='world')returnToWorld();
  else if(mode==='finish'&&session.round!=null)session.stage==='qualifying'?championship.round(2):championship.hub();
  else if(mode==='finish')session.stage==='cup'?cup():session.stage?weekend(2):home();
  else if(mode==='pilot')setup('driving',8);
  else if(groups.includes(mode))prev==='report'?previousReport():settingsMenu(groups.indexOf(mode));
  else if(mode==='help'&&helpFromSettings)settingsMenu(11);
  else if(mode==='settings'||mode==='help')prev==='pause'||prev==='skyPause'?returnToPause():home('Settings');
}
const groups=['driving','seating','display','garage','sound','advanced','pilot'];
function resetPrompt(keysOnly){
  const cancel=()=>keysOnly?keyMenu(bindings.length+1):settingsMenu(10);
  const confirm=()=>{
    const ok=keyboard.clear();
    if(keysOnly){
      settings.pilotArrows=false;
      save();
      keyMenu(bindings.length+1,ok&&!saveFailed?'Original bindings restored.':'Storage unavailable. Defaults restored for this session.');
      return;
    }
    // Restoring driver preferences in pause must not change the grid,
    // distance or forecast at the next Restart or Race again.
    const {wet,golden,dynamic,distance,venue,chassis,livery,roadCars,sprintStops}=settings;
    Object.assign(settings,defaults,{wet,golden,dynamic,distance,venue,chassis,livery,roadCars,sprintStops});
    driver.choose();setMenuMotion(settings.menuMotion);
    pads.manual=null;wheel.connect();save();g?.updateSettings();settingsMenu(10);
    if(!ok)el('note').textContent='Key bindings reset for this session only.';
  };
  panel('confirmReset',keysOnly?'Reset keys?':'Restore defaults?','Settings',[
    ['Keep settings',cancel,'back'],[keysOnly?'Reset keys':'Restore defaults',confirm,'retry']
  ],'',keysOnly?'Restore the original keys and Driving arrows. Keep all other settings.':
    'Reset controls, wheel calibration, driving aids, setup, sound, camera and graphics. Times, championships and livery stay saved.');
}
function settingsMenu(index=0){
  const items=[
    ['Driving aids',()=>setup('driving'),'gauge'],
    ['Camera & seat',()=>setup('seating'),'camera'],
    ['Graphics',()=>setup('display'),'display'],
    ['Car setup',()=>setup('garage'),'tune'],
    ['Sound & radio',()=>setup('sound'),'audio'],
    option('Race cinematics','films',[false,true],['Off','On'],()=>settingsMenu(5)),
    ['Steering wheel',()=>wheelUI.menu(),'tune'],
    ['Keyboard',()=>keyMenu(),'tune'],
    ['Gamepad',()=>padMenu(),'tune'],
    option('Speed units','speedUnits',speedUnits,null,()=>settingsMenu(9)),
    ['Restore defaults',()=>resetPrompt(false),'retry'],
    ['Controls',()=>help(true),'help'],
    ['Back',back,'back']
  ];
  panel('settings','Settings','Preferences',items,'','Left / right to adjust   •   Autosaved',index);
}
const option=settingsOptions(settings,prop=>{
  if(prop==='view')driver.choose('view');
  if(prop==='menuMotion')setMenuMotion(settings.menuMotion);
  if(prop==='guidance'||prop==='approach'){
    if(prop==='approach')settings.guidance='direct';
    driver.choose('guidance');
  }
  if(['scale','reflections','shadows','mirrors','taa'].includes(prop))g?.updateSettings();
  save();
});
function setup(id,index=0){
  const items=[];
  const change=(name,prop,values=[false,true],labels=['Off','On'],unit='')=>{
    const item=items.length;
    items.push(option(name,prop,values,labels,()=>setup(id,item),unit));
  };
  let title,note;
  const amount=['Off','Reduced','Full'];
  if(id==='garage'){
    title='Car setup';
    for(const [label,k,values,unit,help] of tuning){
      change(label,k,values,null,unit);
      items.at(-1)[4]=help;
    }
    items.push(['Standard setup',()=>{Object.assign(settings,baseline);save();setup('garage',5)},'retry',undefined,'Restore all five chassis settings to standard.']);
    note='Changes apply when you drive. Saved on this device.';
  }else if(id==='sound'){
    title='Sound & radio';
    change('Master volume','volume',Array.from({length:11},(_,i)=>10*i),null,'%');
    change('Engineer radio','radio',[false,true],['Off','Captions']);
    change('Music volume','music',Array.from({length:11},(_,i)=>10*i),null,'%');
    change('Replay music','replayMusic');
    items[0][4]='Overall level for the car, environment and music. Menus are silent.';
    items[1][4]='Show race updates as captions, even when muted. Replays and performance tests hide them.';
    items[2][4]='Adjust the music in race intros and replays. Set to 0% to switch it off.';
    items[3][4]='Add a quiet instrumental track to the recorded race sounds. Pausing stops both.';
    note='Music and radio settings are saved on this device.';
  }else if(id==='driving'){
    title='Driving aids';
    change('Braking & steering assist','assist');
    change('Anti-lock brakes','abs');
    change('Traction control','tc');
    change('Gearbox','manual',[false,true],['Automatic','Manual']);
    change('Tyre telemetry','telemetry');
    change('Driving HUD','hud');
    change('Corner guide','coach');
    change('Collision damage','damage');
    const notes=['Controls braking and steering help. Follow road uses this for flight, orbit and diving.',
      'Reduces brake pressure at a tyre about to lock.',
      'Limits torque when a driven tyre loses grip.',
      settings.manual?'Shift with '+key('KeyQ')+' / '+key('KeyE')+' or B / A. Stop in first and shift down for reverse.':
        'To reverse, stop, release the brake and press it again. Use throttle to drive forward.',
      'Press '+key('KeyT')+' or D-pad down for tyre data on the road and flight, orbit or dive readings off it.',
      'Press '+key('KeyH')+' to hide the screen overlay. The steering wheel stays active.',
      'Shows the next turn and suggested speed based on grip. The guide never steers or brakes for you.',
      'Road race contact can bend the wing and suspension. Tyre stops reset alignment.',
      'Driving aids are saved on this device.'];
    items.forEach((item,i)=>item[4]=notes[i]);
    items.push(['Flight & dive',()=>setup('pilot'),'wing',undefined,'Choose guidance for flight, zero-G and diving, independently of your gearbox.']);
    change('Racing line','racingLine',racingLines,racingLines);
    items.at(-1)[4]='Practice and Time trial only';
    note=notes.at(-1);
  }else if(id==='pilot'){
    title='Flight & dive';
    change('Guidance','guidance',guidanceValues,guidanceOptions);
    const assisted=settings.guidance==='follow'?settings.assist:settings.guidance==='assisted';
    items[0][4]=settings.guidance==='follow'?'Follows braking & steering assist. Currently '+(assisted?'Assisted.':'Direct with manual approach.'):
      assisted?'Guidance helps you line up with the gates. Road aids stay separate.':'You control pitch, direction and speed. Choose how much help to use on final approach.';
    if(!assisted){
      change('Approach','approach',approachValues,approachValues.map(v=>approachLabels[v]));
      if(settings.guidance==='follow')items[1]=['Approach',dir=>{
        settings.guidance='direct';settings.approach=dir<0?'assist':'cues';
        driver.choose('guidance');save();setup(id,1);
      },null,'Manual'];
      items[1][4]='Changing this selects Direct. Manual leaves you in control. Cues adds prompts. Assist helps you line up.';
    }
    note='These preferences apply to all four circuits with a transformation.';
  }else if(id==='seating'){
    title='Camera & seat';
    change('Camera','view',[0,1,2,3],cameras);
    change('Perspective','helmet',[false,true],['Driver','Helmet']);
    change('Seat height','seat',[-3,-2,-1,0,1,2,3],null,' cm');
    change('Seat position','reach',[-4,-2,0,2,4,6],['4 cm forward','2 cm forward','Centre','2 cm back','4 cm back','6 cm back']);
    change('Field of view','fov',[55,59,63,67,71,75],null,'°');
    change('Halo pillar','halo',[0,1,2],['Faded','Solid','Hidden']);
    change('Head movement','motion',[0,.5,1],amount);
    change('Look into turns','apex',[0,.5,1],amount);
    change('Visor debris','dirt');
    change('Replay start','replayChase',[false,true],['Auto','Chase']);
    items.at(-1)[4]='Chase starts behind the car. Auto uses the director on roads and chase on transforming circuits.';
    note='Adjust the cockpit with left / right. Press '+key('KeyV')+' or D-pad up to pull a tear-off.';
  }else if(id==='advanced'){
    title='Advanced';
    const p=activeProfile(settings);
    change('Render scale','scale',[.7,.8,.9,1],['70%','80%','90%','100%']);
    items.at(-1)[4]='Lower the render size to improve frame rate. Menu text stays sharp.';
    if(settings.quality){
      if(settings.quality>=2){
        change('Temporal anti-aliasing','taa');
        items.at(-1)[4]='Combine recent frames to reduce shimmer on thin edges.';
      }
      change('Reflections','reflections',[-1,0,1,2,3,4],['Preset · '+Math.round(1000*p.reflection)/10+'%','Off','34%','55%','62%','75%']);
      items.at(-1)[4]='Set the resolution of reflections on wet roads.';
      change('Shadows','shadows',[-1,0,1,2,4],['Preset · '+(p.cascade?'Dual':p.shadow),'Off','1536','3072','4096']);
      items.at(-1)[4]=p.cascade?'Preset uses two shadow maps. Choose a resolution to use just one.':'Higher shadow resolution keeps fine details visible in sunlight.';
      change('Mirror refresh','mirrors',[-1,1,2,3,4],['Preset · '+p.mirror+' Hz','20 Hz','40 Hz','50 Hz','60 Hz']);
      items.at(-1)[4]='Update the cockpit mirrors more often for smoother movement behind you.';
      change('Motion blur','blur',[0,.65,1.25],['Off','Subtle','Full']);
      items.at(-1)[4]='Adjust the streaks on moving objects. Turn off for a sharper view at speed.';
    }
    note=prev==='skyPause'?'Rendering quality updates the next time the circuit loads.':'Return to Graphics. Changes are saved on this device.';
  }else{
    title='Graphics';
    items.push(['Preset',dir=>{
      cyclePreset(settings,dir);
      g?.updateSettings();save();setup(id,0);
    },null,presetName(settings),'Changing preset resets anti-aliasing, reflections, shadows and mirrors.']);
    items.push(['Advanced',()=>setup('advanced'),'tune',undefined,settings.quality?
      'Adjust render scale and individual effects.':'Low offers render scale only. Choose Medium or higher for more effects.']);
    change('Show FPS','fps');
    items.at(-1)[4]='Show a live frame rate counter.';
    change('Test target','goal',[45,60,90,120],null,' FPS');
    items.at(-1)[4]='Score frame pacing against this target. The display refresh rate stays the same.';
    if(!['pause','report','skyPause'].includes(prev))items.push(['Performance test',()=>testMenu(),'gauge',undefined,
      'Run a sample or compare circuits at the current settings.']);
    change('Menu motion','menuMotion',motionValues,['System · '+(reducedMotion()?'Reduced':'Full'),'Full','Reduced']);
    items.at(-1)[4]='System follows Animation effects in Windows. Driving cameras are unchanged.';
    note=prev==='skyPause'?'Rendering quality updates the next time the circuit loads.':'Graphics settings are saved on this device.';
  }
  items.push(['Back',back,'back',undefined,note]);
  const extra=id==='display'||id==='advanced'?renderSize():id==='garage'?garageSheet():'';
  const subtitle=prev==='skyPause'&&['display','advanced'].includes(id)?'Quality applies on next load':
    id==='advanced'?'Graphics   /   '+presetName(settings):prev==='car'?'Garage':'Settings';
  panel(id,title,subtitle,items,extra,note,index);
}
function renderSize(){
  const canvas=el('world');
  return row('Render size',canvas.width+' × '+canvas.height,true)+row('Display',screenSize());
}
function screenSize(){return Math.round(innerWidth*devicePixelRatio)+' × '+Math.round(innerHeight*devicePixelRatio)}
function keyMenu(index=0,note='Choose an action, then press a new key. Select Arrow keys to change how you fly and dive.'){
  const closed=prev==='pause'&&!session.solo&&!session.pitsOpen?bindings.findIndex(([,k])=>k==='KeyX'):-1;
  const actions=bindings.map(([name,k],i)=>i===closed?['Pits closed',()=>{},null,'—']:[name,()=>listen(i),null,key(k)]);
  const arrows=option('Arrow keys','pilotArrows',[false,true],['Driving','Piloting'],()=>keyMenu(bindings.length));
  arrows[4]=settings.pilotArrows?
    'After launch, ↑ climbs or rises and ↓ descends or dives. Use '+key('KeyW')+' / '+key('KeyS')+' for power and braking.':
    '↑ accelerates and ↓ brakes everywhere. Select Piloting to fly and dive with the arrows.';
  actions.push(arrows,['Reset keys',()=>resetPrompt(true),'retry'],['Back',back,'back']);
  panel('keyboard','Keyboard','Driving controls',actions,'',note,index);
  if(closed>=0)commands.children[closed].disabled=true;
}
let captureKey;
function listen(index){
  const [name,action]=bindings[index];
  panel('capture',name,'Driving controls',[['Cancel',()=>keyMenu(index),'back']],'','Press a free key to bind it. Esc cancels.');
  captureKey=code=>{
    const notice=keyboard.assign(action,code);
    keyMenu(index,notice||name+' set to '+key(action)+'.');
  };
}
let helpFromSettings=false;
function help(fromSettings){
  helpFromSettings=fromSettings;
  const pilots=settings.pilotArrows;
  const items=[
    ['Steer / bank',key('KeyA')+' / '+key('KeyD')+' or ← / →','Left stick'],
    ['Accelerate',key('KeyW')+(pilots?' (↑ on road)':' or ↑'),'RT'],
    ['Brake',key('KeyS')+(pilots?' (↓ on road)':' or ↓'),'LT'],
    ['Change camera',key('KeyC'),'Y'],['Look around','Right stick'],['Look back',key('Space'),'LB'],['Recover car',key('KeyR'),'X'],
    ['Shift down / up',key('KeyQ')+' / '+key('KeyE'),'B / A'],['Deploy energy',key('ShiftLeft'),'RB'],['Call / cancel pit',key('KeyX'),'D-pad right'],['Tear-off',key('KeyV'),'D-pad up'],['Skip intro','Enter / Space','A / X'],['HUD / telemetry',key('KeyH')+' / '+key('KeyT'),'D-pad left / down'],['Pause','Esc','Start'],['Navigate','Arrows','LS / D-pad'],['Confirm / Back','Enter / Esc','A / B']
  ];
  items.splice(8,0,['Climb / descend',key('KeyE')+' / '+key('KeyQ')+(pilots?' or ↑ / ↓':''),'Pull / push stick']);
  if(prev==='pause'&&!session.pitsOpen)items.splice(items.findIndex(([label])=>label==='Call / cancel pit'),1);
  if(prev==='skyPause'){
    const hidden=['Deploy energy','Call / cancel pit'];
    for(let i=items.length-1;i>=0;i--)if(hidden.includes(items[i][0]))items.splice(i,1);
    if(flight===diveEvent){
      items[8][0]='Rise / dive';
      items.splice(9,0,['Reverse underwater','Stop, release brake, brake again','']);
    }
  }
  if(app)items.push(['Full screen','F11','']);
  panel('help','Controls','Driving school',[['Back',back,'back']],
    items.map(([action,k,p])=>row(action,k+(p?'   ·   '+p:''))).join(''),
    prev==='skyPause'?'Shift on pavement. In flight or underwater, use the paddles for pitch or depth. Release before switching.':
    settings.manual?'Reverse   /   Stop in 1st, shift down for R. Stop and shift up for 1st.':
      'Reverse   /   Stop, release the brake and press it again. Throttle returns to 1st.');
}
// A held pedal can continue to brake in first. Keys used to navigate
// pause and replay must never brake, arm reverse or launch the car.
function clearDriveCommands(){
  // Only carry a deliberate throttle hold from the opening. A key
  // inherited from a menu, pause, disconnect or capture cannot launch.
  const grid=mode==='film'&&film.kind==='intro';
  stopRepeat();
  padRear=false;
  downshiftPad=null;
  for(const key of keys){
    if(grid&&(key==='KeyW'||key==='ArrowUp'))continue;
    keys.delete(key);
  }
  shift=0;
}
function gridView(){
  if(!lesson?.approach)return 0;
  const weight=lesson.approach(session,settings,mode!=='drive'||reducedMotion()||lookingBack()||photo.active);
  if(!weight)lesson.approach=null;
  return weight;
}
function drive(){
  document.body.classList.remove('tuning');
  clearDriveCommands();mode='drive';acc=0;
  // Menus can miss a pedal press during a venue change. Arm only
  // after the first fresh device poll on entry or resume.
  if(session.waiting)session.lift=null;
  if(!benchmark&&!session.player.pitting)session.race.configureCar(session.player,controls());
  el('film').hidden=true;
  audio.start();
  if(session.waiting)audio.primeEngine(session.player,settings.view,settings.volume/100,true);
  else audio.setVolume(settings.volume/100);
  g.track.setLights(session.signal);
  if(session.onGrid)g.draw(0,clock,session.race,session.lap,false,false,null,null,activeLine(session,settings.racingLine,benchmark),gridView());
  // Resume may follow a disconnect. Wait for a fresh poll to show the gauge.
  const prompts=lesson&&drivePrompts(session,null,pad,padUsed,wheel.input);
  hud(session,settings,prompts?.pad??padUsed,best,false,prompts?.rim??!!wheel.input);
  lab.hud(session);
  el('hud').hidden=!settings.hud&&!benchmark;el('panel').hidden=true;
  el('radio').hidden=true;
  el('grip').hidden=true;
  document.body.classList.add('driving');
  if(el('loading').hidden)sampleGridControls();
  // Don't debit a cold draw or audio buffer creation from the first light.
  last=performance.now();
}
function start(solo,short=false,stage,round=null,timing=false){
  if(roadInterrupted())return;
  // The hidden buttons and their keyboard actions can capture the session
  // being restarted. The next panel rebuilds both lists.
  list=[];
  commands.replaceChildren();
  hud.reset();
  audio.releaseSession();
  const grid=round!=null?season.qualifying?.grid:qualifications[surface()]?.grid;
  if(stage==='world')best=null;
  const rivals=!timing&&!stage?settings.roadCars-1:6;
  // Keep scored series on their original timing and award the order once.
  const lateWindow=!timing&&!solo&&round==null&&(!stage||stage==='race')?gridWindow:0;
  session=lesson?.gearTest?gearPractice(g.track,testSetup.short):
    lesson?.campaign?story.start(g.track,lesson.practice,lesson.rolling):
    stage==='firstDrive'?new FirstDrive(g.track):
    stage==='world'?world.roadRace(g.track):
    stage&&stage!=='cup'?new WeekendSession(g.track,settings.wet,stage,validGrid(grid)?grid:undefined,round!=null?season.distance:settings.distance,{dynamic:settings.dynamic&&round==null,lateWindow}):
    new Session(g.track,solo,settings.wet,3,rivals,lateWindow);
  audio.setWet(settings.wet);
  if(lesson){
    session.hints=lesson.hints;
    session.campaign=!!lesson.campaign;
    lesson.approach=lesson.reveal?summitReveal(session):null;
    lesson.reveal=false;
  }
  if(timing)session.countdown=0;
  session.round=round;
  if(settings.golden)session.race.sunsetLaps=stage==='qualifying'?1:session.totalLaps;
  if(round!=null&&stage==='race'){
    session.priorOrders=season.results.map(r=>r.order);
    session.rounds=season.rounds;
  }
  if(stage==='cup')session.stage='cup';
  if(stage==='race'||stage==='cup'||stage==='world')session.setCompound(settings.startingTyre);
  if(settings.damage&&!solo)session.race.enableDamage();
  if(!stage&&!timing&&!solo&&!session.race.damageEnabled)session.sprintStops=settings.sprintStops;
  lab.start(timing||lesson?.campaign?null:session);
  shift=0;
  const campaignRace=lesson?.campaign&&!lesson.practice;
  recording=timing||(lesson&&!campaignRace)?null:new Recorder(session.race);
  g.track.setLights(0);
  // A new road renderer can be cold even after the main menu. Use
  // the chosen grid while the venue cover is still up, before the
  // first visible camera or intro. Leave timing runs unchanged.
  if(!timing&&!benchmark&&session.onGrid&&settings.view!==0&&!el('loading').hidden){
    g.draw(0,clock,session.race,session.lap,false,false,{kind:'setup',view:0});
    if(roadInterrupted())return;
  }
  const opening=session,request=sceneRequest;
  if(!timing&&!benchmark&&!session.waiting){
    audio.start();
    audio.primeEngine(session.player,settings.view,settings.volume/100);
  }
  if(!solo&&!short&&settings.films){
    playFilm('intro',stageName());
  }else drive();
  // Both paths draw synchronously. Only the scene that opened owns the shortcut.
  if(opening!==session||request!==sceneRequest||roadInterrupted())return;
  if(!timing&&round==null&&(!stage||stage==='race')){
    recent.remember(opening.track.id,solo,stage==='race');
  }
  // Focus can move while the track is loading, before pause has a
  // session to stop. Lessons and timed tests have their own lifecycle.
  if(!timing&&!benchmark&&!tour&&!lesson&&(document.hidden||!document.hasFocus()))pause();
}
function changeView(){
  settings.view=(settings.view+1)%cameras.length;
  if(!lesson)driver.choose('view');
  save();
  if(!session.waiting)session.notify(cameras[settings.view],1);
}
function toggleTelemetry(){
  settings.telemetry=!settings.hud||!settings.telemetry;
  settings.hud=true;
  save();
}
function press(code,fromPad=false){
  padBack=fromPad&&code==='Escape';
  if(mode!=='sky')downshiftPad=null;
  cancelMenuPress();
  routeHover=null;
  scrollPixels=0;
  if(photo.active){photo.press(code);return}
  if(mode==='loading'){
    if(code==='Escape')cancelTestLoad();
    return;
  }
  if(mode==='capture'){if(code==='Escape'||code==='Enter')list[0][1]();return}
  if(mode==='sky'||mode==='skyReplay'){flight.press(mode,code,padUsed);return}
  if(mode==='film'){filmInput(code);return}
  if(code==='Escape'||code==='KeyP'){back();return}
  if(mode==='drive'){
    if(benchmark)return;
    if(code==='KeyC')changeView();
    if(code==='KeyH'&&!session.waiting){
      settings.hud=!settings.hud;el('hud').hidden=!settings.hud;save();
    }
    if(code==='KeyT'){
      toggleTelemetry();
      el('hud').hidden=false;
    }
    if(code==='KeyV'&&settings.view===0&&settings.quality>0){
      ++tear;
      if(session.countdown<=0&&!session.waiting)session.notify('Visor cleared',.7);
    }
    if(code==='KeyX'&&session.pitsOpen&&!session.player.pitting)session.requestPit();
    if(settings.manual&&!session.player.pitting&&session.countdown<=0){
      if(code==='KeyQ')shift=-1;
      if(code==='KeyE')shift=1;
    }
    if(code==='KeyR'&&session.countdown<=0){
      shift=0;
      if(session.recover()){
        recording?.complete(session.race);
        releaseDirections(keys);
      }
    }
    return;
  }
  if(mode==='venues')pickerInput(code,{commands,circuitReady,browseIndex,rightColumn,selected,list,focus,garage,direct:openingStudy});
  else menuInput(code,{panel:el('panel'),commands,list,selected,focus});
}
addEventListener('keydown',e=>{
  // Suppress native button activation even for held or modified keys.
  // The menu owns confirmation, including the numeric keypad.
  const select=selectKey(e.code);
  if(select)e.preventDefault();
  if(e.altKey||e.metaKey||e.ctrlKey)return;
  if(arrivalHold){
    if(heldArrivalButton(navigator.getGamepads?.()||[])){
      e.preventDefault();
      return;
    }
    // Release and the first genuine key may both precede the next poll.
    menuSelectPads.clear();
    menuBackPads.clear();
    menuPausePads.clear();
    trackMenuPads(true);
  }
  if(!e.repeat)stopRepeat();
  if(!e.repeat&&padUsed){padUsed=false;footer()}
  if(photo.active){
    e.preventDefault();
    // A mapped Escape and physical Back must leave only the photo.
    if(e.code==='Escape'){
      const held=menuBackKeys.size>0||padBack&&holdingPadBack();
      menuBackKeys.add(e.code);
      if(held||e.repeat)return;
    }
    photo.press(e.code,e.repeat);
    return;
  }
  if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Tab'].includes(e.code))e.preventDefault();
  if(mode==='capture'){
    if(!e.repeat){
      if(e.code==='Escape')list[0][1]();
      else captureKey(e.code);
    }
    return;
  }
  const menu=!['drive','sky','film','skyReplay','loading'].includes(mode);
  // Honour the OS repeat setting. A slow frame between a keydown and
  // its queued keyup isn't evidence that the driver kept the key held.
  if(e.repeat){
    // A repeat after blur is evidence that the key is still down.
    if(menu&&select)menuSelectKeys.add(e.code);
    if(keyRepeat?.code===e.code&&e.timeStamp>=keyRepeat.next){
      keyRepeat.next=e.timeStamp+repeatInterval;
      press(e.code);
    }
    return;
  }
  // A controller can also send Enter through a keyboard mapping. Count
  // overlapping Select inputs as one press, even across menu changes.
  if(select&&(menu||mode==='film'&&film.kind==='finish'||(mode==='film'||mode==='skyReplay')&&holdingSelect())){
    const held=holdingSelect();
    menuSelectKeys.add(e.code);
    if(held)return;
  }
  if(e.code==='Escape'||e.code==='KeyP'){
    const held=menuBackKeys.size>0||padBack&&holdingPadBack()||
      mode==='skyResults'&&downshiftPad!==null;
    menuBackKeys.add(e.code);
    if(held)return;
  }
  if(menu&&e.code==='Tab'){
    press(e.shiftKey?'BackTab':'Tab');
    return;
  }
  const action=keyboard.action(e.code);
  // Physical Space confirms or skips even if it doubles as a pedal.
  const driving=mode==='drive'||mode==='sky';
  const opening=mode==='film'&&film.kind==='intro'&&e.code!=='Space';
  if(action&&(driving||opening))keys.add(action);
  if(menu&&e.code.startsWith('Arrow'))keyRepeat={code:e.code,next:e.timeStamp+repeatDelay};
  press(driving?action:e.code==='NumpadEnter'?'Enter':e.code);
});
addEventListener('keyup',e=>{
  // A pad mapped to Enter or Escape can still be down even if a whole
  // key tap happened between two polls. Check its level on release.
  const skip=arrivalHold?.held.delete(e.code);
  if(menuSelectKeys.delete(e.code)||menuBackKeys.delete(e.code)||skip)trackMenuPads(true);
  if(keyRepeat?.code===e.code)keyRepeat=null;
  keys.delete(keyboard.action(e.code));
});
let resamplePad=false;
function lostFocus(){
  arrivalHold=null;
  if(lesson&&mode==='loading')lesson.paused=true;
  // Let the in-flight load finish before restoring the original scene.
  if(mode==='loading')cancelTestLoad();
  resamplePad=true;
  cancelMenuPress();
  stopRepeat();
  keys.clear();
  menuSelectKeys.clear();
  menuSelectPads.clear();
  menuBackKeys.clear();
  menuBackPads.clear();
  menuPausePads.clear();
  padBack=false;
  downshiftPad=null;
  wheel.stop(true);
  if(!photo.active)pause();
}
function regainFocus(){
  if(intro)return;
  // Record levels now, so even a press before the next frame is fresh.
  if(resamplePad&&!document.hidden)readPad(performance.now());
}
addEventListener('blur',lostFocus);
addEventListener('focus',regainFocus);
function resized(){
  if(graphicsLost())return;
  dirty=true;
  // Keep a pressed button in the DOM through resize. A replacement
  // renderer can register after us, so read its new size on the next frame.
  if(mode==='display'||mode==='advanced')requestAnimationFrame(()=>{
    if(mode==='display'||mode==='advanced')el('extra').innerHTML=renderSize();
  });
  // A replacement renderer can receive resize after this listener.
  if(mode==='tests')requestAnimationFrame(()=>{
    if(mode!=='tests')return;
    const {width,height}=g.renderer.domElement;
    el('extra').querySelector('.testSetup div:nth-child(2) b').textContent=width+' × '+height;
  });
  // Avoid combining frame times at different render sizes in one report.
  if(tour&&flight.active){flight.exit();return}
  if(benchmark){
    stopBenchmark();
    if(tour){tour.results=[];nextTest()}else testPerformance();
  }
}
document.addEventListener('visibilitychange',()=>{
  if(document.hidden)lostFocus();
  else{dirty=true;last=performance.now();regainFocus()}
});
const pads=new Gamepads();
function padMenu(index=0){
  const labels=['Automatic',...pads.devices.map(d=>'Pad '+(d.index+1))];
  const manual=pads.devices.findIndex(d=>d.key===pads.manual);
  panel('gamepad','Gamepad','Settings   /   Controller',[
    ['Controller',dir=>{pads.select(dir);padMenu()},null,labels[manual+1],'Automatic follows the last pad used in menus. In a race the selected controller stays in control.'],
    [...option('Layout','nintendo',[false,true],['Xbox','Nintendo'],()=>padMenu(1)),'Match the letters on your controller. A selects and B goes back.'],
    [...option('Vibration','rumble',[0,.5,1],['Off','Reduced','Full'],()=>padMenu(2)),'Adjust the motors for kerbs, slip, touchdown and transformations.'],
    [...option('Stick dead zone','deadzone',[.04,.08,.12,.16,.2],['4%','8%','12%','16%','20%'],()=>padMenu(3)),
      'Raise this if steering or the camera drifts with both sticks at rest.'],
    ['Test vibration',async()=>{
      const panel=el('padPanel');
      const result=await pulse(pad,settings.rumble);
      if(panel===el('padPanel')&&selected===4)el('note').textContent=result;
    },'gauge',undefined,'Send a short pulse at your selected strength.'],
    ['Back',back,'back',undefined,'Return to Settings.']
  ],instruments(settings.nintendo),'',index);
  monitor(el('padPanel'),pads,pad);
}
function readPad(now){
  // The game window can stay visible while a different app has focus.
  if(!document.hasFocus()){downshiftPad=null;resamplePad=true;return}
  if(resamplePad){pads.resetEdges();resamplePad=false}
  const menu=!['drive','sky','film','skyReplay'].includes(mode);
  const manual=pads.manual;
  const priorPad=pads.active;
  const devices=navigator.getGamepads?.()||[];
  heldArrivalButton(devices);
  const sample=pads.read(devices,menu,now,settings.nintendo);
  const hadPad=!!pad;
  pad=sample.pad;
  // A new device can appear while waiting on the line. Its first
  // sample may be a held trigger even after a neutral keyboard tick.
  if(pad&&(!hadPad||priorPad!==pads.active))resetLaunchInput();
  padState=sample.buttons;
  if(downshiftPad&&(pads.active!==downshiftPad.key||!padState[downshiftPad.button]))downshiftPad=null;
  // Track the exact physical button across device and layout changes.
  // Releasing Start and pressing B can happen in a single poll.
  for(const holds of [menuSelectPads,menuBackPads,menuPausePads]){
    for(const [key,button] of holds){
      if(pads.manual&&key!==pads.manual||!pads.states.get(key)?.buttons[button])holds.delete(key);
    }
  }
  // Check the prior hold before recording new presses. On focus return
  // and reconnect, a held level waits for release without selecting.
  const held=holdingSelect(),backHeld=menuBackKeys.size>0||holdingPadBack();
  if(!holdingPadBack())padBack=false;
  if(menu)trackMenuPads();
  // The first poll after reconnect can report a held LB as a new edge.
  if(menu||!hadPad||sample.disconnected||!padState[4])padRear=false;
  else if(sample.edges[4]&&(mode==='sky'||mode==='drive'))padRear=true;
  if(mode==='gamepad'){
    if(manual!==pads.manual)padMenu(selected);
    monitor(el('padPanel'),pads,pad);
  }
  if(sample.disconnected){
    cancelMenuPress();
    padUsed=false;footer();pause();
    return;
  }
  if(!pad)return;
  if(menu&&arrivalHold&&(arrivalHold.held.size||!arrivalHold.devices.has(pads.active))){
    pads.suspendRepeat();
    return;
  }
  if(!padUsed&&sample.active){padUsed=true;footer()}
  const b=sample.edges;
  // A delayed copy must not skip the opening, shift on Resume or
  // undo a pause. Leave the physical levels and other edges intact.
  if(!menu&&held)b[0]=false;
  if(backHeld)b[1]=b[9]=false;
  if(photo.active){
    if(b[1]||b[9]){trackMenuPads(true);padBack=true}
    photo.pad(b);
    return;
  }
  if(menu){
    if(sample.active||sample.step)keyRepeat=null;
    // Never route B through the adjustable row's previous-value action.
    if(b[1]||b[9])press('Escape',true);
    else if(b[0]){
      if(!held)press('Enter');
    }
    else if(b[3]&&mode==='venues')press('KeyG');
    else if(sample.step)press(sample.step,true);
    return;
  }
  // Pause takes priority over shifts or D-pad taps from the same poll.
  if(b[9]){trackMenuPads();press('Escape',true);return}
  const map=mode==='film'||mode==='skyReplay'?{0:'Enter',1:'Escape',2:'Space',3:'KeyC',4:'KeyH',5:'KeyF',14:'ArrowLeft',15:'ArrowRight'}:{0:'KeyE',1:'KeyQ',2:'KeyR',3:'KeyC',12:'KeyV',13:'KeyT',14:'KeyH',15:'KeyX'};
  const sourceMode=mode;
  for(const [n,code] of Object.entries(map))if(b[n]){
    // Do not consume Start or a genuine Escape while the car is moving.
    if(mode==='sky'&&code==='KeyQ')downshiftPad={key:pads.active,button:settings.nintendo?0:1};
    if(code==='Escape')trackMenuPads();
    press(code,true);
    if(mode!==sourceMode)break;
  }
}
// Steering unwind depends on the last driving device. Looking back or
// changing the HUD can switch button prompts without changing that device.
let digitalSteering=true;
function controls(arrowPitch=false){
  const {steer:kb,throttle,brake}=drivingKeys(keys,arrowPitch);
  const analog=wheel.input;
  const x=pad?.axes[0]||0;
  const axis=Math.sign(x)*Math.max(0,Math.abs(x)-settings.deadzone)/(1-settings.deadzone);
  const rt=pad?.buttons[7]?.value||0,lt=pad?.buttons[6]?.value||0;
  if(kb||axis||analog)digitalSteering=!!kb;
  else if(throttle||brake)digitalSteering=true;
  else if(rt>.08||lt>.08)digitalSteering=false;
  return {
    manual:settings.manual,setup:settings,shift,deploy:!!(keys.has('ShiftLeft')||keys.has('ShiftRight')||padState[5]),
    wheel:!!analog && !kb && !axis,padSteer:!kb && !!axis,padAxis:axis,
    steer:kb||axis||analog?.steer||0,throttle:Math.max(analog?.throttle||0,throttle,rt),
    brake:Math.max(analog?.brake||0,brake,lt),
    digital:digitalSteering,assist:settings.assist,abs:settings.abs,tc:settings.tc
  };
}
function resetLaunchInput(){
  if(session?.waiting)session.lift=null;
  if(lesson?.exhibition&&flight.race?.waiting)flight.race.lift=null;
}
function pilotControls(){
  const arrowPitch=settings.pilotArrows&&flight.race.player.air;
  const input=controls(arrowPitch);
  if(flight.race.waiting){
    input.pedal=wheel.input?.throttle||0;
    input.trigger=pad?.buttons[7]?.value||0;
  }
  return flightInput(input,pad,wheel.input,keys,settings.deadzone,arrowPitch);
}
let recording,film;
function linkReplay(){
  const label=()=>settings.replayChase?'Chase':'Director';
  const item=['Instant replay',()=>playFilm('replay'),'film',label(),
    'Choose the opening camera with ← / →. Chase stays behind your car. Select to play.'];
  item.adjust=()=>{
    settings.replayChase=!settings.replayChase;
    save();
    item[3]=label();
    buttonLabel(commands.children[selected],item[0],item[2],item[3]);
  };
  return item;
}
function playFilm(kind,eventName='Grand Prix'){
  wheel.stop();
  const replay=kind==='replay',special=flight.active;
  const s=special?flight.race:session;
  const count=special?s.cars.length:s.race.cars.length;
  if(kind==='intro'){
    clearDriveCommands();
    if(!special)session.race.configureCar(session.player,controls());
  }
  if(replay)recording.complete(s.race);
  const length=replay?recording.end-recording.start:kind==='intro'?introLength:finishLength;
  film={kind,length,opener:replay?selected:0,time:0,view:replay&&settings.replayChase?1:-1,rate:1,paused:false};
  mode='film';
  el('panel').hidden=el('hud').hidden=el('signals').hidden=true;
  el('film').hidden=false;
  el('film').className=kind;
  el('film').style.opacity=1;
  el('grip').hidden=el('radio').hidden=true;
  document.body.classList.add('driving');
  const course=special?courseCard(flight.course).name:g.track.name;
  el('filmTitle').textContent=kind==='intro'?course:replay?'Replay':s.campaign?course:count===1?'Solo':'P'+s.position+'  /  '+count;
  el('filmSub').textContent=kind==='intro'?eventName+'   /   '+(special?flight.conditions():conditions()):
    replay?(replayCameras[film.view]||'Director'):'Chequered flag   /   '+duration(s.finishTime);
  if(kind==='finish'&&!special&&(s.player.penalty||s.race.time<s.rulingUntil)){
    el('filmSub').textContent+=(s.race.time<s.rulingUntil?'   /   '+s.ruling:'   /   +'+s.player.penalty+' s included');
  }
  updateFilmHints();
  if(!special){
    if(kind==='finish')audio.fadeFinish();
    else audio.setVolume(settings.volume/100);
  }
  if(!replay)drawFilm(0);
  last=performance.now();
}
function updateFilmHints(){
  el('filmHelp').innerHTML=film.kind==='replay'?
    hint([playLabel(film.paused,film.time,film.length),padUsed?'X':'Space'],['Seek','←','→'],['Camera',padUsed?'Y':'C'],
      ['Speed',padUsed?'A':'Enter'],['HUD',padUsed?'LB':'H'],['Photo',padUsed?'RB':'F'],['Back',padUsed?'B':'Esc']):
    hint(['Skip',padUsed?'A':wheel.input?'Enter / Paddle':'Enter']);
}
function stopFilm(){
  if(film.kind==='finish')trackMenuPads(true);
  photo.close();
  if(film.kind==='intro'){
    endOpening(film);
    music.stop();
    if(flight.active)flight.resume();
    else drive();
  }
  else if(flight.active)flight.results();
  else if(session.finishTime!==null)results(film.opener);
  else pauseMenu(film.opener);
}
function filmInput(code){
  if(code==='Escape'||code==='KeyP'){pause();return}
  if(film.kind!=='replay'){
    if(code==='Enter'||code==='Space')stopFilm();
    return;
  }
  if(code==='KeyF'){film.paused=true;audio.setVolume(0);updateFilmHints();photo.open(padUsed);return}
  if(code==='KeyH'){el('film').hidden=!el('film').hidden;return}
  if(code==='KeyC'){
    film.view=(film.view+2)%(replayCameras.length+1)-1;
    el('filmSub').textContent=replayCameras[film.view]||'Director';
  }
  if(code==='Space'){
    if(film.paused&&film.time>=film.length){film.time=0;audio.resetReplay()}
    film.paused=!film.paused;dirty=true;
    audio.setVolume(film.paused?0:settings.volume/100);
  }
  if(code==='ArrowLeft'||code==='ArrowRight'){
    audio.resetReplay();
    film.time=Math.max(0,Math.min(film.length,film.time+(code==='ArrowLeft'?-3:3)));
  }
  if(code==='Enter')film.rate=nextSpeed(film.rate);
  updateFilmHints();
}
function drawFilm(dt){
  const intro=film.kind==='intro',replay=film.kind==='replay';
  if(film.paused&&!dirty&&film.lastDraw===film.time&&film.lastView===film.view&&film.lastRate===film.rate&&film.lastPaused)return;
  const advance=film.paused?0:dt*film.rate;
  film.time+=advance;
  if(film.time+1e-8>=film.length&&!film.paused){
    if(!replay){stopFilm();return}
    film.time=film.length;
    film.paused=true;
    audio.setVolume(0);
    updateFilmHints();
  }
  dirty=false;
  film.lastDraw=film.time;film.lastView=film.view;film.lastRate=film.rate;film.lastPaused=film.paused;
  el('playhead').style.transform='scaleX('+film.time/film.length+')';
  if(intro){
    clock+=advance;
    return drawOpening(film,cut=>{
      if(flight.active)return flight.frameOpening(cut,advance);
      const {race}=session;
      if(advance>0)audio.update(advance,race.cars[0],race.cars,{race},false,cut?-1:settings.view);
      g.draw(advance,clock,race,session.lap,false,false,cut);
    });
  }
  if(flight.active)return flight.frameFilm(film,advance);
  const race=replay?recording.at(recording.playbackTime(recording.start+film.time)):finishFrame(g.track,recording,film);
  if(replay)hud.replay(race);
  if(advance>0&&filmAudio(film)!=='off')audio.update(advance,race.cars[0],race.cars,{race},false,film.view,film.rate);
  if(replay)el('filmTime').textContent=duration(film.time).slice(0,6)+'  /  '+duration(film.length).slice(0,6)+'    '+film.rate+'×'+(film.paused?'    Paused':'')+'    /    '+speedText(race.cars[0].speed,settings);
  const lap=Math.max(1,1+Math.floor((race.cars[0].s-85)/g.track.length));
  g.draw(advance,replay?recording.start+film.time:race.time,race,session.solo?lap:Math.min(session.totalLaps,lap),false,false,film);
}

function soundtrack(){
  if(tour||benchmark)return 'off';
  if(mode==='skyReplay')return flight.replayRunning?'replay':'off';
  if(mode==='film')return filmAudio(film);
  return 'off';
}
function drawPicker(dt){
  const live=g.preview.draw(clock,dt,()=>g.draw(dt,clock,session.race,session.lap,true,false),!inPicker(mode));
  const {dataset}=el('panel');
  if(live&&inPicker(mode)){
    if(dataset.live!==live)dataset.live=live;
  }else delete dataset.live;
}
function loop(now){
  if(graphicsLost())return;
  music.update(soundtrack(),settings,flight.active?flight.course:settings.venue);
  if(mode==='loading'||document.hidden){requestAnimationFrame(loop);return}
  const opening=mode==='film'&&film.kind==='intro';
  readPad(now);
  if(routeHover&&++routeHover.frames>=5&&now>=routeHover.after){
    const {apply}=routeHover;
    routeHover=null;
    apply();
  }
  if(photo.tick(now,pad))dirty=true;
  // Consume a simultaneous paddle and pad skip together even if the pad
  // already switched to the grid on this frame.
  const skippable=opening||mode==='film'&&film.kind!=='replay';
  const hadWheel=!!wheel.input;
  wheel.poll(skippable||mode==='sky'||mode==='drive'&&!benchmark,skippable?code=>{
    if(mode==='film'&&code==='KeyE')press('Enter');
  }:press,()=>{
    pause();
    el('note').textContent='Wheel disconnected. Motor off. Reconnect or resume with keyboard or gamepad.';
  });
  if(!hadWheel&&wheel.input)resetLaunchInput();
  if(['wheel','calibrate','motor'].includes(mode))wheelUI.display();
  if(mode==='loading'){requestAnimationFrame(loop);return}
  // A button edge consumed on this animation frame already drew the
  // complete first grid frame. Don't charge the preceding interval to it.
  if(opening&&(mode==='drive'||mode==='sky')){
    last=Math.max(last,now);
    requestAnimationFrame(loop);
    return;
  }
  const delta=Math.max(0,(now-last)*.001);
  const dt=Math.min(delta,.125);
  last=Math.max(last,now);
  frames++;frameTime+=delta;
  el('fps').hidden=!settings.fps;
  if(frameTime>.5){
    el('fps').textContent=Math.round(frames/frameTime)+' FPS';
    frames=frameTime=0;
  }
  if(flight.active){
    try{
      const input=mode==='sky'?pilotControls():null;
      const preview=mode==='seating'?(selected===0?settings.view:0):null;
      if(preview!=null)el('liveView').textContent=preview===0&&settings.helmet?'Helmet':cameras[preview];
      if(mode==='film')drawFilm(dt);
      else flight.frame(dt,input,padUsed,dirty,delta,pad,preview,mode==='sky'&&lookingBack());
      dirty=false;
    }catch(error){
      console.error(error);
      endOpening(film);
      flight.failed();
    }
    requestAnimationFrame(loop);
    return;
  }
  // Use only the current race. A replay can finish the review off screen.
  if((mode==='finish'||mode==='film')&&session?.pendingResults){
    if(session.advanceResults()&&mode==='finish'){
      if(chart)refreshCampaignResult(session);
      else el('extra').innerHTML=finishRows(session);
    }
  }
  if(mode==='film'){
    drawFilm(dt);
    requestAnimationFrame(loop);
    return;
  }
  const running=mode==='drive';
  const preview=mode==='seating';
  const menu=menuScene(mode)||['weekend','cup','resetCup'].includes(mode)||(['settings','help','display','advanced','driving','pilot','garage','sound'].includes(mode)&&prev==='home');
  if(running){
    const input=controls();
    const waiting=session.waiting;
    if(waiting){
      input.pedal=wheel.input?.throttle||0;
      input.trigger=pad?.buttons[7]?.value||0;
    }
    const laps=session.completedLaps;
    acc+=benchmark?dt:gridDelta(session,delta,dt,acc,step);
    while(acc>=step){
      const moving=session.countdown<=0;
      session.tick(benchmark?benchmark.control(session):input,audio);
      lab.tick(session);
      // A button edge is consumed by exactly one simulation step, even at
      // 144 Hz where some displayed frames have no new physics sample.
      shift=input.shift=0;
      if(moving&&!session.waiting&&!benchmark&&recording)recording.record(session.race,session.finishTime!==null);
      acc-=step;
      if(session.finishTime!==null)break;
    }
    if(waiting&&!session.waiting)audio.setVolume(settings.volume/100);
    if(session.stage==='world')best=session.bestLap;
    else if(!lesson&&session.completedLaps>laps&&session.lapValid.at(-1)!==false&&!benchmark&&!session.weather){
      const lapTime=session.laps.at(-1);
      if(session.round!=null&&session.stage==='practice'&&practice(season,lapTime))save();
      if(!best||lapTime<best){
        best=lapTime;save();
        session.notify('Personal best   '+duration(best),2.3);
      }
    }
    if(session.finishTime===null&&!session.waiting)audio.update(dt,session.player,session.race.cars,session,!benchmark&&settings.radio,settings.view);
    const caption=settings.radio&&!benchmark?audio.caption:'';
    el('radio').hidden=!caption;
    if(caption&&el('transcript').textContent!==caption)el('transcript').textContent=caption;
    // Read the current poll even on render frames between physics ticks.
    const prompts=lesson&&drivePrompts(session,input,pad,padUsed,wheel.input);
    const stick=prompts?.stick??null;
    const rim=prompts?.rim??input.wheel;
    hud(session,settings,prompts?.pad??padUsed,best,!benchmark&&lookingBack(),rim,stick);
    lab.hud(session);
    tyrePanel(session.player,settings.hud&&settings.telemetry&&!benchmark,now,session.race.surface,session.race);
    wheel.updateForce(!benchmark && !session.waiting && input.wheel && session.countdown<=0 && session.finishTime===null && document.hasFocus()?session.player:null,delta);
    if(!benchmark&&!session.waiting)feedback.update(pad,session.player,now,settings.rumble);
    if(benchmark){
      const done=benchmark.update(delta);
      el('toast').hidden=false;
      el('toast').textContent=(tour?(tour.results.length+1)+' / '+tour.schedule.length+'   '+g.track.name+'   '+conditions():'Auto test')+'   /   '+Math.max(0,Math.ceil(22-benchmark.elapsed))+' s';
      if(done){report();requestAnimationFrame(loop);return}
    }else if(session.finishTime!==null){
      scoreSeason(session);
      // Commit the invitation at the live crossing, before any film or
      // photo. Revisiting the results never advances the campaign.
      if(session.campaign)story.settle(session);
      const showFinish=session.campaign?lesson.original.films&&!reducedMotion():settings.films;
      if(showFinish&&!session.solo){
        playFilm('finish');
        requestAnimationFrame(loop);
        return;
      }
      results();
    }
  }
  if(g?.preview&&(inPicker(mode)||menuScene(mode)&&g.preview.returning)){
    clock+=dt;
    drawPicker(dt);
    requestAnimationFrame(loop);
    return;
  }
  // A fallback poster needs no background race render or per-frame GPU work.
  const poster=['hangar','flightHelp','guidance','focusTest'].includes(mode)||
    ((mode==='venues'||mode==='raceSetup')&&!el('panel').hasAttribute('data-live'));
  if(!poster&&(running||menu||preview||dirty)){
    clock+=dt;
    const view=selected===0?settings.view:0;
    if(preview)el('liveView').textContent=(view===0&&settings.helmet?'Helmet':cameras[view])+(view===0?'    /    '+(settings.fov+(settings.helmet?3:0))+'°':'');
    benchmark?.beginFrame();
    // The last tick can open results. Check the current mode before
    // supplying the look stick or the racing line to the final frame.
    g.draw(dt,clock,session.race,session.lap,menu,running&&!benchmark&&lookingBack(),
      preview?{view,kind:'setup'}:null,mode==='drive'&&!benchmark?pad:null,
      mode==='drive'&&!lookingBack()?activeLine(session,settings.racingLine,benchmark):'Off',gridView());
    benchmark?.endFrame();
    dirty=false;
  }
  requestAnimationFrame(loop);
}
// Release the previous scene before allocating the other circuit. Keep the
// road save, calibration and the single input/animation loop alive.
const graphicsLost=watchGraphics({
  nintendo:()=>settings.nintendo,
  stop(){
    intro?.cancel();
    intro=null;
    endOpening(film);
    mode='loading';
    el('signals').hidden=true;
    keys.clear();
    wheel.stop(true);
    wheel.bridge?.enable(false);
    feedback.stop();
    audio?.dispose();
    music.dispose();
    flight.interrupt();
    benchmark?.dispose();
    benchmark=null;
    photo.close();
    // No pending body, panorama or upload should outlive the lost context.
    g?.stopGarage?.();
  }
});
const flightOptions={exitChoice,trialExits,trialDestinations,playFilm,settings,key,panel,keys,readInput:pilotControls,graphicsLost,showCourse,tyrePanel,toggleTelemetry,
  groundForce:(car,dt)=>wheel.updateForce(document.hasFocus()?car:null,dt),
  saveDriver:save,tearOff:()=>++tear,openSettings(){prev='skyPause';settingsMenu()},
  openControls(){prev='skyPause';help(false)},
  onStart:(id,timed)=>{
    raceFormat=formats[timed?1:0];
    recent.remember(id,timed);
  },
  home:(quick=false)=>paddock(quick?primary:setupRow),
  activate(id){
    clearDriveCommands();mode=id;dirty=true;
    el('panel').hidden=el('hud').hidden=el('film').hidden=true;
    document.body.classList.add('driving');
    wheel.stop();
    if(id==='sky'&&flight.onGrid){
      flight.frame(0,pilotControls(),padUsed,true);
    }
    if(el('loading').hidden)sampleGridControls();
    last=performance.now();
  },
  swap(title,ready,failed,returning=false){
    if(graphicsLost())return;
    const request=++sceneRequest;
    const current=()=>request===sceneRequest&&!graphicsLost();
    g?.preview?.clear();
    mode='loading';
    el('film').hidden=true;
    keys.clear();wheel.stop();audio.setVolume(0);
    el('loading').hidden=false;
    el('panel').hidden=el('hud').hidden=true;
    el('status').textContent=title;
    requestAnimationFrame(()=>requestAnimationFrame(async()=>{
      if(!current())return;
      try{
        lab.start(null);
        audio.releaseSession();
        g?.dispose();
        recording=film=session=hud=g=null;
        const canvas=document.createElement('canvas');
        canvas.id='world';el('world').replaceWith(canvas);
        if(returning){
          g=createGraphics(canvas,settings);
          pendingWeather=false;
          hud=createHud(g.track);
          await g.preview?.prepareReturn?.(flight.course,flight.summary(flight.course).lighting);
          if(!current())return;
          // Rebuild the background before restoring the destination. Only
          // an actual return Home dismisses the ready-to-start picker.
          if(returning!=='trial')home(lastHome,true);
        }
        // A renderer can detect loss a frame before the browser delivers
        // the event. Keep the loading screen up until recovery takes over.
        const started=await ready(canvas,current);
        if(!current())return;
        if(!returning&&started===false){
          // Activation may already have selected film or driving. The
          // main loop can still run in this frame, before the loss event.
          mode='loading';
          return;
        }
        if(returning===true&&inPicker(mode)&&g.preview)drawPicker(0);
        sampleGridControls();
        el('loading').hidden=true;
        last=performance.now();
        if(document.hidden||!document.hasFocus()||tour?.cancelled||focusedRun?.cancelled||lesson?.exhibition&&lesson.paused)pause();
      }catch(error){
        console.error(error);
        if(!current())return;
        if(failed)failed();
        else el('status').textContent='Unable to reload the circuit. Restart the game to reopen the paddock.';
      }
    }));
  }
};
const airEvent=flightEvent(flightOptions);
const orbitEvent=flightEvent({...flightOptions,orbital:true});
const diveEvent=flightEvent({...flightOptions,dive:true});
let flight=airEvent;
let intro=null;
function enterHome(buttons){
  if(intro){
    // A mapped key can end the credit one poll before its controller
    // reports the very same press. Preserve the hold until keyup.
    arrivalHold=buttons;
    arrivalUntil=performance.now()+repeatDelay;
    for(const code of buttons.held){
      if(selectKey(code))menuSelectKeys.add(code);
      if(code==='Escape'||code==='KeyP')menuBackKeys.add(code);
    }
    intro=null;
    resamplePad=true;
    readPad(performance.now());
    highlight(commands,selected);
  }
  el('loading').hidden=true;
  last=performance.now();
  requestAnimationFrame(loop);
}
async function openingFrame(){
  await new Promise(requestAnimationFrame);
  return !graphicsLost();
}
async function nextPass(draw){
  if(await openingFrame())return draw();
}
async function boot(){
  try{
    if(graphicsLost())return;
    if(intro?.leading())return requestAnimationFrame(boot);
    // Poll the physical controls and present the credit between chunks
    // of scene creation. A lost context belongs to the recovery dialog.
    if(intro){
      g=await createGraphics(el('world'),settings,openingFrame);
      if(graphicsLost())return;
    }else g=createGraphics(el('world'),settings);
    addEventListener('resize',resized);
    audio=new RaceAudio(g.track.length);
    hud=createHud(g.track);
    home();
    // Prewarm cockpit and track materials before the car is released from the grid.
    const cockpit={kind:'setup',view:0};
    if(intro){
      if(!await openingFrame())return;
      const prepared=await g.prepareStart?.(openingFrame);
      if(prepared===false||graphicsLost())return;
      await g.draw(.016,0,session.race,1,false,false,cockpit,null,'Off',0,nextPass);
      if(graphicsLost())return;
    }else g.draw(.016,0,session.race,1,false,false,cockpit);
    g.draw(.016,0,session.race,1,true,false);
    if(story&&comparison==='#gears')gearTest();
    if(graphicsLost())return;
    // Submit the Home frame under black before its composited fade starts.
    if(intro)requestAnimationFrame(()=>requestAnimationFrame(()=>intro?.ready()));
    else enterHome();
  }catch(e){bootFailed(e)}
}
function bootFailed(e){
  if(graphicsLost())return;
  intro?.cancel();
  intro=null;
  // Home is built before the first draw. Don't route commands into a
  // half-built race behind a graphics failure notice.
  mode='loading';
  el('panel').inert=true;
  console.error(e);
  el('status').textContent='Game failed to load. Check your graphics driver and WebGL 2 support. '+e.message;
}
if(openRoad){
  if(reducedMotion()||comparison==='#gears')document.documentElement.removeAttribute('data-arrival');
  else intro=arrival({wheel,reducedMotion,volume:settings.volume,complete:enterHome,
    // Continue on the very same Home clock after the controls become live.
    // No simulation ticks, menu input, race audio or second animation loop.
    showCar(dt){
      if(graphicsLost())return;
      clock+=dt;
      try{g.draw(dt,clock,session.race,1,true,false)}catch(e){bootFailed(e)}
    }
  });
}
document.fonts.ready.then(()=>requestAnimationFrame(boot));
