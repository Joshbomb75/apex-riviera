import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createTrack} from '../src/track.js';
import {Session,step} from '../src/session.js';
import {Recorder,shot,introLength,finishLength} from '../src/film.js';
import {pits} from '../src/stewards.js';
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

test('road playback keeps every impact rise and post-hit speed on the correct step',()=>{
  for(const turn of [360,240]){
    const s=new Session(createTrack(),true),rec=new Recorder(s.race);
    const held={assist:false,abs:true,tc:true,throttle:1,brake:0,steer:0,digital:true};
    while(s.countdown>0)s.tick(held,{beep(){}});
    const steps=[{speed:0,impact:0,time:0}];
    for(let k=1;k<=739;k++){
      s.tick({...held,steer:+(k>turn)});
      rec.record(s.race,k===739);
      const {impact,speed}=s.player;
      steps.push({impact,speed,time:s.race.time});
    }
    if(turn===360){
      const at=steps[453].time;
      assert.equal(Math.round(steps[453].speed*3.6),118);
      assert.equal(Math.round(rec.at(at).cars[0].speed*3.6),118);
      assert.equal(rec.at(at-1e-9).cars[0].impact,0);
      assert.equal(Math.round(rec.at(at-1e-9).cars[0].speed*3.6),Math.round(steps[452].speed*3.6));
    }
    for(const hz of [30,40,60,120]){
      const actual=[],shown=[];
      let t=0,last=0,live=0;
      for(let k=120/hz;k<=739;k+=120/hz){
        t+=1/hz;
        const car=rec.at(rec.playbackTime(t)).cars[0];
        const p=steps[k];
        if(p.impact>live+.025)actual.push(k);
        if(car.impact>last+.025)shown.push(k);
        assert.equal(Math.round(car.speed*3.6),Math.round(p.speed*3.6));
        live=p.impact;
        last=car.impact;
      }
      assert.ok(actual.length>=3);
      assert.deepEqual(shown,actual);
    }
  }
});

test('pausing and resuming between poses retains the last step and the full rolling window',()=>{
  const {race}=new Session(createTrack(),false,false,3,1),rec=new Recorder(race);
  const samples=[0];
  for(let k=1;k<=7223;k++){
    race.time+=step;
    samples.push(race.time);
    const c=race.cars[1];
    c.speed=k%83;
    c.impact=(k%2)*.75;
    c.impactSide=k%3-1;
    c.scrape=(k%4)*.25;
    rec.record(race);
    if(k<7219||k%4===0)continue;
    rec.complete(race);
    assert.equal(rec.end,race.time);
    assert.ok(Math.abs(rec.end-rec.start-30)<1e-9);
    for(const j of [0,1,2,1807,3599,3600]){
      const n=k-j;
      const time=rec.playbackTime(rec.end-j*step);
      assert.equal(time,samples[n]);
      const q=rec.at(time).cars[1];
      assert.deepEqual([q.speed,q.impact,q.impactSide,q.scrape],[n%83,(n%2)*.75,n%3-1,(n%4)*.25]);
    }
  }
});

test('a recovery at impact updates the exact cut before pausing and after resuming',()=>{
  for(const k of [453,454,455,456]){
    const s=new Session(createTrack(),true),rec=new Recorder(s.race);
    const held={assist:false,abs:true,tc:true,throttle:1,brake:0,steer:0,digital:true};
    while(s.countdown>0)s.tick(held,{beep(){}});
    const run=i=>{s.tick({...held,steer:+(i>360)});rec.record(s.race)};
    for(let i=1;i<=452;i++)run(i);
    const priorX=s.player.x;
    for(let i=453;i<=k;i++)run(i);
    const t=s.race.time;
    assert.ok(s.player.impact>.5);
    assert.ok(s.recover());
    rec.complete(s.race);
    for(const extra of [0,8]){
      for(let i=1;i<=extra;i++)run(k+i);
      const {x,speed,impact,scrape}=rec.at(t).cars[0];
      assert.ok(Math.abs(x)<.1);
      assert.deepEqual([speed,impact,scrape],[18,0,0]);
      assert.ok(Math.abs(rec.at(t-1e-9).cars[0].x-priorX)<1e-5);
      assert.equal(rec.at(t-1e-9).cars[0].impact>0,k>453);
    }
  }
});

