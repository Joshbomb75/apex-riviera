import { test } from 'node:test';
import assert from 'node:assert/strict';
import {FirstDrive,driveCue,driveStick,drivePrompts} from '../src/firstDrive.js';
import { Session, duration, step } from '../src/session.js';
import { createTrack } from '../src/track.js';
import { drivingKeys } from '../src/keyboard.js';

function simulate(solo){
  const track=createTrack();
  const s=new Session(track,solo);
  const buzz=[];
  const sound={beep:go=>buzz.push(go)};
  const input={assist:true,throttle:1,steer:0,brake:0,digital:true};
  const p=s.player;
  while(s.countdown>0)s.tick(input,sound);
  assert.deepEqual(buzz,[false,false,false,true]);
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
const throttle={assist:true,digital:true,throttle:1,steer:0,brake:0};
const labels={key:k=>({KeyW:'I',KeyA:'J',KeyD:'L',KeyR:'U',ShiftLeft:'9'})[k]};

test('First drive waits for the driver, including held triggers and pedals',()=>{
  assert.throws(()=>new FirstDrive(createTrack(null,'summit')),/Port Azur/);
  for(const wheel of [true,false]){
    const s=new FirstDrive(createTrack(null,'azur'));
    const input={...throttle,digital:false,wheel};
    const cue=()=>driveCue(s,labels,!wheel,wheel);
    const grid=s.race.cars.map(c=>[c.s,c.x,c.speed,c.gear]);
    for(let i=0;i<720;i++)s.tick(input);
    assert.deepEqual(s.race.cars.map(c=>[c.s,c.x,c.speed,c.gear]),grid);
    assert.equal(s.elapsed,0);
    assert.equal(s.recover(),false);
    assert.equal(s.pitsOpen,false);
    assert.equal(cue()[1],wheel?'Release pedal':'Release RT');
    s.tick({...input,throttle:.05});
    assert.equal(s.waiting,true);
    assert.equal(cue()[1],wheel?'Press the pedal':'Hold RT to go');
    s.tick(input);
    assert.ok(s.elapsed>0);
    assert.ok(!s.onGrid);
    assert.ok(s.player.s>1960);
  }
});

test('First drive is a real three-turn chase and boost is optional',()=>{
  for(const boost of [false,true]){
    const s=new FirstDrive(createTrack(null,'azur'));
    const p=s.player;
    assert.equal(driveCue(s,labels)[1],'Hold I to go');
    // A driver responds to the three actual cues after 300 ms. No
    // teleport, steering assist script, time injection or AI pace edit.
    const delay=Array(36).fill(0);
    const turns=new Set();
    let swaps=0,last=s.position,deployments=0,acknowledged=false;
    for(let i=0;i<30/step&&s.finishTime===null;i++){
      const [heading='',action='']=driveCue(s,labels)??[];
      const steer=heading.startsWith('Steer now')?(action.endsWith('J')?-1:1):0;
      if(steer)turns.add(heading+'/'+action);
      delay.push(steer);
      const deploy=boost&&p.s>=2667;
      s.tick({...throttle,steer:delay.shift(),deploy});
      if(last!==s.position){last=s.position;swaps++}
      if(p.deploying)deployments++;
      if(s.boosted){
        assert.ok(deployments>0);
        assert.equal(driveCue(s,labels)[1],'Boost!','keep the acknowledgement through shifts');
        acknowledged=true;
      }
    }
    assert.ok(s.finishTime>0&&s.finishTime<30);
    while(!s.advanceResults()){}
    assert.equal(s.results.size,2);
    assert.equal(s.order[0],s.position===1?p:s.race.cars[1]);
    assert.ok(swaps>=1);
    assert.ok(turns.size>=2);
    assert.equal(p.warnings,0);
    assert.equal(p.penalty,0);
    assert.equal(s.boosted,boost);
    assert.equal(deployments>0,boost);
    assert.equal(acknowledged,boost);
  }
});

test('First drive shows a target only for gamepad turns and recentres',()=>{
  const s=new FirstDrive(createTrack(null,'azur'));
  const pad={...throttle,digital:false,throttle:0,padSteer:false};
  const aim=(controller=true,wheel=false)=>driveCue(s,labels,controller,wheel)?.[2]??null;
  s.tick(pad);
  assert.equal(aim(),null);
  s.tick({...pad,throttle:1});
  for(const [x,expected] of [[2145,null],[2146,.5],[2224,0],[2318,-.5],[2442,0],[2479,.5],[2650,null]]){
    s.player.s=x;
    assert.equal(aim(),expected);
    assert.equal(aim(false),null);
    assert.equal(aim(false,true),null);
  }
  s.player.s=2177;
  const controller={buttons:Array(8).fill({value:0})};
  assert.equal(driveStick({steer:.5,padSteer:true},controller,false),.5);
  assert.equal(driveStick({steer:0},controller,false),null);
  assert.equal(driveStick({steer:0},controller,true),0);
  assert.equal(driveStick({steer:0,wheel:true},controller,true,true),null);
  assert.equal(driveStick({steer:.5,padSteer:true},controller,true,true),.5);
  assert.equal(driveStick({steer:0,wheel:true},controller,true,false),0);
  controller.buttons[7]={value:1};
  assert.equal(driveStick({steer:0,wheel:true},controller,false),0);
  assert.equal(driveStick({steer:.6,wheel:true},controller,true),null);
  assert.equal(driveStick({steer:1,digital:true},controller,true),null);
  assert.equal(driveStick({steer:0},null,true),null);
  s.hints=false;
  assert.equal(aim(),null);
  s.stuck=1;
  assert.equal(aim(),null);
});

test('First drive follows the active accelerator when the wheel stays connected',()=>{
  const s=new FirstDrive(createTrack(null,'azur'));
  s.tick({...throttle,trigger:0,pedal:0});
  s.player.s=2700;
  function offer(key,rt,pedal,prompt=false){
    const pad={buttons:{7:{value:rt}}};
    const input={wheel:true,steer:0,throttle:Math.max(key,rt,pedal)};
    const {stick,rim}=drivePrompts(s,input,pad,prompt,{throttle:pedal});
    return driveCue(s,labels,stick!=null,rim)[1];
  }
  assert.equal(offer(1,0,0),'Hold I + 9');
  assert.equal(offer(0,1,0,true),'Hold RT + RB');
  assert.equal(offer(0,0,1,true),'Hold 9');
  assert.equal(offer(0,0,0,true),'Hold 9');
  assert.equal(offer(1,.6,.3),'Hold I + 9');
  assert.equal(offer(1,1,0),'Hold RT + RB');
  assert.equal(offer(1,1,1),'Hold 9');
  const resume=drivePrompts(s,null,{buttons:[]},true,null);
  assert.equal(driveCue(s,labels,resume.pad,resume.rim)[1],'Hold I + 9');
  s.campaign=true;
  assert.equal(offer(0,.8,.2),'Hold RT');
  assert.equal(offer(0,.2,.8),'Stay on the power');
  assert.equal(offer(1,0,0),'Hold I');
  assert.equal(s.pedal,false,'the launch source is unchanged');
});

test('First drive retains mixed steering through centre without stealing the pedal',()=>{
  const s=new FirstDrive(createTrack(null,'azur'));
  s.tick({...throttle,throttle:0,trigger:0,pedal:0});
  s.tick({...throttle,wheel:true,digital:false,trigger:0,pedal:1});
  s.player.s=2177;
  function cue(steer,wheel,padSteer=false){
    const input={throttle:1,steer,wheel,padSteer};
    const {stick,rim}=drivePrompts(s,input,{buttons:[]},true,{throttle:1});
    return [driveCue(s,labels,stick!=null,rim)[1],stick];
  }
  assert.deepEqual(cue(0,true),['Right',null]);
  assert.deepEqual(cue(.5,false,true),['Ease right',.5]);
  assert.deepEqual(cue(0,true),['Ease right',0]);
  const resume=drivePrompts(s,null,{buttons:[]},false,{throttle:1});
  assert.deepEqual(resume,{pad:true,rim:false,stick:null});
  assert.deepEqual(cue(1,false),['Right · L',null]);
  assert.deepEqual(cue(0,true),['Right · L',null]);
  assert.deepEqual(cue(.2,true),['Right',null]);
  s.player.s=2700;
  assert.deepEqual(cue(1,false),['Hold 9',null]);
});

test('First drive adapts to binding, device, missed turns and actual deployment',()=>{
  const s=new FirstDrive(createTrack(null,'azur'));
  const cue=(pad=false)=>driveCue(s,labels,pad,false)?.[1];
  s.tick(throttle);
  assert.equal(cue(),'Hold I');
  s.player.s=2177;
  assert.equal(cue(),'Right · L');
  s.player.s=2246;
  assert.equal(cue(),'Straighten up');
  s.player.s=2360;
  assert.equal(cue(),'Left · J');
  assert.equal(cue(true),'Ease left');
  s.player.s=2670;
  assert.equal(cue(),'Hold I + 9');
  assert.equal(cue(true),'Hold RT + RB');
  s.player.deploying=true;
  assert.equal(cue(),'Boost!');
  s.hints=false;
  assert.equal(cue(),undefined);
  s.stuck=1;
  assert.equal(cue(),'Recover · U');
  assert.equal(cue(true),'Recover · X');
});

test('First drive leaves room to release the last right across different responses',()=>{
  const track=createTrack(null,'azur');
  // Delay each key change after seeing its instruction. The 30 Hz phase
  // and the extra eight ticks on the first release used to hit the wall
  // before the final prompt. A warning alone misses some long scrapes.
  for(const [lag,interval=1,phase=0] of [
    [[1,0,0,0,0,0]],[[1,1,1,1,1,1]],[[1,1,1,0,1,1]],[[0,8,0,0,0,0]],
    [[0,0,0,0,0,0],4,3],[[0,0,0,0,0,54],4,3],[[44,40,41,40,43,90],4,2]
  ]){
    const s=new FirstDrive(track),p=s.player,keys=new Set(['KeyW']);
    s.campaign=true;
    s.tick({...throttle,throttle:0});
    const marks=[],pending=[];
    let command='',gap=Infinity;
    for(let i=0;i<25/step&&s.finishTime===null;i++){
      if((i+phase)%interval===0){
        const [title,action]=driveCue(s,labels);
        const next=action==='Right · L'?'KeyD':action==='Left · J'?'KeyA':'';
        if(next!==command){
          const delay=lag[marks.length];
          assert.ok(Number.isFinite(delay),'one steady cue per change');
          command=next;
          pending.push({at:i+delay,next});
          marks.push([title,action]);
        }
      }
      if(pending[0]?.at===i){
        const {next}=pending.shift();
        keys.delete('KeyA');keys.delete('KeyD');
        if(next)keys.add(next);
      }
      s.tick({...throttle,...drivingKeys(keys)});
      // Use the rotated footprint, as in the road contact solver.
      const corner=2.71*Math.abs(Math.sin(p.yaw))+1.015*(Math.abs(Math.cos(p.yaw))-1);
      gap=Math.min(gap,(p.wall??s.race.wall)-corner-Math.abs(p.x));
      assert.ok(!p.wallSide&&!p.wallLoad,'wall contact at '+p.s);
    }
    assert.deepEqual(marks.map(m=>m[1]),['Right · L','Straighten up','Left · J','Straighten up','Right · L','Hold I']);
    assert.equal(marks[5][0],'Straighten up');
    assert.equal(pending.length,0);
    assert.ok(gap>.25);
    assert.ok(s.finishTime>0&&s.finishTime<25);
    assert.equal(p.warnings,0);
    assert.equal(p.penalty,0);
    assert.equal(s.boosted,false);
  }
});

test('First drive still allows a missed turn and a real recovery penalty',()=>{
  const s=new FirstDrive(createTrack(null,'azur')),p=s.player;
  // Replay actual button times, ignoring the new guidance. Holding right
  // too long should still carry the driver to the barrier with assists on.
  const times=[401,610,849,1108,1183,1566];
  let steer=0,loaded=false,recovered=false;
  for(let i=0;i<30/step&&s.finishTime===null;i++){
    const n=times.indexOf(i);
    if(n!==-1)steer=[1,0,-1,0,1,0][n];
    if(!recovered&&driveCue(s,labels)?.[1]==='Recover · U'){
      assert.ok(loaded);
      assert.equal(driveCue(s,labels)[3],'+5 s','show the cost before the driver commits');
      assert.equal(p.penalty,0);
      const at=p.s;
      assert.ok(s.recover());
      assert.equal(p.s,at);
      assert.equal(p.x,0);
      assert.equal(p.penalty,5);
      assert.equal(driveCue(s,labels)?.[3],undefined);
      recovered=true;
    }
    s.tick({...throttle,steer});
    if(p.wallSide===1&&p.wallLoad>.01)loaded=true;
  }
  assert.ok(recovered&&s.finishTime>0);
  assert.equal(s.finishTime,s.rawTime(p)+5);
});

test('First drive leaves Marchi room on the outside after an early lift',()=>{
  const track=createTrack(null,'azur'),contacts=[];
  // Each driver follows the visible bindings, coasting briefly before
  // the first right. The final release used to send all seven across
  // the other car's line even with no more steering input.
  for(const [off,duration,delay,interval=1] of [
    [110,106,4],[110,106,18],[110,106,22],[110,106,[4,4,4,36,4,4]],
    [108,108,20,2],[100,100,20,4],[108,108,20,4],
    // Also leave room for a late key-up. At 30 Hz the first frame
    // after a 750 ms delay is 92 simulation ticks later.
    [112,108,[0,0,0,0,0,92],4],[100,108,[24,24,24,24,24,92],4]
  ]){
    const s=new FirstDrive(track),p=s.player,keys=new Set();
    s.campaign=true;
    s.tick({...throttle,throttle:0});
    const lag=Array.isArray(delay)?delay:Array(6).fill(delay);
    const contact=s.race.contact;
    let hits=0;
    s.race.contact=function(a,b){
      const touched=contact.call(this,a,b);
      if(touched)hits++;
      return touched;
    };
    let command='',due=-1,n=0;
    for(let i=0;i<25/step&&s.finishTime===null;i++){
      if(i%interval===0){
        const action=driveCue(s,labels)[1];
        const next=action==='Right · L'?'KeyD':action==='Left · J'?'KeyA':'';
        if(next!==command){
          assert.equal(due,-1);
          command=next;
          due=i+lag[n++];
        }
      }
      if(i===due){
        keys.delete('KeyA');keys.delete('KeyD');
        if(command)keys.add(command);
        due=-1;
      }
      if(i>=off&&i<off+duration)keys.delete('KeyW');
      else keys.add('KeyW');
      s.tick({...throttle,...drivingKeys(keys)});
      assert.ok(!p.wallSide&&!p.wallLoad);
    }
    if(hits)contacts.push({off,duration,delay,interval,hits});
    assert.equal(n,6);
    assert.equal(due,-1);
    assert.ok(s.finishTime>0&&s.finishTime<25);
    assert.equal(p.warnings,0);
    assert.equal(p.penalty,0);
  }
  assert.deepEqual(contacts,[]);
});

test('First drive keeps an exit cue through a change of line or idle wheel',()=>{
  const track=createTrack(null,'azur'),failures=[];
  // React at the next HUD poll after each delay. In particular 750 ms
  // is 90 ticks at 60 Hz but rounds up to 92 on a 30 Hz display.
  for(const [chassis,off,duration,interval,lag,idle=false,phase=0] of [
    [0,120,96,4,[32,32,32,32,32,90]],
    [1,112,112,4,[24,24,24,24,24,90]],
    [2,112,96,4,[32,32,32,32,32,90]],
    [0,108,108,4,[4,4,4,4,4,90],true],
    [0,108,108,2,[4,4,4,4,4,90],true],
    [0,100,92,4,[0,0,0,0,0,0],true],
    [2,112,96,2,[2,6,2,2,4,0]],
    // Already alongside at the exit. A later call here cost 771 wall ticks.
    [1,108,104,2,[16,16,16,16,16,96]],
    [0,92,118,4,[11,9,3,8,3,90],false,2]
  ]){
    const s=new FirstDrive(track),p=s.player,keys=new Set();
    s.campaign=true;
    const input={...throttle,setup:{chassis},throttle:0,pedal:0,trigger:0};
    s.race.configureCar(p,input);
    s.tick(input);
    let n=0,due=-1,command='',wall=0,hits=0,release;
    const contact=s.race.contact;
    s.race.contact=function(a,b){
      const touched=contact.call(this,a,b);
      if(touched)hits++;
      return touched;
    };
    for(let i=0;i<40/step&&s.finishTime===null;i++){
      if((i+phase)%interval===0){
        const [title,line]=driveCue(s,labels);
        const next=line==='Right · L'?'KeyD':line==='Left · J'?'KeyA':'';
        if(next!==command){
          assert.equal(due,-1);
          command=next;
          if(n===5)release=title;
          due=i+lag[n++];
        }
        if(due>=0&&i>=due){
          keys.delete('KeyA');keys.delete('KeyD');
          if(command)keys.add(command);
          due=-1;
        }
      }
      if(i>=off&&i<off+duration)keys.delete('KeyW');
      else keys.add('KeyW');
      Object.assign(input,drivingKeys(keys));
      // With a calibrated wheel present, releasing a key immediately
      // returns the centred wheel sample to the physics model.
      input.wheel=idle&&!input.steer;
      input.digital=!input.wheel;
      s.tick(input);
      if(p.wallSide||p.wallLoad)wall++;
    }
    if(wall||hits||release!=='Straighten up')
      failures.push({chassis,idle,interval,off,wall,hits,release});
    assert.equal(n,6);
    assert.equal(due,-1);
    assert.ok(s.finishTime>0&&s.finishTime<40);
  }
  assert.deepEqual(failures,[]);
});

test('First drive gives time to unwind before offering optional boost',()=>{
  const track=createTrack(null,'azur');
  // Recorded right, left, right after an early lift. Sample every
  // fourth tick like a 30 Hz HUD. Give boost the same reaction time.
  for(const reaction of [24,90]){
    const s=new FirstDrive(track),p=s.player;
    const input={...throttle,setup:{chassis:0},pedal:0,trigger:0,throttle:0};
    s.race.configureCar(p,input);
    s.tick(input);
    let shown,up,offer,ack;
    for(let i=0;i<25/step&&s.finishTime===null;i++){
      if((i+2)%4===0){
        const [title,line]=driveCue(s,labels);
        if(title==='Straighten up'){
          assert.equal(line,'Hold I');
          shown??=i;
          if(i>=shown+reaction)up??=i;
        }
        if(title==='Boost to the flag'){
          assert.equal(line,'Hold I + 9');
          assert.ok(up<i,'release the last turn before asking for boost');
          offer??=i;
        }
        if(line==='Boost!')ack??=i;
      }
      input.throttle=+(i<92||i>=210);
      input.steer=i>=462&&i<670?1:i>=898&&i<1158?-1:i>=1230&&up==null?1:0;
      input.deploy=i>=offer+24;
      s.tick(input);
      assert.ok(!p.wallSide&&!p.wallLoad);
    }
    assert.ok(offer-shown>=72,'at least 0.6 s to read the steering cue here');
    assert.ok(ack>offer&&s.boosted&&s.finishTime>0);
    assert.equal(p.warnings,0);
  }
});

test('First drive distinguishes a deliberate reverse from a spin or a blocked car',()=>{
  const track=createTrack(null,'azur');
  for(const hints of [true,false]){
    const s=new FirstDrive(track),p=s.player;
    s.campaign=true;
    s.hints=hints;
    const input={...throttle,setup:{chassis:0},pedal:0,trigger:0,throttle:0,abs:true,tc:true};
    s.race.configureCar(p,input);
    s.tick(input);
    // Brake to a halt on the approach, let go, then press again to
    // back up. Keep reversing beyond the lap warning and return to W.
    let backing=0;
    for(let i=0;i<2200;i++){
      input.throttle=+(i<1331||i>=2038);
      input.brake=+(i>=1331&&i<1605||i>=1617&&i<2038);
      input.steer=i>=420&&i<632||i>=1200&&i<1331?1:i>=864&&i<1124?-1:0;
      s.tick(input);
      if(p.gear<0&&p.speed>4){
        backing++;
        assert.equal(p.wallSide,0);
        assert.notEqual(driveCue(s,labels)?.[0],'Back on track');
      }
    }
    assert.ok(backing>300);
    assert.ok(p.gear>0&&p.speed>2);
    assert.equal(p.penalty,0);
  }
});

test('First drive drops recovery advice after a full multipoint turn',()=>{
  // Uninterrupted low-speed reverse and forward arcs. The car turns
  // through a full revolution and backs straight down the road.
  const s=new FirstDrive(createTrack(null,'azur')),p=s.player;
  const input={...throttle,setup:{chassis:0},pedal:0,trigger:0,throttle:0,abs:true,tc:true};
  s.race.configureCar(p,input);
  s.tick(input);
  const actions=new Map([
    [0,'W'],[120,'S'],[380,''],[392,'SA'],[628,'W'],[688,'WD'],
    [796,'S'],[868,''],[880,'SA'],[1112,'W'],[1176,'WD'],
    [1280,'S'],[1352,''],[1364,'SA'],[1592,'W'],[1652,'WD'],
    [1760,'S'],[1832,''],[1844,'SA'],[2076,'W'],[2136,'WD'],
    [2200,'S'],[2244,''],[2256,'S']
  ]);
  let keys='',helped=false;
  for(let i=0;i<2660;i++){
    keys=actions.get(i)??keys;
    input.throttle=+keys.includes('W');
    input.brake=+keys.includes('S');
    input.steer=keys.includes('A')?-1:+keys.includes('D');
    s.tick(input);
    assert.equal(p.wallSide,0);
    if(p.gear<0&&Math.cos(p.yaw)<0&&driveCue(s,labels)?.[0]==='Back on track')helped=true;
  }
  assert.ok(helped,'keep the prompt when facing backwards');
  assert.ok(p.gear<0&&p.speed>7&&Math.cos(p.yaw)>.99);
  assert.notEqual(driveCue(s,labels)?.[0],'Back on track');
});

test('First drive leaves room after an early left release or a switch from the stick',()=>{
  const track=createTrack(null,'azur'),failures=[];
  // Manta, early lift, one calibrated wheel at rest throughout. On the
  // second line the driver moves from half-stick to A during the left.
  for(const [stick,release] of [[false,40],[false,60],[true,48],[true,72]]){
    const s=new FirstDrive(track),p=s.player;
    s.campaign=true;
    const input={...throttle,setup:{chassis:2},pedal:0,trigger:0,throttle:0,abs:true,tc:true};
    s.race.configureCar(p,input);
    s.tick(input);
    let turn,up,wall=0;
    for(let i=0;i<45/step&&s.finishTime===null;i++){
      if(i%4===0&&i>1180){
        const [title,line]=driveCue(s,labels);
        if(line==='Right · L')turn??=i+20;
        if(title==='Straighten up')up??=i+release;
      }
      input.throttle=+(i<108||i>=216);
      const right=i>=464&&i<(stick?676:672),left=i>=(stick?908:904)&&i<(stick?1164:1088);
      const axis=stick&&i<1140?(right?.5:left?-.5:0):0;
      input.padSteer=!!axis;
      input.padAxis=axis;
      input.steer=axis||(right||i>=turn&&(up==null||i<up)?1:left?-1:0);
      input.wheel=!input.steer;
      input.digital=!input.wheel&&!axis;
      s.tick(input);
      if(p.wallSide||p.wallLoad)wall++;
    }
    assert.ok(turn<up&&s.finishTime>0);
    if(wall||p.warnings||p.penalty)failures.push({stick,release,wall});
  }
  assert.deepEqual(failures,[]);
});
