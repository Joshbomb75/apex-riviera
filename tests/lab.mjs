import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Scene} from 'three';
import {createTrack} from '../src/track.js';
import {Session,step,duration,recentLapLimit} from '../src/session.js';
import {WeekendSession} from '../src/weekend.js';
import {baseline} from '../src/setup.js';
import {Benchmark} from '../src/benchmark.js';
import {Trace,Trial,trialKey,LapBook} from '../src/lab/trace.js';
import {createGhost} from '../src/lab/ghost.js';
import {analysis,sectionsFor} from '../src/lab/analysis.js';

const track=createTrack();
const settings={...baseline,chassis:0,assist:true,manual:false,abs:true,tc:true};
function store(){
  const data=new Map();
  return {getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)};
}
function session(book,frontWing=3){
  const s=new Session(track,true),driver=new Benchmark(),setup={...settings,frontWing};
  const trial=new Trial(s,setup,book);
  s.countdown=0;
  function until(done,control=()=>driver.control(s)){
    for(let i=0;i<100/step&&!done();i++){
      const input={throttle:0,brake:0,steer:0,...control()};
      input.setup=setup;
      s.tick(input);
      trial.tick();
    }
    assert.ok(done());
  }
  return {s,trial,until};
}

test('backing across the timing line keeps a single clock and saves the full ghost',()=>{
  const db=store(),{s,trial,until}=session(new LapBook(db));
  const p=s.player;
  until(()=>s.start!==null);
  const start=s.start;
  until(()=>!p.speed,()=>({brake:1}));
  until(()=>p.reverseReady,()=>({}));
  until(()=>p.s<84,()=>({brake:1}));
  assert.ok(p.reversing&&!p.invalidLap);
  until(()=>p.s>88,()=>({throttle:1}));
  assert.equal(s.start,start);
  assert.equal(s.completedLaps,0);
  assert.deepEqual(trial.splits,[]);
  until(()=>s.completedLaps===1);
  const ghost=new LapBook(db).read(trial.key,track.length).best;
  assert.equal(ghost.time,s.laps[0]);
  assert.ok(ghost.samples.some(sample=>sample.s<0));
  assert.equal(ghost.atDistance(0).time,0);
  assert.ok(Math.abs(ghost.sectors.reduce((a,b)=>a+b)-ghost.time)<1e-9);
});

