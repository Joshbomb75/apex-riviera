// Use real WebGL loss/restore events and the game's input, saves and simulation.
// Draw into lightweight contexts so a complete seven-course pass can run in CI.
import assert from 'node:assert/strict';
import {readFileSync as read} from 'node:fs';
import {gameScript} from './browser-renderer.mjs';
import {chromium} from 'playwright-core';

const context=`
  const gl=canvas.getContext('webgl2'), loss=gl.getExtension('WEBGL_lose_context');
  window.loss=loss;
  function dispose(){retireCanvas(canvas);loss.loseContext()}
  function draw(){window.draws++}
`;
const road=`
  import {createTrack} from './track.js';
  import {retireCanvas} from './recovery.js';
  export function createGraphics(canvas,settings){
    ${context}
    if(window.interruptLaunch==='roadBlur'){
      window.launchFocused=false;
      Object.defineProperty(document,'hasFocus',{value:()=>window.launchFocused});
      window.dispatchEvent(new Event('blur'));
    }
    const track=createTrack(null,settings.venue);
    const loseOnGrid=window.interruptLaunch==='roadPaint';
    track.setLights=()=>{};
    const preview={select(){},warm(){},draw(){draw();return 'azur-wet'},clear(){}};
    return {renderer:{domElement:canvas,getContext:()=>gl},track,preview,changeCar(){},updateSettings(){},dispose,
      draw(dt,clock,race){
        if(loseOnGrid&&!window.beforeLoss){
          window.beforeLoss={draws,saves:JSON.stringify(Object.entries(localStorage).sort())};
          loss.loseContext();
          return;
        }
        window.pit=race.cars[0].pitRequested;
        draw();
      }};
  }`;
const events=`
  import {retireCanvas} from '../recovery.js';
  export {createFlightGraphics as createOrbitGraphics,createFlightGraphics as createDiveGraphics};
  export function createFlightGraphics(canvas){
    ${context}
    // The renderer can see the loss synchronously. The DOM event comes
    // in a later task, after the swap has received the aborted result.
    const interrupt=()=>{
      window.beforeLoss={draws,saves:JSON.stringify(Object.entries(localStorage).sort())};
      loss.loseContext();
    };
    const prepare=window.interruptLaunch?async ()=>{
      if(window.interruptLaunch==='prepare'){
        interrupt();
        return !gl.isContextLost();
      }
      if(window.interruptLaunch==='blur'){
        window.launchFocused=false;
        Object.defineProperty(document,'hasFocus',{value:()=>window.launchFocused});
        window.dispatchEvent(new Event('blur'));
      }
    }:undefined;
    // Count every draw after the interrupted attempt as a failure.
    function paint(){
      if(window.interruptLaunch==='paint'&&!window.beforeLoss)interrupt();
      else draw();
    }
    return {renderer:{domElement:canvas,getContext:()=>gl},prepare,dispose,draw:paint};
  }`;
const script=await gameScript({road,events});
const css=['style','flight/event','raceMenu'].map(path=>read('src/'+path+'.css','utf8')).join('\n');
const html=read('src/index.html','utf8').replace(/<meta http-equiv=.*?>/,'')
  .replace('<!--style-->',()=>'<style>'+css+'</style>')
  .replace('<!--bundle-->',()=>'<script>'+script+'</script>');
const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',
  args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
