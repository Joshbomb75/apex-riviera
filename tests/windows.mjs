// Exercise the executable from the extracted download on a Windows runner.
// SwiftShader checks WebGL support without relying on a particular GPU.
import {leaveFromPause} from './pause-exit.mjs';
import {canyonTrial,roadGrid} from './combined-play.mjs';
import {launchArchive} from './launch-archive.mjs';
import {extractFile} from '@electron/asar';
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {readFileSync} from 'node:fs';

import {execFileSync} from 'node:child_process';
assert.deepEqual(JSON.parse(execFileSync(resolve('windows-check/resources/wheel.exe'),['--self-test'],{timeout:10000})),{selfTest:true});
console.log('DirectInput initialization and helper self-test passed.');
const app=await launchArchive(resolve('windows-check/Apex Riviera.exe'));
try {
  const errors=[];
  const {page}=app;
  page.setDefaultTimeout(180000);
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,600))});
  const {version}=JSON.parse(extractFile(resolve('windows-check/resources/app.asar'),'package.json'));
  assert.equal(version,JSON.parse(readFileSync('package.json','utf8')).version);
  async function skipOpening(course){
    await page.waitForSelector('#film.intro:not([hidden])');
    assert.equal(await page.textContent('#filmTitle'),course);
    assert.equal(await page.locator('#signals').isVisible(),false);
    await page.keyboard.press('Enter');
    await page.waitForSelector('#film.intro',{state:'hidden'});
    await page.waitForSelector('#signals');
    assert.equal(await page.locator('#lamps i').count(),5);
  }
  await page.waitForSelector('#panel.home');
  assert.equal(await page.locator('#choices button').last().innerText(),'QUIT');
  assert.ok(page.url().endsWith('/resources/app.asar/index.html'));
  assert.equal(await page.locator('#version').textContent(),version+'　/　RIVIERA');
  assert.equal(await page.evaluate(()=>typeof window.require),'undefined');
  console.log('Packaged game opened',version,await page.title());
  await page.keyboard.press('Enter');
  await page.waitForSelector('#panel.venues');
  await page.waitForSelector('#panel.venues[data-live="azur-wet"]');
  const active=()=>page.locator('#choices button.active').textContent();
  assert.match(await active(),/^Port Azur/);
  assert.ok(await page.locator('button.launch').isDisabled());
  assert.ok(await page.locator('button.customize').isEnabled());
  // Reach Garage from the last preview without ever confirming a race.
  for(let i=0;i<7;i++)await page.keyboard.press('ArrowDown');
  assert.equal(await active(),'Garage');
  await page.waitForSelector('#panel.venues[data-preview][data-course="dive"][data-live^="dive-"]');
  assert.ok(await page.locator('button.launch').isDisabled());
  await page.keyboard.press('Enter');
  await page.waitForSelector('#panel.car[data-course="dive"]');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#panel.venues[data-preview][data-course="dive"]');
  assert.equal(await active(),'Garage');
  await page.keyboard.press('ArrowDown');
  assert.match(await active(),/^Port Azur/);
  console.log('Windows reached Garage from Browse and kept the Borealis preview.');
  await page.keyboard.press('ArrowDown');
  await page.waitForSelector('#panel.venues[data-live="summit-wet"]');
  await page.keyboard.press('g');
  await page.waitForSelector('#panel.car[data-live="summit-wet"]');
  await click('Car setup');
  await page.waitForSelector('#panel.garage[data-live="summit-wet"]');
  assert.equal(await page.textContent('#sheet strong'),'Col du Vent');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#panel.venues[data-preview][data-live="summit-wet"]');
  assert.match(await active(),/^Col du Vent/);
  assert.ok(await page.locator('button.launch').isDisabled());
  await page.keyboard.down('Enter');
  await page.keyboard.press('Space');
  await page.keyboard.up('Enter');
  assert.ok(await page.locator('#panel.venues[data-ready]').isVisible());
  await page.waitForSelector('#panel.venues[data-ready][data-live="summit-wet"]');
  assert.match(await active(),/^Start/);
  assert.match(await page.textContent('.route[aria-pressed=true]'),/^Col du Vent/);
  await page.keyboard.press('Escape');
  assert.match(await active(),/^Col du Vent/);
  await page.keyboard.press('Escape');
  await page.waitForSelector('#panel.home');
  await page.keyboard.press('Enter');
  assert.match(await active(),/^Port Azur/);
  await page.keyboard.press('Enter');
  assert.match(await active(),/^Start/);
  console.log('Confirmed circuit, returned to the same row, then Home without altering the last race.');
  await page.keyboard.press('ArrowRight');
  assert.match(await active(),/^Race setup/);
  await page.keyboard.press('Enter');
  await page.waitForSelector('#panel.raceSetup');
  await page.keyboard.press('ArrowDown');
  assert.equal(await active(),'Field7 cars · 6 rivals');
  await page.keyboard.press('ArrowRight');
  assert.equal(await active(),'Field2 cars · 1 rival');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Enter');
  await skipOpening('Port Azur');
  await page.waitForSelector('#hud');
  assert.equal(await page.textContent('#field'),'/ 2');
  await page.keyboard.press('Escape');await leaveFromPause(page,click,'Main menu');
  await click('Race');await click('Port Azur');await click('Race setup');
  await page.keyboard.press('ArrowDown');
  assert.equal(await active(),'Field2 cars · 1 rival');
  await page.keyboard.press('ArrowDown');
  assert.match(await active(),/^Time trial/);
  await page.keyboard.press('Enter');
  await page.waitForSelector('#hud');
  assert.equal(await page.textContent('#rank'),'Solo');
  console.log('Windows started a two-car Port Azur race and a solo time trial.');
  await page.keyboard.press('t');
  await page.waitForSelector('#grip');
  assert.equal(await page.locator('#rubber em').count(),4);
  await page.keyboard.press('Escape');
  await page.waitForSelector('#panel.pause');
  async function click(name){
    await page.evaluate(value=>{
      const button=Array.from(document.querySelectorAll('#choices button')).find(node=>node.textContent.startsWith(value));
      if(!button||button.disabled||button.hidden)throw Error('Unavailable '+value);
      button.click();
    },name);
  }
  await leaveFromPause(page,click,'Main menu');
  await click('Settings');await click('Graphics');await click('Performance test');
  await page.waitForSelector('#panel.tests');
  assert.equal(await page.locator('.testSetup div').count(),3);
  await click('Back');
  assert.match(await active(),/^Performance test/);
  assert.equal(await page.evaluate(()=>window.rivieraWheel?.native),true);
  await click('Back');
  await click('Steering wheel');
  await page.evaluate(()=>{
    window.wheelReceived=new Promise(resolve=>window.rivieraWheel.subscribe(f=>resolve(f)));
  });
  await click('Input source');
  const state=await page.evaluate(()=>Promise.race([window.wheelReceived,new Promise(resolve=>setTimeout(()=>resolve(null),18000))]));
  assert.ok(state && !state.error,JSON.stringify(state));
  assert.equal(state.active,false);
  assert.equal(await page.locator('#forceLevel').textContent(),'Off');
  console.log('DirectInput helper returned a device status with force disabled.');
  await click('Input source');
  await click('Input source');
  await click('Back');
  await click('Back');
  await click('Race');await click('Port Azur');await roadGrid(page,click,true);await click('Sessions');
  await click('Race distance');
  await click('Start race');
  await skipOpening('Port Azur');
  await page.waitForSelector('#hud');
  assert.match(await page.locator('#laps').textContent(),/9/);
  assert.equal(await page.locator('#field').textContent(),'/ 7');
  assert.match(await page.textContent('#stint'),/^Wet\s*\//);
  await page.keyboard.press('Escape');
  await click('Pit strategy');
  await click('Request stop');
  await page.waitForSelector('#hud');
  await page.keyboard.press('Escape');
  await click('Pit strategy');
  assert.match(await page.locator('#choices').textContent(),/Cancel stop/);
  console.log('9-lap weekend grid and pit request passed on Windows.');
  await click('Back');
  await leaveFromPause(page,click,'Main menu');
  await click('Series');await click('Championship');
  await page.waitForSelector('#calendar');
  assert.equal(await page.locator('.calendarEntry').count(),6);
  assert.match(await page.textContent('#calendar'),/Practice → Qualifying → Race.*Port Azur.*Next.*Race points/);
  await click('Start season');
  await click('Race weekend');
  await page.waitForSelector('#panel.round');
  await click('Start race');
  await skipOpening('Port Azur');
  await page.waitForSelector('#hud');
  await page.waitForSelector('#projection');
  assert.match(await page.locator('#liveRank').textContent(),/P[1-7]/);
  assert.match(await page.textContent('#stint'),/^Medium\s*\//);
  await page.keyboard.press('Escape');
  await leaveFromPause(page,click,'Championship');
  await click('Standings');
  assert.equal(await page.locator('#classification .driverLine[data-id]').count(),7);
  await click('Back');
  await click('Main menu');
  console.log('Championship calendar, start, live title and standings passed on Windows.');
  await click('Series');await click('World Tour');
  await page.waitForSelector('#panel.worldTour');
  assert.equal(await page.locator('.calendarEntry').count(),7);
  assert.match(await page.locator('.calendarEntry.current').textContent(),/Port Azur/);
  await click('Start round');
  await skipOpening('Port Azur');
  await page.waitForSelector('#hud');
  assert.equal(await page.locator('#field').textContent(),'/ 5');
  assert.match(await page.textContent('#stint'),/^Medium\s*\//);
  await page.keyboard.press('Escape');
  await page.waitForSelector('#panel.pause');
  await leaveFromPause(page,click,'World Tour');
  await page.waitForSelector('#panel.worldTour');
  assert.match(await page.locator('.calendarEntry.current').textContent(),/Port Azur/);
  await click('Main menu');
  await page.waitForSelector('#panel.home');
  console.log('Windows opened the five-car tour grid and returned without awarding points.');
  await click('Race');
  await click('Col du Vent');
  await click('Garage');
  await click('Chassis');
  await click('Livery');
  assert.match(await page.locator('#paint').textContent(),/Kestrel/);
  await click('Done');
  await page.waitForSelector('#panel.venues');
  assert.equal(await page.locator('#survey strong').textContent(),'Col du Vent');
  assert.match(await active(),/^Garage/);
  // The two dry calendar starts must leave the standalone weather intact.
  const setup=page.locator('#panel.raceSetup');
  const conditions=setup.locator('button.option').filter({hasText:/^Conditions/}).locator('i');
  async function checkConditions(course,light,label){
    assert.equal(await setup.getAttribute('data-course'),course);
    assert.equal(await setup.getAttribute('data-condition'),light);
    assert.equal(await conditions.textContent(),label);
  }
  async function wetTrial(id,name){
    await click('Time trial');
    await page.waitForSelector('#hud');
    assert.equal(await page.getAttribute('#hud #map','aria-label'),name+' circuit map');
    assert.equal(await page.textContent('#hud #rank'),'Solo');
    // The tyre compound comes from the live race, independently of the preview.
    assert.match(await page.textContent('#hud #stint'),/^Wet\s*\//);
    const saved=await page.evaluate(()=>{
      const {venue,wet,golden,dynamic}=JSON.parse(localStorage.getItem('riviera-08')).settings;
      const {course,trial,weekend}=JSON.parse(localStorage.getItem('riviera-last-race'));
      return {venue,wet,golden,dynamic,course,trial,weekend};
    });
    assert.deepEqual(saved,{venue:id,wet:true,golden:false,dynamic:false,course:id,trial:true,weekend:false});
  }
  await roadGrid(page,click,false);
  await checkConditions('summit','wet','Night rain');
  await wetTrial('summit','Col du Vent');
  console.log('Windows changed circuit, livery and chassis, then began an alpine time trial.');
  await page.keyboard.press('Escape');
  await leaveFromPause(page,click,'Main menu');
  assert.equal(await page.locator('#panel.home #choices button:first-child i').textContent(),'Col du Vent');
  await click('Race');
  await click('Sirocco Park');
  await roadGrid(page,click,false);
  await checkConditions('dune','wet','Night rain');
  for(const [light,label] of [['dry','Sunny day'],['golden','Golden hour'],['wet','Night rain']]){
    await click('Conditions');
    await checkConditions('dune',light,label);
  }
  await wetTrial('dune','Sirocco Park');
  console.log('Windows cycled all three conditions and started a Sirocco Park time trial in night rain.');
  await page.keyboard.press('Escape');
  await leaveFromPause(page,click,'Main menu');
  assert.equal(await page.locator('#panel.home #choices button:first-child i').textContent(),'Sirocco Park');
  await click('Race');
  // Use the live HUD after the first rendered frame, without waiting for a
  // countdown or a timed drive on a software GPU.
  for(const course of ['Canyon Flight','Frostfjord']){
    await click(course);
    assert.equal(await page.locator('#survey strong').textContent(),course);
    await click('Start');
    await skipOpening(course);
    await page.waitForSelector('#flightHUD #flightPlace');
    assert.match(await page.locator('#flightPlace').textContent(),/P[1-5]\s*\/\s*5\s*Lap 1/);
    await page.keyboard.press('Escape');
    await page.waitForSelector('#panel.skyPause');
    await leaveFromPause(page,click,'Leave race');
    await page.waitForSelector('#panel.hangar');
    if(course==='Canyon Flight')await canyonTrial(page,click,5,'canyon');
    if(course==='Frostfjord'){
      await click('Field');
      assert.equal(await active(),'FieldSolo');
      await click('Field');
      assert.equal(await active(),'Field2 cars · 1 rival');
      await click('Start Grand Prix');
      await skipOpening(course);
      await page.waitForSelector('#flightHUD #flightPlace');
      assert.equal(await page.textContent('#flightPlace b'),'P2 / 2');
      await page.keyboard.press('Escape');await leaveFromPause(page,click,'Leave race');
      await page.waitForSelector('#panel.hangar');
      console.log('Windows started a Frostfjord duel after both five-car flight grids.');
    }
    await click('Back');await page.waitForSelector('#panel.venues');
    assert.equal(await page.locator('#survey strong').textContent(),course);
    assert.match(await active(),/^Race setup/);
    await click('Back');
    assert.ok((await active()).startsWith(course));
    console.log('Windows started and exited the '+course+' grid.');
  }
  await click('Back');
  await page.waitForSelector('#panel.home');
  assert.equal(await page.locator('#panel.home #choices button:first-child i').textContent(),'Last race · Frostfjord');

  await click('Race');await click('Earthrise');await click('Race setup');
  if(/Distance\s*1\s*lap/i.test(await page.locator('#choices').textContent()))await click('Distance');
  await click('Start Grand Prix');
  await skipOpening('Earthrise');
  await page.waitForSelector('#orbitHUD #orbitPlace');
  assert.match(await page.locator('#orbitPlace').textContent(),/Earthrise\s*P[1-5]\s*\/\s*5\s*Lap 1\s*\/\s*3/i);
  assert.equal(await page.locator('#orbitProgress em').count(),3);
  await page.keyboard.press('Escape');
  await leaveFromPause(page,click,'Leave race');
  await page.locator('#choices button').filter({hasText:/^Start Grand Prix/}).waitFor();
  await click('Back');await click('Back');await click('Back');
  await page.waitForSelector('#panel.home');
  assert.equal(await page.locator('#panel.home #choices button:first-child i').textContent(),'Last race · Earthrise');
  const road=await page.evaluate(()=>JSON.parse(localStorage.getItem('riviera-08')).settings.venue);
  assert.equal(road,'dune');
  console.log('Windows opened the three-lap Earthrise grid and restored the previous road circuit.');
  // Check the actual packaged app with a new event and manual road aids.
  async function checkRoadAids(assist,abs,tc){
    const labels=['Braking & steering assist','Anti-lock brakes','Traction control'];
    const values=[assist,abs,tc];
    const buttons=await page.locator('#choices button').allTextContents();
    for(const [i,label] of labels.entries()){
      assert.ok(buttons.includes(label+(values[i]?'On':'Off')),label);
    }
    assert.deepEqual(await page.evaluate(()=>{
      const {assist,abs,tc}=JSON.parse(localStorage.getItem('riviera-08')).settings;
      return [assist,abs,tc];
    }),values);
  }
  await click('Settings');await click('Driving aids');
  await click('Braking & steering assist');await click('Gearbox');
  await checkRoadAids(false,true,true);
  await page.keyboard.press('Escape');await page.keyboard.press('Escape');
  await page.waitForSelector('#panel.home');
  await click('Race');await click('Borealis Sound');await click('Race setup');
  await page.waitForSelector('#panel.hangar');
  assert.match(await page.locator('#extra').textContent(),/Direct · Manual/);
  assert.match(await page.locator('#note').textContent(),/Manual gears/);
  assert.match(await page.locator('#choices').textContent(),/5 cars/);
  await click('Conditions');
  await click('Distance');
  await click('Start Grand Prix');
  await skipOpening('Borealis Sound');
  await page.waitForSelector('#diveHUD #divePlace');
  assert.match(await page.locator('#divePlace').textContent(),/Borealis Sound.*P[1-5].*Lap 1.*3/);
  // The telemetry setting from the first time trial follows us onto the ice.
  const divePanel=page.locator('#diveHUD #grip');
  await divePanel.waitFor({state:'visible'});
  assert.equal(await divePanel.locator('#rubber em').count(),4);
  await page.keyboard.press('t');await divePanel.waitFor({state:'hidden'});
  await page.keyboard.press('t');await divePanel.waitFor({state:'visible'});
  await page.keyboard.down('Space');
  await page.waitForFunction(()=>document.querySelector('#diveHUD #grip')?.dataset.mode==='road');
  await page.waitForSelector('#diveSpeed .raceGear');
  assert.equal(await page.textContent('#diveSpeed .raceGear'),'1');
  assert.equal((await page.textContent('#diveSpeed em')).trim(),'km/h');
  await page.keyboard.up('Space');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#panel.skyPause');
  await divePanel.waitFor({state:'hidden'});
  assert.match(await page.locator('#extra').textContent(),/GearboxManualGuidanceDirect · Manual/);
  const frozen=await page.locator('#extra').textContent();
  await click('Settings');await click('Driving aids');await click('Gearbox');
  // Keep an asymmetric choice through Resume so an ABS/TC mix-up is visible.
  await click('Anti-lock brakes');
  await checkRoadAids(false,false,true);
  await click('Braking & steering assist');
  await checkRoadAids(true,false,true);
  await click('Braking & steering assist');
  await checkRoadAids(false,false,true);
  await page.keyboard.press('Escape');
  await click('Speed units');
  assert.equal(await active(),'Speed unitsmph');
  await click('Keyboard');await click('Arrow keys');
  assert.equal(await active(),'Arrow keysPiloting');
  await page.keyboard.press('Escape');await page.keyboard.press('Escape');
  assert.equal(await page.locator('#extra').textContent(),frozen.replace('GearboxManual','GearboxAutomatic'));
  await click('Resume');
  await page.waitForSelector('#diveSpeed',{state:'attached'});
  await page.waitForFunction(()=>document.querySelector('#diveSpeed small')?.textContent.includes('Auto · Gear'));
  await page.keyboard.down('Space');
  await page.waitForSelector('#diveSpeed .raceGear');
  assert.equal(await page.textContent('#diveSpeed .raceGear'),'1');
  assert.equal((await page.textContent('#diveSpeed em')).trim(),'mph');
  await page.keyboard.up('Space');
  await page.keyboard.press('Escape');await click('Settings');await click('Driving aids');await click('Gearbox');
  await checkRoadAids(false,false,true);
  await click('Traction control');await click('Anti-lock brakes');
  await checkRoadAids(false,true,false);
  await page.keyboard.press('Escape');await page.keyboard.press('Escape');
  await leaveFromPause(page,click,'Leave race');
  await page.waitForSelector('#panel.hangar');
  await click('Back');await click('Back');await click('Back');
  await page.waitForSelector('#panel.home');
  assert.equal(await page.locator('#panel.home #choices button:first-child i').textContent(),'Last race · Borealis Sound');
  const prefs=await page.evaluate(()=>JSON.parse(localStorage.getItem('riviera-08')).settings);
  assert.equal(prefs.manual,true);
  assert.equal(prefs.assist,false);
  assert.equal(prefs.abs,true);
  assert.equal(prefs.tc,false);
  assert.equal(prefs.speedUnits,'mph');
  assert.equal(prefs.pilotArrows,true);
  console.log('Windows opened the Borealis Sound grid and returned to the main menu.');
  // Browser-only checks cannot detect an Electron navigation guard that
  // blocks the controlled reload after a graphics interruption.
  await page.evaluate(()=>document.querySelector('#world').getContext('webgl2')
    .getExtension('WEBGL_lose_context').loseContext());
  await page.waitForSelector('#recovery[open]');
  await Promise.all([page.waitForEvent('load'),page.keyboard.press('Enter')]);
  await page.waitForSelector('#panel.home');
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('riviera-08')).settings.manual),true);
  await click('Settings');
  assert.equal(await page.locator('#choices button').filter({hasText:/^Speed units/}).textContent(),'Speed unitsmph');
  await click('Driving aids');
  await checkRoadAids(false,true,false);
  await page.keyboard.press('Escape');
  console.log('Windows verified independent road assist, ABS and traction settings through Pause, Resume and graphics recovery.');
  await click('Keyboard');
  assert.equal(await page.locator('#choices button').filter({hasText:/^Arrow keys/}).textContent(),'Arrow keysPiloting');
  await page.keyboard.press('Escape');await page.keyboard.press('Escape');
  await page.waitForSelector('#panel.home');
  console.log('Windows verified gear and units in Borealis rear view and restored mph and Piloting after graphics recovery.');
  console.log('Recovered to Home with driving preferences intact.');
  assert.deepEqual(errors,[]);
  console.log('Time trial, tyre telemetry and pause passed on Windows.');
} finally {
  await app.close();
}

// Separate source diagnostic after the extracted game has passed and closed.
await import('./late-results-profile.mjs');