test('same turn with two real setups, official sector totals and persistent fastest ghost',()=>{
  const db=store();
  let {s,trial,until}=session(new LapBook(db));
  assert.equal(trial.ghost(),null);
  const parts=sectionsFor(trial);
  assert.equal(parts.length,4+track.turns.length);
  assert.match(analysis(trial,0,parts[0]).html,/Set a clean lap/);
  until(()=>s.laps.length===1);
  assert.equal(s.lapValid[0],true);
  const first=trial.pair.last;
  assert.equal(first.time,s.laps[0]);
  assert.equal(first,trial.pair.best);
  assert.equal(trial.pair.reference,null);
  assert.equal(first.atDistance(0).time,0);
  assert.equal(first.atTime(first.time).s,track.length);
  assert.ok(first.samples.some(v=>v.throttle>.8));
  assert.ok(first.samples.some(v=>v.brake>.2));
  assert.ok(first.samples.some(v=>Math.abs(v.steer)>.03));
  ({s,trial,until}=session(new LapBook(db),8));
  assert.equal(trial.pair.best.time,first.time);
  until(()=>s.start!==null);
  assert.equal(trial.ghost(),null,'ghost fades through the driver at the start');
  const t=parts[4];
  until(()=>trial.distance>=t.entry);
  const compare=first.atDistance(trial.distance);
  assert.ok(Math.abs(trial.delta-(s.elapsed-compare.time))<.001);
  const orig=s.player.s;
  s.player.s-=20;
  const ghost=trial.ghost();
  assert.ok(ghost.alpha>.95);
  assert.ok(Math.abs(ghost.s-85-first.atTime(s.elapsed).s)<.001);
  assert.equal(s.race.cars.length,1);
  s.player.s=orig;
  until(()=>trial.splits.length===1);
  assert.equal(trial.marker.sector,1);
  assert.ok(Math.abs(trial.marker.delta-(trial.splits[0]-first.sectors[0]))<1e-7);
  until(()=>s.laps.length===1);
  assert.equal(s.lapValid[0],true);
  const {last,reference}=trial.pair;
  assert.equal(trial.marker.sector,3);
  assert.ok(Math.abs(last.sectors.reduce((a,b)=>a+b)-s.laps[0])<1e-9);
  assert.equal(last.setup.frontWing,8);
  assert.equal(reference.setup.frontWing,3);
  assert.equal(last.mixed,false);
  const {at,html}=analysis(trial,4,t);
  assert.ok(at>=t.start&&at<=t.end);
  assert.ok(html.includes(duration(s.laps[0]))&&html.includes(duration(first.time)));
  assert.match(html,/Exit speed/);
  assert.doesNotMatch(html,/NaN|Infinity|undefined/);
  const restored=new LapBook(db).read(trial.key,track.length);
  assert.equal(restored.best.time,Math.min(first.time,last.time));
  assert.equal(restored.last.time,last.time);
  assert.equal(restored.reference.time,first.time);
  assert.deepEqual(restored.last.setup,last.setup);
  assert.deepEqual(restored.last.sectors,last.sectors);
  // Even a slower third clean lap should compare to the existing best.
  const slow=first.time>last.time?first:last;
  trial.book.save(trial.key,slow);
  assert.equal(trial.pair.best.time,restored.best.time);
  assert.equal(trial.pair.reference.time,restored.best.time);
  until(()=>s.elapsed>1);
  assert.ok(s.recover());
  assert.equal(trial.ghost(),null);
  const saved=db.getItem(trial.key);
  until(()=>s.laps.length===2);
  assert.equal(trial.invalid,true);
  assert.equal(db.getItem(trial.key),saved);
});

const pose=(time,s,yaw=0)=>({time,s,yaw,x:1.5,steer:.05,throttle:.83,brake:0,speed:30,pitch:0,roll:0});
for(const [field,elapsed,short,speed] of [['distance',80,.000030,1],['time',1024.00010,.001,80]]){
  test('a ghost sample rounded up in '+field+' beside the finish survives reload',()=>{
    const circuit=createTrack(null,'summit'),length=circuit.length;
    const db=store(),s=new Session(circuit,true),trial=new Trial(s,settings,new LapBook(db));
    s.countdown=0;
    // Skip the intervening drive. Use Session for beam crossings and
    // interpolation, Trial for sector checks and its eighth-tick sample.
    s.race.step=(_,input)=>{s.player.s=input.distance;s.race.time=input.time};
    function pass(distance,time){
      s.tick({distance:85+distance,time:1+time});
      trial.tick();
    }
    pass(0,0);
    for(let i=1;i<=7;i++)pass(i*length/8,i*elapsed/8);
    pass(length-short,elapsed);
    pass(length-short+speed*step,elapsed+step);
    assert.deepEqual(s.lapValid,[true]);
    const {last,persisted}=trial.pair;
    assert.ok(persisted&&last.samples.length===3);
    const near=last.samples[1];
    assert.ok(near.s<length&&near.time<last.time);
    assert.ok(Math.fround(near.s)>=length||Math.fround(near.time)>=last.time);
    const cold=new LapBook(db).read(trial.key,length).last;
    assert.ok(cold,'ghost available after reload at '+elapsed+' seconds');
    assert.equal(cold.time,s.laps[0]);
    assert.deepEqual(cold.sectors,last.sectors);
    assert.equal(cold.samples.at(-1).s,length);
    assert.ok(cold.samples[1].s<length&&length-cold.samples[1].s<.002);
    assert.ok(cold.samples[1].time<cold.time&&cold.time-cold.samples[1].time<.0002);
    assert.equal(cold.atDistance(length).time,last.time);
    // Tampering the encoded sample to the original rounded-up value
    // still fails. Reading must never repair a malformed payload.
    const packet=JSON.parse(db.getItem(trial.key));
    const bytes=Buffer.from(packet.last.data,'base64');
    if(field==='distance')bytes.writeFloatBE(length,24);
    else bytes.writeFloatBE(near.time,20);
    packet.last.data=bytes.toString('base64');
    db.setItem(trial.key,JSON.stringify(packet));
    assert.equal(new LapBook(db).read(trial.key,length).last,null);
  });
}

