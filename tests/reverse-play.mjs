// Drive a road time trial through the real menus, input polling and race loop.
// Only the 3D scene is replaced. Observe distance at draw time, never set it.
import assert from 'node:assert/strict';
import {readFileSync as file} from 'node:fs';
import {gameScript} from './browser-renderer.mjs';
import {chromium} from 'playwright-core';

const road=`
import {createTrack} from './track.js';
export function createGraphics(el,settings){
  const track=createTrack(null,settings.venue);
  track.setLights=()=>{};
  return {renderer:{domElement:el},track,updateSettings(){},dispose(){},
    draw(dt,clock,race){
      const {s,gear}=race.cars[0];
      window.position={s,gear,time:race.time};
    }};
}
`
const script=await gameScript({road,probe:`
  window.observeResume=()=>{
    const tick=session.tick;
    session.tick=function(input,audio){
      session.tick=tick;
      const brake=input.brake;
      tick.call(this,input,audio);
      const {reverseHeld,reverseReady}=this.player;
      window.firstStep={brake,reverseHeld,reverseReady};
    };
  };
  window.reverseState=()=>[session.player.reverseHeld,session.player.reverseReady];
`});
const style=['style','raceMenu','raceHud'].map(name=>file('src/'+name+'.css','utf8')).join('\n');
const html=file('src/index.html','utf8').replace(/<meta http-equiv=.*?>/,'')
  .replace('<!--style-->',()=>'<style>'+style+'</style>')
  .replace('<!--bundle-->',()=>'<script>'+script+'</script>');

function devices(kind){
  const settings={wet:false,manual:true,films:false,volume:0,view:1};
  let sample=()=>{};
  window.input='';
  if(kind==='gamepad'){
    const layout=['up','down','','','','','brake','throttle'];
    navigator.getGamepads=()=>[{id:'Pad',index:0,mapping:'standard',connected:true,axes:[0,0,0,0],
      buttons:Array.from({length:16},(_,i)=>{
        const pressed=!!input&&layout[i]===input;
        return {pressed,value:Number(pressed)};
      })}];
  }
  if(kind==='wheel'){
    settings.wheelSource='DirectInput';
    settings.wheelProfile={version:1,name:'Rig',axes:3,buttons:2,upshift:0,downshift:1,
      steer:{axis:0,center:0,left:-1,right:1},throttle:{axis:1,rest:1,full:-1},brake:{axis:2,rest:1,full:-1}};
    let receive,enabled;
    window.rivieraWheel={native:true,subscribe:f=>receive=f,enable:on=>enabled=on};
    sample=()=>enabled&&receive({connected:true,name:'Rig',buttons:[input==='up',input==='down'],
      axes:[0,input==='throttle'?-1:1,input==='brake'?-1:1]});
  }
  localStorage.setItem('riviera-08',JSON.stringify({settings}));
  // Each display frame covers three physics steps, independent of CI load.
  let t=1000,id=0;
  const queue=new Map();
  performance.now=()=>t;
  window.requestAnimationFrame=fn=>{queue.set(++id,fn);return id};
  window.cancelAnimationFrame=key=>queue.delete(key);
  window.advance=ms=>{
    for(let i=0;i<ms;i+=25){
      t+=25;
      sample();
      const callbacks=[...queue.values()];
      queue.clear();
      for(const fn of callbacks)fn(t);
    }
    const text=id=>document.getElementById(id).textContent;
    return {...window.position,dash:text('gear'),kmh:Number(text('speed')),lap:text('lap'),timer:text('time'),
      lights:!document.getElementById('signals').hidden,beat:text('count'),hint:text('hint'),notice:document.getElementById('toast').hidden?'':text('toast')};
  };
}