test('explicit captures survive temporary pause poses, irregular sampling and wrap',()=>{
  const {race,player:p}=new Session(createTrack(),true);
  const rec=new Recorder(race),saved=[];
  for(let k=1;k<=3803;k++){
    race.time+=k%3===1?3*step:step;
    p.x=(k%19)*.25;
    p.speed=(k%17)*2;
    p.scrape=(k%4)*.125;
    p.pitPhase=k%4===1?'service':'exit';
    const force=k%4===1||k%4===2;
    rec.record(race,force);
    if(force||k%4===0)saved.push({time:race.time,x:p.x,speed:p.speed,scrape:p.scrape,phase:p.pitPhase});
    if(k%5===0||k%4===3)rec.complete(race);
  }
  assert.equal(rec.end,race.time);
  const retained=saved.filter(q=>q.time>=rec.start);
  assert.ok(retained.length>=900);
  for(const q of retained.reverse()){
    const c=rec.at(q.time).cars[0];
    assert.deepEqual([c.x,c.speed,c.scrape,c.pitPhase],[q.x,q.speed,q.scrape,q.phase]);
  }
});

test('seeking back from reverse to a fast forward clip uses the recorded gear for wheel turns',()=>{
  const {race,player:p}=new Session(createTrack(),true);
  const angle=90/.36*step;
  Object.assign(p,{gear:6,speed:90,spin:0});
  const rec=new Recorder(race);
  for(let k=1;k<=400;k++){
    race.time+=step;
    if(k>4)p.speed=Math.max(0,p.speed-.3);
    p.spin=(p.spin+p.speed/.36*step)%(2*Math.PI);
    if(k===400)p.gear=-1;
    rec.record(race);
  }
  for(const start of [0,rec.end,0,rec.end]){
    rec.at(start);
    const c=rec.at(2*step).cars[0];
    assert.equal(c.gear,6);
    assert.ok(Math.abs(Math.sin(c.spin)-Math.sin(2*angle))<1e-6);
  }
});

// Start just short of the box. Keep the real pit service and gear logic.
function serviceReplay(track,RecorderCtor,offset,wing,rival,wrap=false){
  const s=new Session(track,false,false,9,1),race=s.race;
  const car=race.cars[rival?1:0],other=race.cars[rival?0:1];
  race.time=55;
  const base=4*track.length;
  Object.assign(car,{s:base+19.9996,x:14.5,pitting:true,pitPhase:'lane',pitBase:base,
    pitDecel:12,pitServiced:false,gear:1,speed:.02,compound:'Soft',replacement:'Hard',
    wingChange:wing,wingDamage:wing?.5:0,wingLeft:wing?.75:0,wingRight:wing?.25:0});
  other.s=360;other.speed=30;
  car.wear.fill(.625);
  const tape=new RecorderCtor(race);
  function record(){
    race.time+=step;
    other.s+=.25;
    tape.record(race);
  }
  const lead=4+offset+(wrap?3600:0);
  for(let i=0;i<lead-1;i++)record();
  const ticks=wing?792:312;
  const rows=[];
  function sample(){
    rows.push({t:race.time,phase:car.pitPhase,left:car.serviceLeft,compound:car.compound,
      wing:car.wingDamage,wear:car.wear[0],stops:car.stops,traffic:other.s});
  }
  sample();
  for(let i=0;i<ticks+5;i++){
    pits(s,step);
    record();
    sample();
    if(i===119||i===ticks-2){
      // Enter Instant replay before the crew has released the car.
      tape.complete(race);
      for(const j of [i+1,i-1,1,i+1]){
        const shown=tape.at(rows[j].t).cars[car.id];
        assert.equal(shown.pitPhase,'service');
        assert.equal(shown.serviceLeft,rows[j].left);
        assert.equal(shown.compound,'Soft');
        assert.equal(shown.replacement,'Hard');
        assert.equal(!!shown.wingChange,wing);
        assert.equal(shown.stops,0);
      }
    }
  }
  tape.complete(race);
  assert.equal(rows[1].phase,'service');
  assert.equal(rows[ticks-1].phase,'service');
  assert.equal(rows[ticks].phase,'exit');
  assert.equal(rows[ticks].stops,1);
  assert.equal(rows[ticks].compound,'Hard');
  return {rows,tape,id:car.id,other:other.id};
}

test('each service follows the pit clock on entry, repair and exit, even on a reverse seek',()=>{
  const track=createTrack();
  for(const wing of [false,true])for(const rival of [false,true])for(let offset=0;offset<4;offset++){
    const {rows,tape,id,other}=serviceReplay(track,Recorder,offset,wing,rival,offset===3);
    for(let i=rows.length-2;i>=1;i--){
      const actual=rows[i];
      for(const skew of [-1e-9,0,1e-9]){
        const expected=rows[i-Number(skew<0)];
        const replay=tape.at(actual.t+skew);
        const c=replay.cars[id];
        assert.equal(c.pitPhase,expected.phase);
        assert.equal(c.serviceLeft,expected.left);
        assert.equal(c.compound,expected.compound);
        assert.equal(c.stops,expected.stops);
        assert.equal(c.wingDamage,expected.wing);
        for(const w of c.wear)assert.ok(Math.abs(w-expected.wear)<1e-6);
        assert.ok(Math.abs(replay.cars[other].s-actual.traffic)<1e-5);
      }
    }
  }
});
