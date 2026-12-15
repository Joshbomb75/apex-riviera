// Exercise the executable from the extracted download on a Windows runner.
// SwiftShader checks WebGL support without relying on a particular GPU.
import { _electron } from 'playwright-core';
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {mkdtempSync} from 'node:fs';
import {readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';

import {execFileSync} from 'node:child_process';
assert.deepEqual(JSON.parse(execFileSync(resolve('windows-check/resources/app/wheel.exe'),['--self-test'],{timeout:10000})),{selfTest:true});
console.log('DirectInput initialization and helper self-test passed.');
const app=await _electron.launch({
  executablePath:resolve('windows-check/Apex Riviera.exe'),
  args:['--enable-unsafe-swiftshader','--use-angle=swiftshader',
    '--user-data-dir='+mkdtempSync(resolve(tmpdir(),'riviera-'))],
  timeout:90000
});
try {
  const errors=[];
  const page=await app.firstWindow({timeout:90000});
  page.setDefaultTimeout(180000);
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,600))});
  const version=await app.evaluate(({app})=>app.getVersion());
  assert.equal(version,JSON.parse(readFileSync('package.json','utf8')).version);
  await page.waitForSelector('#panel.home');
  assert.equal(await page.locator('button').last().innerText(),'QUIT');
  console.log('Packaged game opened',version,await page.title());
  await page.keyboard.press('Enter');
  await page.waitForSelector('#panel.venues');
  const active=()=>page.locator('#choices button.active').textContent();
  assert.match(await active(),/^Start/);
  await page.keyboard.press('ArrowRight');
  assert.match(await active(),/^Race setup/);
  await page.keyboard.press('Enter');
  await page.waitForSelector('#panel.raceSetup');
  await page.keyboard.press('ArrowDown');
  assert.match(await active(),/^Time trial/);
  await page.keyboard.press('Enter');
  await page.waitForSelector('#hud');
  await page.keyboard.press('t');
  await page.waitForSelector('#grip');
  assert.equal(await page.locator('#rubber em').count(),4);
  await page.keyboard.press('Escape');
  await page.waitForSelector('#panel.pause');
  async function click(name){
    await page.evaluate(value=>{
      const button=Array.from(document.querySelectorAll('#choices button')).find(node=>node.textContent.startsWith(value));
      if(!button)throw Error('Missing '+value);
      button.click();
    },name);
  }
  await click('Main menu');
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
  await click('Race');await click('Race setup');await click('Race weekend');
  await click('Race distance');
  await click('Start race');
  if(await page.locator('#film.intro').count())await page.keyboard.press('Enter');
  await page.waitForSelector('#hud');
  assert.match(await page.locator('#laps').textContent(),/9/);
  await page.keyboard.press('Escape');
  await click('Pit strategy');
  await click('Request stop');
  await page.waitForSelector('#hud');
  await page.keyboard.press('Escape');
  await click('Pit strategy');
  assert.match(await page.locator('#choices').textContent(),/Cancel stop/);
  console.log('9-lap weekend grid and pit request passed on Windows.');
  await click('Back');
  await click('Main menu');
  await click('Series');await click('Championship');
  await page.waitForSelector('#calendar');
  assert.equal(await page.locator('.calendarEntry').count(),6);
  await click('Start season');
  await click('Race weekend');
  await page.waitForSelector('#panel.round');
  await click('Start race');
  if(await page.locator('#film.intro').count())await page.keyboard.press('Enter');
  await page.waitForSelector('#hud');
  await page.waitForSelector('#projection');
  assert.match(await page.locator('#liveRank').textContent(),/P[1-7]/);
  await page.keyboard.press('Escape');
  await click('Championship');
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
  await page.waitForSelector('#film.intro:not([hidden]), #hud:not([hidden])');
  if(await page.locator('#film.intro').isVisible())await page.keyboard.press('Enter');
  await page.waitForSelector('#hud');
  assert.equal(await page.locator('#field').textContent(),'/ 5');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#panel.pause');
  await click('World Tour');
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
  await click('Race setup');
  await click('Time trial');
  await page.waitForSelector('#hud');
  console.log('Windows changed circuit, livery and chassis, then began an alpine time trial.');
  await page.keyboard.press('Escape');
  await click('Main menu');
  assert.equal(await page.locator('#panel.home #choices button:first-child i').textContent(),'Col du Vent');
  await click('Race');
  await click('Sirocco Park');
  await click('Race setup');
  await click('Conditions');
  await click('Time trial');
  await page.waitForSelector('#hud');
  console.log('Windows loaded Sirocco Park in night rain.');
  await page.keyboard.press('Escape');
  await click('Main menu');
  assert.equal(await page.locator('#panel.home #choices button:first-child i').textContent(),'Sirocco Park');
  await click('Race');
  // Use the live HUD after the first rendered frame, without waiting for a
  // countdown or a timed drive on a software GPU.
  for(const course of ['Canyon Flight','Frostfjord']){
    await click(course);
    assert.equal(await page.locator('#survey strong').textContent(),course);
    await click('Start');
    await page.waitForSelector('#flightHUD #flightPlace');
    assert.match(await page.locator('#flightPlace').textContent(),/Lap 1/);
    await page.keyboard.press('Escape');
    await page.waitForSelector('#panel.skyPause');
    await click('Leave event');
    await page.waitForSelector('#panel.hangar');
    await click('Back');await page.waitForSelector('#panel.venues');
    assert.equal(await page.locator('#survey strong').textContent(),course);
    console.log('Windows started and exited the '+course+' grid.');
  }
  await click('Back');
  await page.waitForSelector('#panel.home');
  assert.equal(await page.locator('#panel.home #choices button:first-child i').textContent(),'Last race · Frostfjord');

  await click('Race');await click('Earthrise');await click('Race setup');
  if(/Distance\s*1\s*lap/i.test(await page.locator('#choices').textContent()))await click('Distance');
  await click('Start event');
  await page.waitForSelector('#orbitHUD #orbitPlace');
  assert.match(await page.locator('#orbitPlace').textContent(),/Earthrise\s*P[1-5]\s*\/\s*5\s*Lap 1\s*\/\s*3/i);
  assert.equal(await page.locator('#orbitProgress em').count(),3);
  await page.keyboard.press('Escape');
  await click('Leave event');
  await page.locator('#choices button').filter({hasText:/^Start event/}).waitFor();
  await click('Back');await click('Back');
  await page.waitForSelector('#panel.home');
  assert.equal(await page.locator('#panel.home #choices button:first-child i').textContent(),'Last race · Earthrise');
  const road=await page.evaluate(()=>JSON.parse(localStorage.getItem('riviera-08')).settings.venue);
  assert.equal(road,'dune');
  console.log('Windows opened the three-lap Earthrise grid and restored the previous road circuit.');
  await click('Race');await click('Borealis Sound');await click('Race setup');
  await page.waitForSelector('#panel.hangar');
  assert.match(await page.locator('#choices').textContent(),/5 cars/);
  await click('Conditions');
  await click('Distance');
  await click('Start event');
  await page.waitForSelector('#diveHUD #divePlace');
  assert.match(await page.locator('#divePlace').textContent(),/Borealis Sound.*P[1-5].*Lap 1.*3/);
  await page.keyboard.press('Escape');
  await click('Leave event');
  await page.waitForSelector('#panel.hangar');
  await click('Back');await click('Back');
  await page.waitForSelector('#panel.home');
  assert.equal(await page.locator('#panel.home #choices button:first-child i').textContent(),'Last race · Borealis Sound');
  console.log('Windows opened the Borealis Sound grid and returned to the main menu.');
  assert.deepEqual(errors,[]);
  console.log('Time trial, tyre telemetry and pause passed on Windows.');
} finally {
  await app.close();
}
