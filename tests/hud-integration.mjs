import {roadGrid} from './combined-play.mjs';
// Run from the repository root with CHROME pointing at a Chromium executable.
// Replace only the two renderers and RAF scheduling. The original menus,
// event, fixed-step physics, replay, controls and storage run in Chromium.
import {leaveFromPause} from './pause-exit.mjs';
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {hudGame} from './hud-browser.mjs';

const html=await hudGame(`
import {resetTyres} from './tyres.js';
import {trackLimits} from './stewards.js';
window.requested=()=>session.player.pitRequested;
window.lesson=()=>({
  id:session.track.id, stage:session.stage??'trial', wet:session.race.wet,
  compound:session.player.compound, racingLine:window.drawnLine,
  live:window.roadFrame===session.race, round:session.round
});
// Enter the final metres looking right. Releasing on the crossing
// frame is different from omitting the pad, since free look is damped.
window.finishLook=release=>{
  const pad={id:'Look test',index:0,mapping:'standard',connected:true,
    axes:[0,0,1,0],buttons:Array.from({length:17},()=>({pressed:false,value:0}))};
  navigator.getGamepads=()=>[pad];
  const s=session,p=s.player;
  s.countdown=0;s.signal='';s.race.time=171;s.start=116;
  if(!s.solo){s.lap=3;s.completedLaps=2;s.laps=[55,55]}
  Object.assign(p,{s:s.finish-5,x:0,speed:41,gear:4});
  resetTyres(p);
  window.advance(.05);
  const before=[mode,window.drawnLook,window.drawnLine];
  if(release)pad.axes[2]=0;
  window.advance(.1);
  return {solo:s.solo,stage:s.stage??null,before,after:[mode,window.drawnLook,window.drawnLine]};
};
// Put two cars at the flag. The next real physics step decides the
// offence, crossing times, penalty review, film, order and results.
window.atFlag=(priors,showFilm)=>{
  settings.films=showFilm;
  const s=session,[p,q]=s.race.cars;
  s.countdown=0;s.signal='';s.race.time=171;s.start=116;
  s.lap=3;s.completedLaps=2;s.laps=[55,55];
  function hold(x,n){p.x=x;for(let j=0;j<n;j++)trackLimits(s,step)}
  for(let i=0;i<priors;i++){hold(7.99,10);hold(0,31)}
  Object.assign(p,{s:s.finish-.1,speed:41,gear:4,yaw:0,heading:0});
  Object.assign(q,{s:s.finish-25,speed:41,x:0});
  hold(7.99,9);
  resetTyres(p);resetTyres(q);
  window.advance(.009);
};
window.beforeRecovery=()=>{
  const s=session,p=s.player;
  s.countdown=0;s.signal='';s.race.time=55;s.start=1;
  Object.assign(p,{s:s.track.length+85-.08,speed:45,gear:4,x:2});
  for(const c of s.race.cars)if(c!==p)c.s=p.s-110*c.id;
  resetTyres(p);
};
`);
const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',args:['--no-sandbox']});
try{
  const page=await browser.newPage({viewport:{width:1280,height:720}});
  const errors=[];
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
  page.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.error(m.text())}});
  await page.route('**/*',route=>route.fulfill({contentType:'text/html',body:html}));
  page.setDefaultTimeout(30000);
  await page.addInitScript(()=>{
    if(!localStorage.getItem('riviera-08'))localStorage.setItem('riviera-08',JSON.stringify({settings:{films:false,volume:0,radio:false,view:1}}));
  });
  await page.goto('http://localhost/packaged');
  const mode=name=>page.waitForFunction(n=>window.currentMode?.()===n,name);
  const advance=(t=0)=>page.evaluate(t=>window.advance(t),t);
  const click=prefix=>page.evaluate(prefix=>{
    const b=[...document.querySelectorAll('#choices button')].find(e=>e.textContent.startsWith(prefix));
    if(!b)throw Error('Missing '+prefix+' at '+document.querySelector('#panel').className);
    b.click();
  },prefix);
  const key=k=>page.keyboard.press(k);
  const text=s=>page.locator(s).textContent();
  const visible=s=>page.locator(s).isVisible();
  const layout=()=>page.evaluate(()=>[...document.querySelectorAll('.raceMap canvas')].filter(el=>el.getClientRects().length).map(el=>{
    const {x,y,width,height}=el.getBoundingClientRect();
    return {label:el.getAttribute('aria-label'),rect:[x,y,width,height].map(Math.round),host:el.parentNode.parentNode.id};
  }));
  const maps={};
  async function checkMap(course,host,replay=false){
    const current=await layout();
    assert.equal(current.length,1,JSON.stringify(current));
    const [{label,rect,host:h}]=current;
    assert.equal(label,course+' circuit map');
    assert.equal(h,host);
    if(replay)return;
    const width=page.viewportSize().width;
    if(maps[width])assert.deepEqual(rect,maps[width]);
    else maps[width]=rect;
  }
  const enter=async(road,name,host,solo=false)=>{
    await mode(road?'drive':'sky');
    await page.keyboard.down('w');
    await advance(8);await page.keyboard.up('w');
    await checkMap(name,host);
    if(road)assert.equal(await visible('#laps'),!solo);
    for(const toggle of [false,true]){
      await key('h');await advance(.125);
      if(toggle)await checkMap(name,host);
      else assert.deepEqual(await layout(),[]);
    }
    await key('Escape');await mode(road?'pause':'skyPause');
    assert.deepEqual(await layout(),[]);
    await click('Instant replay');await mode(road?'film':'skyReplay');await advance(.125);
    await checkMap(name,road?'film':host,true);
    await key('f');await advance(.125);
    assert.deepEqual(await layout(),[]);
    await key('Escape');await advance(.125);
    await checkMap(name,road?'film':host,true);
    await key('Escape');await mode(road?'pause':'skyPause');
    assert.deepEqual(await layout(),[]);
    if(road)await leaveFromPause(page,click,'Main menu');
    else{
      await leaveFromPause(page,click,'Leave race');await mode('hangar');
      await key('Escape');await mode('venues');
      await key('Escape');
      assert.ok((await text('#choices button.active')).startsWith(name));
      await key('Escape');
    }
    await mode('home');
    assert.deepEqual(await layout(),[]);
    assert.equal(await text('#panel.home #choices button:first-child i'),road?name:'Last race · '+name);
    console.log('Checked '+name+' '+(solo?'trial':'grid')+' at '+page.viewportSize().width);
  };
  const names=['Port Azur','Col du Vent','Sirocco Park','Canyon Flight','Frostfjord','Earthrise','Borealis Sound'];
  for(const [i,name] of names.entries()){
    await mode('home');
    await click('Race');await mode('venues');
    await click(name);
    assert.equal(await text('#survey strong'),name);
    const host=['hud','hud','hud','flightHUD','flightHUD','orbitHUD','diveHUD'][i];
    if(i<3){
      assert.match(await text('#choices button.active'),/^Start Grand Prix3 laps/);
      await click('Race setup');await click('Time trial');
      await enter(true,name,host,true);
      await page.reload();await mode('home');
      assert.equal(await text('#panel.home #choices button:first-child i'),name);
      await click('Race');await mode('venues');
      assert.ok((await text('#choices button.active')).startsWith(name));
      await key('Enter');
      assert.match(await text('#choices button.active'),/^Start Time trialUnlimited/);
    }
    await key('Enter');await enter(i<3,name,host,i<3);
    if(name==='Earthrise'){
      await page.reload();await mode('home');
      assert.equal(await text('#panel.home #choices button:first-child i'),'Last race · Earthrise');
      await click('Race');await mode('venues');
      assert.equal(await text('#survey strong'),'Earthrise');
      assert.match(await text('#choices button.route:nth-child(3)'),/^Sirocco ParkRoad$/);
      await click('Sirocco Park');
      assert.match(await text('#choices button.active'),/^Start Grand Prix3 laps/);
      await key('Escape');
      assert.match(await text('#choices button.active'),/^Sirocco Park/);
      await key('Escape');await mode('home');
      assert.equal(await text('#panel.home #choices button:first-child i'),'Last race · Earthrise');
    }
  }
  await click('Race');await click('Port Azur');await key('Enter');
  await enter(true,'Port Azur','hud',false);
  console.log('Live map positions',maps);

  // Follow two drivers through the actual menus, input router and physics.
  // Use the same save while changing tracks, including one full relaunch.
  for(const manual of [false,true]){
    await page.evaluate(manual=>{
      localStorage.clear();
      const tuning={chassis:2,frontWing:9,rearWing:8,springs:7,pressure:26,bias:66};
      const setup=manual?{...tuning,manual:true,view:3,assist:false,abs:false,tc:false}:{};
      localStorage.setItem('riviera-08',JSON.stringify({settings:{...setup,volume:0,films:false}}));
    },manual);
    await page.reload();await mode('home');
    for(const i of [1,6,3,5,0,2,4]){
      const name=names[i],road=i<3,live=road?'drive':'sky',paused=road?'pause':'skyPause';
      await click('Race');await click(name);
      assert.match(await text('#choices button.active'),/^Start Grand Prix/);
      if(!road){
        await click('Race setup');await mode('hangar');
        assert.match(await text('#extra'),manual?/GearboxManualGuidanceDirect · Manual/:/GearboxAutomaticGuidanceAssisted/);
        assert.match(await text('#choices'),manual?/CameraHigh chase/:/CameraCockpit/);
      }
      await click('Start Grand Prix');await mode(live);
      await page.keyboard.down('w');await advance(road?6.95:6);await page.keyboard.up('w');
      const inspect=()=>page.evaluate(()=>window.vehicle());
      const {speed,clock,position,gear,dragFactor,...car}=await inspect();
      assert.ok(position>0&&clock>2.9,name);
      // A wet grid can still be below the 31 m/s automatic shift point.
      assert.ok(speed>15&&gear>0,name+' speed '+speed);
      if(manual)assert.equal(gear,1,name);
      else if(speed>31.5)assert.ok(gear>1,name+' gear '+gear);
      if(!road){
        const kind=i===6?'dive':i===5?'orbit':'flight';
        assert.equal(await text('#'+kind+'Speed small'),(manual?'Manual':'Auto')+' · Gear');
        assert.equal(await text('#'+kind+'Speed .raceGear'),String(gear));
      }
      assert.ok(Math.abs(dragFactor-(manual?1.06*(1+.013*4+.027*3):1))<1e-6);
      assert.deepEqual(car,{manual,assist:!manual,tc:!manual,abs:!manual,
        pressure:manual?26:23,frontWing:manual?9:5,rearWing:manual?8:5,
        springs:manual?7:5,bias:manual?.66:.61,view:manual?(road?3:5):0,
        pilot:road?null:!manual},name);
      await key('Escape');await mode(paused);
      if(!road)assert.match(await text('#extra'),manual?/GearboxManualGuidanceDirect.*CameraHigh chase/:/GearboxAutomaticGuidanceAssisted.*CameraCockpit/);
      await click('Settings');await click('Driving aids');await click('Gearbox');
      await advance(2);await key('Escape');await key('Escape');await mode(paused);
      assert.equal((await inspect()).clock,clock);
      assert.equal((await inspect()).position,position);
      await click('Resume');await advance(.05);
      assert.equal((await inspect()).manual,!manual);
      await key('Escape');await click('Settings');await click('Driving aids');await click('Gearbox');
      await key('Escape');await key('Escape');await mode(paused);
      if(i===1&&manual){
        const replay=page.locator('#choices button').filter({hasText:/^Instant replay/});
        await replay.focus();await key('ArrowRight');assert.match(await replay.textContent(),/Chase/);
        await key('Enter');await mode('film');await advance(.125);
        await key('ArrowRight');await advance(.125);assert.equal(await text('#filmSub'),'Low chase');
        await key('ArrowLeft');await advance(.125);await key('Escape');await mode(paused);
        await click('Instant replay');await mode('film');assert.equal(await text('#filmSub'),'Low chase');
        await key('Escape');await mode(paused);
      }
      await click('Restart');await mode(live);await advance(.1);
      assert.equal((await inspect()).manual,manual,name+' restart');
      await key('Escape');await mode(paused);
      if(road)await leaveFromPause(page,click,'Main menu');
      else{
        await leaveFromPause(page,click,'Leave race');await mode('hangar');
        await key('Escape');await key('Escape');await key('Escape');
      }
      await mode('home');
      if(i===6){await page.reload();await mode('home')}
      const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('riviera-08')).settings);
      assert.equal(saved.view,manual?3:0);
      assert.equal(saved.replayChase,manual);
      assert.equal(saved.manual,manual);
      console.log('Verified',name,manual?'Manual':'Automatic','gear',gear,'paused settings, restart and saved view');
    }
  }
  // Upgrade an existing save, opt out of sprint stops, and relaunch.
  await page.setViewportSize({width:800,height:450});
  await page.evaluate(()=>{
    localStorage.clear();
    localStorage.setItem('riviera-08',JSON.stringify({settings:{wet:false,films:false,radio:true,volume:0}}));
  });
  const setup=async(trial=false)=>{
    await page.reload();await mode('home');
    await click('Race');await click('Port Azur');await roadGrid(page,click,trial);
  };
  await setup();
  assert.match(await text('#choices'),/Pit stopsOn/);
  await click('Pit stops');
  assert.match(await text('#note'),/mutes the engineer/);
  await setup();
  assert.match(await text('#choices'),/Pit stopsOff/);
  await click('Grand Prix');await mode('drive');await key('x');
  const sprint=await advance(6.1);
  assert.equal(sprint.settings.radio,true);
  assert.equal(await page.evaluate(()=>window.requested()),false);
  assert.equal(await visible('#radio'),false);
  await key('Escape');await mode('pause');
  assert.doesNotMatch(await text('#choices'),/Pit strategy/);
  await click('Restart');await mode('drive');
  await page.evaluate(()=>window.beforeRecovery());
  await key('r');await advance(.009);
  assert.match(await text('#toast'),/Lap 1.*Invalid/);
  assert.match(await text('#officials'),/Recovery .*5 s/);
  await key('Escape');await mode('pause');
  assert.doesNotMatch(await text('#extra'),/Track limits/);
  assert.match(await text('#extra'),/Recovery.*5 s/);
  for(const n of [0,1,2]){
    await setup();await click('Grand Prix');await mode('drive');
    await page.evaluate(n=>window.atFlag(n,n<2),n);
    const decision=['1/3','2/3 · next +3 s','+3 s applied'][n];
    if(n<2){
      await mode('film');
      assert.ok((await text('#filmSub')).includes(decision));
      await key('Enter');
    }
    await mode('finish');
    const summary=await text('#extra .decision');
    assert.ok(summary.includes('Track limits')&&summary.includes(decision));
    if(n===2)assert.match(summary,/Raw P1 2:51\.002 → Adjusted P2 2:54\.002/);
    else assert.doesNotMatch(summary,/Adjusted/);
  }
  console.log('Checked closed sprint, recovery and final rulings at the flag');

  // An older save starts with the line off. Exercise actual settings,
  // launch, tyre choice and the instruction passed to the road renderer.
  const priorProfile=await page.evaluate(()=>Object.entries(localStorage));
  const guide=async(id,stage,wet,racingLine,round=null)=>{
    await mode('drive');
    assert.deepEqual(await page.evaluate(()=>window.lesson()),{
      id,stage,wet,compound:wet?'Wet':'Medium',racingLine,live:true,round
    });
  };
  await setup();
  await click('Time trial');await guide('azur','trial',false,'Off');
  await key('Escape');await click('Settings');await click('Driving aids');
  assert.match(await text('#choices'),/Racing lineOff/);
  await click('Racing line');
  assert.equal(await text('#choices button.active'),'Racing lineCorners');
  assert.deepEqual(await page.locator('.lineLegend span').allTextContents(),['Brake','Coast','Accelerate']);
  await key('Escape');await key('Escape');await click('Resume');
  await advance(.01);await guide('azur','trial',false,'Corners');
  await advance(5);await key('Escape');await click('Settings');await click('Driving aids');
  await click('Racing line');await key('Escape');await key('Escape');await click('Restart');
  await guide('azur','trial',false,'Full lap');
  await advance(6);await key('Escape');await click('Instant replay');await mode('film');await advance(.05);
  assert.ok(!['Full lap','Corners'].includes(await page.evaluate(()=>window.drawnLine)));
  await key('Escape');await leaveFromPause(page,click,'Main menu');
  await page.reload();await mode('home');
  await click('Race');await click('Col du Vent');await click('Race setup');
  await click('Conditions');await click('Conditions');
  assert.match(await text('#choices'),/ConditionsNight rain/);
  await key('Escape');await click('Race setup');await click('Sessions');await mode('weekend');
  assert.match(await text('#choices'),/Race weatherNight rain/);
  await click('Practice');await guide('summit','practice',true,'Full lap');
  await key('Escape');await leaveFromPause(page,click,'Race weekend');
  await click('Qualifying');await advance(.01);await guide('summit','qualifying',true,'Off');
  await key('Escape');await leaveFromPause(page,click,'Main menu');
  await click('Series');await click('Championship');await click('Start season');await click('Race weekend');
  await click('Practice');await guide('azur','practice',false,'Full lap',0);
  await key('Escape');await leaveFromPause(page,click,'Race weekend');
  await click('Start race');await guide('azur','race',false,'Off',0);
  console.log('Checked racing line selection, solo grids, restart, replay, relaunch and championship');
  for(const qualifying of [false,true])for(const release of [false,true]){
    // Practice, qualifying and championship leave the standalone trial intact.
    await setup(!qualifying&&!release);
    if(qualifying)await click('Sessions');
    await click(qualifying?'Qualifying':'Grand Prix');await mode('drive');
    const {settings}=await advance(.01);
    assert.equal(settings.films,false);
    assert.equal(settings.racingLine,'Full lap');
    const frame=await page.evaluate(release=>window.finishLook(release),release);
    assert.deepEqual(frame,{
      solo:qualifying,stage:qualifying?'qualifying':null,
      before:['drive',1,'Off'],after:['finish',null,'Off']
    });
  }
  console.log('Checked held and released right stick at the flag in Grand Prix and qualifying');
  await page.evaluate(values=>{
    localStorage.clear();
    for(const [key,value] of values)localStorage.setItem(key,value);
  },priorProfile);

  // Gated run, real reverse controls and rejected local storage writes.
  await page.reload();await mode('home');await click('Race');await click('Canyon Flight');
  await click('Start Grand Prix');await mode('sky');
  await page.keyboard.down('s');await advance(5);await page.keyboard.up('s');await advance(.12);
  await page.keyboard.down('s');await advance(.6);await page.keyboard.up('s');
  assert.match(await text('#flightTime'),/Race time/);
  await key('Escape');await mode('skyPause');
  assert.match(await text('#extra'),/Record/);
  assert.doesNotMatch(await text('#extra'),/Ineligible/);
  await click('Resume');await mode('sky');
  await page.evaluate(()=>{Storage.prototype.setItem=()=>{throw new DOMException('Blocked','SecurityError')}});
  await page.keyboard.down('w');await advance(95);await page.keyboard.up('w');await mode('skyResults');
  assert.match(await text('#note'),/Storage unavailable.*This time is kept in memory/);
  console.log('Checked reverse status on the road, pause and gated finish with blocked storage');
  assert.deepEqual(errors,[]);
}finally{await browser.close()}
