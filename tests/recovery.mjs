// Use real WebGL loss/restore events and the game's input, saves and simulation.
// Draw into lightweight contexts so a complete seven-course pass can run in CI.
import assert from 'node:assert/strict';
import {readFileSync as read} from 'node:fs';
import {build} from 'esbuild';
import {chromium} from 'playwright-core';

const context=`
  const gl=canvas.getContext('webgl2'), loss=gl.getExtension('WEBGL_lose_context');
  window.loss=loss;
  function dispose(){retireCanvas(canvas);loss.loseContext()}
  function draw(){window.draws++}
`;
const {outputFiles}=await build({entryPoints:['src/main.js'],bundle:true,write:false,
  plugins:[{name:'loss-fixture',setup(builder){
    builder.onLoad({filter:/[\\/]src[\\/]graphics\.js$/},()=>({contents:`
      import {createTrack} from './track.js';
      import {retireCanvas} from './recovery.js';
      export function createGraphics(canvas,settings){
        ${context}
        const track=createTrack(null,settings.venue);
        track.setLights=()=>{};
        const preview={select(){},warm(){},draw(){draw();return 'azur-wet'},clear(){}};
        return {renderer:{domElement:canvas},track,preview,changeCar(){},updateSettings(){},dispose,draw};
      }`}));
    builder.onLoad({filter:/[\\/](flight|orbit|dive)[\\/]render\.js$/},()=>({contents:`
      import {retireCanvas} from '../recovery.js';
      export {createFlightGraphics as createOrbitGraphics,createFlightGraphics as createDiveGraphics};
      export function createFlightGraphics(canvas){
        ${context}
        return {renderer:{domElement:canvas},dispose,draw};
      }`}));
  }}]});
const css=['style','flight/event','raceMenu'].map(path=>read('src/'+path+'.css','utf8')).join('\n');
const html=read('src/index.html','utf8').replace(/<meta http-equiv=.*?>/,'')
  .replace('<!--style-->',()=>'<style>'+css+'</style>')
  .replace('<!--bundle-->',()=>'<script>'+outputFiles[0].text+'</script>');
const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',
  args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
try{
  const page=await browser.newPage({viewport:{width:960,height:540}});
  page.setDefaultTimeout(30000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{
    if(!localStorage.getItem('riviera-08'))localStorage.setItem('riviera-08',JSON.stringify({
      settings:{venue:'azur',wheelSource:'DirectInput',chassis:1,livery:5,manual:true,films:false,volume:0}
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
      await page.locator('button.launch').click();
      await page.waitForSelector('body.driving',{state:'attached'});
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
    const loaded=page.waitForEvent('load');
    if(name==='Earthrise'){
      await page.evaluate(()=>Object.defineProperty(navigator,'getGamepads',{value:()=>[
        {connected:true,mapping:'standard',buttons:[{pressed:true}]}]}));
    }else if(name==='Selector')await page.locator('#recovery button').click();
    else await page.keyboard.press('Enter');
    await loaded;
    await page.waitForSelector('#panel.home');
    assert.deepEqual(JSON.parse(await save()).settings,JSON.parse(before).settings);
    assert.deepEqual(errors,[]);
    console.log(name,'stopped safely and returned Home');
  }
} finally {await browser.close()}
