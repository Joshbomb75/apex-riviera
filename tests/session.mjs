import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Session, duration, step } from '../src/session.js';
import { createTrack } from '../src/track.js';

function simulate(solo){
  const track=createTrack();
  const s=new Session(track,solo);
  const buzz=[];
  const sound={beep:go=>buzz.push(go)};
  const input={assist:true,throttle:1,steer:0,brake:0,digital:true};
  const p=s.player;
  while(s.countdown>0)s.tick(input,sound);
  assert.deepEqual(buzz,[false,false,false,false,false,true]);
  assert.equal(p.s,0);
  for(let i=0;i<215/step;i++){
    if(i%30===0){
      const curve=track.curvature(p.s+.22*p.speed);
      const error=p.x+.3*p.speed*p.heading;
      input.steer=Math.abs(error)>3.5?-Math.sign(error):Math.abs(curve)>.004?Math.sign(curve):0;
    }
    s.tick(input,sound);
    if(s.laps.length===3)break;
  }
  assert.equal(s.laps.length,3);
  assert.ok(s.laps.every(l=>l>35&&l<82));
  assert.ok(p.s>=track.length*3+85);
  return s;
}
test('lights, lap times, position and finishing order',()=>{
  const s=simulate(false);
  assert.ok(s.finishTime>0);
  assert.equal(s.lap,3);
  assert.equal(s.position,s.results.size);
  assert.equal(s.finishTime,s.start);
  assert.equal(s.order.length,7);
  const time=s.race.time;
  s.tick();
  assert.equal(s.race.time,time);
});
test('solo timing continues beyond the third lap',()=>{
  const s=simulate(true);
  assert.equal(s.lap,4);
  assert.equal(s.finishTime,null);
  assert.equal(s.race.cars.length,1);
});
test('lap time rounds at the minute boundary',()=>{
  assert.equal(duration(59.9999),'1:00.000');
});

import { Benchmark } from '../src/benchmark.js';
test('benchmark skips warm-up and measures slowest percent',()=>{
  const b=new Benchmark();
  b.update(2);
  for(let i=0;i<99;i++)b.update(.2);
  assert.ok(b.update(.4));
  const stats=b.result();
  assert.ok(Math.abs(stats.mean-100/20.2)<1e-6);
  assert.equal(stats.low,2.5);
});