test('packing only corrects roundoff inside the line and preserves the previous reference',()=>{
  const db=store(),book=new LapBook(db),length=4096,key='round-trip';
  const lap=(t,s)=>new Trace([pose(0,0),pose(10,5),pose(t,s),pose(80,length)],settings,[25,57]);
  book.save(key,lap(12,-3));
  const original=JSON.parse(db.getItem(key)).last;
  assert.equal(new LapBook(db).read(key,length).last.samples[2].s,-3);
  for(const bad of [lap(10,7),lap(80,7),lap(81,7),lap(79,length),lap(79,length+.01)]){
    book.save(key,bad);
    const saved=JSON.parse(db.getItem(key));
    assert.deepEqual(saved.reference,original);
    const cold=new LapBook(db).read(key,length);
    assert.equal(cold.last,null);
    assert.equal(cold.reference.samples[2].s,-3);
  }
});

test('after a spin use first passage for comparison and the actual timeline for the ghost',()=>{
  const trace=new Trace([pose(0,0),pose(1,50,3.13),pose(2,35,-3.13),pose(3,60),pose(4,100)],settings,[.9,3.2]);
  assert.equal(trace.atDistance(40).time,.8);
  assert.equal(trace.atDistance(55).time,2.8);
  assert.equal(trace.atTime(2).s,35);
  assert.ok(Math.abs(trace.atTime(1.5).yaw-Math.PI)<1e-5);
});

test('trial records isolate circuit, weather and car, reject bad saves and work offline without storage',()=>{
  const s=new Session(track,true);
  const key=trialKey(s,settings);
  assert.notEqual(key,trialKey(s,{...settings,chassis:1}));
  assert.notEqual(key,trialKey({...s,track:{id:'summit'}},settings));
  assert.notEqual(key,trialKey({...s,race:{wet:true}},settings));
  const db=store(),lap=new Trace([pose(0,0),pose(50,track.length)],settings,[17,33]);
  const book=new LapBook(db);
  book.save(key,lap);
  const packed=JSON.parse(db.getItem(key));
  assert.equal(new LapBook(db).read(key,track.length+1).last,null);
  for(const patch of [{time:NaN},{data:'bad'},{splits:[5,3]},{setup:{...settings,pressure:'<script>'}}]){
    db.setItem(key,JSON.stringify({...packed,last:{...packed.last,...patch}}));
    assert.equal(new LapBook(db).read(key,track.length).best,null);
  }
  const memoryOnly=new LapBook({getItem(){throw Error('blocked')},setItem(){throw Error('quota')}});
  memoryOnly.save(key,lap);
  assert.equal(memoryOnly.read(key,track.length).best,lap);
  assert.equal(memoryOnly.read(key,track.length).persisted,false);
});

test('even a very slow trial has bounded storage, precise splits and a mid-lap setup warning',()=>{
  const db=store();
  const {s,trial}=session(new LapBook(db));
  s.start=step;s.race.time=step;s.player.s=85;
  trial.tick();
  trial.settings.frontWing=9;
  const time=480;
  for(let i=1;i<=time/step;i++){
    s.race.time=step*(i+1);
    s.player.s=85+track.length*i*step/time;
    if(i===time/step){
      s.start=s.race.time;
      s.completedLaps++;
      s.laps.push(time);
      s.lapValid.push(true);
    }
    trial.tick();
  }
  const {last}=trial.pair;
  assert.ok(last.mixed);
  assert.ok(last.samples.length<=1800);
  assert.ok(last.sectors.every(v=>Math.abs(v-160)<1e-8));
  trial.book.save(trial.key,last);
  assert.ok(db.getItem(trial.key).length<100000);
  assert.equal(new LapBook(db).read(trial.key,track.length).best.time,time);
});

