import assert from 'node:assert/strict';
import {createSeason,qualify} from '../src/championship.js';
import {qualifyingGrid} from '../src/weekend.js';

// Use the normal simulation to the approach. Let the actual game loop
// cross both beams, including the save and results transitions.
export const qualifyingProbe=`
window.approachLine=finish=>{
  const s=session,pilot=new Benchmark();
  if(mode!=='drive'||s.stage!=='qualifying'||s.finishTime!==null)throw Error('Expected a live qualifying session');
  const line=finish?s.finish:85;
  for(let i=0;i<24000&&s.player.s<line-1.5;i++)s.tick(pilot.control(s),audio);
  if(s.player.s<line-1.5||s.player.s>=line)throw Error('Missed timing approach');
};
window.flying=()=>({started:session.start!==null,reason:session.lapReason,valid:!session.player.invalidLap,
    prior:session.lastLapReason,recoveries:session.race.recoveryTime,grid:session.grid,
    inMemory:session.round==null?qualifications[surface()]:season.qualifying});
`;

export async function qualifyingJourney({page,load,ready,click,back,tick,key,saved,confirm}){
  const season=createSeason();
  qualify(season,53.3);
  const entry=t=>({time:t,grid:qualifyingGrid('azur',false,t).grid});
  const prior=entry(53.8),last=entry(null);
  const data={season,qualifications:{'azur-dry':prior}};
  const note=()=>page.textContent('#note');
  const read=()=>page.evaluate(()=>window.flying());
  async function cross(finish=false){
    await page.evaluate(f=>window.approachLine(f),finish);
    await tick(.11);
    assert.equal(await page.evaluate(()=>window.currentMode()),finish?'finish':'drive');
    assert.ok((await read()).started);
  }
  const visible=async()=>{
    const ok=await page.evaluate(()=>{
      const note=document.getElementById('note'),r=note.getBoundingClientRect();
      return r.width>0&&r.height>0&&r.top>0&&r.bottom<=innerHeight&&note.scrollHeight<=note.clientHeight+1&&
        ['footer','saveWarning'].every(id=>{
          const other=document.getElementById(id),b=other.getBoundingClientRect();
          return other.hidden||r.right<=b.left||r.left>=b.right||r.bottom<=b.top||r.top>=b.bottom;
        });
    });
    assert.ok(ok,'Keep qualifying advice visible and clear of the footer and save warning');
  };
  for(const series of [false,true]){
    const mode=series?'round':'weekend';
    const slot=v=>series?v.season.qualifying:v.qualifications['azur-dry'];
    const other=v=>series?v.qualifications['azur-dry']:v.season.qualifying;
    async function enter(){
      if(series){
        await click('Series');await click('Championship');await click('Race weekend');
      }else{
        await click('Race');await click('Port Azur');await click('Race setup');await click('Sessions');
      }
      await ready(mode);
    }
    await load(data);await enter();
    assert.equal(slot(data).grid[0],0);
    await key('Home');await key('ArrowDown');
    assert.match(await note(),/finish.*replaces.*invalid/i);
    await visible();
    await click('Qualifying');await ready('drive');
    await key('r');
    assert.equal((await read()).started,false);
    assert.equal((await read()).reason,'Recovery');
    await back();
    assert.doesNotMatch(await note(),/P7|invalid/i);
    await click('Resume');
    await cross();
    assert.equal((await read()).valid,true);
    await key('r');await back();
    assert.match(await note(),/Recovery.*P7.*restart/i);
    await visible();
    await click('Restart');
    assert.deepEqual(slot(await saved()),slot(data));
    await cross();await key('r');
    assert.equal((await read()).reason,'Recovery');
    await cross(true);
    assert.equal((await read()).prior,'Recovery');
    assert.match(await note(),/Recovery.*reset.*Retry/i);
    await visible();
    assert.deepEqual(slot(await saved()),last);
    assert.deepEqual(other(await saved()),other(data));
    await click('Retry');await ready('drive');
    await back();await click('Race weekend');await confirm(mode);
    assert.deepEqual(slot(await saved()),last);
    assert.match(await page.textContent('#extra'),/Invalid/);
    await page.reload();await ready('home');await enter();
    assert.match(await page.textContent('#extra'),/Invalid/);
    await click('Start race');await ready('drive');
    assert.deepEqual((await read()).grid,last.grid);
    await back();await click('Main menu');await confirm('home');

    // A valid lap can also write a new personal best. Block all writes
    // through the flag, then inspect both the in-memory and durable grids.
    await load(data);await enter();await click('Qualifying');await ready('drive');
    await page.evaluate(()=>{
      const original=Storage.prototype.setItem;
      Storage.prototype.setItem=function(k,v){
        if(k==='riviera-08')throw new DOMException('Fixture full','QuotaExceededError');
        return original.call(this,k,v);
      };
    });
    await cross(true);
    assert.ok(await page.locator('#saveWarning').isVisible());
    assert.match(await note(),/memory only/i);
    assert.doesNotMatch(await note(),/grid saved/i);
    await visible();
    const current=(await read()).inMemory;
    assert.ok(current.time>0&&current.time!==slot(data).time);
    assert.deepEqual(slot(await saved()),slot(data));

    // The first measured incident owns the explanation. Place all four
    // wheels over the line, then use the normal timed recovery control.
    await click('Retry');await ready('drive');await cross();
    await page.evaluate(()=>{window.roadFrame.cars[0].x=window.roadFrame.wall});
    await tick(.12);
    assert.equal((await read()).reason,'Track limits');
    const recoveryBefore=(await read()).recoveries;
    await key('r');
    assert.ok((await read()).recoveries>(recoveryBefore??-1));
    assert.equal((await read()).reason,'Track limits');
    await cross(true);
    assert.match(await note(),/four wheels.*memory only/i);
    await visible();
    assert.deepEqual((await read()).inMemory,last);
    assert.deepEqual(slot(await saved()),slot(data));
    await page.reload();await ready('home');await enter();
    assert.match(await page.textContent('#extra'),/P1/);
    assert.deepEqual(slot(await saved()),slot(data));
    // Brake to rest, release and press again to drive backwards.
    await click('Qualifying');await ready('drive');await cross();
    await page.keyboard.down('s');await tick(5);await page.keyboard.up('s');await tick(.15);
    assert.equal((await read()).valid,true);
    await page.keyboard.down('s');await tick(.8);await page.keyboard.up('s');
    assert.equal((await read()).valid,true);
    assert.equal((await read()).reason,'');
    await back();assert.doesNotMatch(await note(),/invalid|Finish for P7|Driving in reverse/i);
    await visible();
    console.log(mode,'qualifying P1 to invalid P7, restart, retry, failed writes, limits, reverse and reload');
  }
}
