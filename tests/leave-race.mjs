// Real pause handlers, polling, save slots and simulation. hudGame substitutes
// the 3D renderers and advances the game clock only when the test requests it.
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {bindings as actions} from '../src/keyboard.js';
import {hudGame} from './hud-browser.mjs';
import {garageProbe,garageRecords} from './garage-records.mjs';
import {qualifyingProbe,qualifyingJourney} from './qualifying-journey.mjs';
import {createSeason,qualify} from '../src/championship.js';
import {schedule,startTour,tourKey} from '../src/tour/series.js';
import {qualifyingGrid} from '../src/weekend.js';

const html=await hudGame(qualifyingProbe+garageProbe+`
window.driveState=()=>({
  track:g.track.id,settings:{...settings},best,records,qualifications,season,history,last:recent.last,storage:{...localStorage}
});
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

  // Drive each standalone trial with the simulated wheel. Open each exit
  // through real controls. A second click at the opener must not discard.
  const destinations=['Garage','Choose circuit','Main menu'];
  for(const [index,{type,name,course}] of schedule.entries()){
    const road=type==='road',pause=road?'pause':'skyPause';
    await load({settings:{wheelSource:'DirectInput',wheelProfile}});
    await click('Settings');await click('Steering wheel');await click('Force feedback');
    await click('Enable 2.5%');await ready('wheel');await back();await back();
    await click('Race');await click(name);await click('Format');await click('Start Time trial');
    await ready(road?'drive':'sky');await tick(5);
    const moving=await state();
    assert.ok(moving.time>0&&moving.cars[0][2]>0&&Math.abs(moving.last)>0,name);
    await back();await check(pause,'Resume');
    const frozen=await state();
    assert.equal(frozen.last,null);assert.equal(frozen.music,'off');
    const rows=await page.locator('#choices button').allTextContents();
    assert.deepEqual(rows.slice(0,2),['Resume','Restart']);
    assert.deepEqual(rows.slice(-3),destinations);
    const store=()=>page.evaluate(()=>({...localStorage}));
    const prior=await store();
    assert.equal(JSON.parse(prior['riviera-last-race']).course,course);
    for(const [width,height] of [[320,568],[960,540]]){
      await page.setViewportSize({width,height});
      for(const dest of destinations){
        const button=page.locator('#choices button').filter({hasText:dest});
        const point=await button.evaluate(b=>{
          const r=b.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;
          if(r.left<0||r.top<0||r.right>innerWidth+1||r.bottom>innerHeight+1||!b.contains(document.elementFromPoint(x,y)))
            throw Error('Unreachable '+b.textContent+' on '+innerWidth);
          return [x,y];
        });
        await page.mouse.dblclick(...point);
        const warning=await prompt(dest,'time trial');
        if(road)assert.match(warning,/current lap.*Only previously saved times and ghosts are kept\./);
        const buttons=page.locator('#choices button');
        for(const b of [buttons.first(),buttons.last()]){
          assert.equal(await b.getAttribute('aria-describedby'),'heading subtitle extra');
          assert.ok(await b.evaluate(b=>{
            const r=b.getBoundingClientRect();
            return r.left>=0&&r.right<=innerWidth+1&&r.top>=0&&r.bottom<=innerHeight+1&&
              b.scrollWidth<=b.clientWidth+1&&b.scrollHeight<=b.clientHeight+1;
          }),name+' '+width+' '+dest);
        }
        await back();await check(pause,dest);
        await pad(0);await prompt(dest,'time trial');
        await key('ArrowRight');await tick(.5,{buttons:[0]});
        await check('leaveRace','Leave for '+dest);
        await tick();await key('ArrowLeft');await pad(0);await tick();
        await check(pause,dest);
        assert.deepEqual(await state(),frozen);
        assert.deepEqual(await store(),prior);
      }
    }
    await key('Enter');await prompt('Main menu','time trial');
    if(index%2)await page.locator('#choices button').last().tap();
    else await confirm('home');
    await ready('home');
    assert.equal(await page.locator('button.active:focus').getAttribute('tabindex'),'0');
    assert.ok((await page.textContent('button.active:focus')).startsWith('Race'));
    await tick(.2);
    assert.equal((await state()).last,null);
    assert.deepEqual(await store(),prior);
    await key('Enter');await ready('venues');
    assert.equal(await page.textContent('#survey strong'),name);
    assert.equal(await page.locator('.launch').isDisabled(),true);
    await key('Enter');
    assert.match(await page.textContent('.launch'),/^Start Time trial/);
    // Leave through the garage on the same course. Done returns to
    // the launch controls. The old session cannot resume from here.
    await click('Start Time trial');await ready(road?'drive':'sky');await tick(6);
    await back();await click('Garage');
    assert.match(await prompt('Garage','time trial'),/fresh attempt/i);
    const entered=await store();
    if(index%2)await confirm('car');
    else{
      await pad(15);await pad(0);await ready('car');
      // Hold confirm through the venue swap. Sample the release in the
      // new menu before using the pointer, just as in a live frame.
      await tick(.15,{buttons:[0]});await tick();
    }
    await check('car','ChassisAX-27');
    assert.equal((await state()).last,null);
    assert.deepEqual(await store(),entered);
    await key('ArrowDown');await key('ArrowDown');await check('car','Car setup');
    assert.match(await page.textContent('#note'),/springs and tyre pressure/);
    await key('Enter');await check('garage','Front wing5');
    await key('ArrowRight');await check('garage','Front wing6');
    await back();await ready('car');
    await click('Done');await check('venues','Garage');
    assert.equal(await page.textContent('#survey strong'),name);
    assert.match(await page.textContent('.launch'),/^Start Time trial/);
    assert.equal(await page.locator('.launch').isDisabled(),false);
    await click('Start Time trial');await ready(road?'drive':'sky');
    const restart=await state();
    assert.equal(restart.lap,1);
    assert.equal(restart.cars.length,1);
    assert.ok(restart.time<moving.time);
    assert.equal((await saved()).settings.frontWing,6);
    await tick(6);
    if(road){
      // The first 85 metres precede timing. Use the wheel's throttle
      // until we pass the beam, and check the actual session distance.
      for(let n=0;n<24&&(await state()).cars[0][0]<86;n++)await tick(.25);
      assert.ok((await state()).cars[0][0]>=86,name+' crossed the timing beam');
    }
    await key('r');await tick(.05);
    await back();
    assert.match(await page.textContent('#note'),road?/Finish this lap.*forward/:/Both flying laps can still count/);
    for(const [width,height] of [[320,568],[640,540],[960,540],[1280,720],[1920,1080]]){
      await page.setViewportSize({width,height});
      const clear=await page.evaluate(()=>{
        const note=document.getElementById('note'),footer=document.getElementById('footer').getBoundingClientRect();
        return note.scrollWidth<=note.clientWidth+1&&note.scrollHeight<=note.clientHeight+1&&
          note.getBoundingClientRect().bottom<=(footer.height?footer.top:innerHeight)+1;
      });
      assert.ok(clear,name+' recovery advice at '+width);
    }
    await page.setViewportSize({width:960,height:540});
    await click('Main menu');await confirm('home');
    console.log(name,'trial held, double click, Back, Stay, wheel stop, Home shortcut and garage return');
  }
  await page.setViewportSize({width:800,height:540});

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

  // Drive the tutorial through the real menu/input handlers. Its
  // partial lap must never become an Azur record or a new shortcut.
  const tutorialState=()=>page.evaluate(()=>window.driveState());
  const cue=()=>page.locator('#coach b').textContent();
  await load({settings:{venue:'summit',wet:true,assist:false,manual:true,hud:false,
    view:2,livery:1,frontWing:8,telemetry:true,films:true},season,cup,qualifications,
    records:{'azur-dry':61.5,'summit-wet':84.7}});
  const bindings=Object.fromEntries(actions.map(([,code])=>[code,code]));
  await page.evaluate(map=>{
    localStorage.setItem('riviera-keys-10',JSON.stringify(map));
    localStorage.setItem('riviera-last-race',JSON.stringify({course:'canyon',road:'summit',trial:true}));
  },{...bindings,KeyW:'KeyI',KeyA:'KeyJ',KeyD:'KeyL',ShiftLeft:'Digit9'});
  await page.reload();await ready('home');await tick();
  const before=await tutorialState();
  assert.equal(before.track,'summit');
  assert.equal(before.last.course,'canyon');
  // RT goes down between selecting the lesson and the next device poll.
  // A stale neutral sample from Home must not arm the rolling start.
  await page.evaluate(()=>{
    [...document.querySelectorAll('#choices button')].find(b=>b.textContent.startsWith('First drive')).click();
    if(window.currentMode()!=='loading')throw Error('expected venue change');
    window.input={buttons:[7]};
  });
  await ready('drive');
  await tick(.25,{buttons:[7]});
  assert.equal((await state()).time,0,'held through loading');
  assert.equal(await cue(),'Release RT');
  await page.keyboard.down('i');await pad(7);await pad();
  assert.equal((await state()).time,0);
  assert.equal(await cue(),'Release throttle');
  await page.keyboard.up('i');await pad();await key('h');
  await tick(5);
  assert.equal((await state()).time,0);
  assert.equal(await cue(),'Hold I to go');
  assert.equal(await page.locator('#position section').last().isVisible(),false);
  assert.equal(await page.locator('#clock div').last().isVisible(),false);
  await key('r');await tick();
  assert.equal((await state()).time,0);
  await key('c');await tick(1.5);
  assert.ok(await page.locator('#coach').isVisible(),'a frozen camera notice must not conceal the start control');
  assert.equal(await cue(),'Hold I to go');
  await page.keyboard.down('i');await tick(.4);await page.keyboard.up('i');
  assert.equal(await cue(),'Hold I');
  assert.ok((await state()).time>0);
  await key('c');await key('h');await key('t');await tick();
  await page.evaluate(()=>window.dispatchEvent(new Event('blur')));
  await check('pause','Resume');
  const frozen=await state();
  await tick(.5);
  assert.equal((await state()).time,frozen.time);
  await click('Driving tips');await click('Restart');await tick();
  assert.equal(await cue(),'Hold I to go');
  await page.keyboard.down('i');await tick(.3);await page.keyboard.up('i');
  assert.ok(await page.locator('#coach').isHidden());
  await back();await click('Main menu');await ready('home');await tick();
  assert.deepEqual(await tutorialState(),before);

  await click('First drive');await ready('drive');await tick();
  const live=await page.evaluate(()=>{
    // Press only bound keys, using the text the player can actually see.
    const cues=new Set(),held=new Set(),delayed=Array(18).fill('');
    function set(code,down){
      if(held.has(code)===down)return;
      if(down)held.add(code);else held.delete(code);
      window.dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',{code}));
    }
    set('KeyI',true);
    for(let i=0;i<1800&&window.currentMode()==='drive';i++){
      const prompt=document.getElementById('coach');
      const text=prompt.hidden?'':prompt.children[1].textContent;
      if(text)cues.add(text);
      const turn=!prompt.hidden&&prompt.children[0].textContent.startsWith('Steer now');
      delayed.push(turn?text:'');
      const steering=delayed.shift();
      set('KeyL',steering.endsWith('L'));
      set('KeyJ',steering.endsWith('J'));
      if(text==='Hold I + 9')set('Digit9',true);
      window.advance(1/60);
    }
    for(const code of held)set(code,false);
    return [window.currentMode(),[...cues],window.roadFrame.time];
  });
  assert.equal(live[0],'finish',JSON.stringify(live));
  for(const expected of ['Left · J','Right · L','Hold I + 9','Boost!'])assert.ok(live[1].includes(expected),JSON.stringify(live));
  await tick(.5);
  await check('finish','Choose circuit');
  assert.match(await page.textContent('#extra'),/Marchi/);
  assert.doesNotMatch(await page.textContent('#extra'),/Timing|On track/);
  assert.deepEqual((await tutorialState()).storage,before.storage);
  await click('Race again');await tick();
  assert.equal((await state()).time,0);
  await back();await click('Choose circuit');await ready('venues');
  assert.match(await page.textContent('#survey strong'),/Canyon/);
  assert.equal(await page.locator('.launch').isDisabled(),true);
  await back();await ready('home');await tick();
  assert.deepEqual(await tutorialState(),before);
  console.log('First drive',live[1].join(', '),live[2],'s, prior wet road, saved grid, PB and Canyon restored');

  // The existing trigger must be released before it can begin a new run.
  await load({settings:{venue:'azur',wet:true,chassis:2}});
  await pad(7);await click('First drive');await tick(.35,{buttons:[7]});
  assert.equal((await state()).time,0);
  assert.equal(await cue(),'Release RT');
  assert.equal((await tutorialState()).settings.chassis,2);
  await pad(7,3);await tick(2,{buttons:[7]});
  assert.ok(await page.locator('#coach').isVisible());
  assert.equal(await cue(),'Release RT');
  await pad();assert.equal(await cue(),'Hold RT to go');
  await pad(9);await pad(7);await pad(7,9);await pad(7);
  assert.equal((await state()).time,0,'a held trigger on resume is not a new start');
  assert.equal(await cue(),'Release RT');
  await pad();await pad(7);assert.ok((await state()).time>0);
  assert.equal(await cue(),'Hold RT');
  assert.match(await page.textContent('#coach small'),/Half stick/);
  const gauge=()=>page.evaluate(()=>{
    const span=document.querySelector('#coach span');
    if(span.hidden||span.parentElement.hidden)return null;
    const css=getComputedStyle(span);
    return [css.getPropertyValue('--aim'),css.getPropertyValue('--stick'),span.textContent];
  });
  assert.equal(await gauge(),null);
  for(let n=0;n<90&&await cue()==='Hold RT';n++)await tick(.05,{buttons:[7]});
  assert.equal(await cue(),'Ease right');
  await tick(1/30,{buttons:[7],stick:1});
  assert.deepEqual(await gauge(),['75%','100%','']);
  const half=(1+(await tutorialState()).settings.deadzone)/2;
  await tick(1/30,{buttons:[7],stick:half});
  assert.deepEqual(await gauge(),['75%','75%','']);
  await tick(1/30,{buttons:[7]});
  assert.deepEqual(await gauge(),['75%','50%','']);
  // A camera key should not steal the half-stick prompt, even though
  // this input is below the gamepad menu's directional threshold.
  await key('c');
  await tick(.05,{buttons:[7],stick:half});
  assert.equal(await gauge(),null,'camera notice has priority');
  await tick(.965,{buttons:[7],stick:half});
  assert.deepEqual(await gauge(),['75%','75%','']);
  await tick(.003,{buttons:[7],stick:-half});
  assert.deepEqual(await gauge(),['75%','25%','']);
  await tick(.003,{buttons:[7],stick:half});
  assert.deepEqual(await gauge(),['75%','75%','']);
  await tick(1/60,{buttons:[7],stick:1});
  await back();
  await click('Resume');
  assert.equal(await gauge(),null,'wait for fresh input on resume');
  await tick(.003,{buttons:[7]});
  assert.deepEqual(await gauge(),['75%','50%','']);
  // Start the missed-turn scenario from the original rolling grid.
  await back();await click('Restart');await ready('drive');await tick();
  await pad();await pad(7);
  // Miss the first turn by holding a full stick. Exercise real recovery
  // from rest, not a teleport in a renderer stub.
  for(let n=0;n<80&&!(await cue()).includes('Recover');n++)await tick(.25,{buttons:[7],stick:1});
  assert.equal(await cue(),'Recover · X');
  assert.match(await page.textContent('#coach small'),/Back on track.*\+5 s/);
  assert.equal(await gauge(),null);
  assert.ok(await page.locator('#coach').isVisible());
  async function checkFirstDrivePanels(...extra){
    const size=page.viewportSize();
    for(const [width,height] of [[320,568],[320,320],[400,400],[440,600],[441,600],[441,320],[568,320],[640,360],[688,420],[689,420]]){
      await page.setViewportSize({width,height});
      // Measure the drawn map. Its wrapper adds a soft shadow beyond
      // the canvas on all sides, which also expands scrollWidth.
      const boxes=await page.evaluate(selectors=>selectors.map(selector=>{
        const item=document.querySelector(selector);
        const {left,top,right,bottom}=item.getBoundingClientRect();
        return {selector,left,top,right,bottom,spill:item.scrollWidth-item.clientWidth};
      }),['#position','#coach','#clock','#systems','#hud #map',...extra]);
      for(const [i,a] of boxes.entries()){
        assert.ok(a.right>a.left&&a.left>=0&&a.right<=width&&a.top>=0&&a.bottom<=height&&a.spill<=1,width+' '+a.selector);
        for(const b of boxes.slice(0,i)){
          assert.ok(a.left>=b.right||b.left>=a.right||a.top>=b.bottom||b.top>=a.bottom,
            width+' '+a.selector+' overlaps '+b.selector);
        }
      }
    }
    await page.setViewportSize(size);
  }
  await checkFirstDrivePanels();
  await tick(1.5,{buttons:[6],stick:1});
  const stopped=await state();
  assert.ok(stopped.cars[0][2]<.25);
  await pad(2);await pad();
  assert.match(await page.textContent('#officials'),/Recovery.*5 s/);
  assert.ok(await page.locator('#coach').isVisible());
  assert.doesNotMatch(await page.textContent('#coach small'),/\+5 s/);
  assert.equal(await cue(),'Hold RT');
  await tick(.5,{buttons:[7]});
  assert.ok((await state()).cars[0][2]>1);
  await tick(.25,{connected:false});
  await check('pause','Resume');
  await click('Main menu');await ready('home');
  await click('Conditions');
  assert.equal((await saved()).settings.wet,false);
  assert.equal((await saved()).settings.view,0);
  await click('Race');await click('Port Azur');await click('Start Grand Prix');await ready('drive');
  await tick(5);
  assert.ok(await page.locator('#position section').last().isVisible());
  assert.ok(await page.locator('#clock div').last().isVisible());
  await check('drive');

  // A missed bend can leave the ruling, steering gauge and telemetry
  // visible together. Drive into the warning, then recover on the pad.
  await load({settings:{chassis:0}});
  await click('First drive');await ready('drive');await tick();
  await page.keyboard.down('w');
  await page.evaluate(()=>{
    for(let i=0;i<600&&document.getElementById('ruling').hidden;i++)window.advance(1/30);
  });
  await page.keyboard.up('w');
  assert.equal(await cue(),'Recover · R');
  assert.equal(await page.textContent('#decision'),'1/3');
  await key('t');await pad(7);
  assert.equal(await cue(),'Recover · X');
  await checkFirstDrivePanels('#ruling','#grip','#dash','#pedals');
  await pad(7,2);await pad(7);
  assert.match(await page.textContent('#officials'),/Recovery.*5 s/);
  assert.ok(await gauge());
  await checkFirstDrivePanels('#ruling','#grip','#dash','#pedals');

  await qualifyingJourney({page,load,ready,click,back,tick,key,saved,confirm});
  await garageRecords({page,load,ready,click,back,tick,saved,confirm,prompt});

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
