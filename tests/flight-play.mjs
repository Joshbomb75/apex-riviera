// Run from the repository root with CHROME pointing at a Chromium executable.
// Replace only the two renderers and RAF scheduling. The original menus,
// event, fixed-step physics, replay, controls and storage run in Chromium.
import {leaveFromPause} from './pause-exit.mjs';
import assert from 'node:assert/strict';
import {readFileSync as file} from 'node:fs';
import {gameScript} from './browser-renderer.mjs';
import {chromium} from 'playwright-core';
import {flightCourse} from '../src/flight/course.js';
import {gates as rings} from '../src/orbit/course.js';
import {duration} from '../src/session.js';

const main=file('src/main.js','utf8').replaceAll('requestAnimationFrame(loop)','window.nextFrame=loop');
const clock=`
window.flightState=()=>({p:{...flight.race.player},time:flight.race.time});
window.advance=(seconds=0)=>{
  do {
    const dt=Math.min(seconds,.125);
    window.nextFrame(last+1000*dt);
    seconds-=dt;
  } while(seconds>1e-8);
  return {mode,track:g?.track.id,records,settings,roadSpeed:session?.player.speed,roadGear:session?.player.gear,...window.flightFrame};
};
window.driveDirect=()=>{
  const {player:p,route:q}=flight.race,pad=window.devices[0],dz=settings.deadzone;
  const axis=v=>Math.sign(v)*(dz+Math.min(1,Math.abs(v))*(1-dz));
  let air=0,guided=false;
  for(let i=0;i<3000&&mode==='sky';i++){
    let x=0,y=0;
    if(p.air){
      air++;
      guided||=p.aided;
      if(p.gates<q.gates.length){
        const aim=q.reference(p.s+.5*p.speed);
        x=2*(aim.x-p.x)/19;y=(2*(aim.y-p.y)+1.6)/14;
      }else{
        const t=Math.max(.25,(q.touchdown-p.s)/p.speed);
        x=(-p.x/Math.max(.9,t-.7)-.24*p.speed*Math.sin(p.heading))/19;
        y=p.y<2?0:(1.6-p.y/t)/14;
      }
    }
    pad.axes=[axis(x),axis(y)];
    pad.buttons[7]={pressed:true,value:p.air?.35:1};
    window.advance(1/30);
  }
  pad.axes=[0,0];pad.buttons[7]={pressed:false,value:0};
  return {air,guided,finish:p.finishTime,resets:p.resets};
};
window.currentMode=()=>mode;
window.interruptLap=()=>window.nextFrame(last+301000);
window.roadRun=()=>[session.stage,session.totalLaps,session.race.wet,!!session.weather];
`;
const events=`
  export {createFlightGraphics as createOrbitGraphics,createFlightGraphics as createDiveGraphics};
  export function createFlightGraphics(canvas,settings){
    return {renderer:{getContext:()=>null,domElement:canvas},draw(dt,race,view){
      if(window.failFirstDraw){
        window.failFirstDraw=false;
        throw new Error('Simulated flight draw failure');
      }
      const ground=race.road?.cars[0];
      const aids=ground&&[ground.stability,ground.absEnabled,ground.tcEnabled];
      window.flightFrame={aids,p:{...race.player},count:race.cars.length,laps:race.totalLaps,approach:race.approach,
        view,wet:settings.wet,time:race.time,finish:race.finishTime,splits:race.laps,replay:!!race.replay};
    },dispose(){window.flightFrame=null}};
  }`;
const script=await gameScript({main,probe:clock,events});
const html=file('src/index.html','utf8').replace(/<meta http-equiv=.*?>/,'')
  .replace('<!--style-->',()=>file('dist/index.html','utf8').match(/<style>.*?<\/style>/s)[0])
  .replace('<!--bundle-->',()=>'<script>'+script+'</script>');
