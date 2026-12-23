import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createTrack} from '../src/track.js';
import {Race} from '../src/physics.js';
import {nextCorner} from '../src/coach.js';
import {Keyboard} from '../src/keyboard.js';
import {ArrivalButtons,coastSound} from '../src/arrival.js';
import {shore} from '../src/shore.js';
import {loadBetweenFrames,loadNow,waitForPrograms} from '../src/loadingSteps.js';

test('The listening study starts softly, passes under the credit and leaves room for the car',()=>{
  const rate=24000;
  const channels=[new Float32Array(rate*10.6),new Float32Array(rate*10.6)];
  shore(...channels,rate);
  const power=(channel,start,end)=>{
    const part=channel.subarray(Math.round(start*rate),Math.round(end*rate));
    return part.reduce((sum,n)=>sum+n*n,0)/part.length;
  };
  // Left on the brakes, centred at the apex and right on the throttle.
  const balance=(a,b)=>10*Math.log10(power(channels[0],a,b)/power(channels[1],a,b));
  assert.ok(balance(2.5,4.3)>3);
  assert.ok(Math.abs(balance(5.05,5.65))<.5);
  assert.ok(balance(6.35,7.85)<-3);
  for(const channel of channels){
    assert.equal(Math.abs(channel[0]),0);
    assert.ok(channel.every(n=>Number.isFinite(n)&&Math.abs(n)<1));
    const lead=power(channel,.25,2.5);
    assert.ok(lead>0&&power(channel,5.5,7)>lead);
    assert.ok(power(channel,9.5,10.5)<lead/4);
    assert.equal(power(channel,10.5,10.6),0);
  }
});

test('The studio pass starts once, joins a delayed unlock in sync and never starts over Home',async()=>{
  const original=globalThis.AudioContext;
  let clock=0,ctx;
  class Context{
    state='suspended';
    currentTime=0;
    starts=[];
    resumes=[];
    createGain(){
      return {gain:{setValueAtTime(){},linearRampToValueAtTime(){},setTargetAtTime(){}},connect(){}};
    }
    createBufferSource(){
      const source={connect:()=>this.createGain(),start:(...args)=>this.starts.push(args),
        stop:()=>source.onended()};
      return source;
    }
    createBuffer(channels,length,rate){
      assert.deepEqual([channels,length,rate],[2,254400,24000]);
      return {duration:length/rate,getChannelData:()=>new Float32Array(length)};
    }
    constructor(){ctx=this}
    resume(){return new Promise(resolve=>this.resumes.push(resolve))}
    suspend(){this.state='suspended';return Promise.resolve()}
    close(){this.state='closed';return Promise.resolve()}
    async allow(){
      if(this.state!=='closed')this.state='running';
      for(const resolve of this.resumes.splice(0))resolve();
      await Promise.resolve();
    }
  }
  try{
    globalThis.AudioContext=Context;
    const start=()=>coastSound(70,()=>clock);
    assert.equal(coastSound(0,()=>0),undefined);
    assert.equal(ctx,undefined);
    const immediate=start();
    await ctx.allow();
    assert.deepEqual(ctx.starts,[[]]);
    immediate.stop();
    const blocked=start();
    clock=2140;
    blocked.unlock();
    assert.equal(ctx.resumes.length,2);
    await ctx.allow();
    blocked.unlock();
    assert.deepEqual(ctx.starts,[[0,2.14]]);
    blocked.visible(false);
    blocked.visible(true);
    await ctx.allow();
    assert.equal(ctx.starts.length,1);
    blocked.stop();
    assert.equal(ctx.state,'closed');
    const skipped=start();
    skipped.stop();
    await ctx.allow();
    assert.deepEqual(ctx.starts,[]);
    const late=start();
    clock=10600;
    await ctx.allow();
    late.unlock();
    assert.deepEqual(ctx.starts,[]);
    assert.equal(ctx.state,'closed');
  }finally{
    if(original===undefined)delete globalThis.AudioContext;
    else globalThis.AudioContext=original;
  }
});

