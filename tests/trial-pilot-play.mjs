// Real menus, fixed-step races and HUD. Only the clock, renderer and
// input devices are controlled. The road driver uses the benchmark pilot.
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {hudGame} from './hud-browser.mjs';
import {leaveFromPause} from './pause-exit.mjs';

const html=await hudGame(`
window.roadLap=wing=>{
  const bot=new Benchmark();
  settings.frontWing=wing;
  for(let i=0;i<30000&&!session.laps.length;i++){
    const input=bot.control(session);
    input.setup=settings;
    session.tick(input,audio);
    lab.tick(session);
  }
  lab.hud(session);
  return {laps:session.laps,valid:session.lapValid};
};
`);
const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',args:['--no-sandbox','--disable-background-networking']});
try{
  const page=await browser.newPage({offline:true,viewport:{width:1280,height:720}});
  const errors=[];
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
  await page.route('**/*',r=>r.fulfill({contentType:'text/html',body:html}));
  await page.addInitScript(()=>{
    if(!localStorage.getItem('riviera-08'))localStorage.setItem('riviera-08',JSON.stringify({settings:{films:true,volume:0,wet:false}}));
    const pad={index:0,id:'Standard',mapping:'standard',connected:true,axes:[0,0,0,0],
      buttons:Array.from({length:17},()=>({value:0,pressed:false}))};
    Object.defineProperty(navigator,'getGamepads',{value:()=>[pad]});
    window.pressPad=i=>{
      for(const pressed of [false,true,false]){
        pad.buttons[i]={pressed,value:Number(pressed)};
        window.advance(.05);
      }
    };
  });
  const click=prefix=>page.evaluate(prefix=>{
    const b=[...document.querySelectorAll('#choices button')].find(b=>!b.disabled&&b.textContent.startsWith(prefix));
    if(!b)throw Error('Missing '+prefix+' on '+window.currentMode());
    b.click();
  },prefix);
  const pad=i=>page.evaluate(i=>window.pressPad(i),i);
  const key=k=>page.keyboard.press(k);
  const mode=id=>page.waitForFunction(id=>window.currentMode?.()===id,id);
  const advance=t=>page.evaluate(t=>window.advance(t),t);
  const text=q=>page.locator(q).textContent();
  const shot=async name=>{
    if(process.env.TRIAL_SHOTS)await page.screenshot({path:process.env.TRIAL_SHOTS+'/'+name+'.png'});
  };
  const setup=async name=>{
    await page.goto('http://localhost/trial');
    await mode('home');
    await click('Race');await click(name);await click('Race setup');
  };
  const slot=()=>page.evaluate(()=>localStorage.getItem('riviera-flight-11'));
  const records=()=>page.evaluate(()=>localStorage.getItem('riviera-trial-canyon-ridge-1'));
  await setup('Canyon Flight');
  await click('Field');await click('Field');
  const gp=await slot();
  await key('ArrowDown');
  await shot('setup');
  assert.equal(await text('button.active'),'Time trial');
  await key('Enter');await mode('film');
  assert.match(await text('#filmSub'),/^Time trial/);
  await advance(.5);await key('Enter');await advance(.2);await mode('sky');
  let frame=await advance(.125);
  assert.equal(frame.count,1);assert.equal(frame.laps,3);
  assert.match(await text('#flightPlace'),/Out lap/);
  await page.evaluate(()=>window.dispatchEvent(new Event('blur')));
  await mode('skyPause');await click('Settings');await key('Escape');await mode('skyPause');
  assert.equal(await slot(),gp);assert.equal(await records(),null);
  await click('Restart');await advance(.1);
  assert.match(await text('#flightPlace'),/Out lap/);
  await page.keyboard.down('w');
  // Another window owns the record lock at the flag. Finishing cannot
  // publish a stale table before that writer releases it.
  await page.evaluate(()=>new Promise((ready,reject)=>{
    navigator.locks.request('riviera-trial-canyon-ridge-1',()=>new Promise(release=>{
      window.releaseTrial=release;
      ready();
    })).catch(reject);
  }));
  const run=await page.evaluate(()=>{
    const labels=new Set();
    for(let i=0;i<360&&window.currentMode()==='sky';i++){
      window.advance(1);
      labels.add(document.querySelector('#flightPlace').textContent);
      if(window.gridRace.finishTime!=null)break;
    }
    const before=localStorage.getItem('riviera-trial-canyon-ridge-1');
    window.releaseTrial();
    return {before,labels:[...labels],laps:window.gridRace.laps,resets:window.gridRace.player.resets};
  });
  await page.keyboard.up('w');
  console.log(run);
  assert.equal(run.before,null);
  await mode('skyResults');
  await shot('finished');
  assert.equal(await text('button.active'),'Retry');
  assert.deepEqual(run.labels,['Out lap','Fly 1/2','Fly 2/2'].flatMap(lap=>
    ['Flight','Descent','Return'].map(part=>'Canyon Flight'+lap+part)));
  for(const [width,height] of [[1680,720],[960,540],[640,540],[320,568],[360,640],[390,780],[1280,720]]){
    await page.setViewportSize({width,height});
    const metrics=await page.evaluate(()=>['.trialReview table','.sectorMap','#choices','#note'].map(q=>{
      const {x,y,right,bottom}=document.querySelector(q).getBoundingClientRect();
      return [x,y,right,bottom].map(Math.round);
    }));
    console.log('Ridge',width,metrics);
    await shot('results'+width);
    assert.ok(await page.locator('#choices button').evaluateAll(bs=>bs.every(b=>b.scrollWidth<=b.clientWidth+1)));
    for(const [l,t,r,b] of metrics)assert.ok(l>=0&&t>=0&&r<=width&&b<=height);
  }
  assert.equal(run.resets,0);assert.equal(run.laps.length,3);
  assert.match(await text('#subtitle'),/Out lap unscored/);
  assert.match(await text('.trialLine'),/Flying 2/);
  assert.equal(await slot(),gp);
  const saved=await records();
  assert.ok(saved);
  const best=Object.values(JSON.parse(saved).records)[0];
  assert.equal(best.time,Math.min(...run.laps.slice(1)));
  for(const index of [2,1]){
    const times=await page.locator('.trialReview tbody td:nth-child(2)').allTextContents();
    const ms=times.map(t=>Number(t.split(':')[0])*60000+Math.round(Number(t.split(':')[1])*1000));
    assert.equal(ms[0],Math.round(run.laps[index]*1000));
    assert.equal(ms.slice(1).reduce((a,b)=>a+b),ms[0]);
    await click('Lap');
  }
  await click('Section');
  assert.match(await text('.sectorMap'),/Flight/);
  await pad(15);
  assert.match(await text('.sectorMap'),/Descent/);
  await shot('section');
  await click('Watch replay');await advance(.125);await key('Escape');await mode('skyResults');
  await page.locator('#choices button').first().click();await mode('sky');await advance(.1);
  assert.match(await text('#flightPlace'),/Out lap/);
  await page.keyboard.down('w');await advance(9);await page.keyboard.up('w');
  assert.ok(await page.evaluate(()=>window.gridRace.player.speed>0));
  await key('Escape');await leaveFromPause(page,click,'Choose circuit');
  await mode('venues');
  assert.match(await text('#panel[data-preview] button.active:focus'),/^Canyon Flight/);
  await key('Enter');await click('Race setup');await mode('raceSetup');
  assert.equal(await text('#panel.trialSetup button.active:focus'),'Time trial');
  await key('Escape');await click('Format');await click('Race setup');await mode('hangar');
  assert.equal(await slot(),gp);assert.equal(await records(),saved);
  await setup('Canyon Flight');
  assert.equal(await text('button.active'),'Time trial');
  assert.match(await text('#note'),/Flying best/);
  await key('Escape');await click('Format');await click('Race setup');
  assert.equal(await slot(),gp);
  await click('Start Grand Prix');await mode('film');
  assert.match(await text('#filmSub'),/^Grand Prix/);
  await advance(.5);await key('Enter');await advance(.2);await mode('sky');frame=await advance(.1);
  assert.equal(frame.laps,1);assert.equal(frame.count,JSON.parse(gp).config.cars);
  assert.doesNotMatch(await text('#flightPlace'),/Out lap/);
  for(const name of ['Port Azur','Col du Vent','Sirocco Park']){
    await setup(name);await click('Time trial');await mode('drive');
    for(const wing of [3,8]){
      if(wing===8){await key('Escape');await click('Restart')}
      const lap=await page.evaluate(wing=>window.roadLap(wing),wing);
      console.log(name,lap);
      assert.deepEqual(lap.valid,[true]);
    }
    await key('Escape');await click('Lap analysis');
    assert.match(await text('#labReadout'),/Prior best/);
    assert.match(await text('.sectorMap'),/Full lap/);
    await pad(15);
    assert.match(await text('.sectorMap'),/Sector 1/);
    for(let i=0;i<3;i++)await key('ArrowRight');
    assert.match(await text('.sectorMap'),/T1 /);
    await key('ArrowDown');
    const start=await text('#labMetres');
    await pad(15);
    assert.notEqual(await text('#labMetres'),start);
    await key('ArrowLeft');
    assert.equal(await text('#labMetres'),start);
    for(const [width,height] of [[1280,720],[1680,720],[960,540],[640,540],[320,568],[360,640],[390,780]]){
      await page.setViewportSize({width,height});
      const box=await page.locator('#labScrub').boundingBox();
      await page.mouse.move(box.x+2,box.y+10);
      await page.mouse.down();
      for(const x of [box.x+box.width-1,box.x+1]){
        await page.mouse.move(x,box.y+10,{steps:3});
        const info=await page.evaluate(()=>{
          const svg=document.querySelector('.sectorMap svg'),arrow=svg.querySelector('.carMark');
          const m=arrow.transform.baseVal.consolidate().matrix;
          const edges=svg.querySelectorAll('path')[1];
          const fraction=Number(document.querySelector('#labScrub').value)/10000;
          const end=edges.getPointAtLength(fraction*edges.getTotalLength());
          const boxes=['.sectorMap','#labTracks','#labSetups','#choices'].map(q=>{
            const {x,y,right,bottom}=document.querySelector(q).getBoundingClientRect();
            return [x,y,right,bottom].map(Math.round);
          });
          return {fraction,boxes,error:Math.hypot(m.e-end.x,m.f-end.y)};
        });
        assert.equal(info.fraction,Number(x>box.x+2));
        assert.ok(info.error<.02);
        if(!info.fraction){
          console.log(width,info.boxes);
          for(const [left,top,right,bottom] of info.boxes){
            assert.ok(left>=0&&right<=width&&top>=0&&bottom<=height);
          }
        }
      }
      await page.mouse.up();
      assert.match(await text('button.active:focus'),/^Inspect/);
      await shot(name.split(' ')[0]+width);
    }
    await page.setViewportSize({width:1280,height:720});
  }
  assert.deepEqual(errors,[]);
}finally{await browser.close()}