for(const practice of [false,true])test((practice?'Practice':'Time trial')+' keeps timing after 5,000 laps',()=>{
  const s=practice?new WeekendSession(track,false,'practice'):new Session(track,true);
  const db=store(),trial=practice?null:new Trial(s,settings,new LapBook(db));
  s.countdown=0;
  // Skip the driving between sectors. Session still detects each crossing
  // and owns the official time, validity, lap counter and notifications.
  s.race.step=(_,input)=>{s.player.s=input.distance;s.race.time=input.time};
  function cross(distance,time){
    s.tick({distance,time});
    trial?.tick();
  }
  const line=85,length=track.length;
  cross(line,1);
  const seconds=n=>n===1?52:n===5000?51:n%5===4?46:60+n%3;
  for(let n=1;n<=5000;n++){
    const origin=line+(n-1)*length,at=s.start,t=seconds(n);
    const valid=n%5!==4;
    if(!valid)s.invalidateLap();
    cross(origin+length/3,at+t/3);
    cross(origin+2*length/3,at+t*2/3);
    cross(line+n*length,at+t);
    assert.equal(s.completedLaps,n);
    assert.equal(s.lap,n+1);
    assert.equal(s.laps.length,Math.min(n,recentLapLimit));
    assert.equal(s.lapValid.length,s.laps.length);
    assert.equal(s.laps.at(-1),t);
    assert.equal(s.lapValid.at(-1),valid);
    assert.equal(s.message,'Lap '+n+'   /   '+(valid?duration(t):'Invalid'));
    assert.equal(s.bestLap,n===5000?51:52);
    if(trial){
      assert.equal(trial.invalid,!valid);
      assert.equal(trial.origin,line+n*length);
      assert.equal(trial.pair.best.time,s.bestLap);
    }
  }
  assert.equal(s.finishTime,null);
  const recent=Array.from({length:recentLapLimit},(_,i)=>5001-recentLapLimit+i);
  assert.deepEqual(s.laps,recent.map(seconds));
  assert.deepEqual(s.lapValid,recent.map(n=>n%5!==4));
  if(trial){
    const saved=new LapBook(db).read(trial.key,length);
    assert.equal(saved.best.time,51);
    assert.equal(saved.reference.time,52);
    assert.deepEqual(saved.best.sectors,[17,17,17]);
    const midpoint=line+5000*length+length/2;
    cross(midpoint-10,s.start+25.5);
    assert.ok(Math.abs(trial.ghost().s-midpoint)<1e-6);
    assert.ok(trial.delta>0);
  }
});

test('ghost geometry follows all three cars and cleans up between views',()=>{
  const scene=new Scene();
  const ghost=createGhost(scene,track);
  for(const chassis of [0,1,2]){
    ghost.update({...pose(3,480),chassis,alpha:.67});
    const [m]=scene.children;
    assert.equal(scene.children.length,1);
    assert.ok(m.geometry.attributes.position.array.every(Number.isFinite));
    assert.ok(m.geometry.attributes.normal.array.every(Number.isFinite));
    assert.ok(m.visible&&m.material.transparent&&!m.material.depthWrite);
    assert.equal(m.material.uniforms.opacity.value,.67);
    assert.ok(Math.abs(m.position.distanceTo(track.sample(480).pos)-1.5)<.001);
  }
  ghost.update(null);
  assert.equal(scene.children[0].visible,false);
});

