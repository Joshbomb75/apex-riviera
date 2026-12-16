// Every selectable grid through a full race in Chromium. The renderer
// reports the submitted cars. The real HUD draws and we count its dots.
import {leaveFromPause} from './pause-exit.mjs';
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {hudGame} from './hud-browser.mjs';

const html=await hudGame(`
window.gridState=road=>{
  const s=road?session:window.gridRace;
  const r=road?window.roadFrame:window.eventFrame;
  return {mode,ids:r.cars.map(c=>c.id),position:s.position,time:r.time,
    countdown:s.countdown,laps:s.laps,order:s.order.map(c=>drivers[c.id]),finish:s.finishTime,
    recoveries:s.player.resets,stage:s.stage,wet:r.wet,golden:settings.golden,dynamic:!!s.weather};
};
window.finishGrid=road=>{
  if(road){
    // Use the existing steering controller only. Normal starts, officials,
    // timing, record and replay writes all go through the live race loop.
    const pilot=new Benchmark(),step=session.tick.bind(session);
    session.tick=(_,audio)=>step(pilot.control(session),audio);
  }
  for(let i=0;i<340&&(mode==='drive'||mode==='sky');i++)window.advance(1);
  return window.gridState(road);
};
`);
const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',args:['--no-sandbox']});
try{
  const page=await browser.newPage({viewport:{width:800,height:540},offline:true});
  page.setDefaultTimeout(30000);
  const errors=[];
  page.on('pageerror',e=>{errors.push(e.message);console.error(e)});
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  await page.route('http://localhost/fields',r=>r.fulfill({contentType:'text/html',body:html}));
  await page.addInitScript(()=>{
    if(!localStorage.getItem('riviera-08')){
      localStorage.setItem('riviera-08',JSON.stringify({settings:{films:false,volume:0,wet:false}}));
    }
    const proto=CanvasRenderingContext2D.prototype;
    for(const method of ['clearRect','arc','fillText']){
      const draw=proto[method];
      proto[method]=function(...args){
        if(method==='clearRect')this.dots=0;
        else if(method==='arc'&&args[2]===6.7)this.dots++;
        else if(method==='fillText')this.nearby=Number(args[0]);
        return draw.apply(this,args);
      };
    }
  });
  await page.goto('http://localhost/fields');
  const mode=name=>page.waitForFunction(n=>window.currentMode?.()===n,name);
  const click=prefix=>page.evaluate(prefix=>{
    const b=[...document.querySelectorAll('#choices button')].find(el=>!el.disabled&&!el.hidden&&el.textContent.startsWith(prefix));
    if(!b)throw Error('Missing '+prefix+' on '+document.querySelector('#panel').className);
    b.click();
  },prefix);
  const key=k=>page.keyboard.press(k);
  const back=()=>key('Escape');
  const advance=t=>page.evaluate(t=>window.advance(t),t);
  const text=s=>page.locator(s).textContent();
  const inspect=road=>page.evaluate(road=>window.gridState(road),road);
  const names=['Port Azur','Col du Vent','Sirocco Park','Canyon Flight','Frostfjord','Earthrise','Borealis Sound'];
  for(const [i,name] of names.entries()){
    const road=i<3,live=road?'drive':'sky',results=road?'finish':'skyResults',max=road?7:5;
    for(let n=road?2:1;n<=max;n++){
      const label=n===1?'Solo':n+' cars · '+(n-1)+(n===2?' rival':' rivals');
      const ids=Array.from({length:n},(_,i)=>i);
      const checkRender=async(replay=false)=>{
        const state=await inspect(road);
        assert.deepEqual(state.ids,ids,name+' '+label);
        const map=await page.evaluate(()=>[...document.querySelectorAll('.raceMap canvas')]
          .filter(el=>el.getClientRects().length)
          .map(el=>({name:el.getAttribute('aria-label'),dots:el.getContext('2d').dots})));
        assert.deepEqual(map,[{name:name+' circuit map',dots:n-1}]);
        const signal=page.locator('#signals');
        assert.equal(await signal.isVisible(),!replay);
        if(replay)return;
        assert.equal(await text('#count'),road?'SET':'3');
        assert.ok(state.countdown>0);
        assert.equal(state.position,n);
        const place=road?await text('#rank')+' '+await text('#field'):await text('.racePlace:visible b');
        assert.equal(place,n===1?'Solo':'P'+n+' / '+n);
      };
      await mode('home');await click('Race');await click(name);await click('Race setup');
      await click('Field');
      assert.equal(await text('.fieldSize i'),label);
      await back();assert.match(await text('button.active'),/^Race setup/);
      assert.ok((await text('#survey')).includes(label));
      await click('Start Grand Prix');await mode(live);await advance(.125);await checkRender();
      await page.keyboard.down('w');
      const finish=await page.evaluate(road=>window.finishGrid(road),road);
      await page.keyboard.up('w');
      assert.equal(finish.mode,results,name+' '+label);
      assert.ok(finish.finish>0);
      assert.deepEqual(finish.ids,ids);
      assert.equal(finish.laps.length,road?3:1);
      assert.equal((await text('#heading')).replace(/ +/g,' '),n===1?'Solo complete':'P'+finish.position+' / '+n);
      if(road){
        const drivers=await page.locator('#extra .row span').allTextContents();
        assert.equal(drivers.length,n);
        drivers.forEach((v,i)=>assert.ok(v.includes(finish.order[i])));
      }else assert.equal(finish.recoveries,0);
      await click(road?'Instant replay':'Watch replay');await mode(road?'film':'skyReplay');
      await advance(.125);await checkRender(true);
      await key('ArrowRight');await advance(.125);await checkRender(true);
      await back();await mode(results);
      await click('Race again');await mode(live);await advance(.125);await checkRender();
      await advance(road?3.875:2.875);
      assert.ok((await inspect(road)).countdown<=0);
      assert.ok(await page.locator('#signals').isVisible());
      assert.equal(await text('#count'),'GO');
      await back();
      assert.ok(await page.locator('#signals').isHidden());
      if(road)await leaveFromPause(page,click,'Main menu');
      else{
        await leaveFromPause(page,click,'Leave race');await mode('hangar');
        assert.equal(await text('.fieldSize i'),label);
        await back();await back();await back();
      }
      assert.deepEqual(errors,[]);
      console.log(name,label,'P'+finish.position,finish.finish.toFixed(3),'s, replay, seek and rematch');
    }
  }
}finally{await browser.close()}
