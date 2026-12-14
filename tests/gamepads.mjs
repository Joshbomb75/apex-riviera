import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Gamepads,pulse} from '../src/gamepad.js';
import {courses,courseCard} from '../src/courseCards.js';
const device=(index,down=[],axes=[0,0])=>({index,id:'controller '+index,axes,mapping:'standard',buttons:Array.from({length:17},(_,i)=>({pressed:down.includes(i)}))});
test('menu follows a second pad, locks in a race and disarms a held button after removal',()=>{
  const game=new Gamepads();
  game.read([device(0),device(1)],true,0);
  const next=game.read([device(0),device(1,[13])],true,20);
  assert.equal(next.pad.index,1);
  assert.equal(next.step,'ArrowDown');
  assert.equal(game.read([device(0,[0]),device(1)],false,30).pad.index,1);
  assert.ok(game.read([device(0,[0])],false,40).disconnected);
  assert.equal(game.read([device(0,[0])],true,50).edges[0],false);
  game.read([device(0),device(1)],true,60);
  game.select(1);
  assert.equal(game.read([device(0),device(1,[0])],true,80).pad.index,0);
});
test('stick ignores drift, repeats deliberately, swaps face buttons by label',()=>{
  const game=new Gamepads();
  const read=(x,y,t,b=[])=>game.read([device(0,b,[x,y])],true,t,true);
  assert.equal(read(.28,.18,0).step,'');
  assert.equal(read(.64,.88,30).step,'ArrowDown');
  assert.equal(read(.1,.48,170).step,'');
  assert.equal(read(0,.86,500).step,'ArrowDown');
  assert.equal(read(0,.86,580).step,'');
  assert.equal(read(0,.86,680).step,'ArrowDown');
  assert.equal(read(-1,0,700).step,'ArrowLeft');
  assert.ok(read(0,0,750,[0]).edges[1]);
  assert.ok(read(0,0,760,[1]).edges[0]);
});
test('pulse acknowledges missing motors, strength and failures',async()=>{
  assert.match(await pulse(device(0),.5),/no dual rumble/);
  const pad={vibrationActuator:{playEffect(){throw Error()}}};
  assert.match(await pulse(pad,.5),/unavailable/);
  assert.match(await pulse(pad,0),/Reduced/);
});
test('all seven mapped circuits have distinct cards and elevation traces',()=>{
  assert.equal(new Set(courses.map(i=>courseCard(i).name)).size,7);
  for(const i of courses){
    const {text}=courseCard(i);
    assert.match(text,/Elevation profile/);
    assert.doesNotMatch(text,/NaN|Infinity|undefined/);
  }
});
