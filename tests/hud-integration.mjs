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
      await click('Leave event');await mode('hangar');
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
      assert.match(await text('#choices button.route:nth-child(3)'),/^Sirocco ParkGrand Prix$/);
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
  assert.deepEqual(errors,[]);
}finally{await browser.close()}
