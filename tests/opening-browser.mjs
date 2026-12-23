// Real menus, input, clock, shared film dispatch, timing, HUD and audio.
// HUD fixture replaces only 3D. Inspect the actual renders separately.
import {roadGrid} from './combined-play.mjs';
import {leaveFromPause} from './pause-exit.mjs';
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {hudGame} from './hud-browser.mjs';
import {introLength} from '../src/film.js';
import {qualifyingGrid} from '../src/weekend.js';
import {schedule,startTour,tourKey} from '../src/tour/series.js';
import {bindings} from '../src/keyboard.js';
import {drivingView} from '../src/flight/camera.js';

const html=await hudGame(`
// Record hidden draws on the chosen road scene. A stale menu or a
// temporary camera choice must never replace the player's grid view.
let drawn;
window.covered=[];
Object.defineProperty(window,'drawnView',{get:()=>drawn,set(view){
  drawn=view;
  if(window.calls&&['film','drive','sky'].includes(mode))window.calls.push([mode,view]);
  if(!el('loading').hidden&&session&&window.roadFrame===session.race)
    window.covered.push([g.track.id,view,settings.view,session.race.time,window.drawnMenu]);
}});
window.launch=()=>[recent.last,session.track.id,session.stage,session.totalLaps];
window.bankLap=()=>{
  // Drive the normal clock and save paths with the existing benchmark inputs.
  const bot=new Benchmark(),tick=session.tick;
  session.tick=function(input,audio){tick.call(this,{...bot.control(this),setup:settings},audio)};
  for(let i=0;i<900&&!session.completedLaps;i++)window.advance(.125);
  session.tick=tick;
  return session.lapValid;
};
window.readGrid=()=>{
  const r=flight.active?window.gridRace:session?.race;
  const {throttle,brake,shift:gearChange,wheel:usingWheel}=controls();
  return {
    mode,active:flight.active,kind:mode==='film'?film.kind:null,
    progress:mode==='film'?film.time:null,scene:soundtrack(),lights:el('signals').hidden?'':el('count').textContent,
    controls:{throttle,brake,wheel:usingWheel,shift:gearChange},rear:lookingBack(),title:el('filmTitle').textContent,sub:el('filmSub').textContent,
    plates:document.querySelectorAll('#gridFade').length,caption:el('film').hidden?null:+el('film').style.opacity,
    ids:r?.cars.map(c=>c.id),grid:r?.cars.map(c=>[c.s,c.x]),speed:r?.cars[0].speed,gear:r?.cars[0].gear,
    drawn:window.drawnView,seconds:r?.time,countdown:flight.active?r?.countdown:session?.countdown,view:settings.view,
  };
};
window.simulate=(frames,hz,watch=false)=>{
  const states=[];
  for(let i=0;i<frames;i++){
    window.advance(1/hz);
    if(watch)states.push(window.readGrid());
  }
  return watch?states:window.readGrid();
};
`);
const names=['Port Azur','Col du Vent','Sirocco Park','Canyon Flight','Frostfjord','Earthrise','Borealis Sound'];
const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',args:['--no-sandbox']});
try{
  const page=await browser.newPage({offline:true,viewport:{width:800,height:450}});
  const errors=[];
  page.on('pageerror',e=>{console.error(e);errors.push(e.message)});
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  await page.route('http://localhost/opening',r=>r.fulfill({contentType:'text/html',body:html}));
  await page.addInitScript(()=>{
    if(!localStorage.getItem('riviera-08')){
      const settings={wet:false,manual:true,volume:0,hud:false,profileResolved:true,assist:false};
      localStorage.setItem('riviera-08',JSON.stringify({settings}));
    }
    window.padButtons=[];
    window.wheelButtons=[];
    const pad=(buttons,mapping,id,size)=>({id,mapping,connected:true,axes:mapping?[0,0,0,0]:[0,1,1],
      buttons:Array.from({length:size},(_,i)=>({pressed:buttons.includes(i),value:Number(buttons.includes(i))}))});
    navigator.getGamepads=()=>[pad(window.padButtons,'standard','Pad',16),pad(window.wheelButtons,'','Rig',2)];
  });
  await page.goto('http://localhost/opening');
  const mode=name=>page.waitForFunction(n=>window.currentMode?.()===n,name);
  const press=k=>page.keyboard.press(k);
  const back=()=>press('Escape');
  const click=prefix=>page.evaluate(prefix=>{
    const item=[...document.querySelectorAll('#choices button')].find(b=>!b.disabled&&b.textContent.startsWith(prefix));
    if(!item)throw Error('Unavailable '+prefix+' on '+window.currentMode());
    item.click();
  },prefix);
  const read=()=>page.evaluate(()=>window.readGrid());
  const tick=(frames=1,hz=60,watch=false)=>page.evaluate(args=>window.simulate(...args),[frames,hz,watch]);
  const pad=(...buttons)=>page.evaluate(b=>window.padButtons=b,buttons);
  const paddle=(...buttons)=>page.evaluate(b=>window.wheelButtons=b,buttons);
  const pauseLabel=async expected=>assert.ok(
    (await page.textContent('#subtitle')).replace(/\s+/g,' ').startsWith(expected+' / '),expected);
  async function home(road,label){
    await back();
    if(label)await pauseLabel(label);
    if(road)await leaveFromPause(page,click,'Main menu');
    else{
      await leaveFromPause(page,click,'Leave race');await mode('hangar');
      await back();await back();await back();
    }
    await mode('home');
    assert.deepEqual(errors,[]);
  }
  async function setup(name){
    await mode('home');await click('Race');await click(name);
  }
  function frozen(state,road,label){
    assert.equal(state.kind,'intro',label);
    assert.equal(state.scene,'intro');
    assert.equal(state.lights,'');
    assert.equal(state.seconds,0);
    assert.equal(state.countdown,road?3.95:3);
  }
  function playable(state,road){
    assert.equal(state.mode,road?'drive':'sky');
    assert.equal(state.scene,'off');
    assert.equal(state.drawn,road?state.view:drivingView(state.view));
    assert.equal(state.lights,road?'SET':'3');
    assert.equal(state.seconds,0);
    assert.equal(state.countdown,road?3.95:3);
    assert.equal(state.caption,null);
    assert.equal(state.plates,0);
    assert.equal(state.controls.shift,0);
    assert.equal(state.rear,false);
  }
  for(const [index,name] of names.entries()){
    const road=index<3,live=road?'drive':'sky',pause=road?'pause':'skyPause';
    for(const hz of [30,60]){
      await setup(name);
      const conditions=label=>page.locator('#choices button').filter({hasText:/^Conditions/}).filter({hasText:label}).count();
      if(index!==5){
        await click('Race setup');
        if(await conditions(/Night rain|Aurora/))await click('Conditions');
        await back();
        // Setup returns focus to its button. Move back to Start.
        await press('ArrowLeft');
      }
      // Inspect each draw, including the outgoing cut and seated grid.
      await page.evaluate(()=>{window.calls=[]});
      // The press that starts a race cannot also skip its film.
      await page.keyboard.down('Enter');
      await mode('film');
      const initial=await read();
      frozen(initial,road,name);
      assert.match(initial.sub,/^Grand Prix\s+\//);
      assert.equal(initial.title,name);
      assert.equal(initial.drawn,-1);
      assert.equal(initial.ids.length,road?7:5);
      await page.keyboard.down('w');
      const states=await tick(introLength*hz,hz,true);
      const last=states.pop();
      for(const state of states){
        frozen(state,road,name);
        assert.deepEqual(state.grid,initial.grid);
      }
      assert.ok(states.some(s=>s.plates===1));
      assert.equal(states.at(-1).drawn,last.drawn);
      let opacity=1;
      for(const s of states){
        assert.ok(s.caption<=opacity,'the title must not return over the driving view');
        opacity=s.caption;
      }
      assert.equal(states.at(-1).plates,0);
      assert.equal(states.at(-1).caption,0);
      playable(last,road);
      const calls=await page.evaluate(()=>window.calls);
      assert.deepEqual(calls[0],['film',-1]);
      const seated=calls.findIndex(([,view])=>view!==-1);
      assert.ok(seated>0&&seated<calls.length-1);
      for(const [i,call] of calls.entries())
        assert.deepEqual(call,[i===calls.length-1?live:'film',i<seated?-1:last.drawn],name);
      assert.deepEqual(last.grid,initial.grid);
      assert.equal(last.controls.throttle,1);
      const go=await tick((road?5:4)*hz,hz);
      assert.ok(go.speed>0,name);
      assert.equal(go.gear,1);
      await page.keyboard.up('Enter');await page.keyboard.up('w');
      await back();await mode(pause);await click('Restart');await mode(live);
      playable(await read(),road);
      await home(road);

      await setup(name);
      if(index!==5){
        await click('Race setup');await click('Conditions');
        if(road)await click('Conditions');
      }
      await click(road?'Grand Prix':'Start Grand Prix');await mode('film');
      const next=await read();
      frozen(next,road,name);
      assert.match(next.sub,index===5?/Orbital station/:index===6?/Aurora/:/Night rain/);
      await page.keyboard.down('ArrowUp');
      await page.keyboard.down('Space');
      playable(await read(),road);
      const held=await tick((road?5:4)*hz,hz);
      assert.equal(held.rear,false);
      assert.ok(held.speed>0);
      await page.keyboard.up('Space');await page.keyboard.up('ArrowUp');
      await page.keyboard.down('Space');
      assert.equal((await tick()).rear,true);
      await page.keyboard.up('Space');
      await home(road);
      console.log(name,hz,'Hz, fresh film, held throttle, restart, immediate skip and fresh rear view');
    }
  }
  // A held A cannot skip the sequence it just started or shift after green.
  for(const index of [0,4,5,6]){
    const road=index===0,name=names[index];
    await setup(name);
    await pad(0);await tick();await mode('film');
    frozen(await tick(8),road,name);
    await pad();await tick();
    await pad(0,7);playable(await tick(),road);
    const launched=await tick(5*60);
    assert.ok(launched.speed>0);assert.equal(launched.gear,1);
    await pad();await tick();
    await home(road);
    await setup(name);await click('Start Grand Prix');await mode('film');
    const fade=await tick(Math.round(30*(introLength-.4)),30);
    assert.equal(fade.plates,1);
    await page.keyboard.down('w');
    await page.evaluate(()=>window.dispatchEvent(new Event('blur')));
    const paused=await tick(30);
    assert.equal(paused.plates,0);
    assert.equal(paused.seconds,0);
    assert.equal(paused.mode,road?'pause':'skyPause');
    assert.equal(paused.controls.throttle,0);
    assert.equal(paused.lights,'');
    await page.keyboard.up('w');
    await click('Settings');await click('Controls');await mode('help');
    assert.match(await page.locator('#extra').textContent(),/Skip introEnter \/ Space.*A \/ X/);
    await back();await back();
    await click('Resume');
    playable(await read(),road);
    await home(road);
  }
  await page.evaluate(()=>{
    const data=JSON.parse(localStorage.getItem('riviera-08'));
    Object.assign(data.settings,{wheelSource:'Gamepad API',wheelProfile:{version:1,name:'Rig',axes:3,buttons:2,upshift:0,downshift:1,
      steer:{axis:0,center:0,left:-1,right:1},throttle:{axis:1,rest:1,full:-1},brake:{axis:2,rest:1,full:-1}}});
    localStorage.setItem('riviera-08',JSON.stringify(data));
  });
  await page.reload();await mode('home');
  for(const index of [1,3]){
    const road=index===1;
    await setup(names[index]);await click('Start Grand Prix');await mode('film');
    await tick();await paddle(0);
    if(road)await pad(0); // Simultaneous inputs must consume both edges.
    const skipped=await tick();
    assert.equal(skipped.controls.wheel,true);
    playable(skipped,road);
    const held=await tick(5*60);
    assert.equal(held.gear,1);assert.equal(held.controls.shift,0);
    await pad();await paddle();await tick();await home(road);
  }
  async function seed(settings={},qualifications={},slots={}){
    await page.evaluate(data=>{
      localStorage.clear();
      for(const [k,v] of Object.entries(data))localStorage.setItem(k,JSON.stringify(v));
    },{'riviera-08':{settings:{profileResolved:true,wet:false,manual:true,volume:0,...settings},qualifications},...slots});
    await page.reload();await mode('home');
  }
  // Load each round with valid preceding results. Neither the film nor
  // pausing and leaving the grid may post any points.
  const tour=startTour();
  for(const {course,name,type} of schedule){
    const road=type==='road';
    const view=tour.results.length%4;
    await seed({view},{},{[tourKey]:tour});
    await click('Series');await click('World Tour');await click('Start round');await mode('film');
    const start=await read();
    frozen(start,road,name);assert.equal(start.title,name);
    assert.match(start.sub,/^World Tour\s+\//);assert.equal(start.ids.length,5);
    const late=await tick(108,30);
    assert.equal(late.plates,1);
    assert.equal(late.drawn,road?view:drivingView(view));
    await press('Enter');
    playable(await read(),road);
    await back();await pauseLabel('World Tour');await leaveFromPause(page,click,'World Tour');await mode('worldTour');
    const persisted=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)).results,tourKey);
    assert.deepEqual(persisted,tour.results);
    tour.results.push({course,assist:road?null:true,order:[0,1,2,3,4],times:[109,110,111,112,113]});
  }
  console.log('All seven World Tour rounds, late skip during dissolve, exit with previous results intact');
  await seed();
  await click('Series');await click('Riviera Cup');await click('Race Port Azur');await mode('film');
  frozen(await read(),true,'Riviera Cup');
  assert.match((await read()).sub,/^Riviera Cup\s+\//);
  await press('Enter');playable(await read(),true);await home(true,'Riviera Cup');
  await click('Series');await click('Championship');await click('Start season');
  await click('Race weekend');await click('Start race');await mode('film');
  frozen(await read(),true,'Championship');
  assert.match((await read()).sub,/^Championship\s+\//);
  await press('Enter');playable(await read(),true);await home(true,'Round 1 / Championship');

  const time=54.68, {grid}=qualifyingGrid('azur',false,time);
  assert.equal(grid.indexOf(0),1);
  await seed({},{'azur-dry':{grid,time}});
  await setup(names[0]);await click('Race setup');await click('Time trial');await mode('drive');
  assert.equal((await read()).ids.length,1);
  await home(true);
  await page.evaluate(observeStarts);
  await setup(names[0]);await roadGrid(page,click,true);await click('Sessions');
  for(const stage of ['Practice','Qualifying']){
    await click(stage);await mode('drive');
    const state=await read();
    assert.equal(state.ids.length,1);
    if(stage==='Qualifying')assert.equal(state.countdown,0);
    await back();await leaveFromPause(page,click,'Race weekend');
    assert.deepEqual(await page.evaluate(()=>writes),[]);
  }
  await click('Start race');await mode('film');
  assert.match((await read()).sub,/^Race weekend\s+\//);
  assert.deepEqual((await read()).grid[0],[40,-2.5]);
  const front=await tick(240);
  playable(front,true);assert.deepEqual(front.grid[0],[40,-2.5]);
  assert.deepEqual(await page.evaluate(()=>writes),[JSON.stringify({course:'azur',trial:false,weekend:true,played:true,road:'azur'})]);
  await home(true,'Race weekend');

  // Physical Space is a menu and film button, independent of the driving
  // action assigned to it. An intentional remapped accelerator may carry.
  const map=Object.fromEntries(bindings.map(([,action])=>[action,action]));
  Object.assign(map,{KeyW:'KeyB',KeyS:'Space',Space:'KeyS'});
  await seed({},{},{'riviera-keys-10':map});
  for(const i of [0,4]){
    const road=i===0;
    await setup(names[i]);await press('Space');await mode('film');
    const fade=await tick(107,30);
    assert.equal(fade.plates,1);
    await page.setViewportSize({width:1120,height:480});
    assert.equal(await page.locator('#gridFade').evaluate(node=>getComputedStyle(node).objectFit),'cover');
    await page.keyboard.down('b');await page.keyboard.down('Space');
    const live=await read();
    playable(live,road);assert.equal(live.controls.brake,0);assert.equal(live.controls.throttle,1);
    await page.keyboard.up('b');await page.keyboard.up('Space');
    await page.keyboard.down('Space');assert.equal((await read()).controls.brake,1);
    await page.keyboard.up('Space');await home(road);
    await page.setViewportSize({width:800,height:450});
  }
  for(const i of [0,3,5,6]){
    await seed({films:false});
    await setup(names[i]);await press('Enter');await mode(i===0?'drive':'sky');
    playable(await read(),i===0);
  }
  // A saved chase camera must still warm the cockpit before the cover
  // opens. Loading another venue recreates the renderer and its programs.
  await seed({films:false,view:3});
  const boot=[['azur',0,3,0,false],['azur',3,3,0,true]];
  assert.deepEqual(await page.evaluate(()=>window.covered),boot);
  await setup(names[1]);await press('Enter');await mode('drive');
  assert.deepEqual(await page.evaluate(()=>window.covered),[
    ...boot,['summit',0,3,0,false],['summit',3,3,0,false]
  ]);
  const chase=await read();
  playable(chase,true);
  assert.equal(chase.view,3);
  // An overloaded device can reach the 125 ms frame clamp. Keep the
  // final view and leave the entire grid clock for the driver there too.
  for(const i of [2,5]){
    await seed({view:3});await setup(names[i]);await press('Enter');await mode('film');
    const slow=await tick(32,8,true);
    const live=slow.pop();
    playable(live,i===2);
    assert.equal(slow.at(-1).caption,0);
    assert.equal(slow.at(-1).plates,0);
    assert.equal(slow.at(-1).drawn,live.drawn);
  }
  await seed();await setup(names[0]);await press('Enter');await mode('film');
  assert.equal((await tick(108,30)).plates,1);
  await page.evaluate(()=>document.getElementById('world').dispatchEvent(new Event('webglcontextlost',{cancelable:true})));
  assert.equal(await page.locator('#recovery').isVisible(),true);
  assert.equal((await read()).plates,0);
  console.log('Cup, championship, flying start, trial, practice, P2 weekend, controls, remaps, resize, films off and graphics loss');
  assert.deepEqual(errors,[]);
  await checkShortcut(browser);
}finally{await browser.close()}

// Use a separate page so expected renderer faults cannot mask other errors.
function observeStarts(){
  window.writes=[];
  const set=Storage.prototype.setItem;
  Storage.prototype.setItem=function(k,v){
    if(k==='riviera-last-race')writes.push(v);
    return set.call(this,k,v);
  };
}
async function checkShortcut(browser){
  const page=await browser.newPage({offline:true}),faults=[];
  page.on('pageerror',e=>faults.push(e.message));
  page.on('console',m=>{if(m.type()==='error')faults.push(m.text().split('\n')[0])});
  await page.route('http://localhost/start',r=>r.fulfill({contentType:'text/html',body:html}));
  await page.addInitScript(observeStarts);
  const click=s=>page.evaluate(s=>{
    const b=[...document.querySelectorAll('#choices button:enabled:not([hidden])')].find(b=>b.textContent.startsWith(s));
    if(!b)throw Error('Missing '+s);
    b.click();
  },s);
  const mode=m=>page.waitForFunction(m=>window.currentMode?.()===m,m);
  const leave=async()=>{
    await page.keyboard.press('Escape');await leaveFromPause(page,click,'Main menu');await mode('home');
  };
  const select=async name=>{await click('Race');await click(name)};
  const saved=()=>page.evaluate(()=>({
    shortcut:localStorage.getItem('riviera-last-race'),writes:[...writes],
    records:JSON.parse(localStorage.getItem('riviera-08')).records,
    ghosts:Object.entries(localStorage).filter(([k])=>k.startsWith('riviera-trial-14-'))
  }));
  await page.goto('http://localhost/start');await mode('home');
  await select('Port Azur');await click('Race setup');await click('Conditions');await click('Time trial');await mode('drive');
  assert.deepEqual(await page.evaluate(()=>bankLap()),[true]);
  await leave();
  const reference=await saved();
  assert.equal(reference.ghosts.length,1);
  assert.ok(reference.records['azur-dry']>0);
  assert.deepEqual(reference.writes,[reference.shortcut]);

  await select('Col du Vent');await click('Race setup');await click('Sessions');await mode('weekend');
  await click('Race distance');await click('Start race');await mode('film');
  await page.keyboard.press('Enter');await mode('drive');
  const weekend=await page.evaluate(()=>launch());
  assert.deepEqual(weekend,[{course:'summit',trial:false,weekend:true,played:true},'summit','race',9]);
  await leave();
  const good=await saved();
  assert.deepEqual(good.writes,[reference.shortcut,good.shortcut]);
  assert.deepEqual(good.ghosts,reference.ghosts);assert.deepEqual(good.records,reference.records);

  for(const [course,button] of [['Port Azur','Grand Prix'],['Col du Vent','Time trial']]){
    await select(course);
    if(course==='Col du Vent')await click('Format'); // weekend → Grand Prix
    await click('Race setup');
    await page.evaluate(()=>{
      Object.defineProperty(window,'drawnLine',{set(){
        if(['film','drive'].includes(currentMode()))throw Error('Rejected first draw');
      }});
    });
    await click(button);
    const asyncLoad=course==='Port Azur';
    if(asyncLoad)await page.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('Unable'));
    assert.deepEqual(faults.splice(0),[asyncLoad?'Error: Rejected first draw':'Rejected first draw']);
    assert.deepEqual((await page.evaluate(()=>launch()))[0],weekend[0]);
    assert.deepEqual(await saved(),good);
    await page.reload();await mode('home');
    assert.equal(await page.textContent('#choices button:first-child i'),'Col du Vent');
    assert.deepEqual(await saved(),{...good,writes:[]});
    await click('Race');await page.keyboard.press('Enter');
    assert.match(await page.textContent('#choices button.active'),/^Start race/);
    await page.keyboard.press('Enter');await mode('film');await page.keyboard.press('Enter');await mode('drive');
    assert.deepEqual(await page.evaluate(()=>launch()),weekend);
    await leave();
    good.writes=[good.shortcut];
    assert.deepEqual(await saved(),good);
  }
  await select('Port Azur');await click('Race setup');await click('Time trial');await mode('drive');
  assert.deepEqual(await saved(),{...reference,writes:[good.shortcut,reference.shortcut]});
  assert.deepEqual(faults,[]);
  console.log('Failed GP and trial kept nine-lap shortcut, real best and ghost across reload and retry');
  await page.close();
}
