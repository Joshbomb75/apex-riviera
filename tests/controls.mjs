import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createTrack} from '../src/track.js';
import {Race} from '../src/physics.js';
import {nextCorner} from '../src/coach.js';
import {Keyboard} from '../src/keyboard.js';

test('Remap is unique, physical and leaves escape and menu keys free',()=>{
  const keys=new Keyboard();
  assert.match(keys.assign('KeyA','KeyD'),/assigned/);
  assert.match(keys.assign('KeyA','KeyP'),/Reserved/);
  assert.match(keys.assign('KeyC','Enter'),/Reserved/);
  keys.assign('KeyA','KeyJ');
  assert.equal(keys.action('KeyJ'),'KeyA');
  assert.equal(keys.action('KeyA'),'');
  assert.equal(keys.action('ArrowLeft'),'ArrowLeft');
  assert.equal(keys.name('KeyA'),'J');
  keys.clear();
  assert.equal(keys.action('KeyA'),'KeyA');
});
for(const venue of ['azur','summit','dune'])test(venue+' braking guide respects corners and grip',()=>{
  const track=createTrack(null,venue),race=new Race(track,false);
  const p=race.cars[0];
  p.speed=85;
  for(const [i,t] of track.turns.entries()){
    p.s=t.start+1+track.length;
    p.grip.fill(1);
    const cue=nextCorner(track,race,p);
    assert.equal(cue.number,i+1);
    assert.equal(cue.side,t.dir>0?'Right':'Left');
    p.grip.fill(.5);
    assert.ok(nextCorner(track,race,p).target<=cue.target);
  }
  p.s=track.length-2;
  assert.equal(nextCorner(track,race,p)?.number??1,1);
});
