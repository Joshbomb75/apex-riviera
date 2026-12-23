import {test} from 'node:test';
import assert from 'node:assert/strict';
import {prepareRide,suspension,HelmetMotion} from '../src/suspension.js';
import {Feedback,gripDisplay} from '../src/feedback.js';
import {activeProfile,pixelRatio} from '../src/profile.js';
import {Recorder} from '../src/film.js';
import {WaterFilm} from '../src/visor.js';
import {step} from '../src/session.js';

function chassis(){
  const c={yaw:0,x:0,s:0,speed:0,loads:[.225,.225,.275,.275].map(x=>x*800*9.81)};
  prepareRide(c);
  return c;
}
test('braking transfer pitches the nose down and springs settle again',()=>{
  const c=chassis(),track={curvature:()=>0};
  const settle=()=>{for(let i=0;i<120;i++)suspension(c,track,step)};
  settle();
  assert.ok(Math.abs(c.ride)<1e-12);
  const parked=c.loads.slice();
  c.loads=c.loads.map((v,i)=>v+(i<2?1300:-1300));
  settle();
  assert.ok(c.pitch<-.002);
  assert.equal(c.roll,0);
  c.loads=parked;
  settle();
  assert.ok(Math.abs(c.pitch)<1e-8);
});
test('right-side kerb reaches front then rear at a wheelbase of separation',()=>{
  const c=chassis(),track={curvature:s=>s>=8?.01:0};
  c.x=6.6;c.s=-4;c.speed=33;
  const hits=[];
  for(let i=0;i<45;i++){
    c.s+=c.speed*step;
    suspension(c,track,step);
    c.travel.forEach((v,w)=>{if(v>.016&&hits[w]===undefined)hits[w]=c.s});
  }
  assert.ok(Math.abs(hits[3]-hits[1]-3.485)<step*c.speed);
  assert.equal(hits[0],undefined);
  assert.equal(hits[2],undefined);
});
test('helmet moves forward and left under braking and right cornering at both frame rates',()=>{
  const p={latG:2,longG:-3,ride:0};
  const offset=hz=>{
    const helmet=new HelmetMotion();
    for(let i=0;i<hz;i++)helmet.update(p,1/hz);
    const result=helmet.offset.slice();
    helmet.reset();
    assert.ok(helmet.offset.every(x=>x===0));
    return result;
  };
  const a=offset(30);
  assert.ok(a[0]<-.017&&a[2]<-.029);
  assert.deepEqual(a,offset(120));
});
test('replay interpolates each tyre load, hub motion and separate wheel rotations',()=>{
  const c=chassis(),race={time:0,cars:[c]};
  c.omegaFR=240;c.absActive=true;
  const r=new Recorder(race);
  for(let i=0;i<4;i++){
    race.time+=step;
    c.travel[1]+=.005;c.loads[3]+=100;
    c.spinFR=c.omegaFR*race.time%(Math.PI*2);
    r.record(race);
  }
  const p=r.at(2*step).cars[0];
  assert.ok(Math.abs(p.loads[3]-(c.loads[3]-200))<.001);
  assert.ok(Math.abs(p.travel[1]-.01)<1e-6);
  assert.ok(Math.abs(p.spinFR-4)<1e-6);
  assert.equal(p.spinFL,0);
  p.loads.fill(0);p.travel.fill(0);
  assert.ok(c.loads[0]>0&&c.travel[1]>.019);
});
test('visor beads run down at rest, lift at speed and reset on seek',()=>{
  const f=new WaterFilm();
  const tick=(t,speed)=>f.step(1/60,t,{speed},16/9,2);
  tick(0,0);
  const start=f.beads.slice(0,f.count).map(b=>b.y);
  assert.ok(f.beads.slice(0,f.count).some(b=>b.vy<0));
  for(let i=1;i<=150;i++)tick(i/60,84);
  assert.ok(f.count>0&&f.count<=212);
  assert.ok(f.beads.slice(0,f.count).some(b=>b.vy>.3));
  tick(0,0);
  assert.deepEqual(f.beads.slice(0,f.count).map(b=>b.y),start);
});
test('5060 profile limits both dimensions before applying render scale',()=>{
  const s={quality:2,profile5060:true,scale:.8};
  assert.equal(activeProfile(s).name,'RTX 5060');
  assert.equal(pixelRatio(s,3840,2160,1),2560/3840*.8);
  assert.equal(pixelRatio(s,1920,1920,2),1440/1920*.8);
  assert.equal(pixelRatio(s,1280,720,1),.8);
  assert.equal(activeProfile({...s,profile5060:false}).name,'High');
});
test('gamepad feedback throttles, respects strength and stops when disabled',()=>{
  const pulses=[];
  let reset=0;
  const pad={vibrationActuator:{playEffect:(...args)=>{pulses.push(args)},reset:()=>{reset++}}};
  const c={impact:1,shock:1,oversteer:1,lockup:1,wheelspin:1,understeer:1,curb:1};
  const f=new Feedback();
  f.update(null,c,0,1);
  f.update(pad,c,1,.5);
  f.update(pad,c,50,.5);
  assert.deepEqual(pulses,[['dual-rumble',{duration:74,weakMagnitude:.5,strongMagnitude:.5}]]);
  f.update(pad,c,52,0);
  assert.equal(reset,1);
  f.update({vibrationActuator:{playEffect(){throw Error('unavailable')}}},c,84,1);
});