try{
  const page=await browser.newPage({viewport:{width:960,height:540}});
  page.setDefaultTimeout(30000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{
    if(!localStorage.getItem('riviera-08'))localStorage.setItem('riviera-08',JSON.stringify({
      settings:{venue:'azur',wheelSource:'DirectInput',chassis:1,livery:5,manual:true,films:false,volume:0,
        view:0,hud:true,telemetry:false,sprintStops:true}
    }));
    window.draws=0;
    window.motor=[];
    window.rivieraWheel={native:true,subscribe(){},enable(v){motor.push(v)},force(){},disarm(){}};
  });
  await page.route('http://localhost/recovery',r=>r.fulfill({body:html,contentType:'text/html'}));
  await page.goto('http://localhost/recovery');
  const click=name=>page.locator('#choices button').filter({hasText:new RegExp('^'+name)}).first().click();
  const save=()=>page.evaluate(()=>localStorage.getItem('riviera-08'));
  for(const name of ['Selector','Port Azur','Col du Vent','Sirocco Park','Canyon Flight','Frostfjord','Earthrise','Borealis Sound']){
    await click('Race');
    if(name!=='Selector'){
      await click(name);
      // A pad press between the last menu poll and the click or while
      // loading must not change the new grid's settings or book a stop.
      const crossing=['Port Azur','Col du Vent','Sirocco Park','Canyon Flight'].includes(name);
      const controls=async()=>{
        const {view,hud,telemetry}=JSON.parse(await save()).settings;
        return {view,hud,telemetry};
      };
      const previous=crossing&&await controls();
      if(crossing)await page.evaluate(async venue=>{
        const buttons=Array.from({length:17},()=>({pressed:false,value:0}));
        const pad={index:0,id:'Grid',connected:true,mapping:'standard',axes:[0,0,0,0],buttons};
        // At Sirocco the receiver disappears during the handoff and
        // returns already held under the same name and slot.
        Object.defineProperty(navigator,'getGamepads',{value:()=>{
          if(venue==='Sirocco Park'&&!document.getElementById('loading').hidden){
            window.gap=true;
            return [null];
          }
          return [pad];
        }});
        window.hold=async (pressed,which=[3,13,14,15])=>{
          for(const i of which)buttons[i]={pressed,value:+pressed};
          await new Promise(requestAnimationFrame);
          await new Promise(requestAnimationFrame);
        };
        await hold(false);
        document.querySelector('button.launch').addEventListener('click',()=>hold(true),{once:true,capture:venue==='Port Azur'});
      },name);
      await page.locator('button.launch').click();
      await page.waitForSelector('body.driving',{state:'attached'});
      if(crossing){
        await page.evaluate(()=>hold(true));
        if(name==='Sirocco Park')assert.equal(await page.evaluate(()=>window.gap),true);
        assert.deepEqual(await controls(),previous,name+' held through loading');
        if(name!=='Canyon Flight')assert.equal(await page.evaluate(()=>window.pit),false,'unwanted pit call');
        await page.evaluate(async()=>{await hold(false);await hold(true)});
        if(name!=='Canyon Flight')assert.equal(await page.evaluate(()=>window.pit),true,'fresh pit call');
        const next=await controls();
        for(const field in next)assert.notEqual(next[field],previous[field],name+' fresh '+field);
        await page.evaluate(async()=>{await hold(false);await hold(true,[14]);await hold(false)});
      }
      if(name==='Canyon Flight'||name==='Borealis Sound'){
        const recent=await page.evaluate(()=>JSON.parse(localStorage.getItem('riviera-last-race')));
        assert.equal(recent.course,name==='Canyon Flight'?'canyon':'dive');
      }
    }
    await page.waitForFunction(()=>draws>0);
    assert.equal(await page.locator('#recovery').isVisible(),false);
    const before=await save();
    await page.evaluate(()=>loss.loseContext());
    await page.waitForSelector('#recovery[open]');
    const frames=await page.evaluate(()=>draws);
    assert.equal(await page.evaluate(()=>motor.at(-1)),false);
    await page.keyboard.press('Escape');
    assert.ok(await page.locator('#recovery').isVisible());
    await page.evaluate(()=>loss.restoreContext());
    await page.waitForFunction(()=>document.querySelector('#recoveryText').textContent.startsWith('Graphics restored'));
    assert.equal(await page.evaluate(()=>draws),frames);
    assert.equal(await save(),before);
    if(name==='Earthrise'){
      // Neither a controller waking up held nor a press made elsewhere
      // should reload the game. A fresh press on either pad still works.
      const result=await page.evaluate(async()=>{
        const frame=()=>new Promise(requestAnimationFrame);
        const pad=(index,down)=>({
          index,id:'Pad',connected:true,mapping:'standard',axes:[0,0,0,0],
          buttons:Array.from({length:17},(_,i)=>({pressed:down&&i===0,value:down&&i===0?1:0}))
        });
        let focused=true,hidden=false,pads=[pad(0,false)];
        Object.defineProperty(document,'hasFocus',{value:()=>focused});
        Object.defineProperty(document,'hidden',{get:()=>hidden});
        Object.defineProperty(navigator,'getGamepads',{value:()=>pads});
        await frame();
        pads.push(pad(1,true));
        await frame();
        pads[1]=pad(1,false);
        await frame();
        pads[1]=null;
        await frame();
        pads[1]=pad(1,true);
        await frame();
        focused=false;
        window.dispatchEvent(new Event('blur'));
        pads[0]=pad(0,true);
        await frame();
        focused=true;
        window.dispatchEvent(new Event('focus'));
        await frame();
        pads[0]=pad(0,false);
        await frame();
        hidden=true;
        document.dispatchEvent(new Event('visibilitychange'));
        pads[0]=pad(0,true);
        hidden=false;
        document.dispatchEvent(new Event('visibilitychange'));
        await frame();
        pads[0]=pad(0,false);
        await frame();
        window.confirmReturn=()=>{pads[0]=pad(0,true)};
        return document.querySelector('#recovery[open] button:enabled')!==null;
      });
      assert.equal(result,true);
    }
    const loaded=page.waitForEvent('load');
    if(name==='Earthrise')await page.evaluate(()=>confirmReturn());
    else if(name==='Selector')await page.locator('#recovery button').click();
    else await page.keyboard.press('Enter');
    await loaded;
    await page.waitForSelector('#panel.home');
    assert.deepEqual(JSON.parse(await save()).settings,JSON.parse(before).settings);
    assert.deepEqual(errors,[]);
    console.log(name,'stopped safely and returned Home');
  }
  const stopped=()=>page.evaluate(()=>({
    loading:!document.getElementById('loading').hidden,
    driving:document.body.classList.contains('driving'),
    painted:draws!==beforeLoss.draws,
    changed:JSON.stringify(Object.entries(localStorage).sort())!==beforeLoss.saves
  }));
  const expected={loading:true,driving:false,painted:false,changed:false};
  const away=async()=>JSON.parse(await save()).settings.venue==='summit'?'Sirocco Park':'Col du Vent';
  for(const stage of ['prepare','paint','roadPaint','roadPending']){
    await click('Race');
    const priorVenue=JSON.parse(await save()).settings.venue;
    const current={azur:'Port Azur',summit:'Col du Vent',dune:'Sirocco Park'};
    await click(stage==='roadPending'?current[priorVenue]:stage==='roadPaint'?await away():'Canyon Flight');
    await page.evaluate(stage=>{window.interruptLaunch=stage},stage);
    if(stage==='roadPending')await page.evaluate(()=>{
      document.querySelector('button.launch').addEventListener('click',()=>{
        window.beforeLoss={draws,saves:JSON.stringify(Object.entries(localStorage).sort())};
        loss.loseContext();
      },{capture:true,once:true});
    });
    await page.locator('button.launch').click();
    await page.waitForSelector('#recovery[open]');
    assert.deepEqual(await stopped(),expected,stage);
    assert.equal(JSON.parse(await save()).settings.venue,priorVenue,stage+' previous circuit');
    await page.evaluate(()=>loss.restoreContext());
    await page.waitForFunction(()=>document.querySelector('#recoveryText').textContent.startsWith('Graphics restored'));
    assert.deepEqual(await stopped(),expected,stage);
    const loaded=page.waitForEvent('load');
    await page.keyboard.press('Enter');
    await loaded;
    await page.waitForSelector('#panel.home');
    assert.deepEqual(errors,[]);
    console.log(stage,'interruption kept the loader visible and the saves intact');
  }
  // The window can stay visible behind another application. Wait for
  // a deliberate resume even if focus was lost before the grid existed.
  for(const stage of ['blur','roadBlur']){
    await click('Race');
    await click(stage==='blur'?'Frostfjord':await away());
    await page.evaluate(stage=>{window.interruptLaunch=stage},stage);
    await page.locator('button.launch').click();
    await page.waitForFunction(()=>window.launchFocused===false&&document.getElementById('loading').hidden);
    if(stage==='roadBlur'){
      const last=await page.evaluate(()=>JSON.parse(localStorage.getItem('riviera-last-race')));
      assert.equal(last.course,JSON.parse(await save()).settings.venue);
    }
    const paused=()=>page.evaluate(()=>document.querySelector('#panel:is(.pause,.skyPause):not([hidden]) button.active')?.textContent.trim());
    assert.match(await paused()??'',/^Resume/);
    await page.evaluate(async()=>{
      window.launchFocused=true;
      window.dispatchEvent(new Event('focus'));
      await new Promise(requestAnimationFrame);
    });
    assert.match(await paused()??'',/^Resume/);
    await page.keyboard.press('Enter');
    await page.waitForSelector('body.driving',{state:'attached'});
    assert.deepEqual(errors,[]);
    console.log(stage,'visible unfocused grid waited for Resume');
    if(stage==='blur'){
      await page.reload();
      await page.waitForSelector('#panel.home');
    }
  }
} finally {await browser.close()}
