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
window.inspect=()=>({mode,settings,next:session.nextCompound,stage:session.stage,weather:session.weather});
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
  await click('Race weekend');
  await click('Race weather');
  await click('Race weather');
  await click('Race distance');
  assert.match(await page.locator('#choices').textContent(),/Changing/);
  await click('Start race');
  await page.waitForSelector('#weather');
  assert.match(await page.locator('#weather').textContent(),/Rain in/);
  assert.equal(await page.evaluate(()=>inspect().settings.distance),9);
  await page.keyboard.press('Escape');
  await click('Pit strategy');
  assert.match(await page.locator('#extra').textContent(),/Forecast/);
  await click('Next tyres');
  await click('Next tyres');
  assert.equal(await page.evaluate(()=>inspect().next),'Wet');
  await click('Request stop');
  await page.waitForSelector('#hud');
  await page.keyboard.press('Escape');
  await click('Main menu');
  await click('Grand Prix');
  await page.waitForSelector('#hud');
  assert.equal(await page.locator('#weather').isVisible(),false);
  assert.deepEqual(errors,[]);
  console.log('Race weekend, changing skies, forecast, strategy selection and return to fixed conditions passed.');
}finally{await browser.close()}
