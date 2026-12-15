// Review two full time trial laps using the real UI and simulation.
import {build} from 'esbuild';
import {chromium} from 'playwright-core';
import {readFileSync as file} from 'node:fs';
import assert from 'node:assert/strict';
const js=file('src/main.js','utf8').replace("import {createGraphics} from './graphics.js';", `
import {createTrack} from './track.js';
function createGraphics(el,settings){
  const track=createTrack(null,settings.venue);
  track.setLights=()=>{};
  return {renderer:{domElement:el,getContext:()=>null},track,draw(){},updateSettings(){},dispose(){}};
}
`);
const timing=`
window.simulate=wing=>{
  const bot=new Benchmark();
  const goal=session.laps.length+1;
  session.countdown=0;
  settings.frontWing=wing;
  for(let i=0;i<12000&&session.laps.length<goal;i++){
    const input=bot.control(session);
    input.setup=settings;
    session.tick(input,audio);
    lab.tick(session);
  }
  lab.hud(session);
  return {laps:session.laps,valid:session.lapValid};
};
`;
const bundle=await build({stdin:{contents:js+timing,resolveDir:process.cwd()+'/src'},bundle:true,write:false});
const html=file('dist/index.html','utf8').replace(/<meta http-equiv=.*?>/,'')
  .replace(/<script>[\s\S]*<\/script>/,()=>'<script>'+bundle.outputFiles[0].text+'</script>');
const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',args:['--no-sandbox']});
try{
  const page=await browser.newPage({viewport:{width:1280,height:720}});
  page.setDefaultTimeout(30000);
  const errors=[];
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
  await page.route('**/*',r=>r.fulfill({contentType:'text/html',body:html}));
  await page.goto('http://localhost/analysis');
  await page.waitForSelector('#panel.home');
  const click=name=>page.evaluate(name=>[...document.querySelectorAll('#choices button')].find(b=>b.textContent.startsWith(name)).click(),name);
  await click('Race');await click('Port Azur');await click('Race setup');await click('Conditions');
  await click('Time trial');
  await page.waitForSelector('#hud');
  for(let count=1;count<=2;count++){
    if(count===2){
      await page.keyboard.press('Escape');
      await click('Restart');
    }
    const r=await page.evaluate(wing=>window.simulate(wing),count===1?3:8);
    assert.equal(r.laps.length,1);
    assert.deepEqual(r.valid,[true]);
  }
  await page.keyboard.press('Escape');
  await click('Lap analysis');
  await page.waitForSelector('#labScrub');
  assert.match(await page.locator('#labReadout').textContent(),/Prior best/);
  await page.screenshot({path:'dist/lab.jpg',quality:96});
  const start=await page.locator('#labMetres').textContent();
  await click('Inspect');
  assert.notEqual(await page.locator('#labMetres').textContent(),start);
  await click('Section');
  await click('Ghost');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#panel.pause');
  await page.reload();
  await page.waitForSelector('#panel.home');
  // The last race should still be the same time trial after restarting.
  await page.keyboard.press('Enter');
  await page.waitForSelector('#panel.venues');
  assert.match(await page.locator('#choices button.active').textContent(),/^Port Azur/);
  await page.keyboard.press('Enter');
  assert.match(await page.locator('#choices button.active').textContent(),/^Start Time trial/);
  await page.keyboard.press('Enter');
  await page.waitForSelector('#hud');
  assert.ok(await page.locator('#laps').isHidden());
  await page.keyboard.press('Escape');
  await click('Lap analysis');
  await page.waitForSelector('#labScrub');
  assert.match(await page.locator('#choices').textContent(),/GhostOff/);
  assert.deepEqual(errors,[]);
  console.log('Two clean laps, analysis, inspection, controls, storage and reload passed.');
}finally{await browser.close()}
