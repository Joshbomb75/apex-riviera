// Trace the selector → grid handoff without WebGL. Keep the real menus,
// saved preferences, circuit switch, race constructors and weather system.
import assert from 'node:assert/strict';
import {readFileSync as read} from 'node:fs';
import {build} from 'esbuild';
import {chromium} from 'playwright-core';

const bundle=await build({entryPoints:['src/main.js'],bundle:true,write:false,
  plugins:[{name:'grid-probes',setup(builder){
    builder.onLoad({filter:/[\\/]src[\\/]graphics\.js$/},()=>({contents:`
      import {createTrack} from './track.js';
      export function createGraphics(canvas,settings){
        const track=createTrack(null,settings.venue);
        track.setLights=()=>{};
        const grid={course:track.id};
        function changeCar(){grid.chassis=settings.chassis;grid.livery=settings.livery}
        function updateSettings(){grid.wet=settings.wet;grid.golden=settings.golden}
        changeCar();
        updateSettings();
        const preview={
          select(course,lighting){
            window.preview={course,lighting,chassis:settings.chassis,livery:settings.livery};
          },
          warm(){},
          draw(){return window.preview.course+'-'+window.preview.lighting},
          clear(){window.preview=null}
        };
        return {renderer:{domElement:canvas},track,preview,changeCar,updateSettings,dispose(){},
          draw(dt,t,race){window.firstFrame(grid,race)}};
      }`}));
    builder.onLoad({filter:/[\\/](flight|orbit|dive)[\\/]render\.js$/},()=>({contents:`
      export {createFlightGraphics as createOrbitGraphics,createFlightGraphics as createDiveGraphics};
      export function createFlightGraphics(canvas,settings){
        return {renderer:{domElement:canvas},draw(dt,race){window.firstFrame(settings,race)},dispose(){}};
      }`}));
  }}]});
const css=['style','flight/event','raceMenu'].map(path=>read('src/'+path+'.css','utf8')).join('\n');
const html=read('src/index.html','utf8').replace(/<meta http-equiv=.*?>/,'')
  .replace('<!--style-->',()=>'<style>'+css+'</style>')
  .replace('<!--bundle-->',()=>'<script>'+bundle.outputFiles[0].text+'</script>');
