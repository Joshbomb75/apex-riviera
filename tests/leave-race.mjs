// Real pause handlers, polling, save slots and simulation. hudGame substitutes
// the 3D renderers and advances the game clock only when the test requests it.
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {hudGame} from './hud-browser.mjs';
import {createSeason,qualify} from '../src/championship.js';
import {schedule,startTour,tourKey} from '../src/tour/series.js';
import {qualifyingGrid} from '../src/weekend.js';

const html=await hudGame(`
window.pausedState=()=>{
  const s=flight.active?flight.race:session;
  const r=flight.active?s:s.race;
  return {
    time:r.time,countdown:s.countdown,lap:s.lap,grid:s.grid,
    cars:r.cars.map(c=>[c.s,c.x,c.speed,c.gear,c.gates]),
    music:soundtrack(),force:window.sent.length,last:window.sent.at(-1)
  };
};
`);
const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',args:['--no-sandbox']});
try{
  const page=await browser.newPage({offline:true,hasTouch:true,viewport:{width:800,height:540}});
  const touch=await page.context().newCDPSession(page);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  await page.route('http://localhost/leave',r=>r.fulfill({contentType:'text/html',body:html}));
  await page.addInitScript(()=>{
    window.sent=[];
    window.rivieraWheel={native:true,subscribe:f=>window.receive=f,enable(){},confirm:async()=>true,
      force:value=>window.sent.push(value)};
    window.input={};
    navigator.getGamepads=()=>{
      const {buttons=[],stick=0,connected=true}=window.input;
      return connected?[{id:'Pad',index:0,connected,mapping:'standard',axes:[stick,0,0,0],
        buttons:Array.from({length:16},(_,n)=>({pressed:buttons.includes(n),value:+buttons.includes(n)}))}]:[];
    };
  });
  await page.goto('http://localhost/leave');
  const ready=name=>page.waitForFunction(name=>window.currentMode?.()===name,name);
  const key=k=>page.keyboard.press(k);
  const back=()=>key('Escape');
  const state=()=>page.evaluate(()=>window.pausedState());
  const saved=(key='riviera-08')=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
  const click=name=>page.evaluate(name=>{
    const button=[...document.querySelectorAll('#choices button:enabled')].find(b=>b.textContent.startsWith(name));
    if(!button)throw Error('Missing '+name+' on '+window.currentMode());
    button.click();
  },name);
  const tick=(seconds=1/60,input={})=>page.evaluate(([seconds,input])=>{
    window.input=input;
    // Deliver a fresh bridge sample at each game poll, including on slow CI.
    while(seconds>1e-8){
      window.receive({name:'Rig',connected:true,axes:[.12,-1,1],buttons:[false,false],ffb:true});
      const dt=Math.min(seconds,1/16);
      window.advance(dt);
      seconds-=dt;
    }
  },[seconds,input]);
  const pad=(...buttons)=>tick(1/60,{buttons});
  async function check(mode,label){
    const result=await page.evaluate(()=>[window.currentMode(),document.querySelector('#choices button.active[tabindex="0"]:focus')?.textContent]);
    assert.equal(result[0],mode);
    if(label)assert.equal(result[1],label);
    assert.deepEqual(errors,[]);
  }
  async function load({settings={},...rest}={},tour){
    await page.evaluate(slots=>{
      localStorage.clear();
      for(const [key,data] of Object.entries(slots))localStorage.setItem(key,JSON.stringify(data));
    },{'riviera-08':{settings:{profileResolved:true,wet:false,volume:0,films:false,...settings},...rest},
      ...(tour?{[tourKey]:tour}:{})});
    await page.reload();await ready('home');await tick();
  }
  async function prompt(destination,subject='race'){
    await check('leaveRace','Stay');
    assert.deepEqual(await page.locator('#choices button').allTextContents(),['Stay','Leave for '+destination]);
    assert.equal(await page.textContent('#heading'),'Leave '+subject+'?');
    assert.match(await page.textContent('#subtitle'),/Paused.*Lap/);
    return page.textContent('#extra');
  }
  async function confirm(mode){
    await key('ArrowRight');await key('Enter');await ready(mode);
  }
  const wheelProfile={name:'Rig',version:1,axes:3,buttons:2,upshift:0,downshift:1,
    steer:{axis:0,center:0,left:-1,right:1},throttle:{axis:1,rest:1,full:-1},brake:{axis:2,rest:1,full:-1}};
  for(const [index,{type,name}] of schedule.entries()){
    const road=type==='road',pause=road?'pause':'skyPause',play=road?'drive':'sky';
    const dest=road?'Main menu':'Race setup',row=road?dest:'Leave race';
    const nintendo=index%2===1,a=nintendo?1:0,b=nintendo?0:1;
    await load({settings:{nintendo,wheelSource:'DirectInput',wheelProfile}});
    await click('Settings');await click('Steering wheel');await click('Force feedback');
    await click('Enable 2.5%');await ready('wheel');
    assert.equal(await page.textContent('#forceLevel'),'2.5%');
    await back();await back();
    await click('Race');await click(name);await click('Start Grand Prix');await ready(play);
    await tick(road?5:4);await tick();
    const moving=await state();
    assert.ok(moving.time>0&&moving.cars[0][2]>0,name);
    assert.ok(Math.abs(moving.last)>0,name+' wheel force '+moving.last);
    await back();await key('End');await check(pause,row);
    const frozen=await state();
    assert.equal(frozen.time,moving.time);
    assert.equal(frozen.last,null);
    assert.equal(frozen.music,'off');
    // A and a direction arriving together must not also choose Leave.
    await tick(1,{buttons:[a],stick:1});
    assert.match(await prompt(dest),/lose.*race.*keep/i);
    await key('ArrowRight');await tick(.8,{buttons:[a]});
    await check('leaveRace','Leave for '+dest);
    await pad(a,b);await tick(1,{buttons:[b],stick:1});
    await check(pause,row);
    await tick();
    assert.deepEqual(await state(),frozen);
    // Keyboard repeat while the pointer moves over Leave.
    await page.mouse.move(0,0);await page.keyboard.down('Enter');await prompt(dest);
    const confirmButton=page.locator('#choices button').last();
    await confirmButton.hover();await page.keyboard.down('Enter');await page.keyboard.up('Enter');
    await check('leaveRace','Leave for '+dest);
    await back();await check(pause,row);
    await key('Space');await prompt(dest);await click('Stay');await check(pause,row);
    await tick(1);
    assert.deepEqual(await state(),frozen);
    await back();await check(play);
    await tick();
    const resumed=await state();
    assert.equal(resumed.lap,frozen.lap);
    assert.ok(resumed.time>frozen.time&&resumed.time-frozen.time<.03);
    assert.ok(resumed.cars[0][0]>frozen.cars[0][0]);
    await back();await click(row);await prompt(dest);
    await pad(15);await tick();await check('leaveRace','Leave for '+dest);
    if(index===0){
      // A pad that reappears with A held must not synthesize a confirmation.
      await tick(.1,{connected:false});await tick(.6,{buttons:[a]});
      await check('leaveRace','Leave for '+dest);
      await tick();
    }
    await pad(a);await ready(road?'home':'hangar');
    console.log(name,nintendo?'Nintendo':'Xbox','hold, Stay, Back, wheel stop and resume');
  }

  // A previous grid must survive a qualifying retry as well as a race exit.
  const season=createSeason();
  qualify(season,54.68);
  season.practice=62.5;
  const time=54.8,grid=qualifyingGrid('azur',false,time).grid;
  const qualifications={'azur-dry':{grid,time}};
  assert.notDeepEqual(grid,season.qualifying.grid);
  const cup=[[2,4,3,1,5,0,6]];
  await load({season,qualifications,cup});
  for(const championship of [false,true]){
    if(championship){
      await click('Series');await click('Championship');await click('Race weekend');
    }else{
      await click('Race');await click('Port Azur');await click('Race setup');await click('Sessions');
    }
    const target=championship?'round':'weekend';
    for(const [label,subject] of [['Practice','practice'],['Qualifying','qualifying'],['Start race','race']]){
      await click(label);await ready('drive');await tick(.5);
      const live=await state();
      if(subject==='race')assert.deepEqual(live.grid,championship?season.qualifying.grid:grid);
      await back();
      for(const dest of ['Main menu',...(championship?['Championship']:[]),'Race weekend']){
        await click(dest);
        const message=await prompt(dest,subject);
        assert.match(message,/grid/);
        if(championship&&subject==='race')assert.match(message,/no points/);
        if(subject==='qualifying')assert.match(message,/won’t count/);
        await tick(.6);await back();await check('pause',dest);
        assert.deepEqual(await state(),live);
      }
      await key('Enter');await prompt('Race weekend',subject);
      await confirm(target);await check(target,label);
      assert.deepEqual((await saved()).season,season);
      assert.deepEqual((await saved()).qualifications,qualifications);
    }
    if(championship){
      await click('Start race');await ready('drive');await back();
      await click('Championship');await prompt('Championship');await confirm('championship');
      await page.reload();await ready('home');
      assert.deepEqual((await saved()).season,season);
      assert.deepEqual((await saved()).qualifications,qualifications);
    }else await click('Main menu');
  }
  await click('Series');await click('Riviera Cup');await click('Race Col du Vent');await ready('drive');await back();
  await click('Riviera Cup');assert.match(await prompt('Riviera Cup'),/no points.*earlier rounds/);
  await confirm('cup');assert.deepEqual((await saved()).cup,cup);
  await click('Main menu');await click('Race');await click('Port Azur');await click('Race setup');
  await click('Time trial');await ready('drive');await back();await click('Main menu');
  assert.match(await prompt('Main menu','time trial'),/current lap.*ghost/);
  await confirm('home');
  console.log('Weekend and Championship grids, practice, qualifying retry, Cup and Time trial');

  const tour=startTour();
  for(const {course,type} of schedule){
    if(course==='summit'||course==='dive'){
      await load({},tour);
      await click('Series');await click('World Tour');await click('Start round');
      await ready(type==='road'?'drive':'sky');await tick(5);await back();
      await click('World Tour');assert.match(await prompt('World Tour'),/no points.*earlier rounds/);
      await back();await check(type==='road'?'pause':'skyPause','World Tour');
      await key('Enter');await confirm('worldTour');
      assert.deepEqual(await saved(tourKey),tour);

      // Releasing a held touch can synthesize a mouse focus event before
      // click. Neither event may override a later choice made by keyboard.
      await click('Start round');await ready(type==='road'?'drive':'sky');
      await back();await click('World Tour');await prompt('World Tour');
      const {x,y,width,height}=await page.locator('#choices button').last().boundingBox();
      const point={x:x+width/2,y:y+height/2};
      await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]});
      await check('leaveRace','Leave for World Tour');
      await key('ArrowLeft');await check('leaveRace','Stay');
      await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      await check('leaveRace','Stay');
      await page.touchscreen.tap(point.x,point.y);
      await ready('worldTour');
      assert.deepEqual(await saved(tourKey),tour);
    }
    tour.results.push({course,assist:type==='road'?null:true,order:[0,1,2,3,4],times:[109,110,111,112,113]});
  }
  assert.deepEqual(errors,[]);
  console.log('Road and Dive Tour exits keep previous points and the next round');
}finally{await browser.close()}