for(const assist of [false,true])test('last timed step with assistance changed from '+assist+' marks only the completed lap',()=>{
  // Stage the approaches but let Session drive the tyre and timing ticks.
  for(const revert of [false,true]){
    const s=new Session(track,true),db=store(),setup={...settings,assist};
    const trial=new Trial(s,setup,new LapBook(db));
    function cross(part){
      s.race.time=3+18*part;
      Object.assign(s.player,{s:85+track.length*part/3-.1,x:0,speed:45,gear:4});
      s.tick({...setup,setup,steer:0,throttle:1,brake:0,digital:true});
      assert.equal(s.player.stability,setup.assist);
      trial.tick();
    }
    s.countdown=0;
    cross(0);cross(1);cross(2);
    setup.assist=!assist;
    if(revert)setup.assist=assist; // Paused edits alone never use an aid.
    cross(3);
    const read=()=>new LapBook(db).read(trial.key,track.length).last;
    assert.equal(read().setup.assist,assist);
    assert.equal(read().mixed,!revert);
    assert.equal(read().time,s.laps[0]);
    cross(4);cross(5);cross(6);
    assert.equal(read().setup.assist,setup.assist);
    assert.equal(read().mixed,false);
    assert.equal(read().time,s.laps[1]);
  }
});

test('a quicker lap after a wall brush replaces the saved ghost but a cut touching the same wall cannot',()=>{
  const db=store();
  function fly(ticks){
    const s=new Session(track,true),p=s.player,pilot=new Benchmark();
    const trial=new Trial(s,settings,new LapBook(db));
    let hit;
    s.countdown=0;
    for(let i=1;i<11000&&!s.laps.length;i++){
      const input={...pilot.control(s)};
      if(i>=462&&i<=(ticks===80?611:731))input.steer=+(i<462+ticks);
      s.tick(input);
      trial.tick();
      if(p.wallTimer)hit??=i;
    }
    assert.ok(hit);
    assert.equal(s.laps.length,1);
    return {s,trial};
  }
  const cut=fly(76);
  assert.ok(cut.trial.invalid);
  assert.equal(cut.trial.pair.best,null);
  const first=fly(120);
  assert.deepEqual(first.s.lapValid,[true]);
  const {s,trial}=fly(80);
  assert.deepEqual(s.lapValid,[true]);
  assert.ok(s.bestLap<first.s.bestLap);
  const saved=new LapBook(db).read(trial.key,track.length);
  assert.equal(saved.best.time,s.bestLap);
  assert.equal(saved.reference.time,first.s.bestLap);
  assert.ok(saved.best.samples.some(point=>point.x>7));
  const before=db.getItem(trial.key);
  assert.ok(fly(76).trial.invalid);
  assert.equal(db.getItem(trial.key),before);
});

// Synthetic constant deceleration, sampled on a 15 Hz clock. Keep exact
// crossing times separate from first-passage estimates between samples.
function lateTrace(length,end,metres){
  const v=55,a=7.5,begin=end-metres,brakeAt=begin/v;
  const exit=Math.sqrt(v*v-2*a*metres),stop=brakeAt+(v-exit)/a;
  const crossing=s=>s<=begin?s/v:s>=end?stop+(s-end)/exit:
    brakeAt+(v-Math.sqrt(v*v-2*a*(s-begin)))/a;
  const samples=[],time=crossing(length);
  for(let i=0;i/15<time;i++){
    const t=i/15,dt=t-brakeAt;
    const s=t<brakeAt?v*t:t>=stop?end+exit*(t-stop):begin+v*dt-a*dt*dt/2;
    samples.push({...pose(t,s),speed:t<brakeAt?v:t>=stop?exit:v-a*dt});
  }
  samples.push({...pose(time,length),speed:exit});
  return new Trace(samples,settings,[crossing(length/3),crossing(2*length/3)]);
}