test('rumble uses the first actual tyre on a kerb and the wheel feels just the front pair',()=>{
  const c=chassis();
  c.roadSpec=true;
  c.speed=36;
  const track={curvature:s=>s>=8?.01:0};
  for(const sign of [-1,1]){
    c.x=sign*6.6;
    c.s=-.13; // Front patch at 1.5 m, rear still on the straight.
    suspension(c,{curvature:()=>0},step);
    assert.equal(c.curb,0);
    assert.equal(c.kerbRack,0);
    suspension(c,track,step);
    assert.ok(c.curb>.95&&sign*c.kerbRack<-.95);
    c.s=10;
    suspension(c,{curvature:s=>s<5?.01:0},step);
    assert.ok(c.curb>.95&&c.kerbRack===0);
    c.pitting=true;
    suspension(c,track,step);
    assert.equal(c.curb,0);
    c.pitting=false;
  }
});

test('controller differentiates front and rear saturation and retains brief grip cues between pulses',()=>{
  const calls=[];
  const actuator={playEffect:(_,p)=>calls.push(p),reset:()=>calls.push('reset')};
  const pad={vibrationActuator:actuator};
  const idle={impact:0,shock:0,oversteer:0,understeer:0,lockup:0,wheelspin:0,curb:0};
  const f=new Feedback();
  f.update(pad,idle,0,.5);
  f.update(pad,{...idle,frontWarning:1},8,.5);
  assert.equal(calls.length,1);
  assert.ok(calls[0].weakMagnitude>.1&&calls[0].strongMagnitude===0);
  f.update(pad,{...idle,rearWarning:.9},24,.5);
  assert.equal(calls.length,1);
  f.update(pad,idle,73,.5);
  assert.ok(calls[1].strongMagnitude>.1&&calls[1].weakMagnitude===0);
  f.update(pad,{...idle,impact:1},80,.5);
  f.update(pad,{...idle,pitting:true},90,.5);
  f.update(pad,idle,100,.5);
  assert.equal(calls[2],'reset');
  assert.equal(calls.length,3);
});

function tyrePanel(){
  const fields={};
  const wheels=Array.from({length:4},()=>({
    dataset:{},children:Array.from({length:5},()=>({dataset:{},style:{}}))
  }));
  const discs=Array.from({length:4},()=>({style:{}}));
  const panel={hidden:true,dataset:{},querySelectorAll:key=>key==='#rotors span'?discs:wheels,
    querySelector:id=>fields[id]={children:Array.from({length:10},()=>({}))}};
  const display=gripDisplay(panel);
  const car={...chassis(),temps:[72,83,87,94],skid:[0,0,0,0],spinSlip:[0,0,0,0],
    wear:[0,0,0,0],latG:0,longG:0,dirtyAir:0,downforce:0};
  return {display,car,wheels,panel,fields,discs};
}

test('tyre telemetry uses the fitted compound in changing weather and warns before a slide',()=>{
  const {display,car,wheels,fields}=tyrePanel();
  const rain={wet:true,waterAt:()=>0};
  function colours(name,now){
    car.compound=name;
    display(car,true,now,rain);
    return wheels.map(w=>w.children[3].dataset.heat);
  }
  car.frontWarning=.8;
  assert.deepEqual(colours('Soft',0),['cold','ok','ok','ok']);
  assert.equal(fields['#handling'].textContent,'Front limit');
  assert.match(fields['#roadReadout'].textContent,/^Dry/);
  car.frontWarning=.54;
  display(car,true,50,rain);
  assert.equal(fields['#handling'].textContent,'Front limit');
  car.frontWarning=0;car.rearWarning=.7;
  assert.deepEqual(colours('Medium',100),['cold','cold','ok','ok']);
  assert.equal(fields['#handling'].textContent,'Rear limit');
  assert.deepEqual(colours('Hard',200),['cold','cold','cold','ok']);
  car.lockup=.8;
  assert.deepEqual(colours('Wet',300),['ok','ok','hot','hot']);
  assert.equal(fields['#handling'].textContent,'Wheel lock');
});


