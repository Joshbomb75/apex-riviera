import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import { _electron } from 'playwright-core';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
const app=await _electron.launch({
  executablePath:resolve('runtime/linux/electron'),
  args:['--no-sandbox','--ozone-platform=headless','--enable-unsafe-swiftshader',
    '--use-angle=swiftshader','--use-gl=angle','--disable-dev-shm-usage',
    '--user-data-dir='+mkdtempSync(resolve(tmpdir(),'apex-test-')),resolve('dist/app.asar')],
  timeout:40000
});
try{
  const page=await app.firstWindow({timeout:35000});
  const errors=[];
  page.on('console',m=>console.log(m.type(),m.text().slice(0,350)));
  page.on('pageerror',e=>errors.push(e.message));
  await page.waitForSelector('#panel.home',{timeout:90000});
  await page.evaluate(()=>{
    const buttons=Array.from({length:17},()=>({value:0,pressed:false}));
    window.pad={mapping:'standard',buttons,axes:[0,0]};
    Object.defineProperty(navigator,'getGamepads',{value:()=>[window.pad]});
  });
  const tap=async button=>page.evaluate(async i=>{
    const b=window.pad.buttons[i];
    b.pressed=true;
    await new Promise(resolve=>requestAnimationFrame(resolve));
    b.pressed=false;
    await new Promise(resolve=>requestAnimationFrame(resolve));
  },button);
  const open=async label=>{
    const items=page.locator('#choices button');
    const count=await items.count();
    for(let i=0;i<count;i++){
      if((await page.locator('#choices .active').textContent()).startsWith(label)){
        await tap(0);
        return;
      }
      await tap(13);
    }
    assert.fail('Missing gamepad selection '+label);
  };
  await open('Settings');
  await open('Graphics');
  await open('Performance test');
  await page.waitForSelector('#panel.tests');
  await tap(0);
  await page.waitForSelector('#panel.finish',{timeout:75000});
  console.log('Performance test finished');
  await page.screenshot({path:'/tmp/apex-bench04.jpg',quality:94,timeout:90000});
  assert.equal(await page.locator('.scores div').count(),3);
  assert.equal(await page.locator('.timing div').count(),6);
  assert.equal(await page.locator('.history svg').count(),1);
  assert.equal(await page.locator('#heading').textContent(),'Performance');
  assert.equal(await page.locator('#extra').innerText().then(s=>s.includes('NaN')),false);
  await tap(1);
  await page.waitForSelector('#panel.home',{timeout:40000});
  assert.deepEqual(errors,[]);
} finally {await app.close()}
