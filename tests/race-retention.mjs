// Exercise the road HUD, recorder, pause menu and timing loop on one real
// renderer. Track individual retired objects independently of heap size.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {build} from 'esbuild';
import {chromium} from 'playwright-core';

const source=readFileSync('src/main.js','utf8')+`
import {createSeason} from './championship.js';
import {recentLapLimit} from './session.js';
const retired=[];
let renderer;
function watch(label){
  const {race}=session,{pixels,swept}=race.surface;
  const resources={session,race,pixels:pixels.buffer,swept:swept.buffer,
    recording,frames:recording.frames.buffer,replay:recording.replay,
    snapshot:recording.surfaces[0].pixels.buffer};
  for(const [key,value] of Object.entries(resources)){
    retired.push({label:label+' '+key,ref:new WeakRef(value)});
  }
}
function click(name){
  const button=[...commands.children].find(b=>b.textContent.startsWith(name));
  if(!button||el('panel').hidden)throw Error('Missing button '+name);
  button.click();
}
function leaveToHome(){
  click('Main menu');
  if(mode!=='leaveRace'||selected!==0)throw Error('Expected Stay');
  click('Stay');
  if(mode!=='pause'||commands.children[selected].textContent!=='Main menu')throw Error('Lost pause focus');
  click('Main menu');
  click('Leave for Main menu');
  if(mode!=='home')throw Error('Did not return home');
}
window.check={
  liveTitle(){
    renderer=g.renderer;
    season=createSeason(3,3,'wet');
    start(false,true,'race',0);
    session.countdown=0;
    frame();
    watch('championship');
    return el('liveLabel').textContent;
  },
  solo(){
    // Radio off makes sure a later engineer update cannot mask a leak.
    settings.radio=false;
    pause();
    leaveToHome();
    start(true,true);
    session.countdown=0;
    for(let i=0;i<8;i++)frame(100);
    return mode==='drive'&&el('projection').hidden&&session.solo;
  },
  replay(){
    pause();
    click('Instant replay');
    frame();
    return mode==='film'&&film.kind==='replay'&&film.time>0&&
      !!el('film').querySelector('.raceMap canvas')&&
      recording.replay.surface!==session.race.surface;
  },
  restart(n){
    // The first restart leaves the active replay. Following restarts
    // exercise the normal pause and rebuild path without visiting Home.
    if(mode==='film')stopFilm();else pause();
    watch('restart '+n);
    click('Restart');
    frame();
    return mode==='drive'&&session.solo&&session.countdown>0;
  },
  records(practice){
    watch(practice?'time trial':'last restart');
    start(true,true,practice?'practice':undefined,practice?0:null);
    const s=session;
    s.countdown=0;
    // Fill the window between frames, then let the normal game loop
    // cross an invalid and a valid timing line and update saved records.
    let distance=85,time=1;
    s.race.step=()=>{s.player.s=distance;s.race.time=time};
    for(let n=0;n<=recentLapLimit;n++){
      distance=85+n*s.track.length;
      time=1+n*60;
      s.tick({});
      lab.tick(s);
    }
    function finish(seconds,invalid){
      s.player.invalidLap=invalid;
      distance=85+(s.completedLaps+1)*s.track.length;
      time+=seconds;
      frame(9);
      return best??null;
    }
    const invalid=finish(41,true),valid=finish(practice?54:55,false);
    const saved=JSON.parse(localStorage.getItem(prefs));
    return {invalid,valid,record:saved.records[surface()],practice:saved.season.practice};
  },
  home(){
    watch('practice');
    pause();
    leaveToHome();
    frame();
    return mode==='home'&&renderer===g.renderer&&!renderer.getContext().isContextLost();
  },
  retained:()=>retired.filter(o=>o.ref.deref()).map(o=>o.label)
};
`;
const bundle=await build({stdin:{contents:source,resolveDir:process.cwd()+'/src'},bundle:true,write:false});
const html=readFileSync('src/index.html','utf8').replace(/<meta http-equiv=.*?>/,'')
  .replace('<!--bundle-->',()=>'<script>'+bundle.outputFiles[0].text+'</script>');
const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',
  args:['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-dev-shm-usage']});
try{
  const page=await browser.newPage({viewport:{width:480,height:270}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',r=>r.fulfill({contentType:'text/html',body:html}));
  await page.addInitScript(()=>{
    const settings={wet:true,volume:0,music:0,radio:true,preset:0,films:false};
    localStorage.setItem('riviera-08',JSON.stringify({settings}));
    const queue=[];
    let now=1000;
    performance.now=()=>now;
    window.requestAnimationFrame=cb=>queue.push(cb);
    window.frame=(ms=20)=>{
      now+=ms;
      for(const callback of queue.splice(0))callback(now);
    };
  });
  await page.goto('http://localhost/race-retention');
  await page.evaluate(async()=>{await document.fonts.ready;frame(0)});
  assert.deepEqual(errors,[]);
  const cdp=await page.context().newCDPSession(page);
  async function collected(){
    await cdp.send('HeapProfiler.collectGarbage');
    assert.deepEqual(await page.evaluate(()=>check.retained()),[]);
  }
  assert.equal(await page.evaluate(()=>check.liveTitle()),'Live title');
  assert.ok(await page.evaluate(()=>check.solo()));
  await collected();
  assert.ok(await page.evaluate(()=>check.replay()));
  for(let i=1;i<=20;i++){
    assert.ok(await page.evaluate(n=>check.restart(n),i));
    if(i===1||i%5===0)await collected();
  }
  assert.deepEqual(await page.evaluate(()=>check.records(false)),{invalid:null,valid:55,record:55,practice:null});
  assert.deepEqual(await page.evaluate(()=>check.records(true)),{invalid:55,valid:54,record:54,practice:54});
  assert.ok(await page.evaluate(()=>check.home()));
  await collected();
  assert.deepEqual(errors,[]);
  console.log('One renderer, wet championship, solo, replay, 20 restarts and Home. Retired races and buffers collected. Records preserved after rollover.');
}finally{await browser.close()}
