import test from 'node:test';
import assert from 'node:assert/strict';
import {followsRoad,needsChoice,syncGuidance,guidanceIndex,chooseGuidance,drivingMode} from '../src/flight/guidance.js';
import {eventKey} from '../src/flight/approach.js';

test('new events track road assists in both directions, including the record category',()=>{
  const config={course:'dive',followRoad:followsRoad(),wet:false,solo:false,laps:1};
  for(const road of [true,false,true]){
    syncGuidance(config,road);
    assert.equal(guidanceIndex(config),0);
    assert.equal(drivingMode(config),road?'Assisted':'Direct · Manual');
    assert.equal(eventKey(config),road?'0101':'0001');
    assert.equal(needsChoice(config,road),false);
  }
});

test('a legacy Assisted save stays undecided across unrelated changes until a real conflict',()=>{
  const old={assist:true,approach:'manual',view:2,wet:false};
  const config=JSON.parse(JSON.stringify({...old,wet:true,followRoad:followsRoad(old)}));
  assert.equal(followsRoad(config),undefined);
  assert.equal(needsChoice(config,true),false);
  assert.equal(needsChoice(config,false),true);
  for(const index of [0,2]){
    const choice={...config};
    chooseGuidance(choice,index,false);
    assert.equal(guidanceIndex(choice),index);
    assert.equal(choice.assist,index===2);
    assert.equal(choice.view,2);
    assert.equal(choice.wet,true);
    for(const road of [false,true,false]){
      const saved=JSON.parse(JSON.stringify(choice));
      saved.followRoad=followsRoad(saved);
      syncGuidance(saved,road);
      assert.equal(needsChoice(saved,road),false);
      assert.equal(saved.assist,index===2||road);
    }
  }
});

test('existing Direct, Cues and Assist choices keep their approach and records',()=>{
  for(const approach of ['manual','cues','assist']){
    const config={course:'fjord',wet:true,laps:3,solo:true,assist:false,approach};
    config.followRoad=followsRoad(config);
    for(const road of [false,true]){
      syncGuidance(config,road);
      assert.equal(config.approach,approach);
      assert.equal(guidanceIndex(config),1);
      assert.equal(needsChoice(config,road),false);
      assert.equal(eventKey(config),approach==='assist'?'fjord-1013-land':'fjord-1013');
    }
  }
});
