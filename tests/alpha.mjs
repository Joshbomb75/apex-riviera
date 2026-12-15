import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Benchmark,recommend} from '../src/benchmark.js';
import {performanceReport} from '../src/report.js';
import {profiles,applyProfile,graphicsBudget,activeProfile,pixelRatio} from '../src/profile.js';
import {baseline,tuning,setupSheet} from '../src/setup.js';
import {createTrack} from '../src/track.js';
import {Session,step} from '../src/session.js';
import {Recorder} from '../src/film.js';

const profile={quality:2,profile5060:true,scale:1,view:0,wet:true,taa:true};
test('a 1440p profile can shed reflection and shadow work independently of mirrors',()=>{
  const original=graphicsBudget(profile);
  assert.equal(original.name,'RTX 5060');
  assert.ok(original.reflection>.415&&original.shadow>2048&&original.mirror>24);
  const reduced={...profile,reflections:0,shadows:1,mirrors:4};
  const next=graphicsBudget(reduced);
  assert.equal(next.reflection,0);
  assert.equal(next.shadow,1536);
  assert.equal(next.mirror,60);
  assert.equal(activeProfile(reduced),activeProfile(profile));
  assert.equal(pixelRatio(reduced,2560,1440,1),1);
  assert.equal(graphicsBudget({...reduced,quality:0}).mirror,10);
});

test('the display target changes the frame budget and advice independently of the 60 Hz baseline',()=>{
  for(const goal of [60,90,120]){
    const bench=new Benchmark(null,goal);
    bench.update(2);
    for(let i=0;i<20*90;i++)bench.update(1/90);
    const result=bench.result();
    assert.equal(result.goal,goal);
    assert.equal(result.hit60,100);
    assert.equal(result.onTarget,goal===120?0:100);
    const {statsHtml}=performanceReport(result,profile,{width:2560,height:1440},'Cockpit');
    assert.ok(statsHtml.includes('Within '+goal+' FPS budget'));
    assert.match(statsHtml,/testmeta">High/);
    assert.doesNotMatch(statsHtml,/RTX/);
    assert.equal(recommend(result,profile).startsWith('On target'),goal<120);
  }
});
test('an average GPU time below budget can conceal slow tail samples',()=>{
  const bench=new Benchmark();
  bench.timer.samples=Array(94).fill(6.8).concat(Array(6).fill(18));
  assert.equal(bench.result().gpu95,18);
});
test('setup control ranges and neutral positions agree with the live simulation',()=>{
  const session=new Session(createTrack(),true,false);
  session.countdown=0;
  const pilot=new Benchmark();
  const input={...pilot.control(session),manual:true,setup:baseline};
  session.tick(input,{});
  for(const [,k,values] of tuning){
    assert.ok(values.includes(baseline[k]));
    assert.equal(session.player[k],k==='bias'?baseline[k]/100:baseline[k]);
  }
  assert.ok(session.player.manual);
  assert.match(setupSheet(baseline),/61%/);
});
test('replay keeps independent road, temperatures, wear and transmission state after its buffer wraps',()=>{
  const s=new Session(createTrack(),true,true);
  const recorder=new Recorder(s.race);
  const pilot=new Benchmark();
  const samples=[];
  s.countdown=0;
  for(let i=1;i<=38/step;i++){
    s.tick(pilot.control(s),{});
    recorder.record(s.race);
    if(i%120===0){
      const {s:pos,x,temps,wear,gear}=s.player;
      const road=s.race.surface;
      samples.push({time:i/120,temps:[...temps],wear:[...wear],pos,x,rain:road.rain,water:road.waterAt(pos,x),gear});
    }
  }
  assert.equal(recorder.surfaces.length,32);
  for(const row of samples.slice(-31).reverse()){
    const replay=recorder.at(row.time);
    assert.notEqual(replay.surface.pixels,s.race.surface.pixels);
    assert.equal(replay.surface.rain,row.rain);
    assert.equal(replay.surface.waterAt(row.pos,row.x),row.water);
    const car=replay.cars[0];
    assert.equal(car.gear,row.gear);
    for(const k of ['temps','wear']) for(let j=0;j<4;j++)assert.ok(Math.abs(car[k][j]-row[k][j])<.00001);
  }
});

test('assisted seven-car field survives both complete races with evolving road and tyre wear',()=>{
  const track=createTrack();
  for(const wet of [false,true]){
    const s=new Session(track,false,wet);
    const pilot=new Benchmark();
    s.countdown=0;
    let wallHits=0;
    for(let i=0;i<240/step;i++){
      if(s.finishTime===null)s.tick(pilot.control(s),{});
      else{
        s.race.step(step,pilot.control(s));
        s.race.surface.step(s.race.cars,step);
      }
      for(const c of s.race.cars)if(c.wallTimer>=.239)wallHits++;
      if(s.race.cars.every(c=>c.s>=s.finish))break;
    }
    assert.equal(s.laps.length,3);
    assert.equal(wallHits,0);
    for(const car of s.race.cars){
      assert.ok(car.s>=s.finish);
      assert.ok(car.temps.every(v=>Number.isFinite(v)&&v>0));
      assert.ok(car.wear.every(v=>v>0&&v<1));
    }
  }
});

test('preset targets follow resolution ceilings and return to the original default',()=>{
  const s={scale:1};
  for(const [name,goal,cap] of [['Performance',120,1920],['Balanced',90,2560],['High',60,2560],['Cinematic',45,2560],['RTX 5060',60,2560]]){
    applyProfile(s,profiles.find(p=>p.name===name));
    assert.equal(activeProfile(s).name,name);
    assert.equal(s.goal,goal);
    assert.equal(pixelRatio(s,3840,2160,1)*3840,cap);
    assert.equal(pixelRatio(s,1280,720,1),1);
    assert.equal(graphicsBudget(s).reflection,activeProfile(s).reflection);
  }
});
