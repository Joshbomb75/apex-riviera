// Play the real WebGL game through its menus. Override the animation clock
// so a software renderer can run all 120 Hz physics ticks between captures.
// The extra frames at each view refresh reflections and temporal history.
import {chromium} from 'playwright-core';
import {build} from 'esbuild';
import {mkdirSync,readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const output=process.env.SHOTS||'dist/driver';
mkdirSync(output,{recursive:true});
const code=readFileSync('src/main.js','utf8')
  .replaceAll('requestAnimationFrame(loop)','window.frame=loop')
  .replace('const dt=Math.min(delta,.125);','const dt=Math.min(delta,60);')+
  '\nwindow.stepFrame=t=>window.frame(last+1000*t);window.state=()=>mode;';
const bundle=await build({stdin:{contents:code,resolveDir:process.cwd()+'/src'},bundle:true,write:false});
const html=readFileSync('dist/index.html','utf8').replace(/<meta http-equiv=.*?>/,'')
  .replace(/<script>[\s\S]*<\/script>/,()=>'<script>'+bundle.outputFiles[0].text+'</script>');
const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',
  args:['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-dev-shm-usage']});
try{
  const width=Number(process.env.WIDTH)||1280;
  const page=await browser.newPage({viewport:{width,height:Math.round(9*width/16)}});
  const errors=[];
  page.setDefaultTimeout(180000);
  page.on('pageerror',e=>{console.error(e.message);errors.push(e.message)});
  page.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text().slice(-750))});
  await page.route('**/*',r=>r.fulfill({contentType:'text/html',body:html}));
  await page.addInitScript(()=>localStorage.setItem('riviera-08',JSON.stringify({
    settings:{wet:false,films:false,volume:0,preset:4,quality:3,profile5060:false}
  })));
  await page.goto('http://localhost/grid');
  const click=label=>page.locator('#choices button').filter({hasText:new RegExp('^'+label)}).first().click();
  const step=t=>page.evaluate(t=>window.stepFrame(t),t);
  async function capture(name){
    await page.screenshot({path:output+'/'+name+'.jpg',quality:95,animations:'disabled'});
    assert.deepEqual(errors,[]);
    const mode=await page.evaluate(()=>window.state());
    if(['home','hangar','flightHelp','skyResults'].includes(mode)){
      const bounds=await page.locator('.sheet').boundingBox();
      assert.ok(bounds.y>=0&&bounds.y+bounds.height<=page.viewportSize().height,JSON.stringify(bounds));
    }
    console.log(name,mode);
  }
  await page.waitForSelector('#panel.home');
  await capture('home');
  await click('Race');await click('Frostfjord');await click('Race setup');
  await capture('fjord');
  await click('Back');await click('Back');
  await click('Earthrise');await click('Race setup');
  await capture('hangar');await click('Flight controls');await capture('help');
  await page.keyboard.press('Escape');await click('Start Grand Prix');
  await page.waitForFunction(()=>window.state()==='sky');
  await page.keyboard.down('w');
  let t=0;
  for(const [time,name,change] of [[7.7,'seal'],[14.8,'outbound'],[20.5,'turn',true],[31,'earth',true],[36.7,'capture'],[47,'station'],[55,'result']]){
    if(change)await page.keyboard.press('c');
    if(name==='earth')await page.keyboard.press('c');
    await step(time-t-1/60);await step(1/60);t=time;
    await capture(name);
  }
  await page.keyboard.up('w');
  assert.equal(await page.evaluate(()=>window.state()),'skyResults');
  assert.match(await page.locator('#note').textContent(),/personal best/);
}finally{await browser.close()}