test('Shader preparation yields to the opening and abandons old programs even after restoration',async()=>{
  let lost=false,reads=0,frames=0;
  const slow={isReady(){reads++;return frames===2}};
  const renderer={getContext:()=>({isContextLost:()=>lost}),info:{programs:[slow]}};
  assert.equal(await waitForPrograms(renderer,async()=>{frames++;return true}),true);
  assert.deepEqual([reads,frames],[3,2]);
  for(const restored of [false,true]){
    reads=frames=0;
    lost=false;
    renderer.info.programs=[slow];
    const interrupted=async()=>{
      frames++;
      lost=!restored;
      renderer.info.programs=[{isReady(){assert.fail('read a new context')}}];
      return false;
    };
    assert.equal(await waitForPrograms(renderer,interrupted),false);
    assert.deepEqual([reads,frames],[1,1]);
  }
  lost=true;
  assert.equal(await waitForPrograms(renderer,()=>assert.fail('stale frame')),false);
});

test('A held controller cannot skip twice between scene steps or resume a lost scene',async()=>{
  const events=[];
  function* scene(){
    try{
      events.push('road');
      yield;
      events.push('car');
      yield;
      events.push('home');
      return 'ready';
    }finally{events.push('closed')}
  }
  const held=new ArrivalButtons();
  const poll=pressed=>held.sample([{index:0,id:'pad',buttons:[{pressed}]}]);
  poll(false);
  const frame=async()=>{poll(true);events.push(held.count);return true};
  assert.equal(await loadBetweenFrames(scene(),frame),'ready');
  assert.deepEqual(events,['road',1,'car',1,'home','closed']);
  poll(false);
  poll(true);
  assert.equal(held.count,2);
  events.length=0;
  const pending=scene();
  assert.equal(await loadBetweenFrames(pending,()=>false),null);
  assert.ok(pending.next().done);
  assert.deepEqual(events,['road','closed']);
  events.length=0;
  assert.equal(loadNow(scene()),'ready');
  assert.deepEqual(events,['road','car','home','closed']);
  function* failed(){yield;throw new Error('failed setup')}
  await assert.rejects(loadBetweenFrames(failed(),()=>true),/failed setup/);
});

test('Studio credit takes two fresh presses across keys, pointer, pads and wheel',()=>{
  const levels=(...down)=>Array.from({length:18},(_,i)=>down.includes(i));
  const pad=(index,...down)=>({index,id:'pad',buttons:levels(...down).map(pressed=>({pressed}))});
  const native=(...down)=>({connected:true,buttons:levels(...down)});
  const b=new ArrivalButtons();
  b.press('Space');
  b.press('Space',true);
  b.press('Space');
  assert.equal(b.count,1);
  b.release('Space');
  b.press('pointer1');
  assert.equal(b.count,2);
  const wheel=new ArrivalButtons();
  wheel.sample([null,pad(1,5)],native(17));
  wheel.sample([null,pad(1,5)],native(17));
  assert.equal(wheel.count,0);
  wheel.sample([null,pad(1,5)],native(17,2));
  wheel.sample([null,pad(1,5)],native(17,2));
  assert.equal(wheel.count,1);
  wheel.sample([null,pad(1,5)],native(17));
  wheel.sample([null,pad(1,5,1)],native(17));
  assert.equal(wheel.count,2);
  const racing=new ArrivalButtons();
  racing.sample([pad(0),pad(1)]);
  racing.sample([pad(0,0),pad(1)]);
  racing.press('Enter');
  racing.sample([pad(0,0),pad(1,0)]);
  racing.release('Enter');
  racing.sample([pad(0),pad(1,0)]);
  assert.equal(racing.count,1);
  racing.reset();
  racing.press('Enter',true);
  racing.sample([pad(1,0)]);
  racing.release('Enter');
  assert.equal(racing.count,1);
  racing.press('ArrowDown');
  assert.equal(racing.count,2);
});

test('Home only retains buttons pressed during the credit until release',()=>{
  const b=new ArrivalButtons();
  const pad=(...down)=>[{id:'pad',index:0,buttons:[0,1,2].map(i=>({pressed:down.includes(i)}))}];
  const wheel=down=>({connected:true,buttons:[true,down]});
  b.sample(pad(1),wheel(false));
  b.sample(pad(1,2),wheel(true));
  assert.equal(b.stillPressed(pad(1,2),wheel(true)),true);
  assert.equal(b.stillPressed(pad(1),wheel(true)),true);
  // A fresh pad press while the wheel comes up isn't the old one.
  assert.equal(b.stillPressed(pad(1,2),wheel(false)),false);
  assert.equal(b.stillPressed(pad(1,2),wheel(true)),false);
});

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