const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',args:['--no-sandbox']});
try{
  const page=await browser.newPage({viewport:{width:1280,height:720}});
  page.setDefaultTimeout(10000);
  const errors=[];
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
  page.on('console',m=>{
    if(m.type()!=='error'||m.text().startsWith('Error: Simulated flight draw failure'))return;
    errors.push(m.text());console.error(m.text());
  });
  await page.route('**/*',route=>route.fulfill({contentType:'text/html',body:html}));
  const road={
    settings:{venue:'summit',wet:true,view:2,assist:false,manual:true,abs:false,tc:false,volume:0,films:false,distance:9,
      wheelSource:'Gamepad API',wheelProfile:{version:1,name:'Test rig',axes:3,buttons:2,
        steer:{axis:0,center:0,left:-1,right:1},throttle:{axis:1,rest:1,full:-1},
        brake:{axis:2,rest:1,full:-1},upshift:0,downshift:1}},
    records:{'summit-wet':92.1,'azur-dry':81.123}
  };
  // A quicker original time must not block a ridge best, and a slower
  // original time must never be overwritten by the new layout.
  const originalTimes={'0101':47.312,'1113':210.005};
  await page.addInitScript(({road,originalTimes})=>{
    if(!localStorage.getItem('riviera-08'))localStorage.setItem('riviera-08',JSON.stringify(road));
    if(!localStorage.getItem('riviera-flight-11'))localStorage.setItem('riviera-flight-11',
      JSON.stringify({config:{},records:originalTimes,sharedProfile:true}));
    window.devices=[];
    Object.defineProperty(navigator,'getGamepads',{value:()=>window.devices});
  },{road,originalTimes});
  const mode=name=>page.waitForFunction(n=>window.currentMode?.()===n,name);
  const advance=(t=0)=>page.evaluate(t=>window.advance(t),t);
  const click=name=>page.locator('#choices button').filter({hasText:new RegExp('^'+name)}).first().click();
  const key=k=>page.keyboard.press(k);
  const text=selector=>page.locator(selector).textContent();
  const visible=selector=>page.locator(selector).isVisible();
  const option=name=>page.locator('#choices button.option').filter({hasText:new RegExp('^'+name)}).locator('i').textContent();
  const followRoad=async()=>{
    assert.equal(await option('Guidance'),'Follow road');
    assert.equal(await option('Approach'),'Manual');
    assert.match(await text('#panel'),/Direct\s*·\s*Manual/);
  };
  const guidance=async value=>{
    for(let n=0;n<2&&await option('Guidance')!==value;n++)await click('Guidance');
    assert.equal(await option('Guidance'),value);
  };
  const save=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('riviera-flight-11')));
  const ridgeSave=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('riviera-canyon-ridge-414')));
  const ridgeBest=async value=>{
    const label=page.locator('#extra .row').filter({hasText:'Ridge best'});
    assert.equal(await label.locator('b').textContent(),duration(value));
  };
  const checkTime=async(state,best)=>{
    assert.equal(state.finish,best);
    assert.equal(state.splits.length,state.laps);
    assert.ok(Math.abs(state.splits.reduce((a,b)=>a+b,0)-best)<1e-8);
    assert.equal(await text('#extra .row:first-child b'),duration(best));
    const splits=page.locator('#extra .row').filter({hasText:/^Lap /});
    assert.deepEqual(await splits.locator('b').allTextContents(),state.splits.map(duration));
  };
  const expected={...road.settings};
  const changeAids=async(gearboxOnly=false)=>{
    await click('Settings');await click('Driving aids');
    await click('Gearbox');
    expected.manual=!expected.manual;
    assert.equal(await option('Gearbox'),expected.manual?'Manual':'Automatic');
    if(!gearboxOnly){
      for(const [name,field] of [['Braking','assist'],['Anti-lock','abs'],['Traction control','tc']]){
        await click(name);
        expected[field]=!expected[field];
        assert.equal(await option(name),expected[field]?'On':'Off');
      }
    }
    await key('Escape');await mode('settings');await key('Escape');
  };
  const checkRoad=async()=>{
    const state=await advance();
    assert.equal(state.track,'summit');
    assert.deepEqual(state.records,road.records);
    for(const [k,v] of Object.entries(expected))assert.deepEqual(state.settings[k],v,k);
    assert.equal(await page.locator('canvas#world').count(),1);
    assert.equal(await page.locator('#flightHUD').count(),1);
    assert.ok(!(await visible('#flightHUD')));
  };
  const setupEvent=async name=>{
    await click('Race');await mode('venues');
    await click(name);await click('Race setup');await mode('hangar');
    assert.equal(await text('#heading'),name);
  };
  const reselect=async()=>{
    await key('Escape');await mode('venues');
    const course=await text('#survey strong');
    await key('Escape');
    assert.ok((await text('#choices button.active')).startsWith(course));
  };
  const backHome=async()=>{
    await reselect();await key('Escape');await mode('home');
  };
  const leaveSetup=async()=>{
    await backHome();await checkRoad();
  };
  const openTest=async name=>{
    await leaveSetup();
    await click('Settings');await click('Graphics');await click('Performance test');
    await click('Circuit test');await mode('focusTest');
    for(let n=0;n<3&&!(await text('#choices')).includes(name);n++)await key('ArrowRight');
    assert.ok((await text('#choices')).includes(name),await text('#choices'));
  };
  const leaveTest=async()=>{
    for(const next of ['tests','display','settings','home']){
      await click('Back');await mode(next);
    }
    await checkRoad();
  };
  const input=async (mapping,axes,pressed=[],dt=.125)=>{
    await page.evaluate(({mapping,axes,pressed})=>{
      window.devices=mapping?[{
        connected:true,id:'Test rig',mapping,axes,
        buttons:Array.from({length:mapping==='standard'?17:2},(_,i)=>({
          value:Number(pressed.includes(i)),pressed:pressed.includes(i)
        }))
      }]:[];
    },{mapping,axes,pressed});
    return advance(dt);
  };
  const pad=(pressed,dt,axes=[0,0])=>input('standard',axes,pressed,dt);
  const wheel=(axes,pressed,dt)=>input('wheel',axes,pressed,dt);

  await page.goto('http://localhost/flight');
  await mode('home');
  await checkRoad();
  await click('Settings');await click('Keyboard');await click('Accelerate');await key('j');
  await key('Escape');await key('Escape');await mode('home');
  await setupEvent('Canyon Flight');
  await followRoad();
  // A real gear change with the road profile, then use Pause to enable
  // the automatic gearbox and aids needed for the throttle-only recordings.
  await click('Start Grand Prix');await mode('sky');
  await page.keyboard.down('j');
  const first=await advance(6);
  assert.deepEqual(first.aids,[false,false,false]);
  assert.ok(first.p.manual&&!first.p.aided&&first.p.gear===1&&first.view===2);
  await key('e');
  const second=await advance(.25);
  assert.equal(second.p.gear,2);
  await page.keyboard.up('j');
  await key('Escape');await mode('skyPause');
  await changeAids();await mode('skyPause');
  assert.match(await text('#extra'),/GearboxAutomatic.*GuidanceAssisted/);
  assert.equal((await advance(3)).time,second.time,'The pause screen must not advance the lap');
  await click('Resume');
  const auto=await advance(.125);
  assert.deepEqual(auto.aids,[true,true,true]);
  assert.ok(!auto.p.manual&&auto.p.aided&&auto.p.gear>0);
  await key('Escape');await leaveFromPause(page,click,'Leave race');await mode('hangar');
  await checkRoad();
  // Changing modes hides and reveals Approach. Never move the target
  // under the pointer, even on the shorter setup screen.
  const guideButton=page.locator('#choices button').filter({hasText:/^Guidance/});
  const box=await guideButton.boundingBox();
  for(const next of ['Direct','Assisted','Follow road']){
    await page.mouse.click(box.x+20,box.y+box.height/2);
    assert.equal(await option('Guidance'),next);
    if(next==='Assisted')assert.match(await text('#note'),/You control throttle and brake/);
    if(next==='Direct')assert.match(await text('#note'),/after the last gate/);
    assert.deepEqual(await guideButton.boundingBox(),box);
  }
  // An explicit Assisted override is shared across all transforming circuits.
  await guidance('Assisted');await key('Home');
  await ridgeBest(undefined);
  assert.equal(await ridgeSave(),null);
  assert.match(await text('#note'),/Automatic gears.*Assisted.*pitch/);
  await click('Flight controls');await mode('flightHelp');
  assert.match(await text('#extra'),/J .* S/);
  await key('Escape');await mode('hangar');
  await click('Start Grand Prix');await mode('sky');
  await page.keyboard.down('j');
  let state=await advance(15);
  assert.equal(state.count,5);
  assert.equal(state.laps,1);
  assert.equal(state.wet,false);
  assert.ok(state.p.air && state.p.deploy===1 && state.p.gates===1 && state.p.aided);
  assert.ok(await visible('#flightHUD'));
  await key('h');await advance();
  assert.ok(!(await visible('#flightHUD')));
  await key('h');await key('c');
  expected.view=3;
  const high=await advance();
  assert.equal(high.view,5);
  assert.equal(high.settings.view,3);
  await page.keyboard.up('j');
  await key('Escape');await mode('skyPause');
  await advance(2);
  await click('Instant replay');await mode('skyReplay');
  await key('Space');await key('ArrowRight');await key('ArrowRight');await key('ArrowRight');
  state=await advance(1);
  assert.ok(state.replay && state.p.air && state.time===9);
  assert.match(await text('#flightFilm'),/Paused/);
  await key('ArrowLeft');await key('Enter');await key('c');
  state=await advance();
  assert.equal(state.time,6);
  assert.equal(state.view,2);
  await key('c');await key('c');
  assert.equal((await advance()).view,4);
  assert.match(await text('#flightFilm'),/Mechanism/);
  // Camera movement must leave both the replay time and the simulation alone.
  await key('Space');await key('f');
  assert.equal((await advance(1)).time,6);
  assert.ok(await visible('#still'));
  assert.notEqual(await text('#still [data-row="0"] b'),'34 mm');
  assert.ok(!(await visible('#flightHUD')));
  await key('ArrowRight');await key('g');
  assert.equal((await advance(1)).time,6);
  assert.ok(await visible('#still aside'));
  await key('Escape');await mode('skyReplay');
  state=await advance();
  assert.equal(state.view,4);
  assert.equal(state.time,6);
  assert.ok(!(await visible('#still')));
  assert.match(await text('#flightFilm'),/Paused/);
  await key('Space');
  assert.equal((await advance(1)).time,6.5);
  await key('Escape');await mode('skyPause');await click('Resume');
  state=await advance();
  assert.ok(!state.replay && Math.abs(state.time-12)<1e-6);
  await page.keyboard.down('j');state=await advance(45);await page.keyboard.up('j');
  await mode('skyResults');
  assert.match(await text('#note'),/personal best/);
  assert.match(await text('#extra'),/Record classAssisted/);
  assert.doesNotMatch(await text('#extra'),/Assisted · road aids|GuidanceAssisted/);
  const dry=await ridgeSave();
  assert.equal(dry.layout,'ridge');
  assert.ok(dry.records['0101']>45 && dry.records['0101']<65);
  await ridgeBest(dry.records['0101']);
  await checkTime(state,dry.records['0101']);
  assert.deepEqual((await save()).records,originalTimes);
  await click('Watch replay');await advance(75);
  assert.match(await text('#flightFilm'),/Space +Replay/);
  await key('Space');assert.equal((await advance(1)).time,1);
  await key('Space');await advance();
  assert.match(await text('#flightFilm'),/Paused/);
  await key('Escape');await mode('skyResults');
  // A recovery deployed from a real key press must bring back the wings,
  // keep the final ring and timer, and disqualify just this attempt from
  // the records. Restart discards the checkpoint.
  await click('Race again');await mode('sky');
  await page.keyboard.down('j');
  const final=await advance(18);
  assert.ok(final.p.air&&final.p.gates===2);
  assert.ok(await visible('#flightLanding'));
  await key('r');
  const retry=await advance(.125);
  const gate=flightCourse('canyon').gates.at(-1);
  assert.ok(retry.time>final.time&&retry.p.resets===1&&retry.p.ghost>0);
  assert.ok(retry.p.air&&retry.p.gates===2&&retry.p.deploy===1);
  assert.ok(retry.p.s>=gate.s&&retry.p.s<gate.s+16);
  assert.ok(await visible('#flightLanding'));
  assert.match(await text('#flightRecovery'),/Retrying landing/);
  assert.match(await text('#flightCue b'),/Land by red stripe/);
  assert.match(await text('#flightTime'),/No record/);
  await page.keyboard.up('j');
  await key('Escape');await click('Restart');await mode('sky');
  await page.keyboard.down('j');
  const beforePitch=await advance(12);
  await page.keyboard.down('e');
  const climbed=await advance(.25);
  await page.keyboard.up('e');
  assert.ok(climbed.p.air && climbed.p.vertical>beforePitch.p.vertical);
  await page.keyboard.down('q');
  const descended=await advance(.5);
  await page.keyboard.up('q');
  assert.ok(descended.p.air && descended.p.vertical<climbed.p.vertical);
  await key('r');
  // Recovery can precede the next simulation tick. The last recorded
  // pose is still airborne, and the replay must identify its endpoint.
  await key('Escape');await mode('skyPause');
  const pending=await page.evaluate(()=>window.flightState());
  assert.ok(!pending.p.air && pending.p.resets===1 && pending.p.s<150);
  assert.equal(pending.time,descended.time);
  const replayRow=page.locator('#choices .menuLabel').filter({hasText:/replay/i});
  assert.equal(await replayRow.textContent(),'Replay before reset');
  await page.keyboard.up('j');
  await key('Escape');await mode('sky');await advance(0);
  await key('Escape');await mode('skyPause');
  assert.equal(await replayRow.textContent(),'Replay before reset');
  await key('Escape');await mode('sky');await page.keyboard.down('j');
  const cut=await advance(1/120);
  assert.ok(cut.time>pending.time && cut.p.resets===1);
  await key('Escape');await mode('skyPause');
  assert.equal(await replayRow.textContent(),'Instant replay');
  await click('Instant replay');await mode('skyReplay');
  const end=await advance(24);
  assert.ok(end.replay && !end.p.air && end.p.resets===1);
  assert.equal(end.p.s,cut.p.s);
  await key('Escape');await mode('skyPause');
  await page.keyboard.up('j');
  await key('Escape');await mode('sky');await page.keyboard.down('j');
  state=await advance(.125);
  assert.ok(state.p.resets===1 && state.p.s<150);
  assert.match(await text('#flightTime'),/No record/);
  await key('r');
  assert.equal((await advance()).p.resets,1);
  await advance(75);await page.keyboard.up('j');await mode('skyResults');
  assert.match(await text('#note'),/Recovered/);
  assert.deepEqual(await ridgeSave(),dry);
  assert.deepEqual((await save()).records,originalTimes);
  await click('Leave race');await mode('hangar');await checkRoad();

  await click('Field');await click('Distance');await click('Conditions');
  await guidance('Direct');
  assert.equal(await option('Approach'),'Manual');
  await click('Start Grand Prix');await mode('sky');
  state=await pad([7],12,[0,1]);
  assert.ok(state.wet && state.laps===3 && state.count===1 && !state.p.aided);
  assert.equal(state.approach,'manual');
  assert.ok(state.p.air && state.p.vertical>8 && state.p.throttle>.95);
  state=await pad([7,3],.25,[1,-1]);
  assert.ok(state.p.bank<-.5 && state.p.vertical<10);
  expected.view=0;
  assert.equal(state.view,0);
  await pad([14]);
  assert.ok(!(await visible('#flightHUD')));
  await pad([]);await pad([14]);
  assert.ok(await visible('#flightHUD'));
  await pad([2]);
  assert.equal((await pad([])).p.resets,1);
  await pad([9]);await mode('skyPause');await pad([]);
  await click('Instant replay');await pad([2,15,3]);
  assert.match(await text('#flightFilm'),/Paused/);
  assert.equal((await pad([])).time,3);
  assert.match(await text('#flightFilm'),/X +Play/);
  await pad([5]);
  assert.ok(await visible('#still'));
  await pad([],1,[.65,0]);
  await pad([15]);
  assert.match(await text('#still [data-row="0"] b'),/36 mm/);
  await pad([]);
  assert.equal((await pad([1])).time,3);
  await mode('skyReplay');await pad([]);
  assert.ok(!(await visible('#still')));
  assert.ok(await visible('#flightHUD'));
  await pad([5]);await pad([]);
  await key('Escape');await advance();
  assert.match(await text('#flightFilm'),/Space +Play/);
  await pad([4]);assert.ok(!(await visible('#flightHUD')));
  await pad([]);await pad([4]);assert.ok(await visible('#flightHUD'));
  await pad([]);
  await pad([1]);await mode('skyPause');await pad([]);
  await click('Resume');await pad([7]);
  await input(null);await mode('skyPause');
  await leaveFromPause(page,click,'Leave race');await mode('hangar');
  await input(null);await checkRoad();

  assert.equal(await option('Guidance'),'Direct');
  await click('Approach');
  assert.equal(await option('Guidance'),'Direct');
  assert.equal(await option('Approach'),'Cues');
  await guidance('Assisted');
  await click('Start Grand Prix');await mode('sky');
  state=await wheel([0,-1,1],[],12.5);
  assert.ok(state.p.air && state.p.aided && state.p.throttle>.95);
  const climb=state.p.vertical;
  state=await wheel([0,-1,1],[0],.25);
  assert.ok(state.p.vertical>climb);
  state=await wheel([0,1,-1],[1],.375);
  assert.ok(state.p.brake>.9 && state.p.vertical<climb);
  await input(null);await mode('skyPause');
  assert.match(await text('#note'),/Wheel disconnected/);
  await click('Restart');
  state=await wheel([0,-1,1],[],180);
  // The countdown leaves 177 s of racing. On the ridge return the
  // car can still be on the finishing straight, just short of the line.
  if(state.mode==='sky'){
    const remaining=3*flightCourse('canyon').length-state.p.s;
    assert.ok(Math.abs(state.time-177)<1e-6);
    assert.equal(state.splits.length,2);
    assert.equal(state.p.gates,2);
    assert.equal(state.p.resets,0);
    assert.ok(remaining>0&&remaining<=60);
    assert.equal((await ridgeSave()).records['1113'],undefined);
    state=await wheel([0,-1,1],[],1);
  }
  assert.equal(state.mode,'skyResults');
  assert.match(await text('#extra'),/Lap 3/);
  const wet=await ridgeSave(),choices=await save();
  assert.deepEqual(choices.records,originalTimes);
  assert.deepEqual(Object.keys(wet.records).sort(),['0101','1113']);
  assert.equal(wet.records['0101'],dry.records['0101']);
  assert.ok(wet.records['1113']>150&&wet.records['1113']<178);
  await ridgeBest(wet.records['1113']);
  await checkTime(state,wet.records['1113']);
  await key('Escape');await mode('hangar');await checkRoad();
  await page.reload();await mode('home');await checkRoad();
  await setupEvent('Canyon Flight');
  assert.deepEqual(await save(),choices);
  assert.deepEqual(await ridgeSave(),wet);
  await ridgeBest(wet.records['1113']);
  assert.match(await text('#choices'),/Solo.*3 laps.*Night rain.*Assisted/);
  await reselect();
  await click('Frostfjord');await click('Race setup');await mode('hangar');
  assert.equal(await option('Guidance'),'Assisted','Both wing courses share the override');
  await guidance('Direct');
  await click('Approach'); // One step from the saved Cues choice.
  assert.equal(await option('Approach'),'Assist');
  assert.match(await text('#note'),/take over each axis/);
  await click('Approach');
  assert.equal(await option('Approach'),'Manual');
  assert.match(await text('#note'),/level the wings and glide/);
  await click('Approach');
  await guidance('Assisted');
  await click('Distance');
  assert.match(await text('#heading'),/Frostfjord/);
  assert.match(await text('#subtitle'),/3 gates/);
  await click('Start Grand Prix');await mode('sky');
  await page.keyboard.down('j');
  state=await advance(16);
  assert.ok(state.p.air&&state.p.deploy===1);
  assert.match(await text('#flightPlace'),/Frostfjord/);
  state=await advance(95);
  await page.keyboard.up('j');
  assert.equal(state.mode,'skyResults');
  assert.ok((await save()).records['fjord-1111']>50);
  await click('Watch replay');await advance(18);
  assert.ok((await advance()).p.air);
  await key('Escape');await click('Leave race');await mode('hangar');
  await reselect();
  await click('Canyon Flight');
  assert.equal((await save()).records['0101'],originalTimes['0101']);
  assert.deepEqual(await ridgeSave(),wet);
  await key('Escape');await key('Escape');await mode('home');
  await click('Race');await mode('venues');
  assert.equal(await text('#survey strong'),'Frostfjord','A preview must not replace the last race');
  await click('Col du Vent');await click('Race setup');await mode('raceSetup');
  await click('Time trial');await mode('drive');
  await page.keyboard.down('j');
  state=await advance(7);
  await page.keyboard.up('j');
  assert.ok(state.roadSpeed>10 && await visible('#hud'));
  await key('Escape');await leaveFromPause(page,click,'Main menu');await mode('home');await checkRoad();
  await setupEvent('Earthrise');
  assert.match(await text('#heading'),/Earthrise/);
  assert.equal(await option('Guidance'),'Assisted','Earthrise inherits the flight preference');
  await guidance('Direct');
  assert.equal(await option('Approach'),'Cues');
  await click('Approach');await click('Approach');
  assert.equal(await option('Approach'),'Manual');
  await click('Flight controls');
  assert.match(await text('#extra'),/side jets, even while coasting/);
  assert.match(await text('#extra'),/land at racing speed/);
  assert.doesNotMatch(await text('#extra'),/187 km/);
  await key('Escape');
  // Test the actual stick and trigger mapping before the first ring.
  await click('Start Grand Prix');await mode('sky');
  const launch=await pad([7],12);
  assert.ok(launch.p.air&&!launch.p.aided&&launch.approach==='manual');
  const right=await pad([],.25,[1,0]);
  assert.ok(right.p.jetX>0&&right.p.vx>launch.p.vx+3);
  const coast=await pad([]);
  assert.ok(!coast.p.jetX&&coast.p.vx>0);
  const left=await pad([],.375,[-1,0]);
  assert.ok(left.p.jetX<0&&left.p.vx<0);
  for(const {p} of [right,coast,left]){
    assert.ok(!p.throttle&&!p.brake&&Math.abs(p.speed-launch.p.speed)<.1);
  }
  await pad([]);await key('Escape');await leaveFromPause(page,click,'Leave race');await mode('hangar');
  await guidance('Assisted');
  assert.match(await text('#choices'),/5 cars.*1 lap.*Assisted.*Cockpit/);
  await click('Flight controls');
  assert.doesNotMatch(await text('#extra'),/187 km/);
  await key('Escape');
  await click('Start Grand Prix');await mode('sky');
  await page.keyboard.down('j');
  state=await advance(9);
  assert.ok(state.p.canopy>0&&state.p.canopy<1);
  assert.equal(state.view,0);
  assert.match(await text('#orbitPlace'),/Earthrise.*Lap 1/);
  state=await advance(14);
  assert.ok(state.p.air&&state.p.canopy===1&&state.p.jets===1);
  await key('c');assert.equal((await advance()).view,1);
  expected.view=1;
  await page.keyboard.up('j');
  await key('Escape');await click('Instant replay');
  state=await advance(16);
  assert.ok(state.replay&&state.p.air&&state.p.jets===1);
  await key('Space');await key('ArrowLeft');assert.equal((await advance()).time,13);
  await key('Escape');await click('Resume');
  await page.keyboard.down('j');
  // The new return takes another twenty seconds at Assisted pace.
  state=await advance(40);
  assert.equal(state.mode,'sky');
  assert.ok(state.p.gates===3&&!state.p.resets);
  state=await advance(24);
  await page.keyboard.up('j');
  assert.equal(state.mode,'skyResults');
  assert.match(await text('#note'),/personal best/);
  await click('Leave race');await mode('hangar');
  const orbitSave=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('riviera-earthrise-arc-415')));
  const pb=await orbitSave();
  assert.equal(pb.layout,'arc');
  assert.match(await text('#extra'),/Arc best/);
  const archive=await page.evaluate(()=>JSON.parse(localStorage.getItem('riviera-earthrise-16')));
  assert.equal(archive.records['0101'],undefined);
  assert.ok(pb.records['0101']>40);
  assert.equal((await save()).records['0101'],originalTimes['0101']);
  assert.deepEqual(await ridgeSave(),wet);
  await click('Start Grand Prix');await mode('sky');
  // The Arc approach is longer. Fly through its final ring before retrying.
  const arc=await pad([7],37);
  assert.ok(arc.p.air&&arc.p.gates===2&&!arc.p.resets);
  const close=await pad([7],21);
  assert.ok(close.p.air&&!close.p.capture&&close.p.gates===3);
  assert.ok(await visible('#orbitDock'));
  const orbitalRetry=await pad([2]);
  assert.ok(orbitalRetry.time>close.time&&orbitalRetry.p.gates===3&&orbitalRetry.p.resets===1);
  assert.ok(orbitalRetry.p.air&&orbitalRetry.p.jets===1&&orbitalRetry.p.canopy===1);
  assert.ok(orbitalRetry.p.s>=rings.at(-1).s&&orbitalRetry.p.s<rings.at(-1).s+18);
  assert.match(await text('#orbitRecovery'),/Retrying dock/);
  assert.match(await text('#orbitCue b'),/Docking approach/);
  assert.match(await text('#orbitClock'),/No record/);
  await pad([7],69);
  assert.match(await text('#note'),/Recovered/);
  await key('Escape');await mode('hangar');
  assert.deepEqual(await orbitSave(),pb);
  await openTest('Earthrise');
  await click('Test flight');await mode('sky');
  await advance(24);
  assert.match(await text('#extra'),/Earthrise/);
  assert.equal((await advance()).mode,'skyReport');
  await click('Run again');await advance(6);
  await key('Escape');await mode('focusTest');
  assert.deepEqual(await orbitSave(),pb);
  await click('Test full lap');await mode('sky');
  await advance(6);
  await page.evaluate(()=>window.interruptLap());await mode('focusTest');
  assert.match(await text('#note'),/Test incomplete.*Time limit/);
  assert.doesNotMatch(await text('#choices'),/Export CSV/);
  assert.deepEqual(await orbitSave(),pb);
  await click('Test full lap');await mode('sky');
  await advance(70);
  assert.equal((await advance()).mode,'sky');
  await advance(22);await mode('skyReport');
  assert.match(await text('#extra'),/Zero-g.*Docking.*Station bends.*Full lap/);
  assert.equal(await page.locator('#extra tbody tr').count(),5);
  const download=page.waitForEvent('download');
  await click('Export CSV');
  const orbitCSV=file(await (await download).path(),'utf8');
  assert.equal(orbitCSV.trim().split('\n').length,6);
  assert.match(orbitCSV,/Earthrise.*Docking[\s\S]*Station bends/);
  await click('Run again');await advance(8);
  assert.match(await text('#flightSample'),/Full lap/);
  await key('Escape');await mode('focusTest');
  assert.deepEqual(await orbitSave(),pb);
  await leaveTest();
  const diveSave=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('riviera-borealis-19')));
  const narrows=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('riviera-borealis-narrows-416')));
  await setupEvent('Borealis Sound');
  assert.match(await text('#extra'),/Narrows best/);
  assert.equal(await option('Guidance'),'Assisted','Borealis inherits the Earthrise preference');
  assert.equal(await option('Camera'),'Low chase');
  await guidance('Direct');
  await click('Dive controls');
  assert.match(await text('#extra'),/In Direct, enter Gate 1.*Current Channel, dive at the gate/);
  assert.doesNotMatch(await text('#extra'),/default each lap/);
  await key('Escape');await mode('hangar');
  // Change to manual while submerged. The road downshift key changes
  // depth without changing gear. Return to automatic for the recorded laps.
  await click('Start Grand Prix');await mode('sky');
  await page.keyboard.down('j');
  const submerged=await advance(13);
  assert.ok(submerged.p.air&&!submerged.p.aided&&submerged.p.gear>1);
  assert.equal(submerged.approach,'manual');
  await page.keyboard.up('j');
  await key('Escape');await mode('skyPause');await changeAids(true);await mode('skyPause');
  assert.match(await text('#extra'),/GearboxManual.*Direct · Manual/);
  await click('Resume');await page.keyboard.down('j');await advance(.125);
  await page.keyboard.down('q');
  const deeper=await advance(.5);
  await page.keyboard.up('q');await page.keyboard.up('j');
  assert.ok(deeper.p.depth>submerged.p.depth&&deeper.p.vertical<submerged.p.vertical);
  assert.equal(deeper.p.gear,submerged.p.gear);
  assert.ok(deeper.p.manual&&!deeper.p.aided);
  await key('Escape');await mode('skyPause');
  await changeAids(true);await mode('skyPause');
  await leaveFromPause(page,click,'Leave race');await mode('hangar');await checkRoad();
  assert.equal(await option('Guidance'),'Direct');
  await guidance('Assisted');
  assert.match(await text('#choices'),/5 cars.*1 lap/);
  await click('Field');
  await pad([],0); // Release the simulated RT used to finish Earthrise.
  // A long stop should never become reverse without a fresh brake press.
  await click('Start Grand Prix');await mode('sky');
  await page.keyboard.down('j');await advance(17);await page.keyboard.up('j');
  await page.keyboard.down('s');
  const stopped=await advance(4);
  assert.ok(stopped.p.air&&stopped.p.reverseHeld&&!stopped.p.waterReverse);
  assert.match(await text('#diveCue small'),/Release brake/);
  await page.keyboard.up('s');await advance(.25);
  assert.match(await text('#diveCue small'),/Reverse ready/);
  await page.keyboard.down('s');
  const backing=await advance(2);
  assert.ok(backing.p.waterReverse&&backing.p.vz>0&&backing.p.vz<=4);
  assert.ok(backing.p.s<stopped.p.s-4);
  assert.equal(backing.p.gear,stopped.p.gear);
  assert.equal(backing.p.gates,stopped.p.gates);
  assert.match(await text('#diveCue small'),/Waterjet reverse/);
  assert.match(await text('#diveSpeed small'),/Reverse/);
  await key('Escape');await mode('skyPause');
  await click('Instant replay');await mode('skyReplay');
  const recorded=await advance(backing.time-.25);
  assert.ok(recorded.replay&&recorded.p.waterReverse&&recorded.p.s<stopped.p.s);
  await key('Space');await key('ArrowLeft');
  assert.ok(!(await advance()).p.waterReverse);
  await key('ArrowRight');
  assert.equal((await advance()).p.s,recorded.p.s);
  await key('Escape');await mode('skyPause');await click('Resume');
  // The brake was held through pause and replay. Let the jets coast to rest.
  const resumed=await advance(3);
  assert.ok(!resumed.p.waterReverse&&!resumed.p.reverseReady&&Math.abs(resumed.p.vz)<.1);
  await page.keyboard.up('s');await page.keyboard.down('j');
  assert.ok((await advance(2)).p.vz<0);
  await page.keyboard.up('j');
  await key('Escape');await leaveFromPause(page,click,'Leave race');await mode('hangar');
  await click('Dive controls');
  assert.match(await text('#extra'),/Ice Slot is the default each lap.*When the route appears, tap Dive before Gate 1 for Current Channel/);
  assert.match(await text('#extra'),/holds after release.*Rise to switch back.*Gate 1 locks your route/);
  assert.doesNotMatch(await text('#extra'),/dive at the gate/);
  assert.match(await text('#extra'),/Look around.*Telemetry.*reverse underwater/);
  assert.match(await text('#footer'),/Rise.*Dive/);
  await key('Escape');await click('Conditions');await click('Start Grand Prix');await mode('sky');
  await page.keyboard.down('j');
  state=await advance(13);assert.equal(state.wet,true);assert.equal(state.view,1);
  assert.equal(state.count,1);assert.ok(state.p.air&&state.p.canopy===1&&state.p.aided);
  await page.keyboard.down('q');state=await advance(5);await page.keyboard.up('q');
  assert.equal(state.p.route,2);assert.match(await text('#divePlace'),/Solo/);
  await key('c');state=await advance(3);assert.equal(state.view,2);
  expected.view=2;
  assert.ok(state.p.depth>40&&state.p.fins===1);
  await key('h');await advance();assert.ok(!(await visible('#diveHUD')));await key('h');
  state=await advance(24);assert.ok(!state.p.air&&state.p.canopy===0);
  await advance(58);await page.keyboard.up('j');await mode('skyResults');
  assert.equal(await text('#heading'),'Solo complete');
  assert.match(await text('#extra'),/Narrows best.*Current Channel split.*Merge/);
  assert.match(await text('#note'),/personal best/);
  await click('Watch replay');state=await advance(18);
  assert.ok(state.replay&&state.p.air&&state.p.route===2&&state.p.jets===1);
  await key('Space');await key('ArrowLeft');await key('c');await advance();
  assert.match(await text('#diveFilm'),/Paused/);
  await key('Escape');await click('Leave race');await mode('hangar');
  const divePB=await narrows(),soloSave=await diveSave();
  assert.equal(divePB.layout,'narrows');assert.ok(divePB.records['1111']>50);
  assert.deepEqual(soloSave.records,{});
  const traceFor=cars=>page.evaluate(n=>localStorage.getItem('riviera-dive-ghost-narrows-416-011'+n+'1'),cars);
  const soloTrace=await traceFor(1);
  assert.ok(JSON.parse(soloTrace).frames.length>1);
  await openTest('Borealis Sound');
  assert.doesNotMatch(await text('#choices'),/Test flight/);
  await click('Test full lap');await mode('sky');
  assert.equal((await advance(1)).count,5,'Benchmarks keep four rivals on a Solo save');
  await advance(109);await mode('skyReport');
  assert.match(await text('#extra'),/Water entry.*Under ice.*Resurfacing.*Coast road/);
  await key('Escape');await mode('focusTest');assert.deepEqual(await diveSave(),soloSave);
  assert.deepEqual(await narrows(),divePB);
  await leaveTest();
  assert.deepEqual(await orbitSave(),pb);
  await setupEvent('Borealis Sound');
  assert.equal(await option('Guidance'),'Assisted');
  // A duel starts with an empty record even when Solo has a matching lap.
  // A restart from Home must load both the exact field and its ghost.
  const best=()=>text('#extra .row:last-child b');
  assert.equal(await option('Field'),'Solo');
  assert.equal(await best(),duration(divePB.records['1111']));
  await click('Field');
  assert.equal(await option('Field'),'2 cars · 1 rival');
  assert.equal(await best(),duration(null));
  await click('Start Grand Prix');await mode('sky');
  await page.keyboard.down('j');await advance(110);await page.keyboard.up('j');
  await mode('skyResults');
  assert.match(await text('#heading'),/^P[12]\s+\/\s+2$/);
  const duel=await narrows(),duelSave=await diveSave();
  assert.equal(duelSave.config.cars,2);
  assert.equal(duelSave.config.solo,false);
  assert.ok(duel.records['1121']>50);
  assert.equal(duel.records['1111'],divePB.records['1111']);
  assert.equal(await traceFor(1),soloTrace);
  const duelTrace=await traceFor(2);
  assert.ok(JSON.parse(duelTrace).frames.length>1);
  await page.reload();await mode('home');
  await click('Race');await key('Enter');
  assert.match(await text('#survey'),/2 cars · 1 rival/);
  assert.match(await text('#survey'),/Narrows best/);
  await key('Enter');await mode('sky');
  await page.keyboard.down('j');
  assert.equal((await advance(19)).count,2);
  await page.keyboard.up('j');
  assert.match(await text('#diveDelta'),/vs ghost/);
  await key('Escape');await leaveFromPause(page,click,'Leave race');await mode('hangar');
  assert.equal(await best(),duration(duel.records['1121']));
  await key('Home');await key('ArrowDown');await key('ArrowLeft');
  assert.equal(await option('Field'),'Solo');
  assert.equal(await best(),duration(divePB.records['1111']));
  await key('ArrowLeft');
  assert.equal(await option('Field'),'5 cars · 4 rivals');
  await click('Distance');await click('Start Grand Prix');await mode('sky');
  await page.keyboard.down('j');
  state=await advance(23);
  assert.equal(state.count,5);
  assert.equal(state.laps,3);
  assert.equal(state.p.route,1);
  assert.match(await text('#divePlace'),/P[1-5].*Lap 1/);
  await advance(215);await page.keyboard.up('j');await mode('skyResults');
  assert.match(await text('#extra'),/Lap 3/);
  const grandPrix=await narrows();
  assert.deepEqual((await diveSave()).records,{});
  assert.ok(grandPrix.records['1103']>190);
  assert.equal(grandPrix.records['1111'],divePB.records['1111']);
  assert.equal(grandPrix.records['1121'],duel.records['1121']);
  assert.equal(await traceFor(1),soloTrace);
  assert.equal(await traceFor(2),duelTrace);
  await key('Escape');await mode('hangar');await leaveSetup();
  console.log('Borealis Sound deep dive, replay, full lap, records and road return passed.');

  await changeAids();await mode('home');await checkRoad();
  assert.deepEqual(expected,road.settings);

  // A changing weekend has dry qualifying, but only the race gets a shower.
  const shortcut=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('riviera-last-race')));
  const checkWeekend=async()=>{
    await mode('drive');
    assert.deepEqual(await page.evaluate(()=>window.roadRun()),['race',9,false,true]);
  };
  await click('Race');await click('Col du Vent');
  await click('Race setup');await click('Sessions');await mode('weekend');
  await key('Escape');await mode('raceSetup');
  assert.match(await text('#choices button.active'),/^Sessions/);
  await key('Escape');await mode('venues');
  assert.equal(await option('Format'),'Weekend race');
  await click('Conditions');await click('Conditions');
  assert.match(await text('#survey header'),/Sun.*Rain.*Sun/);
  await click('Race setup');
  assert.match(await text('#choices button.active'),/^Sessions.*Changing/);
  assert.deepEqual(await page.locator('#choices button i').allTextContents().then(rows=>rows.slice(0,3)),
    ['Sunny day','7 cars · 6 rivals','Sunny day']);
  await key('Enter');await mode('weekend');
  assert.equal((await shortcut()).course,'dive');
  await click('Start race');await checkWeekend();
  await page.keyboard.down('j');
  assert.equal((await advance(6)).roadGear,1);
  await key('e');
  assert.equal((await advance(.25)).roadGear,2,'Manual shifting returns after the dive');
  await page.keyboard.up('j');
  await key('Escape');await leaveFromPause(page,click,'Main menu');await mode('home');
  const lastRace=await shortcut(),lastFlight=await save();
  assert.equal(lastRace.course,'summit');
  assert.equal(lastRace.weekend,true);

  // Fail after the renderer has been allocated. The shortcut and the
  // independent flight save must still describe the last playable starts.
  await click('Race');await click('Canyon Flight');
  await page.evaluate(()=>{window.failFirstDraw=true});
  await click('Start Grand Prix');await mode('hangar');
  assert.match(await text('#note'),/Unable to load/);
  assert.deepEqual(await shortcut(),lastRace);
  assert.deepEqual(await save(),lastFlight);
  assert.deepEqual(await ridgeSave(),wet);
  await backHome();
  assert.match(await text('#choices'),/Col du Vent.*Conditions.*Changing/);
  await page.reload();await mode('home');
  await key('Enter');await mode('venues');
  assert.equal(await text('#survey strong'),'Col du Vent');
  assert.match(await text('#survey header'),/Sun.*Rain.*Sun/);
  await key('Enter');
  assert.match(await text('#choices button.active'),/^Start race/);
  await key('Enter');await checkWeekend();
  console.log('A failed first draw preserves the changing nine-lap weekend across reload and repeat.');

  // Re-create a pre-4.11 save, including the original camera conflict.
  // Merely changing weather could have written Assisted in those versions.
  const roadSave=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('riviera-08')));
  const backup=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('riviera-before-4.11')));
  const legacy={config:{course:'dive',hasField:true,assist:true,approach:'manual',wet:false,solo:false,laps:1,view:0},
    records:{'0101':90.21,'1001':92.4}};
  const beforeMigration={...road,settings:{...road.settings,view:3}};
  const originals={'riviera-08':JSON.stringify(beforeMigration),'riviera-borealis-19':JSON.stringify(legacy)};
  const loadLegacy=async()=>{
    await page.evaluate(({originals,lastRace})=>{
      localStorage.clear();
      for(const [key,raw] of Object.entries(originals))localStorage.setItem(key,raw);
      localStorage.setItem('riviera-last-race',JSON.stringify(lastRace));
    },{originals,lastRace});
    await page.reload();await mode('home');
    await click('Race');await click('Borealis Sound');
  };
  const current=()=>text('#choices button.active');
  const shot=async name=>{
    if(process.env.GUIDANCE_SHOTS)await page.screenshot({path:process.env.GUIDANCE_SHOTS+'/'+name+'.jpg',quality:92});
  };
  await loadLegacy();
  await click('Start Grand Prix');await mode('guidance');
  await page.evaluate(()=>{window.failFirstDraw=true});
  await click('High chase');await mode('hangar');
  assert.match(await text('#note'),/Unable to load/);
  assert.deepEqual(await diveSave(),legacy);
  assert.deepEqual(await shortcut(),lastRace);
  assert.deepEqual(await backup(),originals);
  await loadLegacy();
  assert.match(await text('#note'),/Manual gears/);
  await key('Enter');await mode('guidance');
  assert.match(await current(),/^High chase.*Follow road/);
  assert.match(await text('#note'),/Road.*Direct · Manual/);
  await shot('choice');
  await key('Escape');await mode('venues');
  assert.match(await current(),/^Start Grand Prix/);
  await click('Race setup');await mode('guidance');
  await click('Back');await mode('venues');
  assert.match(await current(),/^Race setup/);
  assert.deepEqual(await diveSave(),legacy);
  assert.deepEqual(await roadSave(),beforeMigration);
  assert.deepEqual(await shortcut(),lastRace);
  assert.equal(await backup(),null);
  // An unrelated change must preserve both choices across a relaunch.
  await click('Conditions');
  const nowWet=await diveSave();
  assert.equal(nowWet.config.wet,true);
  assert.deepEqual(nowWet.records,legacy.records);
  assert.deepEqual(await backup(),originals);
  await page.reload();await mode('home');
  await click('Race');await click('Borealis Sound');await click('Start Grand Prix');await mode('guidance');
  assert.match(await text('#choices'),/High chase.*Follow road.*Cockpit.*Assisted/);
  await click('High chase');await mode('sky');
  const direct=await advance(4);
  assert.equal(direct.p.aided,false);
  assert.equal(direct.view,5);
  assert.equal(direct.p.manual,true);
  await key('Escape');await mode('skyPause');
  assert.match(await text('#extra'),/Direct · Manual/);
  assert.equal((await diveSave()).config.followRoad,true);
  assert.deepEqual((await diveSave()).records,legacy.records);
  await leaveFromPause(page,click,'Leave race');await mode('hangar');await followRoad();
  await backHome();
  const migrated=await roadSave();
  assert.deepEqual(migrated.records,beforeMigration.records);
  for(const [k,v] of Object.entries(beforeMigration.settings))assert.deepEqual(migrated.settings[k],v,k);
  assert.equal(migrated.settings.profileResolved,true);
  assert.deepEqual(await backup(),originals);
  // Changing the gearbox alone must have no effect. A live change to
  // braking and steering assist must update the shortcut and actual race.
  async function changeRoad(option){
    await click('Settings');await click('Driving aids');await click(option);
    await key('Escape');await key('Escape');await mode('home');
  }
  await changeRoad('Gearbox');await setupEvent('Borealis Sound');await followRoad();
  await backHome();
  await changeRoad('Braking');await click('Race');
  await key('Enter');
  assert.match(await text('#survey header'),/Grand Prix/);
  assert.match(await text('#note'),/Automatic gears.*Assisted/);
  await key('Enter');await mode('sky');
  assert.equal((await advance(4)).p.aided,true);
  await key('Escape');await mode('skyPause');
  assert.match(await text('#extra'),/GuidanceAssisted/);
  await leaveFromPause(page,click,'Leave race');await mode('hangar');
  await backHome();
  await changeRoad('Braking');await changeRoad('Gearbox');

  await loadLegacy();await click('Race setup');await mode('guidance');
  await key('ArrowDown');await shot('keep');
  assert.match(await text('#note'),/Borealis.*Assisted/);
  await key('Enter');await mode('hangar');
  assert.equal(await option('Camera'),'Cockpit');
  assert.equal(await option('Guidance'),'Assisted');
  await click('Start Grand Prix');await mode('sky');
  assert.equal((await advance(4)).p.aided,true);
  assert.equal((await diveSave()).config.followRoad,false);
  await page.reload();await mode('home');
  await click('Race');await key('Enter');await key('Enter');await mode('sky');
  const assisted=await advance(4);
  assert.equal(assisted.p.aided,true,'Keeping Assisted resolves the conflict across reloads');
  assert.equal(assisted.view,0);
  assert.equal(assisted.p.manual,true);
  assert.deepEqual(assisted.aids,[false,false,false]);
  assert.deepEqual((await diveSave()).records,legacy.records);
  assert.deepEqual(await backup(),originals);
  console.log('Legacy choices, cancellation, mixed saves and immediate road changes passed.');
  assert.deepEqual(errors,[]);
  // Keep road assistance enabled and fly on Direct. Read the route to
  // drive the ordinary pad. Never set a time, pose or history entry.
  await page.setViewportSize({width:800,height:450});
  for(const name of ['Canyon Flight','Frostfjord']){
    await page.evaluate(()=>{
      localStorage.clear();
      localStorage.setItem('riviera-08',JSON.stringify({settings:{
        profileResolved:true,assist:true,guidance:'direct',approach:'manual',manual:false,films:false,volume:0
      }}));
      localStorage.setItem('riviera-flight-11',JSON.stringify({sharedProfile:true,config:{cars:1,wet:false,laps:1}}));
    });
    await page.reload();await mode('home');await setupEvent(name);
    assert.equal(await option('Guidance'),'Direct');
    assert.equal(await option('Approach'),'Manual');
    await click('Start Grand Prix');await mode('sky');
    const launch=await pad([7],6);
    assert.ok(launch.aids[0]&&!launch.p.aided&&launch.count===1);
    await pad([],0);
    await key('Escape');await mode('skyPause');
    assert.match(await text('#extra'),/GuidanceDirect · Manual.*RecordAssisted · road aids/);
    await click('Resume');
    const outcome=await page.evaluate(()=>driveDirect());
    assert.equal(outcome.resets,0,name);
    assert.ok(outcome.air>0&&!outcome.guided&&outcome.finish>0,name);
    await mode('skyResults');
    const verify=async()=>{
      const panel=await text('#extra');
      assert.match(panel,/Record classAssisted · road aids/);
      assert.doesNotMatch(panel,/GuidanceAssisted/);
      const reason=page.locator('#extra .row').filter({hasText:'Record class'});
      assert.ok(await reason.evaluate(row=>{
        const a=row.children[0].getBoundingClientRect(),b=row.children[1].getBoundingClientRect();
        return a.left>=0&&a.right<=b.left&&b.right<=innerWidth&&b.bottom<=innerHeight;
      }));
    };
    await verify();
    await click('Watch replay');await mode('skyReplay');await advance(1);
    await key('Escape');await mode('skyResults');await verify();
    console.log(name,'Direct with road aids, pause, record class and replay',outcome);
  }
  assert.deepEqual(errors,[]);
  console.log('Frostfjord and Earthrise, transformation, docking, seeking and record isolation passed.');
  console.log('Canyon Flight UI, clock, replay, recovery, keyboard, gamepad, wheel, records, reboot and road return passed.');
}finally{await browser.close()}