const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',args:['--no-sandbox']});
try{
  const page=await browser.newPage({offline:true,viewport:{width:1280,height:720}});
  page.setDefaultTimeout(15000);
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  await page.addInitScript(()=>{
    if(!localStorage.getItem('riviera-08'))localStorage.setItem('riviera-08',JSON.stringify({settings:{
      venue:'summit',chassis:1,livery:3,wet:true,films:false,music:0,volume:0
    }}));
    window.firstFrame=({course,chassis,livery,wet,golden},race)=>{
      if(!document.body.classList.contains('driving')||window.grid)return;
      window.grid={course,chassis,livery,wet,golden,physics:race.course??race.track.id,
        rain:race.wet,changing:!!race.surface?.weather,field:race.cars.length};
    };
  });
  await page.route('http://localhost/grid',r=>r.fulfill({body:html,contentType:'text/html'}));
  await page.goto('http://localhost/grid');
  const click=name=>page.locator('#choices button').filter({hasText:new RegExp('^'+name)}).first().click();
  const back=()=>page.keyboard.press('Escape');
  const recent=()=>page.evaluate(()=>localStorage.getItem('riviera-last-race'));
  // Older saves use the road they arrived on when no last start exists.
  // Loading a different venue for Sessions or a calendar must not silently
  // change that fallback on relaunch, even before a first standalone race.
  const reload=async()=>{
    await page.reload();await page.waitForSelector('#panel.home');
    assert.equal(await recent(),null);
    assert.equal(await page.textContent('#choices button:first-child i'),'Col du Vent');
  };
  await click('Race');await click('Sirocco Park');await click('Race setup');await click('Sessions');
  await page.waitForSelector('#panel.weekend');
  await back();await back();await back();await back();
  await reload();
  assert.match(await page.textContent('#event'),/Sirocco Park/);
  await click('Series');await click('Championship');await click('Start season');
  await click('Race weekend');await click('Start race');await page.waitForSelector('#hud');
  await reload();
  assert.match(await page.textContent('#event'),/Port Azur/);
  assert.match(await page.textContent('#choices'),/Night rain/);
  const roads=['dry','golden','wet','changing'],flights=['day','wet'];
  let chassis=1,livery=3,starts=0;
  for(const [course,name,variants] of [
    ['azur','Port Azur',roads],['summit','Col du Vent',roads],['dune','Sirocco Park',roads],
    ['canyon','Canyon Flight',flights],['fjord','Frostfjord',flights],
    ['orbit','Earthrise',['station']],['dive','Borealis Sound',['day','aurora']]
  ])for(const lighting of variants){
    const label=course+' '+lighting,road=variants===roads,changing=lighting==='changing';
    const previous=await recent();
    await click('Race');
    if(label==='azur dry'||label==='orbit station'){
      await page.locator('#choices button.route').filter({hasText:name}).hover();
      const browsing=await page.evaluate(()=>window.preview);
      assert.equal(browsing.course,course);
      await page.keyboard.press('g');
      await click('Car setup');
      assert.equal(await page.textContent('#sheet strong'),name);
      assert.deepEqual(await page.evaluate(()=>window.preview),browsing);
      await back();
      await click('Chassis');await click('Livery');await click('Done');
      chassis=(chassis+1)%3;livery++;
      assert.ok(await page.locator('button.launch').isDisabled());
      assert.ok((await page.textContent('.route.active')).startsWith(name));
      assert.deepEqual(await page.evaluate(()=>window.preview),{...browsing,chassis,livery});
      assert.equal(await recent(),previous);
    }
    await click(name);
    if(changing){
      await click('Race setup');await click('Sessions');
      await page.waitForSelector('#panel.weekend');
      await back();await back();
      await page.waitForSelector('#panel.venues[data-ready]');
    }
    for(let n=0;n<4&&await page.getAttribute('#panel','data-condition')!==lighting;n++)await click('Conditions');
    if(label==='azur golden'||label==='dive aurora'){
      await click('Garage');await click('Chassis');await click('Livery');await click('Done');
      chassis=(chassis+1)%3;livery++;
    }
    assert.equal(await page.textContent('#survey strong'),name);
    assert.ok(await page.locator('#panel.venues[data-ready] .launch:enabled').isVisible());
    assert.equal(await page.getAttribute('#panel','data-condition'),lighting,label);
    assert.deepEqual(await page.evaluate(()=>window.preview),{course,lighting,chassis,livery},label);
    assert.equal(await recent(),previous,label+' changed the last start before launching');
    await page.evaluate(()=>{window.grid=null});
    await page.locator('button.launch').click();
    await page.waitForFunction(()=>window.grid);
    // Borealis uses the event's wet flag for the aurora. A changing
    // weekend starts dry, with the race surface following a forecast.
    const wet=lighting==='wet'||lighting==='aurora';
    assert.deepEqual(await page.evaluate(()=>window.grid),{
      course,chassis,livery,wet,golden:lighting==='golden',physics:course,rain:wet,changing,field:road?7:5
    },label);
    const last=JSON.parse(await recent());
    assert.equal(last.course,course);
    assert.equal(last.weekend,changing);
    await back();
    if(road)await click('Main menu');
    else{
      await click('Leave race');await page.waitForSelector('#panel.hangar');
      await back();await back();await back();
    }
    await page.waitForSelector('#panel.home');
    assert.deepEqual(errors,[],label);
    starts++;
  }
  console.log('Preview and grid agree on',starts,'starts, including three changing forecasts.');
}finally{await browser.close()}
