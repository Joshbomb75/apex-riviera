// Exercise strategy controls and session isolation without a GPU.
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
import {strikeWing} from './damage.js';
window.lastLap=()=>{session.player.s=session.track.length*(session.totalLaps-1)+200;session.lap=session.totalLaps};
window.cupFlag=()=>{
  session.stage='cup';session.finishTime=123;settings.films=true;
  scoreSeason(session);playFilm('finish')
};
window.contact=()=>strikeWing(session.player,11,.9,session.race.time);
window.inspect=()=>({mode,settings,damage:session.race.damageEnabled,next:session.nextCompound,stage:session.stage,weather:session.weather});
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
  const saved={settings:{wet:true,films:false,volume:0}};
  await page.addInitScript(data=>localStorage.setItem('riviera-08',JSON.stringify(data)),saved);
  await page.goto('http://localhost/strategy');
  await page.waitForSelector('#panel.home');
  const click=name=>page.evaluate(name=>[...document.querySelectorAll('#choices button')].find(b=>b.textContent.startsWith(name)).click(),name);
  await click('Race');await click('Port Azur');await click('Race setup');await click('Sessions');
  await click('Race weather');
  await click('Race weather');
  await click('Race distance');
  await click('Collision damage');
  assert.match(await page.locator('#choices').textContent(),/Changing/);
  await click('Start race');
  await page.waitForSelector('#weather');
  assert.equal(await page.evaluate(()=>inspect().damage),true);
  await page.evaluate(()=>window.contact());
  await page.waitForSelector('#wingHealth');
  assert.match(await page.locator('#weather').textContent(),/Rain in/);
  assert.equal(await page.evaluate(()=>inspect().settings.distance),9);
  await page.keyboard.press('Escape');
  await click('Pit strategy');
  assert.match(await page.locator('#extra').textContent(),/Forecast/);
  assert.match(await page.locator('.wingReport').textContent(),/6.6 s/);
  await click('Front wing');
  assert.match(await page.locator('.wingReport').textContent(),/2.6 s/);
  await click('Front wing');
  for(const [width,height] of [[800,500],[1280,720],[3440,1440]]){
    await page.setViewportSize({width,height});
    const fits=await page.evaluate(()=>{
      const box=q=>document.querySelector(q).getBoundingClientRect();
      const report=box('.wingReport'),commands=box('#choices');
      return report.left>commands.right&&report.right<innerWidth&&report.top>0&&
        report.bottom<box('#footer').top&&commands.bottom<box('#footer').top;
    });
    assert.ok(fits,'strategy layout at '+width);
    if(process.env.SHOTS&&width===1280)await page.screenshot({path:process.env.SHOTS+'/repairs.jpg',quality:95});
  }
  await click('Next tyres');
  await click('Next tyres');
  assert.equal(await page.evaluate(()=>inspect().next),'Wet');
  await click('Request stop');
  await page.waitForSelector('#hud');
  await page.keyboard.press('Escape');
  await click('Main menu');
  await click('Race');await click('Port Azur');await click('Race setup');await click('Grand Prix');
  await page.waitForSelector('#hud');
  assert.equal(await page.locator('#weather').isVisible(),false);
  assert.equal(await page.locator('#wingHealth').isVisible(),false);
  await page.evaluate(()=>lastLap());
  await page.keyboard.press('Escape');
  await click('Pit strategy');
  assert.match(await page.locator('#note').textContent(),/window closed/);
  assert.deepEqual(await page.locator('#choices button').allTextContents(),['Back']);
  await click('Back');
  await click('Resume');
  await page.evaluate(()=>cupFlag());
  const count=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('riviera-08')).cup.length);
  assert.equal(await count(),1);
  await page.keyboard.press('Enter');
  assert.equal(await count(),1);
  // Restoring driver preferences at pause does not reconfigure the race.
  await page.reload();await page.waitForSelector('#panel.home');
  await click('Race');await click('Port Azur');await click('Race setup');
  await click('Field');await click('Grand Prix');await page.waitForSelector('#hud');
  assert.equal(await page.textContent('#field'),'/ 2');
  const resetAndRestart=async()=>{
    await page.keyboard.press('Escape');await click('Settings');
    await click('Restore defaults');await click('Restore defaults');
    await page.keyboard.press('Escape');await click('Restart');
    await page.waitForSelector('#hud');
  };
  await resetAndRestart();
  assert.equal(await page.textContent('#field'),'/ 2');
  await page.keyboard.press('Escape');await click('Main menu');
  await click('Race');await click('Port Azur');await click('Race setup');await click('Sessions');
  await click('Race weather');await click('Race weather');await click('Race distance');
  await click('Start race');await page.keyboard.press('Enter');
  await page.waitForSelector('#hud');await resetAndRestart();
  assert.equal(await page.textContent('#field'),'/ 7');
  assert.equal(await page.textContent('#laps'),'/ 9');
  assert.equal(await page.isVisible('#weather'),true);
  assert.equal(await page.evaluate(()=>inspect().settings.roadCars),2);
  assert.deepEqual(errors,[]);
  console.log('Race weekend, changing skies, forecast, strategy selection and return to fixed conditions passed.');
}finally{await browser.close()}
