// Windows CI smoke for the extracted 4.16.7 download. Run from the checkout
// root after verifying the ZIP and expanding it into windows-check.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {extractFile} from '@electron/asar';
import {launchArchive} from '../tests/launch-archive.mjs';

const version='4.16.7';
const root=resolve('windows-check');
const archive=resolve(root,'resources/app.asar');
assert.equal(JSON.parse(readFileSync('package.json','utf8')).version,version);
assert.equal(JSON.parse(extractFile(archive,'package.json')).version,version);
assert.deepEqual(JSON.parse(execFileSync(resolve(root,'resources/wheel.exe'),['--self-test'],{timeout:10000})),{selfTest:true});
console.log('Packaged version and DirectInput self-test passed.');

// A regular Playwright evaluation can count as a user gesture. Read the
// opening in the default world without activating the packaged page.
// The window may still be on about:blank when launchArchive attaches.
async function observeOpening(page) {
  const cdp=await page.context().newCDPSession(page);
  const deadline=Date.now()+180000;
  const expression=`(() => {
    const q=s=>document.querySelector(s);
    if(q('#hearRoad,#silentRoad,#arrival button,#recovery[open]'))return {blocked:true};
    const home=q('#panel.home:not([hidden])');
    if(!home||home.inert||!q('#loading[hidden]')||q('#arrival,html[data-arrival]')||
       !q('#choices button.active:enabled:not([hidden])'))return null;
    const marks=name=>performance.getEntriesByName(name,'mark')
      .map(({startTime,detail})=>({startTime,detail}));
    return {activated:navigator.userActivation.hasBeenActive,
      starts:marks('riviera-pass-start'),ends:marks('riviera-pass-end')};
  })()`;
  try {
    while(Date.now()<deadline) {
      if(page.isClosed())throw Error('Game closed before Home');
      if(page.url().endsWith('/resources/app.asar/index.html')) {
        const {result,exceptionDetails}=await cdp.send('Runtime.evaluate',{
          expression,returnByValue:true,userGesture:false
        });
        assert.ok(!exceptionDetails,'Failed to inspect the packaged opening');
        if(result.value) {
          assert.ok(!result.value.blocked,'Unexpected opening choice or graphics recovery');
          return result.value;
        }
      }
      await delay(200);
    }
    throw Error('Packaged game did not reach Home automatically');
  } finally {
    await cdp.detach();
  }
}

const app=await launchArchive(resolve(root,'Apex Riviera.exe'));
try {
  const {page}=app,errors=[];
  page.setDefaultTimeout(30000);
  page.on('pageerror',e=>errors.push(e.message.slice(0,400)));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,400))});
  page.on('crash',()=>errors.push('Renderer crashed'));

  const {activated,starts,ends}=await observeOpening(page);
  assert.equal(activated,false,'First launch received input before Home');
  assert.equal(starts.length,1,'Expected one automatic audio start');
  assert.equal(ends.length,1,'Expected one natural audio end before Home');
  assert.ok(ends[0].startTime>starts[0].startTime,'Audio end must follow start');
  const start=starts[0].detail,end=ends[0].detail;
  assert.equal(start.state,'running');
  assert.equal(start.rate,24000);
  assert.equal(start.frames,254400);
  assert.equal(start.channels,2);
  assert.equal(start.offset,0);
  assert.equal(start.gain,.7);
  assert.equal(end.stopped,false,'Opening audio stopped early');
  assert.ok(Number.isFinite(start.clock)&&start.clock>=0&&Number.isFinite(end.clock));
  // Allow 10 ms of audio clock rounding. The end callback may
  // arrive late while the first car scene is being prepared.
  const elapsed=end.clock-start.clock;
  assert.ok(elapsed>=start.frames/start.rate-.01,'Opening audio clock ran short');
  console.log('First launch with no input played the full opening automatically.',
    'Stereo 24000 Hz, 254400 frames, zero offset, gain 0.7, natural end.',
    'Audio clock advanced',elapsed.toFixed(3),'s.');
  assert.ok(page.url().endsWith('/resources/app.asar/index.html'));
  assert.equal(await page.evaluate(()=>typeof window.require),'undefined');
  assert.match(await page.locator('#version').textContent(),/^4\.16\.7\s*\/\s*RIVIERA$/);
  const campaign=page.locator('#panel.home #choices button.active:enabled .menuLabel');
  await campaign.waitFor({state:'visible'});
  assert.equal(await campaign.textContent(),'Campaign');
  console.log('Extracted Windows 4.16.7 reached Home automatically with Campaign selected.');

  // A single fresh confirmation must enter the actual harbour lesson.
  // The waiting grid does not need acceleration, a controller or a timer.
  await page.keyboard.press('Enter');
  await page.waitForFunction(()=>{
    const q=s=>document.querySelector(s);
    return !!(q('#loading[hidden]')&&q('#panel[hidden]')&&q('#hud:not([hidden])')&&
      q('#hud #map')?.getAttribute('aria-label')==='Port Azur circuit map'&&
      q('#hud #coach.lesson:not([hidden])')?.firstElementChild?.textContent==='Three turns  /  930 m');
  },null,{timeout:90000,polling:200});
  await page.locator('#hud #coach').waitFor({state:'visible'});
  assert.match(await page.locator('#hud #field').textContent(),/^\/\s*2$/);
  assert.deepEqual(errors,[]);
  console.log('One confirmation entered the two-car Port Azur first drive with the three-turn cue.');
} finally {
  await app.close();
}
