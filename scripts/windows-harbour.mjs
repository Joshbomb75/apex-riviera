// Windows CI smoke for the extracted 4.16.6 download. Run from the checkout
// root after verifying the ZIP and expanding it into windows-check.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {extractFile} from '@electron/asar';
import {launchArchive} from '../tests/launch-archive.mjs';

const version='4.16.6';
const root=resolve('windows-check');
const archive=resolve(root,'resources/app.asar');
assert.equal(JSON.parse(readFileSync('package.json','utf8')).version,version);
assert.equal(JSON.parse(extractFile(archive,'package.json')).version,version);
assert.deepEqual(JSON.parse(execFileSync(resolve(root,'resources/wheel.exe'),['--self-test'],{timeout:10000})),{selfTest:true});
console.log('Packaged version and DirectInput self-test passed.');

const app=await launchArchive(resolve(root,'Apex Riviera.exe'));
try {
  const {page}=app,errors=[];
  page.setDefaultTimeout(30000);
  page.on('pageerror',e=>errors.push(e.message.slice(0,400)));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,400))});
  page.on('crash',()=>errors.push('Renderer crashed'));

  // Home exists under the opening. Do not send input until its cover has
  // gone and the menu is interactive. Reduced motion may bypass the cover.
  await page.waitForFunction(()=>{
    const q=s=>document.querySelector(s);
    const home=q('#panel.home:not([hidden])');
    return !!(q('#hearRoad,#silentRoad,#arrival button,#recovery[open]')||
      (home&&!home.inert&&q('#loading[hidden]')&&!q('#arrival,html[data-arrival]')&&
       q('#choices button.active:enabled:not([hidden])')));
  },null,{timeout:180000,polling:200});
  assert.equal(await page.locator('#hearRoad,#silentRoad,#arrival button,#recovery[open]').count(),0,
    'Unexpected opening choice or graphics recovery');
  assert.ok(page.url().endsWith('/resources/app.asar/index.html'));
  assert.equal(await page.evaluate(()=>typeof window.require),'undefined');
  assert.match(await page.locator('#version').textContent(),/^4\.16\.6\s*\/\s*RIVIERA$/);
  const campaign=page.locator('#panel.home #choices button.active:enabled .menuLabel');
  await campaign.waitFor({state:'visible'});
  assert.equal(await campaign.textContent(),'Campaign');
  console.log('Extracted Windows 4.16.6 reached Home automatically with Campaign selected.');

  // A single fresh confirmation must enter the actual harbour lesson.
  // The waiting grid does not need acceleration, a controller or a timer.
  await page.keyboard.press('Enter');
  await page.waitForFunction(()=>{
    const q=s=>document.querySelector(s);
    return !!(q('#loading[hidden]')&&q('#panel[hidden]')&&q('#hud:not([hidden])')&&
      q('#hud #map')?.getAttribute('aria-label')==='Port Azur circuit map'&&
      /Marchi/i.test(q('#hud #coach.lesson:not([hidden])')?.textContent||''));
  },null,{timeout:90000,polling:200});
  await page.locator('#hud #coach').waitFor({state:'visible'});
  assert.match(await page.locator('#hud #field').textContent(),/^\/\s*2$/);
  assert.deepEqual(errors,[]);
  console.log('One confirmation entered the two-car Port Azur first drive against Marchi.');
} finally {
  await app.close();
}