for(const id of ['azur','summit','dune'])test(id+' samples the last 120 m of each road range',()=>{
  const trial=new Trial(new Session(createTrack(null,id),true),settings,new LapBook(store()));
  const parts=sectionsFor(trial),length=trial.length;
  assert.equal(parts[3].end,length);
  for(const [index,part] of parts.slice(0,4).entries()){
    const {start,end}=part;
    for(const m of [15,12,14.6]){
      const last=lateTrace(length,end,m),reference=lateTrace(length,end,0);
      const delta=x=>last.atDistance(x).time-reference.atDistance(x).time;
      const loss=delta(end)-delta(end-120);
      const split=index?last.sectors[index-1]-reference.sectors[index-1]:last.time-reference.time;
      const stride=start+10*Math.floor((end-start)/10);
      assert.ok(stride<end&&delta(stride)-delta(stride-120)<.005);
      // At this near miss the first sector estimate crosses the threshold
      // on Col du Vent, although the exact split remains below it.
      const warn=m===15||(m===14.6&&id==='summit'&&index===1);
      assert.equal(loss>=.005,warn);
      assert.equal(split>=.005,m===15);
      const {at,html}=analysis({...trial,pair:{last,reference}},index,part);
      assert.doesNotMatch(html,/NaN|Infinity/);
      assert.equal(at,warn?end-60:(start+end)/2);
      if(warn){
        assert.ok(html.includes('Largest sampled loss  /  +'+loss.toFixed(3)+' s'));
        assert.ok(html.includes('Review '+Math.round(end-120)+'–'+Math.round(end)+' m.'));
      }else assert.match(html,/Steady pace/);
      assert.equal(last.atDistance(end).s,end);
    }
  }
  const part=parts[4],last=lateTrace(length,length,15);
  const first=analysis({...trial,pair:{last}},4,part);
  assert.match(first.html,/Reference set/);
  assert.equal(first.at,(part.start+part.end)/2);
  const turn=analysis({...trial,pair:{last,reference:lateTrace(length,length,0)}},4,part);
  assert.equal(turn.at,part.entry);
  assert.match(turn.html,/Compare the throttle traces at the exit\. Exit speed matched/);
});

test('keep every stride once and compare the boundary without overrunning it',()=>{
  for(const length of [240,245]){
    const trial={settings,length,session:{track:{turns:[]}}},part=sectionsFor(trial)[0];
    const calls=[];
    class Recorded extends Trace {
      atDistance(s){calls.push(s);return super.atDistance(s)}
    }
    const last=new Recorded([pose(0,0),pose(10,length)],settings,[3,6]);
    // Discount the chart's own lookups, identical with and without a prior.
    analysis({...trial,pair:{last}},0,part);
    const chart=calls.splice(0);
    const reference=new Trace([pose(0,0),pose(10,length)],settings,[3,6]);
    analysis({...trial,pair:{last,reference}},0,part);
    const expected=[];
    for(let i=0;i<=120;i+=10)expected.push(i,i+120);
    if(length===245)expected.push(125,245);
    assert.deepEqual(calls.sort((a,b)=>a-b),[...chart,...expected].sort((a,b)=>a-b));
  }
});

test('the last window competes on first passage, with earlier windows winning ties',()=>{
  const trial={settings,length:245,session:{track:{turns:[]}}},part=sectionsFor(trial)[0];
  const trace=rows=>new Trace(rows.map(([s,t])=>pose(t,s)),settings,[8,16]);
  const reference=trace([[0,0],[120,12],[125,12.5],[240,24],[245,24.5]]);
  const review=last=>analysis({...trial,pair:{last,reference}},0,part);
  for(const extra of [.0625,.125]){
    const result=review(trace([[0,0],[120,12.125],[125,12.625],[240,24.125],[245,24.625+extra]]));
    assert.equal(result.at,60);
    assert.match(result.html,/Review 0–120 m\./);
    assert.match(result.html,/Largest sampled loss  \/  \+0\.125 s/);
  }
  // Spin at the start of the final window. Its first passage precedes
  // the reversal, while the ghost must still replay the retreat.
  const spin=trace([[0,0],[125,12.5],[122,13],[125,13.5],[240,25],[245,25.75]]);
  assert.equal(spin.atDistance(125).time,12.5);
  const result=review(spin);
  assert.equal(result.at,185);
  assert.match(result.html,/Review 125–245 m\./);
  assert.match(result.html,/Largest sampled loss  \/  \+1\.250 s/);
  assert.equal(spin.atTime(13).s,122);
});