async function drive(browser,kind){
  const page=await browser.newPage();
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',r=>r.fulfill({contentType:'text/html',body:html}));
  await page.addInitScript(devices,kind);
  await page.goto('http://localhost/reverse');
  await page.evaluate(()=>document.fonts.ready);
  const step=ms=>page.evaluate(ms=>advance(ms),ms);
  const click=(...names)=>page.evaluate(names=>{
    for(const name of names){
      const button=[...document.querySelectorAll('#choices button')].find(b=>b.textContent.startsWith(name));
      if(!button||document.getElementById('panel').hidden)throw Error('Unavailable menu action '+name);
      button.click();
    }
  },names);
  const keys={down:'q',up:'e',brake:'s',throttle:'w'};
  let held='';
  async function hold(action,ms){
    if(kind==='keyboard'){
      if(held)await page.keyboard.up(keys[held]);
      if(action)await page.keyboard.down(keys[action]);
      held=action;
    }else await page.evaluate(a=>window.input=a,action);
    return step(ms);
  }
  function check(state,gear,reason){
    assert.equal(state.gear,gear,kind+' '+reason+' '+JSON.stringify(state));
    assert.equal(state.dash,gear===-1?'R':String(gear));
    assert.ok(state.kmh>=0);
    assert.equal(state.lap,'1');
  }
  await step(50);
  await click('Race','Port Azur','Race setup','Time trial');
  const set=await hold('down',500);
  assert.ok(set.lights);
  assert.equal(set.beat,'SET');
  assert.equal(set.hint,'Hold '+({keyboard:'W',gamepad:'RT',wheel:'throttle'})[kind]+' to launch');
  const grid=await step(4000);
  assert.ok(grid.lights);
  assert.equal(grid.beat,'GO');
  assert.equal(grid.hint,set.hint.replace(' to launch',''));
  check(grid,1,'downshift held through the lights');
  assert.ok(await page.locator('#dash').isVisible());
  await hold('',100);
  check(await hold('down',300),-1,'manual downshift at rest');
  const back=await hold('throttle',1200);
  check(back,-1,'manual throttle');
  assert.ok(back.s<grid.s-1&&back.kmh>0,JSON.stringify(back));
  assert.match(back.notice,/reverse/i);
  assert.equal(back.timer,'0:00.000');
  check(await hold('up',100),-1,'unsafe upshift while backing up');
  const stopped=await hold('brake',1200);
  assert.equal(stopped.kmh,0);
  check(await hold('up',300),1,'manual upshift at rest');
  assert.ok((await hold('throttle',1200)).s>stopped.s+1);
  check(await hold('down',100),1,'unsafe downshift while moving forward');
  await hold('',100);

  // Restart with automatic gears. Brake across the lights, then accelerate
  // and stop just beyond the timing line without ever lifting the brake.
  await page.keyboard.press('Escape');
  await click('Settings','Driving aids','Gearbox','Back','Back','Restart');
  const start=await hold('brake',5000);
  check(start,1,'brake held through the lights');
  assert.ok(!start.lights&&start.kmh===0);
  await hold('throttle',3200);
  const halt=await hold('brake',3500);
  check(halt,1,'continuous braking');
  assert.ok(halt.kmh===0&&halt.s>85&&halt.timer!=='0:00.000',JSON.stringify(halt));
  await hold('',200);
  await page.keyboard.press('Escape');
  const paused=await hold('brake',500);
  assert.equal(paused.timer,(await step(500)).timer);
  if(kind==='keyboard')await page.evaluate(()=>window.observeResume());
  await click('Resume');
  const resumed=await step(800);
  check(resumed,1,'brake pressed in pause and held on resume');
  assert.equal(resumed.kmh,0);
  await hold('',200);
  if(kind==='keyboard'){
    // S navigates down in pause. Unlike a held analogue pedal it cannot
    // count as a brake press on return, even for a single simulation step.
    assert.deepEqual(await page.evaluate(()=>window.firstStep),{brake:0,reverseHeld:false,reverseReady:false});
    assert.deepEqual(await page.evaluate(()=>window.reverseState()),[false,false]);
    check(await hold('brake',500),1,'first fresh brake after navigating pause');
    assert.deepEqual(await page.evaluate(()=>window.reverseState()),[true,false]);
    await hold('',200);
    assert.deepEqual(await page.evaluate(()=>window.reverseState()),[false,true]);
  }
  const reverse=await hold('brake',3000);
  check(reverse,-1,'deliberate second brake');
  assert.match(reverse.notice,/reverse/i);
  assert.ok(reverse.s<85&&reverse.kmh>0,JSON.stringify(reverse));
  const forward=await hold('throttle',2500);
  check(forward,1,'automatic forward selection');
  assert.ok(forward.s>85&&forward.kmh>0,JSON.stringify(forward));
  // Both crossings are on lap one. Neither should reset the running clock.
  const seconds=state=>Number(state.timer.split(':')[1]);
  for(const state of [reverse,forward]){
    const elapsed=seconds(state)-seconds(halt);
    assert.ok(Math.abs(elapsed-(state.time-halt.time))<.002,'Lap clock stays continuous across the timing line');
  }
  assert.deepEqual(errors,[]);
  await page.close();
  console.log(kind,'manual and automatic reverse, launch, pause, HUD and timing passed.');
}

const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',args:['--no-sandbox']});
try{
  for(const device of ['keyboard','gamepad','wheel'])await drive(browser,device);
}finally{await browser.close()}
