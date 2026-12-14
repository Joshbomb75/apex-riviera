import {Benchmark} from './benchmark.js';
import {createGraphics} from './graphics.js';
import {RaceAudio} from './audio.js';
import {Session,duration,drivers,step} from './session.js';
import {createHud} from './hud.js';

const el=id=>document.getElementById(id);
const app=navigator.userAgent.includes('Electron/');
const prefs='riviera-v1';
const defaults={quality:2,view:0,motion:1,fov:63,assist:true,halo:0,volume:70,fps:false};
const settings={...defaults};
const cameras=['Cockpit','Chase','T-cam'];
let best=null,benchmark=null;
try {
  const stored=JSON.parse(localStorage.getItem(prefs)||'{}');
  Object.assign(settings,stored.settings);
  best=stored.best??null;
}catch{}
function save(){
  try{localStorage.setItem(prefs,JSON.stringify({settings,best}))}catch{}
}
const paths={
  gauge:'M3 18A10 10 0 1 1 21 18H3 M12 15L17 9 M6 12L7 13 M11 7V9',
  race:'M4 22V3 Q8 0 13 3T22 3V14Q17 17 13 14T4 14 M4 8Q8 5 13 8T22 8 M10 2V13 M16 4V15',
  time:'M9 2H15 M12 2V5 M18 7L20 5 M12 13L15 10 M12 5a8 8 0 1 0 .01 0',
  tune:'M3 6H7 M11 6H21 M3 12H13 M17 12H21 M3 18H7 M11 18H21 M9 4v4 M15 10v4 M9 16v4',
  exit:'M11 4H4V20H11 M9 12H21 M16 7L21 12L16 17',
  go:'M7 4L19 12L7 20Z',next:'M9 5L16 12L9 19',
  back:'M20 12H4 M10 6L4 12L10 18',
  retry:'M4 10A8 8 0 1 1 5 17 M4 4V10H10',
  help:'M12 2a10 10 0 1 0 .01 0 M9 9Q9 6 12 6T15 9Q15 11 12 12V14 M12 17v.3'
};
const icon=name=>'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+paths[name]+'"/></svg>';
const row=(name,val,me=false)=>'<div class="row'+(me?' me':'')+'"><span>'+name+'</span><b>'+val+'</b></div>';
const hint=(...items)=>items.map(([name,...keys])=>'<div>'+keys.map(k=>'<kbd>'+k+'</kbd>').join('')+' '+name+'</div>').join('');
const commands=el('choices');
const keys=new Set();
let g,hud,audio,session,mode='loading',prev='home',list=[],selected=0,acc=0,last=0,clock=0,dirty=true;
let pad=null,padState=[],padUsed=false,frames=0,frameTime=0;
function focus(index){
  selected=(index+list.length)%list.length;
  Array.from(commands.children).forEach((btn,i)=>btn.classList.toggle('active',i===selected));
}
function footer(){
  el('footer').innerHTML=padUsed
    ?hint(['Steer','LS'],['Throttle','RT'],['Brake','LT'],['Camera','Y'],['Select','A'],['Back','B'])
    :hint(['Steer','A','D'],['Throttle','W'],['Brake','S'],['Camera','C'],['Select','Enter'],['Back','Esc']);
}
function panel(id,title,sub,options,extra='',note='',which=0){
  mode=id;
  dirty=true;
  list=options;
  audio.setVolume(0);
  document.body.classList.remove('driving');
  el('panel').hidden=false;el('panel').className=id;
  el('hud').hidden=true;
  el('brand').hidden=id!=='home';
  el('event').hidden=id!=='home';
  el('heading').textContent=title;
  el('subtitle').textContent=sub;
  el('extra').innerHTML=extra;
  el('note').dataset.index='';
  el('note').textContent=note;
  commands.replaceChildren();
  options.forEach(([name,action,art,value],i)=>{
    const b=document.createElement('button');
    if(value!==undefined)b.className='option';
    b.innerHTML=(art?icon(art):'')+name+'<i>'+(value!==undefined?icon('next')+value:'')+icon('next')+'</i>';
    b.onpointermove=()=>focus(i);
    b.onclick=()=>action(1);
    commands.append(b);
  });
  focus(which);
  footer();
}
const linkSettings=['Settings',()=>settingsMenu(),'tune'];
const linkHelp=['Controls',()=>help(),'help'];
const linkHome=['Main menu',()=>home(),'back'];
function home(){
  session=new Session(g.track);
  g.track.setLights(0);
  benchmark=null;
  prev='home';
  const buttons=[['Grand Prix',()=>start(false),'race'],['Time trial',()=>start(true),'time'],linkSettings,linkHelp,['Performance test',testPerformance,'gauge']];
  if(app)buttons.push(['Quit',()=>window.close(),'exit']);
  panel('home','','',buttons,'','',0);
  updateDescription();
}
function updateDescription(){
  if(mode==='home'&&el('note').dataset.index!==String(selected)){
    el('note').dataset.index=String(selected);
    el('note').textContent=[
    '3 laps   /   7 drivers   /   Standing start',
    'Solo   /   Best lap   '+duration(best),
    'Driving assists, camera, sound and graphics',
    'Keyboard and gamepad bindings','22 seconds   /   Auto drive   /   Esc to exit','Return to Windows'
  ][selected];
  }
}
function pause(){
  if(mode!=='drive')return;
  keys.clear();
  if(benchmark){home();return}
  prev='pause';
  pauseMenu();
}
function pauseMenu(){
  const s=session;
  const stats=row('Current lap',s.lap)+row('Best lap',duration(best))+row('Last lap',duration(s.laps.at(-1)));
  panel('pause','Paused',s.solo?'Time trial':'Grand Prix   /   P'+s.position,[
    ['Resume',()=>drive(),'go'],['Restart',()=>start(s.solo),'retry'],linkSettings,linkHelp,linkHome
  ],stats);
}
function testPerformance(){
  start(false);
  benchmark=new Benchmark();
  session.countdown=0;
}
function report(){
  const {mean,low}=benchmark.result();
  const canvas=g.renderer.domElement;
  const stats=row('Average',mean.toFixed(1)+' FPS',true)+row('1% low',low.toFixed(1)+' FPS')+
    row('Render size',canvas.width+' × '+canvas.height)+row('Graphics',['Low','Medium','High','Ultra'][settings.quality])+
    row('View',cameras[settings.view]);
  benchmark=null;
  panel('finish','Performance','20 second sample',[
    ['Run again',testPerformance,'retry'],linkHome
  ],stats,mean<57&&settings.quality?'Try a lower graphics preset for a smoother ride.':'Frame rate may be limited by your display.');
}
function results(){
  const s=session;
  const finish=s.order.map((c,i)=>{
    const t=s.results.get(c);
    return row(i+1+'　'+drivers[c.id],t!=null?duration(t):'On track',!c.id);
  }).join('');
  panel('finish','P'+s.position+' / 7','Chequered flag   /   Grand Prix',[
    ['Race again',()=>start(false),'retry'],linkHome
  ],finish,'Best lap   /   '+duration(Math.min(...s.laps)));
}
function back(){
  if(mode==='drive')pause();
  else if(mode==='pause')drive();
  else if(mode==='finish')home();
  else if(mode==='settings'||mode==='help')prev==='pause'?pauseMenu():home();
}
function settingsMenu(index=0){
  const change=(name,prop,values,labels)=>[name,dir=>{
    const j=(values.indexOf(settings[prop])+dir+values.length)%values.length;
    settings[prop]=values[j];
    if(prop==='quality')g.updateSettings();
    save();
    settingsMenu(items.findIndex(it=>it[0]===name));
  },null,labels?.[values.indexOf(settings[prop])]??String(settings[prop])];
  const items=[
    change('Braking & steering assist','assist',[false,true],['Off','On']),
    change('Camera','view',[0,1,2],cameras),
    change('Cockpit field of view','fov',[55,59,63,67,71,75].map(Number),['55°','59°','63°','67°','71°','75°']),
    change('Halo pillar','halo',[0,1,2],['Faded','Solid','Hidden']),
    change('Head movement','motion',[0,.5,1],['Off','Reduced','Full']),
    change('Graphics','quality',[0,1,2,3],['Low','Medium','High','Ultra']),
    change('Volume','volume',Array.from({length:11},(_,i)=>10*i),Array.from({length:11},(_,i)=>10*i+'%')),
    change('Show FPS','fps',[false,true],['Off','On']),
    ['Restore defaults',()=>{Object.assign(settings,defaults);save();g.updateSettings();settingsMenu(8)},'retry'],
    ['Back',back,'back']
  ];
  panel('settings','Settings','Garage',items,'','Left / right to adjust   •   Autosaved',index);
}
function help(){
  const items=[
    ['Steer','A / D or ← / →','Left stick'],['Accelerate','W or ↑','RT'],['Brake','S or ↓','LT'],
    ['Change camera','C','Y'],['Look back','Space','LB'],['Recover car','R','X'],
    ['Pause','Esc','Start'],['Navigate','Arrows','D-pad'],['Confirm / Back','Enter / Esc','A / B']
  ];
  if(app)items.push(['Full screen','F11','']);
  panel('help','Controls','Driving school',[['Back',back,'back']],
    items.map(([action,k,p])=>row(action,k+(p?'   ·   '+p:''))).join(''),
    'Automatic gears. With assists on, hold the throttle and steer through each bend.');
}
function drive(){
  mode='drive';acc=0;last=performance.now();
  el('hud').hidden=false;el('panel').hidden=true;
  document.body.classList.add('driving');
  audio.start();audio.setVolume(settings.volume/100);
}
function start(solo){
  session=new Session(g.track,solo);
  g.track.setLights(0);drive();
}
function changeView(){
  settings.view=(settings.view+1)%3;
  save();
  session.notify(cameras[settings.view],1);
}
function press(code){
  if(mode==='loading')return;
  if(code==='Escape'||code==='KeyP'){back();return}
  if(mode==='drive'){
    if(benchmark)return;
    if(code==='KeyC')changeView();
    if(code==='KeyR'&&session.countdown<=0){
      session.race.recover();
      session.notify('Back on track',1);
    }
    return;
  }
  if(code==='ArrowUp'||code==='KeyW')focus(selected-1);
  if(code==='ArrowDown'||code==='KeyS')focus(selected+1);
  if(code==='ArrowLeft'||code==='ArrowRight'){
    if(list[selected]?.[3]!==undefined)list[selected][1](code==='ArrowLeft'?-1:1);
  }
  if(code==='Enter'||code==='Space')list[selected]?.[1](1);
}
addEventListener('keydown',e=>{
  if(e.altKey||e.metaKey||e.ctrlKey)return;
  if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space','Enter','Tab'].includes(e.code))e.preventDefault();
  if(padUsed){padUsed=false;footer()}
  keys.add(e.code);
  if(!e.repeat)press(e.code);
});
addEventListener('keyup',e=>keys.delete(e.code));
addEventListener('blur',()=>{keys.clear();pause()});
addEventListener('resize',()=>{dirty=true});
document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()});
function readPad(){
  const previous=pad;
  pad=Array.from(navigator.getGamepads?.()||[]).find(g=>g?.mapping==='standard');
  if(!pad){
    if(previous){padState=[];padUsed=false;footer();pause()}
    return;
  }
  const buttons=pad.buttons.map(b=>b.pressed);
  if(!padUsed && (buttons.some(Boolean)||Math.abs(pad.axes[0])>.24)){
    padUsed=true;footer();
  }
  const map=mode==='drive'?{2:'KeyR',3:'KeyC',9:'Escape'}:{0:'Enter',1:'Escape',9:'Escape',12:'ArrowUp',13:'ArrowDown',14:'ArrowLeft',15:'ArrowRight'};
  for(const [n,code] of Object.entries(map))if(buttons[n]&&!padState[n])press(code);
  padState=buttons;
}
function controls(){
  const key=(a,b)=>Number(keys.has(a)||keys.has(b));
  const kb=key('KeyD','ArrowRight')-key('KeyA','ArrowLeft');
  const x=pad?.axes[0]||0;
  const axis=Math.sign(x)*Math.max(0,Math.abs(x)-.088)/.912;
  return {
    steer:kb||axis,throttle:Math.max(key('KeyW','ArrowUp'),pad?.buttons[7]?.value||0),
    brake:Math.max(key('KeyS','ArrowDown'),pad?.buttons[6]?.value||0),
    digital:kb!==0||!padUsed,assist:settings.assist
  };
}
function loop(now){
  readPad();
  const delta=Math.max(0,(now-last)*.001);
  const dt=Math.min(delta,.125);
  last=now;
  frames++;frameTime+=delta;
  el('fps').hidden=!settings.fps;
  if(frameTime>.5){
    el('fps').textContent=Math.round(frames/frameTime)+' FPS';
    frames=frameTime=0;
  }
  const running=mode==='drive';
  const menu=mode==='home'||((mode==='settings'||mode==='help')&&prev==='home');
  if(running){
    const input=controls();
    const laps=session.lap;
    acc+=dt;
    while(acc>=step){
      session.tick(benchmark?benchmark.control(session):input,audio);
      acc-=step;
    }
    if(session.laps.length>=laps){
      const lapTime=session.laps.at(-1);
      if(!best||lapTime<best){
        best=lapTime;save();
        session.notify('Personal best   '+duration(best),2.3);
      }
    }
    audio.update(dt,session.player,session.race.cars);
    hud(session,settings,padUsed,best);
    if(benchmark){
      const done=benchmark.update(delta);
      el('toast').hidden=false;
      el('toast').textContent='Auto test   /   '+Math.max(0,Math.ceil(22-benchmark.elapsed))+' s';
      if(done)report();
    }else if(session.finishTime!==null)results();
  }
  updateDescription();
  if(running||menu||dirty){
    clock+=dt;
    g.draw(dt,clock,session.race,session.lap,menu,running&&!benchmark&&(keys.has('Space')||padState[4]));
    dirty=false;
  }
  requestAnimationFrame(loop);
}
function boot(){
  try{
    g=createGraphics(el('world'),settings);
    audio=new RaceAudio(g.track.length);
    hud=createHud(g.track);
    home();
    // Prewarm cockpit and track materials before the car is released from the grid.
    g.draw(.016,0,session.race,1,false,false);
    g.draw(.016,0,session.race,1,true,false);
    el('loading').hidden=true;
    last=performance.now();
    requestAnimationFrame(loop);
  }catch(e){
    console.error(e);
    el('status').textContent='Circuit failed to load. Check your graphics driver and WebGL 2 support. '+e.message;
  }
}
document.fonts.ready.then(()=>requestAnimationFrame(boot));
