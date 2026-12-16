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
  console.log('app:',await page.title(),await page.locator('button').allTextContents());
  assert.equal(await page.locator('#choices button').last().innerText(),'QUIT');
  await page.screenshot({path:'/tmp/apex-desktop.jpg',quality:95,timeout:90000});
  await page.keyboard.press('F11');
  await page.keyboard.press('Enter');
  await page.waitForSelector('#panel.venues:not([data-ready])');
  await page.keyboard.press('Enter');
  await page.waitForSelector('#panel.venues[data-ready]');
  await page.keyboard.press('Enter');
  await page.waitForSelector('#film.intro',{timeout:50000});
  await page.keyboard.press('Enter');
  await page.waitForSelector('#hud',{timeout:50000});
  await page.keyboard.press('Escape');
  await page.waitForSelector('#panel.pause',{timeout:50000});
  console.log('desktop checks passed');
  assert.deepEqual(errors,[]);
} finally {await app.close()}
