import assert from 'node:assert/strict';

// Let the ordinary animation loop finish a genuine clean road lap so the
// independently persisted ghost and personal best are both exercised.
export const garageProbe=`
window.nearTrialFlag=()=>{
  const s=session,pilot=new Benchmark(),line=85+s.track.length;
  if(mode!=='drive'||!s.solo||s.stage||s.completedLaps)throw Error('Expected a fresh road Time trial');
  for(let i=0;i<20000&&s.player.s<line-1.6;i++){
    const input=pilot.control(s);
    input.setup=settings;
    s.tick(input,audio);
    lab.tick(s);
  }
  if(s.player.s<line-1.6||s.player.s>=line||s.player.invalidLap)throw Error('Missed clean approach');
};
window.trialCrossing=()=>[session.completedLaps,session.lapValid[0],session.laps[0],best];
`;

export async function garageRecords({page,load,ready,click,back,tick,saved,confirm,prompt}){
  const slot='riviera-trial-14-azur-dry-AX-27';
  for(const denied of ['','riviera-08',slot]){
    await load({settings:{venue:'azur',chassis:0}});
    // Alternate entry via Grand Prix setup used to leave a different
    // format selected. It must still return to a solo Time trial.
    await click('Race');await click('Port Azur');await click('Race setup');
    await click('Time trial');await ready('drive');
    await page.evaluate(denied=>{
      if(denied){
        const write=Storage.prototype.setItem;
        Storage.prototype.setItem=function(key,value){
          if(key===denied)throw new DOMException('Fixture full','QuotaExceededError');
          return write.call(this,key,value);
        };
      }
      window.nearTrialFlag();
    },denied);
    await tick(.12);
    const [count,valid,time,best]=await page.evaluate(()=>window.trialCrossing());
    assert.equal(count,1);
    assert.equal(valid,true);
    assert.ok(time>0);
    assert.equal(best,time);
    const durable=async()=>{
      const data=await saved(),ghost=await saved(slot);
      assert.equal(data.records?.['azur-dry']??null,denied==='riviera-08'?null:time);
      if(denied===slot)assert.equal(ghost,null);
      else{
        assert.equal(ghost.last.time,time);
        assert.equal(ghost.last.splits.length,2);
        assert.ok(ghost.last.data.length>0);
      }
      return ghost;
    };
    const banked=await durable();
    await back();await click('Garage');
    assert.match(await prompt('Garage','time trial'),/previously saved.*fresh attempt/);
    await confirm('car');await click('Done');await ready('venues');
    assert.match(await page.textContent('.launch'),/^Start Time trial/);
    assert.deepEqual(await durable(),banked);
    await page.reload();await ready('home');
    assert.deepEqual(await durable(),banked);
    await click('Race');await click('Port Azur');await click('Start Time trial');await ready('drive');
    await back();await click('Lap analysis');await ready('lab');
    assert.equal(await page.locator('#labScrub').count(),+(denied!==slot));
    console.log('Garage keeps durable PB and ghost independently, blocked',denied||'none');
  }
}
