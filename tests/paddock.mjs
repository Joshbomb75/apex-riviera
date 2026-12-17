// Use the actual single-file distribution. Software WebGL exercises disposal
// and the re-created scene as well as the controller-driven screens.
import {leaveFromPause} from './pause-exit.mjs';
import { chromium } from 'playwright-core';
import { resolve } from 'node:path';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',
  args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--no-sandbox']});
try{
  const page=await browser.newPage({viewport:{width:1120,height:630}});
  const errors=[];
  page.on('pageerror',e=>{errors.push(e.message);console.log(e)});
  page.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.log(m.text())}});
  await page.addInitScript(()=>{
    if(!localStorage.getItem('riviera-06'))localStorage.setItem('riviera-06',
      JSON.stringify({settings:{quality:0,scale:.7,profile5060:false,wet:false,films:false}}));
  });
  page.setDefaultTimeout(210000);
  const ready=async id=>{
    await page.waitForSelector(id);
    console.log(id,'ok');
    assert.deepEqual(errors,[]);
  };
  const choose=name=>page.evaluate(prefix=>{
    const b=[...document.querySelectorAll('#choices button')].find(el=>el.textContent.startsWith(prefix));
    if(!b)throw new Error('Missing menu choice '+prefix+' in '+document.getElementById('panel').className);
    b.click();
  },name);
  const shot=async name=>{
    const fits=await page.evaluate(()=>{
      const nav=document.querySelector('#choices').getBoundingClientRect();
      return nav.top>0&&nav.bottom<document.getElementById('footer').getBoundingClientRect().top;
    });
    assert.ok(fits,'menus must fit '+name);
    await page.screenshot({path:'/tmp/riviera06-'+name+'.jpg',quality:94});
  };
  const esc=()=>page.keyboard.press('Escape');
  // A local, intercepted origin gives this headless test real DOM storage.
  const body=readFileSync(resolve('dist/index.html'));
  await page.route('**/*',route=>route.request().url()==='http://localhost/game'?
    route.fulfill({status:200,contentType:'text/html',body}):route.abort());
  await page.goto('http://localhost/game');
  await ready('#panel.home');
  await shot('home');
  await choose('Race');
  await choose('Col du Vent');
  await ready('#survey');
  assert.match(await page.locator('#survey').textContent(),/Col du Vent/);
  await shot('circuits');
  await choose('Garage');
  await choose('Chassis');
  await choose('Livery');
  await choose('Livery');
  await choose('Livery');
  await shot('car');
  await choose('Done');
  await ready('#panel.venues');
  assert.equal(await page.locator('#survey strong').textContent(),'Col du Vent');
  await choose('Race setup');
  await choose('Sessions');
  await ready('#panel.weekend');
  await choose('Race distance');
  await choose('Start tyres');
  await shot('weekend');
  await choose('Practice');
  await ready('#hud');
  await esc();
  await leaveFromPause(page,choose,'Race weekend');
  await choose('Qualifying');
  await ready('#hud');
  assert.match(await page.locator('#stint').textContent(),/Quali/);
  await esc();
  await leaveFromPause(page,choose,'Race weekend');
  await choose('Start race');
  await ready('#hud');
  assert.match(await page.locator('#laps').textContent(),/9/);
  await esc();
  await choose('Pit strategy');
  await choose('Next tyres');
  await shot('pit');
  await choose('Request stop');
  await ready('#hud');
  await esc();
  await choose('Pit strategy');
  assert.match(await page.locator('#choices').textContent(),/Cancel stop/);
  await choose('Cancel stop');
  await esc();
  await leaveFromPause(page,choose,'Main menu');
  await choose('Race');
  await choose('Sirocco Park');
  await choose('Race setup');
  await choose('Time trial');
  await ready('#hud');
  await esc();
  await leaveFromPause(page,choose,'Main menu');
  await ready('#panel.home');
  assert.match(await page.locator('#event').textContent(),/Sirocco Park/);
  await choose('Series');
  await choose('Riviera Cup');
  await shot('cup');
  await choose('Race Port Azur');
  await ready('#hud');
  const save=await page.evaluate(()=>JSON.parse(localStorage.getItem('riviera-08')));
  assert.equal(save.settings.livery,3);
  assert.equal(save.settings.chassis,1);
  assert.equal(save.settings.venue,'azur');
  assert.deepEqual(errors,[]);
  console.log('All three circuits, car selection, pit requests, race weekend and cup checked');
}finally{await browser.close()}
