import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createTrack} from '../src/track.js';
import {Session,step} from '../src/session.js';
import {Recorder,shot,introLength,finishLength} from '../src/film.js';
import {Benchmark} from '../src/benchmark.js';
import {filmAudio} from '../src/audio.js';
import {cueVolume} from '../src/music.js';

test('automatic finish is silent and only manual replay honours Replay music',()=>{
  for(const replayMusic of [false,true]){
    const settings={volume:100,music:100,replayMusic};
    const finish=filmAudio({kind:'finish',paused:false,rate:1});
    assert.equal(finish,'off');
    assert.equal(cueVolume(finish,settings),0);
    assert.equal(filmAudio({kind:'intro'}),'intro');
    for(const rate of [.25,.5,1,2]){
      const replay=filmAudio({kind:'replay',paused:false,rate});
      assert.equal(replay,'replay');
      assert.equal(cueVolume(replay,settings)>0,replayMusic);
      assert.equal(filmAudio({kind:'replay',paused:true,rate}),'off');
    }
  }
});

test('replay wraps, seeks, and leaves all seven live cars and result unchanged',()=>{
  const session=new Session(createTrack(),false,true);
  const rec=new Recorder(session.race),pilot=new Benchmark();
  session.countdown=0;
  const samples=[];
  while(!session.finishTime&&session.race.time<245){
    session.tick(pilot.control(session),{beep(){}});
    rec.record(session.race,session.finishTime!==null);
    if(rec.tick%120===1)samples.push([session.race.time,session.player.s,session.player.x]);
  }
  const final=session.finishTime,position=session.position,s=session.player.s;
  assert.ok(final>0);
  assert.equal(session.laps.length,3);
  assert.equal(session.race.wet,true);
  assert.equal(rec.end-rec.start,30);
  for(const [t,d,x] of samples.slice(-29).reverse()){
    const p=rec.at(t).cars[0];
    assert.ok(Math.abs(d-p.s)<.001);
    assert.ok(Math.abs(x-p.x)<.00001);
    assert.ok(p.lateral!==undefined);
  }
  const last=rec.at(Infinity);
  assert.ok(Math.abs(last.cars[0].s-s)<.001);
  assert.equal(last.time,session.race.time);
  assert.equal(last.cars.length,7);
  assert.equal(rec.at(-100).time,rec.start);
  assert.equal(session.player.s,s);
  assert.equal(session.finishTime,final);
  assert.equal(session.position,position);
});

test('partial recording retains full wheel revolutions at high speed',()=>{
  const session=new Session(createTrack(),true);
  const p=session.player;
  p.speed=82;
  p.spin=5.5;
  const rec=new Recorder(session.race);
  for(let i=0;i<6;i++){
    session.race.time+=step;
    p.spin=(p.spin+step*p.speed/.36)%(2*Math.PI);
    rec.record(session.race,i===5);
  }
  for(const t of [0,.01,.015,.024,.04,.05]){
    const car=rec.at(t).cars[0];
    assert.ok(Math.abs(Math.sin(car.spin)-Math.sin(5.5+82*t/.36))<.00001);
  }
});

test('director camera paths are continuous and finite',()=>{
  for(const [kind,duration] of [['intro',introLength],['finish',finishLength],['replay',30.1]]){
    let last=shot(kind,0);
    for(let t=0;t<duration;t+=step){
      const values=shot(kind,t);
      assert.ok(values.every(Number.isFinite));
      assert.ok(values[1]>.3&&values[6]>30&&values[6]<75);
      assert.ok(values.every((v,i)=>Math.abs(last[i]-v)<1));
      last=values;
    }
  }
});
