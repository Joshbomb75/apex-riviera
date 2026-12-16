// Run from the repository root with CHROME pointing at a Chromium executable.
// Replace only the two renderers and RAF scheduling. The original menus,
// event, fixed-step physics, replay, controls and storage run in Chromium.
import assert from 'node:assert/strict';
import {readFileSync as file} from 'node:fs';
import {build} from 'esbuild';
import {chromium} from 'playwright-core';

const main=file('src/main.js','utf8').replaceAll('requestAnimationFrame(loop)','window.nextFrame=loop');
const clock=`
window.advance=(seconds=0)=>{
  do {
    const dt=Math.min(seconds,.125);
    window.nextFrame(last+1000*dt);
    seconds-=dt;
  } while(seconds>1e-8);
  return {mode,track:g?.track.id,records,settings,roadSpeed:session?.player.speed,...window.flightFrame};
};
window.currentMode=()=>mode;
window.vehicle=()=>{
  const road=mode==='drive'||mode==='pause';
  const r=road?session.race:window.gridRace;
  const d=(road?r:r.road).cars[0];
  const {speed,gear,manual,absEnabled:abs,tcEnabled:tc,pressure,frontWing,rearWing,springs,bias,stability:assist,dragFactor}=d;
  return {speed,gear,manual,abs,tc,assist,pressure,frontWing,rearWing,springs,bias,dragFactor,
    view:road?settings.view:window.flightFrame.view,clock:r.time,
    pilot:road?null:r.assist,position:d.s};
};
`;
const bundle=await build({
  stdin:{contents:main+clock,resolveDir:process.cwd()+'/src'},bundle:true,write:false,
  plugins:[{name:'headless-graphics',setup(builder){
    builder.onLoad({filter:/[\\/]src[\\/]graphics\.js$/},()=>({contents:`
      import {createTrack} from './track.js';
      export function createGraphics(canvas,settings){
        const track=createTrack(null,settings.venue);
        track.setLights=()=>{};
        return {renderer:{domElement:canvas},track,draw(){},updateSettings(){},dispose(){}};
      }`}));
    builder.onLoad({filter:/[\\/](flight|orbit|dive)[\\/]render\.js$/},()=>({contents:`
      export {createFlightGraphics as createOrbitGraphics,createFlightGraphics as createDiveGraphics};
      export function createFlightGraphics(canvas,settings){
        return {renderer:{getContext:()=>null,domElement:canvas},draw(dt,race,view){
          if(!race.replay)window.gridRace=race;
          window.flightFrame={p:{...race.player},count:race.cars.length,laps:race.totalLaps,
            view,wet:settings.wet,time:race.time,replay:!!race.replay};
        },dispose(){window.flightFrame=null}};
      }`}));
  }}]
});
const html=file('src/index.html','utf8').replace(/<meta http-equiv=.*?>/,'')
  .replace('<!--style-->',()=>file('dist/index.html','utf8').match(/<style>.*?<\/style>/s)[0])
  .replace('<!--bundle-->',()=>'<script>'+bundle.outputFiles[0].text+'</script>');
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
    if(road)await click('Main menu');
    else{
      await click('Leave race');await mode('hangar');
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
        assert.equal(await text('#'+kind+'Speed small'),(manual?'Manual':'Auto')+' · Gear '+gear);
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
      if(road)await click('Main menu');
      else{
        await click('Leave race');await mode('hangar');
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
  assert.deepEqual(errors,[]);
}finally{await browser.close()}
