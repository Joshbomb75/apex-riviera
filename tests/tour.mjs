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
  const saved={settings:{venue:'summit',view:2,wet:true,manual:true,volume:0},records:{'summit-wet':90,'azur-dry':87}};
  await page.addInitScript(data=>localStorage.setItem('riviera-08',JSON.stringify(data)),saved);
  await page.goto('http://localhost/tour');
  await page.waitForSelector('#panel.home');
  const click=name=>page.evaluate(name=>[...document.querySelectorAll('#choices button')].find(b=>b.textContent.startsWith(name)).click(),name);
  const restored=async()=>{
    const {settings,records,track}=await page.evaluate(()=>window.inspect());
    assert.equal(track,'summit');
    assert.deepEqual(records,saved.records);
    for(const [k,v] of Object.entries(saved.settings))assert.equal(settings[k],v);
  };
  await click('Performance test');
  await page.waitForSelector('#panel.single');
  await click('All circuits');
  await page.waitForSelector('#panel.comparison');
  const data=await page.locator('.comparison tbody tr').allTextContents();
  assert.equal(data.length,6);
  assert.equal(data.filter(s=>s.includes('Night rain')).length,3);
  await restored();
  await click('Run again');
  await page.waitForFunction(()=>window.inspect().results?.length===1&&window.inspect().mode==='drive');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#panel.home');
  await restored();
  await click('Settings');
  await click('Keyboard');
  await click('Accelerate');
  await page.keyboard.press('d');
  assert.match(await page.locator('#note').textContent(),/assigned/);
  await click('Accelerate');
  await page.keyboard.press('j');
  await page.reload();
  await page.waitForSelector('#panel.home');
  await click('Settings');
  await click('Driving aids');
  await click('Corner guide');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await click('Time trial');
  await page.waitForSelector('#hud');
  assert.equal(await page.locator('#hint').textContent(),'Hold J to launch');
  await page.keyboard.down('j');
  await page.waitForFunction(()=>document.querySelector('#throttle').style.width!=='0%');
  await page.keyboard.up('j');
  assert.deepEqual(errors,[]);
  console.log('All six timing runs, cancellation and original settings restored.');
}finally{await browser.close()}