test('missing disc data clears the heat warning and fresh readings restore it per wheel',()=>{
  const {display,car,discs}=tyrePanel();
  car.bent=[0,0,0,0];
  car.flat=[0,0,0,0];
  car.brakeTemp=[990,980,970,960];
  display(car,true,0);
  assert.ok(discs.every(d=>d.style.color==='#ff945a'));
  car.brakeTemp=[undefined,NaN,Infinity,330];
  display(car,true,51);
  assert.deepEqual(discs.map(d=>d.textContent),['—','—','—','330°']);
  assert.ok(discs.every(d=>d.style.color===''));
  car.brakeTemp=[891,890,331,335];
  display(car,true,102);
  assert.deepEqual(discs.map(d=>d.textContent),['891°','890°','331°','335°']);
  assert.deepEqual(discs.map(d=>d.style.color),['#ff945a','','','']);
});

test('the contact handoff bypasses sampling and reads player water, setup and reverse thrust',()=>{
  const {display,car,wheels,panel,fields,discs}=tyrePanel();
  const race={course:'dive',road:{cars:[car]}};
  const pilot={id:0,air:false,depth:27,targetDepth:30,vertical:-1.21,vx:-3.8,vz:1.5,waterReverse:true};
  const otherCar={wet:true,waterAt:()=>1};
  car.pressure=26;
  car.water=[0,.25,.25,.5];
  const frame=now=>display(pilot,true,now,otherCar,race);
  frame(0);
  assert.equal(fields['#coldPressure'].textContent,'Cold 26 psi');
  assert.equal(fields['#roadReadout'].textContent,'Water 25%    Wake —');
  assert.equal(fields['#rotors'].hidden,false);
  assert.deepEqual(discs.map(w=>w.textContent),Array(4).fill('—'));
  pilot.air=true;
  frame(1);
  assert.equal(panel.dataset.mode,'dive');
  assert.equal(fields['#onGround'].hidden,true);
  assert.deepEqual(fields['#offGround dl'].children.map(v=>v.textContent),[
    'Depth','27.0 m','Target','30.0 m','Vertical','-1.2 m/s','Drift','3.8 m/s L','Reverse','1.5 m/s'
  ]);
  pilot.waterReverse=false;
  pilot.vz=0;
  frame(1.25);
  assert.equal(fields['#offGround dl'].children[8].textContent,'Stopped');
  pilot.vz=-.4;
  frame(1.5);
  assert.equal(fields['#offGround dl'].children[8].textContent,'Forward');
  car.loads[0]=3600;
  pilot.air=false;
  frame(2);
  assert.equal(panel.dataset.mode,'road');
  assert.equal(fields['#offGround'].hidden,true);
  assert.equal(wheels[0].children[1].textContent,'3.6');
  car.loads[0]=4800;
  frame(3);
  assert.equal(wheels[0].children[1].textContent,'3.6');
  display(pilot,false,4,otherCar,race);
  frame(5);
  assert.equal(wheels[0].children[1].textContent,'4.8');
});

test('a same-mode recovery refreshes the wheel and pilot instruments on the first frame',()=>{
  const {display,car,wheels,fields}=tyrePanel();
  const road={recoveryTime:0};
  display(car,true,1,null,road);
  car.loads[0]=2540;
  car.latG=-.01;
  car.longG=-.049;
  road.recoveryTime=.5;
  display(car,true,2,null,road);
  assert.equal(wheels[0].children[1].textContent,'2.5');
  assert.equal(fields['#loadG'].textContent,'Lat 0.0 G    Long 0.0 G');
  assert.match(fields['#roadReadout'].textContent,/Wake/);
  const pilot={air:true,y:3.6,x:0,vertical:0,speed:50,heading:0,climb:0,load:1,resets:0};
  const event={course:'fjord',road};
  display(pilot,true,3,null,event);
  assert.equal(fields['#offGround dl'].children[1].textContent,'3.6 m');
  pilot.y=20.3;
  pilot.resets++;
  display(pilot,true,3,null,event);
  assert.equal(fields['#offGround dl'].children[1].textContent,'20.3 m');
});
