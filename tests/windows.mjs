// Exercise the executable from the extracted download on a Windows runner.
// SwiftShader checks WebGL support without relying on a particular GPU.
import { _electron } from 'playwright-core';
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {mkdtempSync} from 'node:fs';
import {readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';

const app=await _electron.launch({
  executablePath:resolve('windows-check/Apex Riviera.exe'),
  args:['--enable-unsafe-swiftshader','--use-angle=swiftshader',
    '--user-data-dir='+mkdtempSync(resolve(tmpdir(),'riviera-'))],
  timeout:90000
});
try {
  const errors=[];
  const page=await app.firstWindow({timeout:90000});
  page.setDefaultTimeout(180000);
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,600))});
  const version=await app.evaluate(({app})=>app.getVersion());
  assert.equal(version,JSON.parse(readFileSync('package.json','utf8')).version);
  await page.waitForSelector('#panel.home');
  assert.equal(await page.locator('button').last().innerText(),'QUIT');
  console.log('Packaged game opened',version,await page.title());
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await page.waitForSelector('#hud');
  await page.keyboard.press('t');
  await page.waitForSelector('#grip');
  assert.equal(await page.locator('#rubber em').count(),4);
  await page.keyboard.press('Escape');
  await page.waitForSelector('#panel.pause');
  assert.deepEqual(errors,[]);
  console.log('Time trial, tyre telemetry and pause passed on Windows.');
} finally {
  await app.close();
}
