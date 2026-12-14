import { chromium } from 'playwright-core';
import {readFileSync} from 'node:fs';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';

const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--no-sandbox']});
try {
  const page=await browser.newPage({viewport:{width:1280,height:720}});
  const errors=[];
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text());console.log(m.type(),m.text().slice(0,500))});
  page.on('pageerror',e=>{errors.push(e.message);console.log(e)});
  page.on('request',r=>{if(!r.url().startsWith('file:')&&!r.url().startsWith('data:'))errors.push('network request '+r.url())});
  await page.setContent(readFileSync(resolve('dist/index.html'),'utf8'));
  await page.waitForSelector('#panel.home',{timeout:60000});
  const shot=async(name)=>{
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
    await page.screenshot({path:'/tmp/'+name+'.jpg',quality:94,timeout:60000});
    console.log('captured',name);
  };
  const key=k=>page.keyboard.press(k);
  await shot('apex-menu');
  await key('Enter');
  await page.keyboard.down('w');
  await shot('apex-start');
  await page.waitForSelector('#signals[hidden]',{state:'attached',timeout:145000});
  await page.waitForFunction(()=>Number(document.querySelector('#speed').textContent)>50,null,{timeout:90000});
  await shot('apex-cockpit');
  await key('c');
  await shot('apex-chase');
  await page.keyboard.up('w');
  await key('Escape');
  await shot('apex-pause');
  await key('ArrowDown');await key('ArrowDown');await key('Enter');
  await shot('apex-settings');
  await key('ArrowLeft');
  await key('Escape');
  for(let i=0;i<4;i++)await key('ArrowDown');
  await key('Enter');
  await key('ArrowDown');await key('Enter');
  assert.ok(await page.locator('#hud').isVisible());
  await page.waitForFunction(()=>document.querySelector('#laps').hidden);
  assert.deepEqual(errors,[]);
} finally{await browser.close()}
