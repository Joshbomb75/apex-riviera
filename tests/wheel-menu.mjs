// Test the complete UI and real race loop with a simulated wheel. Replace only
// the 3D renderer to keep the time-dependent control sequence independent of GPU speed.
import {build} from 'esbuild';
import {chromium} from 'playwright-core';
import {readFileSync as file} from 'node:fs';
import assert from 'node:assert/strict';
const js=file('src/main.js','utf8').replace("import {createGraphics} from './graphics.js';", `
import {createTrack} from './track.js';
function createGraphics(el,settings){
  const track=createTrack(null,settings.venue);
  track.setLights=()=>{};
  return {renderer:{domElement:el},track,draw(){},updateSettings(){},dispose(){}};
}
`);
const bundle=await build({stdin:{contents:js,resolveDir:process.cwd()+'/src'},bundle:true,write:false});
const html=file('dist/index.html','utf8').replace(/<meta http-equiv=.*?>/,'')
  .replace(/<script>[\s\S]*<\/script>/,()=>'<script>'+bundle.outputFiles[0].text+'</script>');
const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',args:['--no-sandbox']});
try{
  const page=await browser.newPage({viewport:{width:1280,height:720}});
  page.setDefaultTimeout(30000);
  const errors=[];
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
  await page.route('**/*',r=>r.fulfill({contentType:'text/html',body:html}));
  await page.addInitScript(()=>{
    localStorage.setItem('riviera-06',JSON.stringify({settings:{wet:false,films:false,manual:true,volume:0},records:{'azur-dry':84.123}}));
    let receive,enabled=false;
    window.sent=[];window.consent=[];window.allow=false;
    window.sample={name:'Rig <axis>',connected:true,axes:[0,1,1],buttons:[false,false],ffb:true,active:false};
    window.rivieraWheel={native:true,subscribe:f=>receive=f,enable:on=>enabled=on,force:n=>window.sent.push(n),
      confirm:async n=>{window.consent.push(n);return window.allow},revoke:()=>window.consent.push(0)};
    // Provide a fresh mock bridge sample before each game poll. A timer
    // starved by a slow CI frame can look like a disconnected wheel.
    function sample(){
      if(enabled)receive(window.sample);
      requestAnimationFrame(sample);
    }
    requestAnimationFrame(sample);
  });
  const click=async name=>page.locator('#choices button').filter({hasText:new RegExp('^'+name)}).first().click();
  const open=async()=>{
    await page.goto('http://localhost/render');
    await page.waitForSelector('#panel.home');
    await click('Settings');await click('Steering wheel');
  };
  await open();
  await click('Input source');
  await page.waitForFunction(()=>document.querySelector('#wheelName')?.textContent==='Rig <axis>');
  assert.equal(await page.locator('#wheelName axis').count(),0);
  await click('Calibrate');
  for(const [axes,buttons] of [[[0,1,1]],[[-1,1,1]],[[1,1,1]],[[0,-1,1]],[[0,1,-1]],[[0,1,1],[true,false]],[[0,1,1],[false,true]]]){
    await page.evaluate(([axes,buttons])=>Object.assign(window.sample,{axes,buttons:buttons||[false,false]}),[axes,buttons]);
    await page.waitForTimeout(80);
    await click('Capture');
  }
  await page.waitForSelector('#panel.wheel');
  await page.waitForFunction(()=>document.querySelector('#wheelStatus')?.textContent==='Calibrated');
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('riviera-08')));
  assert.equal(saved.records['azur-dry'],84.123);
  assert.equal(saved.settings.wheelProfile.downshift,1);
  await click('Force feedback');
  await click('Cancel');
  assert.equal(await page.locator('#forceLevel').textContent(),'Off');
  await click('Force feedback');
  await click('Enable 2.5%');
  assert.equal(await page.locator('#forceLevel').textContent(),'Off');
  assert.deepEqual(await page.evaluate(()=>window.consent),[.25,0]);
  await page.evaluate(()=>window.allow=true);
  await click('Force feedback');
  await click('Enable 2.5%');
  assert.equal(await page.locator('#forceLevel').textContent(),'2.5%');
  if(process.env.CAPTURE)await page.screenshot({path:'/tmp/wheel-menu.jpg'});
  assert.deepEqual(await page.evaluate(()=>window.sent),[]);
  await click('Back');await click('Back');
  await click('Race');await click('Port Azur');await click('Race setup');await click('Time trial');
  await page.evaluate(()=>Object.assign(window.sample,{axes:[.15,-1,1],buttons:[false,false]}));
  await page.waitForFunction(()=>window.sent.some(n=>Math.abs(n)>0));
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(()=>window.sent.at(-1)),null);
  await click('Resume');
  await page.waitForFunction(()=>window.sent.at(-1)!==null);
  await page.evaluate(()=>window.sample.connected=false);
  await page.waitForSelector('#panel.pause');
  assert.match(await page.locator('#note').textContent(),/Wheel disconnected/);
  assert.equal(await page.evaluate(()=>window.sent.at(-1)),null);
  assert.deepEqual(await page.evaluate(()=>window.consent),[.25,0,.25,0]);
  await open();
  await page.waitForFunction(()=>document.querySelector('#wheelStatus')?.textContent==='Calibrated');
  assert.equal(await page.locator('#forceLevel').textContent(),'Off');
  assert.deepEqual(errors,[]);
  console.log('Wheel setup, save migration, motor consent, driving, pause, cable loss and restart passed.');
} finally {await browser.close()}
