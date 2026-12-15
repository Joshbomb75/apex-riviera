// Drive the benchmark menus with a shortened sample, without relying on a GPU.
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
const frame=Benchmark.prototype.update;
Benchmark.prototype.update=function(){return frame.call(this,4)};
window.inspect=()=>({mode,settings,records,results:tour?.results,track:g.track.id});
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
  const saved={settings:{venue:'summit',view:2,wet:true,manual:true,volume:0,preset:6,goal:90},records:{'summit-wet':90,'azur-dry':87}};
  await page.addInitScript(data=>localStorage.setItem('riviera-08',JSON.stringify(data)),saved);
  await page.goto('http://localhost/tour');
  await page.waitForSelector('#panel.home');
  const click=name=>page.evaluate(name=>[...document.querySelectorAll('#choices button')].find(b=>b.textContent.startsWith(name)).click(),name);
  const restored=async(expected=saved.settings)=>{
    const {settings,records,track}=await page.evaluate(()=>window.inspect());
    assert.equal(track,'summit');
    assert.deepEqual(records,saved.records);
    for(const [k,v] of Object.entries(expected))assert.equal(settings[k],v);
  };
  const key=code=>page.keyboard.press(code);
  const shot=async name=>{if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+'/'+name+'.png'})};
  const csv=async()=>{
    const download=page.waitForEvent('download');
    await click('Export CSV');
    return file(await (await download).path(),'utf8');
  };
  const performanceMenu=async()=>{
    await click('Settings');await click('Graphics');await click('Performance test');
    await page.waitForSelector('#panel.tests');
  };
  await performanceMenu();
  await shot('tests');
  await key('Tab');
  assert.match(await page.locator(':focus').textContent(),/All seven/);
  await key('ArrowDown');
  assert.match(await page.locator(':focus').textContent(),/Road comparison/);
  await key('ArrowUp');
  await key('Shift+Tab');
  assert.match(await page.locator(':focus').textContent(),/Quick sample/);
  await key('Escape');await page.waitForSelector('#panel.display');
  assert.match(await page.locator('button.active').textContent(),/^Performance test/);
  await click('Performance test');
  await click('Quick sample');
  await page.waitForSelector('#panel.single');
  await shot('quick');
  const first=await csv();
  assert.match(first,/Col du Vent.*Night rain/);
  assert.match(first,/T-cam/);
  assert.equal(first.trim().split('\n').length,2);
  await click('Main menu');
  await page.waitForSelector('#panel.home');
  await performanceMenu();
  await click('Last results');
  assert.equal(await csv(),first);
  await click('Road comparison');
  await page.waitForSelector('#panel.comparison');
  const data=await page.locator('.comparison tbody tr').allTextContents();
  await shot('comparison');
  assert.equal((await csv()).trim().split('\n').length,7);
  assert.equal(data.length,6);
  assert.equal(data.filter(s=>s.includes('Night rain')).length,3);
  await restored();
  await click('Run again');
  await page.waitForFunction(()=>window.inspect().results?.length===1&&window.inspect().mode==='drive');
  await key('Escape');await page.waitForSelector('#panel.tests');
  await restored();
  await key('Escape');await page.waitForSelector('#panel.display');
  // An older Balanced save is displayed as High, preserving its budget
  // until the player explicitly changes preset.
  const preset=()=>page.locator('#choices button').first().textContent();
  assert.equal(await preset(),'PresetHigh');
  await click('Advanced');await page.waitForSelector('#panel.advanced');
  assert.match(await page.textContent('#choices'),/Render scale.*Reflections.*Shadows/);
  await key('Escape');await page.waitForSelector('#panel.display');
  assert.equal(await page.locator('button.active').textContent(),'Advanced');
  await restored();
  await key('Home');
  for(const tier of ['Ultra','Ultra+','Low','Medium','High']){
    await key('ArrowRight');
    assert.equal(await preset(),'Preset'+tier);
    assert.match(await page.textContent('#choices'),/Test target90 FPS/);
    if(tier==='Low'){
      await click('Advanced');
      assert.equal(await page.locator('#choices button').count(),2);
      await key('Escape');await key('Home');
    }
  }
  await key('Escape');await page.waitForSelector('#panel.settings');
  await key('Escape');await page.waitForSelector('#panel.home');
  await click('Settings');
  await click('Keyboard');
  await click('Accelerate');
  await page.keyboard.press('d');
  assert.match(await page.locator('#note').textContent(),/assigned/);
  await click('Accelerate');
  await page.keyboard.press('j');
  await click('Reset keys');
  assert.equal(await page.locator('#panel.confirmReset button.active').textContent(),'Keep settings');
  await key('Escape');await key('Escape');
  await click('Restore defaults');
  await shot('confirm');
  await key('Enter');
  await restored({...saved.settings,preset:2});
  await page.reload();
  await page.waitForSelector('#panel.home');
  await click('Settings');
  await click('Driving aids');
  await click('Corner guide');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await click('Race');await key('Enter');await click('Race setup');await click('Time trial');
  await page.waitForSelector('#hud');
  assert.equal(await page.locator('#hint').textContent(),'Hold J to launch');
  await page.keyboard.down('j');
  await page.waitForFunction(()=>document.querySelector('#throttle').style.width!=='0%');
  await page.keyboard.up('j');
  await key('Escape');await click('Main menu');
  await click('Race');
  assert.equal(await page.textContent('#survey strong'),'Col du Vent');
  assert.match(await page.locator('button.active').textContent(),/^Col du Vent/);
  await key('Enter');
  assert.match(await page.locator('button.active').textContent(),/^Start Time trialUnlimited/);
  await key('Enter');await page.waitForSelector('#hud');
  await page.waitForFunction(()=>document.getElementById('laps').hidden);
  await key('Escape');await click('Main menu');await click('Settings');await click('Keyboard');
  await click('Reset keys');await click('Reset keys');
  assert.match(await page.locator('#note').textContent(),/Original bindings/);
  assert.match(await page.locator('#choices button').first().textContent(),/AccelerateW/);
  await key('Escape');await click('Restore defaults');await click('Restore defaults');
  const after=await page.evaluate(()=>window.inspect());
  assert.equal(after.settings.venue,'summit');
  assert.equal(after.settings.manual,false);
  assert.deepEqual(after.records,saved.records);
  assert.deepEqual(errors,[]);
  console.log('All six timing runs, cancellation and original settings restored.');
}finally{await browser.close()}
