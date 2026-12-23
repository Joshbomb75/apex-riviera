// Run against the unmodified file build. The extracted Windows game exercises
// the same trial from its existing five-car Grand Prix route.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright-core';
import {leaveFromPause} from './pause-exit.mjs';

async function opening(page,course,format){
  await page.waitForSelector('#film.intro:not([hidden])');
  assert.equal(await page.textContent('#filmTitle'),course);
  assert.ok((await page.textContent('#filmSub')).startsWith(format),format);
  assert.equal(await page.locator('#signals').isVisible(),false);
  await page.keyboard.press('Enter');
  await page.waitForSelector('#film.intro',{state:'hidden'});
  await page.waitForSelector('#signals');
  assert.equal(await page.locator('#lamps i').count(),5);
}

// Only a successful standalone start replaces the last format.
export async function roadGrid(page,click,trial){
  const format=page.locator('#panel.venues #choices button.option:visible:enabled').filter({hasText:/^Format/});
  const launch=page.locator('#panel.venues #choices .launch:visible:enabled');
  if(trial){
    assert.equal(await format.textContent(),'FormatTime trial');
    assert.equal(await launch.textContent(),'Start Time trialUnlimited');
    await click('Format');
  }
  assert.equal(await format.textContent(),'FormatGrand Prix');
  assert.equal(await launch.textContent(),'Start Grand Prix3 laps');
  await click('Race setup');
}

export async function canyonTrial(page,click,cars,lastCourse){
  const choices=()=>page.locator('#panel.hangar #choices button').allTextContents();
  const saved=()=>page.evaluate(()=>({
    gp:localStorage.getItem('riviera-flight-11'),
    last:localStorage.getItem('riviera-last-race'),
    trial:localStorage.getItem('riviera-trial-canyon-ridge-1')
  }));
  const before=await saved(),setup=await choices();
  assert.equal(JSON.parse(before.last).course,lastCourse);
  assert.equal(before.trial,null);
  const config=JSON.parse(before.gp).config;
  assert.deepEqual([config.course,config.cars,config.laps],['canyon',cars,1]);
  assert.ok(setup.includes('Distance1 lap'));
  assert.ok(setup.includes(cars===2?'Field2 cars · 1 rival':'Field5 cars · 4 rivals'));

  const road=lastCourse==='azur'?'azur':'dune';
  const shortcut=trial=>JSON.stringify({course:trial?'canyon':lastCourse,trial,weekend:false,played:true,road});
  assert.equal(before.last,shortcut(false));
  const started={...before,last:shortcut(true)};
  await click('Back');
  await page.waitForSelector('#panel.venues');
  await click('Format');
  await click('Race setup');
  await page.waitForSelector('#panel.trialSetup');
  assert.deepEqual(await saved(),before);
  await click('Back');
  assert.deepEqual(await saved(),before);
  await click('Format');
  await click('Race setup');
  await page.waitForSelector('#panel.hangar');
  assert.deepEqual(await choices(),setup);
  assert.deepEqual(await saved(),before);

  // Wall time includes the normal Enter skip and confirmation prompts.
  const start=performance.now();
  const elapsed=()=>Math.round(performance.now()-start);
  await click('Time trial');
  await opening(page,'Canyon Flight','Time trial');
  await page.waitForSelector('#flightHUD #flightPlace');
  console.log('Canyon Time trial launch to visible HUD (ms)',elapsed());
  assert.equal(await page.textContent('#flightPlace'),'Canyon FlightOut lapFlight');
  assert.match(await page.textContent('#flightTime'),/^Practice/);
  assert.deepEqual(await saved(),started);
  await page.keyboard.press('Escape');
  await page.waitForSelector('#panel.skyPause');
  assert.match(await page.textContent('#subtitle'),/^Time trial\s*\/\s*Canyon Flight/);
  const returning=elapsed();
  await leaveFromPause(page,click,'Choose circuit');
  await page.waitForSelector('#panel.venues[data-preview][data-course="canyon"][data-live^="canyon-"]');
  console.log('Canyon trial paused exits through live Browse (ms)',elapsed()-returning);
  assert.match(await page.textContent('#choices button.active:focus'),/^Canyon Flight/);
  assert.equal(await page.locator('button.launch').isDisabled(),true);
  assert.deepEqual(await saved(),started);
  await click('Canyon Flight');
  const format=page.locator('#choices button.option:visible:enabled').filter({hasText:/^Format/});
  assert.equal(await format.textContent(),'FormatTime trial');
  await click('Race setup');
  await page.waitForSelector('#panel.trialSetup');
  assert.equal(await page.textContent('#choices button.active:focus'),'Time trial');
  assert.deepEqual(await saved(),started);
  await click('Back');
  await click('Format');
  assert.equal(await format.textContent(),'FormatGrand Prix');
  await click('Race setup');
  await page.waitForSelector('#panel.hangar');
  console.log('Canyon launch through Browse, trial setup and explicit GP setup (ms)',elapsed());
  assert.equal(await page.textContent('#choices button.active:focus'),'Start Grand Prix');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  assert.equal(await page.locator('#choices button.active').textContent(),'Time trial');
  assert.equal(await page.locator('#flightHUD').isVisible(),false);
  assert.deepEqual(await choices(),setup);
  assert.deepEqual(await saved(),started);
}

async function offline(){
  const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',
    args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-background-networking','--no-sandbox']});
  try{
    const page=await browser.newPage({offline:true,viewport:{width:960,height:540}});
    page.setDefaultTimeout(180000);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
    page.on('request',r=>{if(r.url()!==url&&/^https?:/.test(r.url()))errors.push('Unexpected network request')});
    const click=prefix=>page.evaluate(prefix=>{
      const button=[...document.querySelectorAll('#choices button')].find(b=>b.textContent.startsWith(prefix));
      if(!button||button.disabled||button.hidden)throw Error('Unavailable '+prefix);
      button.click();
    },prefix);
    const leave=async label=>{
      await page.keyboard.press('Escape');
      await page.waitForSelector('#panel:is(.pause,.skyPause)');
      await leaveFromPause(page,click,label);
    };
    const url='http://localhost/combined';
    await page.route(url,r=>r.fulfill({contentType:'text/html',body:readFileSync('dist/index.html')}));
    await page.goto(url);
    await page.waitForSelector('#panel.home');
    const {version}=JSON.parse(readFileSync('package.json','utf8'));
    assert.equal((await page.textContent('#version')).split('/')[0].trim(),version);
    console.log('Offline game opened',version);
    await click('Race');await click('Port Azur');await click('Start');
    await opening(page,'Port Azur','Grand Prix');
    await page.waitForSelector('#hud');
    assert.equal(await page.textContent('#field'),'/ 7');
    assert.match(await page.textContent('#stint'),/^Wet\s*\//);
    await leave('Main menu');
    await page.waitForSelector('#panel.home');
    await click('Race');await click('Canyon Flight');await click('Race setup');
    await page.waitForSelector('#panel.hangar');
    await click('Field');await click('Field');
    await canyonTrial(page,click,2,'azur');
    await click('Start Grand Prix');
    await opening(page,'Canyon Flight','Grand Prix');
    await page.waitForSelector('#flightHUD #flightPlace');
    assert.match(await page.textContent('#flightPlace'),/^Canyon FlightP2 \/ 2Lap 1 \/ 1$/);
    await leave('Leave race');
    await page.waitForSelector('#panel.hangar');
    assert.deepEqual(errors,[]);
    console.log('Port Azur → Canyon Time trial → two-car Canyon Grand Prix passed.');
  }finally{await browser.close()}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await offline();
