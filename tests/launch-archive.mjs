// Exercise the actual launcher with its Node inspector disabled. Attach only to
// the renderer on loopback, using a unique throwaway test profile.
import {chromium} from 'playwright-core';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {once} from 'node:events';
import {setTimeout as delay} from 'node:timers/promises';
import {mkdtempSync} from 'node:fs';
import {resolve} from 'node:path';
import {tmpdir} from 'node:os';

export async function launchArchive(executable, args=[], directory=mkdtempSync(resolve(tmpdir(),'riviera-'))) {
  const portProbe=createServer();
  portProbe.listen(0,'127.0.0.1');
  await once(portProbe,'listening');
  const {port}=portProbe.address();
  portProbe.close();
  await once(portProbe,'close');
  const child=spawn(executable, [
    '--enable-unsafe-swiftshader','--use-angle=swiftshader',
    '--remote-debugging-address=127.0.0.1','--remote-debugging-port='+port,
    '--user-data-dir='+directory,...args
  ],{stdio:'inherit'});
  const exited=once(child,'exit').catch(()=>{});
  let browser,page;
  const close=async()=>{
    if (page && !page.isClosed()) await page.close().catch(()=>{});
    await browser?.close().catch(()=>{});
    await Promise.race([exited,delay(4000,undefined,{ref:false})]);
    if(child.exitCode===null) child.kill();
  };
  try {
    const start=Date.now();
    const url='http://127.0.0.1:'+port;
    while(!browser){
      if(child.exitCode!==null || child.signalCode) throw Error('Launcher exited early');
      if(Date.now()-start>90000) throw Error('Timed out waiting for the packaged game');
      const ready=await fetch(url+'/json/version',{signal:AbortSignal.timeout(1500)}).catch(()=>null);
      // Preserve the native motion setting, even when attaching after startup.
      if(ready?.ok) browser=await chromium.connectOverCDP(url,{timeout:30000,noDefaults:true});
      else await delay(200);
    }
    const [context]=browser.contexts();
    page=context.pages()[0] || await context.waitForEvent('page',{timeout:90000});
    return {page,close};
  } catch (error) {
    await close();
    throw error;
  }
}
