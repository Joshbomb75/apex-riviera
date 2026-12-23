// Windows CI smoke for the extracted 4.16.7 download. Run from the checkout
// root after verifying the ZIP and expanding it into windows-check.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {mkdtempSync,readFileSync} from 'node:fs';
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

// A Playwright evaluation may count as a gesture. Observe the default
// world without activating it, including on the first frame after load.
async function observeOpening(page,choice) {
  const cdp=await page.context().newCDPSession(page);
  const deadline=Date.now()+180000;
  const expression=`(() => {
    const q=s=>document.querySelector(s);
    const home=q('#panel.home:not([hidden])');
    const marks=name=>performance.getEntriesByName(name,'mark')
      .map(({startTime,detail})=>({startTime,detail}));
    const ready=!!(home&&!home.inert&&q('#loading[hidden]')&&
      !q('#arrival,html[data-arrival]')&&q('#choices button.active:enabled:not([hidden])'));
    return {ready,blocked:!!q('#hearRoad,#silentRoad,#arrival button,#recovery[open]'),
      system:matchMedia('(prefers-reduced-motion: reduce)').matches?'reduced':'full',
      effective:document.documentElement.dataset.menuMotion,
      saved:ready?(JSON.parse(localStorage.getItem('riviera-08'))?.settings?.menuMotion??'system'):null,
      active:ready?q('#choices button.active .menuLabel')?.textContent:null,
      opening:!!q('#arrival'),visibility:document.visibilityState,focus:document.hasFocus(),
      activated:navigator.userActivation.hasBeenActive,
      starts:marks('riviera-pass-start'),ends:marks('riviera-pass-end')};
  })()`;
  let last,initialSystem;
  try {
    // Context events help distinguish a suspended output from the game
    // deliberately omitting the credit. Only the game marks prove playback.
    const report=({context})=>{
      if(context.contextType==='realtime')
        console.log('Web Audio',context.contextState,context.sampleRate,'Hz');
    };
    cdp.on('WebAudio.contextCreated',report);
    cdp.on('WebAudio.contextChanged',report);
    await cdp.send('WebAudio.enable').catch(()=>console.log('Web Audio events unavailable.'));
    while(Date.now()<deadline) {
      if(page.isClosed())throw Error('Game closed before Home');
      if(page.url().endsWith('/resources/app.asar/index.html')) {
        const {result,exceptionDetails}=await cdp.send('Runtime.evaluate',{
          expression,returnByValue:true,userGesture:false
        });
        assert.ok(!exceptionDetails,'Failed to inspect the packaged opening');
        const {starts,ends,...state}=result.value;
        const line=JSON.stringify({...state,starts:starts.length,ends:ends.length});
        if(line!==last)console.log('Opening observation',180000+Date.now()-deadline,'ms',line);
        last=line;
        assert.ok(!state.blocked,'Unexpected opening choice or graphics recovery');
        assert.equal(state.activated,false,'Input received before Home');
        if(state.effective||state.ready) {
          initialSystem??=state.system;
          if(choice==='system')assert.equal(state.system,initialSystem,'System motion changed during startup');
          assert.equal(state.effective,choice==='full'?'full':state.system,'Unexpected motion mode');
          if(state.effective==='reduced')assert.ok(!state.opening,'Credit shown under Reduced');
          if(state.ready) {
            assert.equal(state.saved,choice,'Unexpected saved menu motion');
            assert.equal(state.active,'Campaign');
            return result.value;
          }
        }
      }
      await delay(200);
    }
    throw Error('Packaged game did not reach Home automatically');
  } finally {
    await cdp.detach();
  }
}

function verifyPass({starts,ends}) {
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
  console.log('Full motion with no input played the full opening automatically.',
    'Stereo 24000 Hz, 254400 frames, zero offset, gain 0.7, natural end.',
    'Audio clock advanced',elapsed.toFixed(3),'s.');
}

async function chooseFull(page) {
  const button=(panel,label)=>page.locator('#panel.'+panel+' #choices button:enabled')
    .filter({has:page.locator('.menuLabel',{hasText:label})});
  await button('home',/^Settings$/).click();
  await button('settings',/^Graphics$/).click();
  const motion=button('display',/^Menu motion$/);
  assert.equal(await motion.locator('i').textContent(),'System · Reduced');
  await motion.focus();
  await page.keyboard.press('ArrowRight');
  assert.equal(await motion.locator('i').textContent(),'Full');
  assert.equal(await page.locator('html').getAttribute('data-menu-motion'),'full');
  assert.equal(await page.locator('#saveWarning').isVisible(),false);
  console.log('Selected Full via Settings, Graphics, Menu motion in the test profile.');
}

const profile=mkdtempSync(resolve(tmpdir(),'riviera-'));
async function checkLaunch(choice) {
  const app=await launchArchive(resolve(root,'Apex Riviera.exe'),[],profile);
  try {
    const {page}=app,errors=[];
    page.setDefaultTimeout(30000);
    page.on('pageerror',e=>errors.push(e.message.slice(0,400)));
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,400))});
    page.on('crash',()=>errors.push('Renderer crashed'));

    const observation=await observeOpening(page,choice);
    const reduced=choice==='system'&&observation.system==='reduced';
    if(reduced) {
      assert.equal(observation.effective,'reduced');
      assert.equal(observation.starts.length,0,'Reduced launch started audio');
      assert.equal(observation.ends.length,0,'Reduced launch ended audio');
      console.log('Windows requested reduced motion. Home appeared without an opening pass.');
    } else {
      assert.equal(observation.effective,'full');
      verifyPass(observation);
    }
    assert.ok(page.url().endsWith('/resources/app.asar/index.html'));
    assert.equal(await page.evaluate(()=>typeof window.require),'undefined');
    assert.match(await page.locator('#version').textContent(),/^4\.16\.7\s*\/\s*RIVIERA$/);
    const campaign=page.locator('#panel.home #choices button.active:enabled .menuLabel');
    await campaign.waitFor({state:'visible'});
    assert.equal(await campaign.textContent(),'Campaign');
    console.log('Extracted Windows 4.16.7 reached Home automatically with Campaign selected.');
    if(reduced) {
      await chooseFull(page);
      assert.deepEqual(errors,[]);
      return 'relaunch';
    }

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
    return 'verified';
  } finally {
    await app.close();
  }
}

const first=await checkLaunch('system');
assert.equal(first==='relaunch'?await checkLaunch('full'):first,'verified');
