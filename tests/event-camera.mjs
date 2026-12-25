import test from 'node:test';
import assert from 'node:assert/strict';
import {Object3D,PerspectiveCamera,Vector3} from 'three';
import {FreeLook} from '../src/freeLook.js';
import {coursePlot} from '../src/raceMap.js';
import {CanyonRace} from '../src/flight/race.js';
import {FlightReplay} from '../src/flight/replay.js';
import {OrbitRace} from '../src/orbit/race.js';
import {DiveRace} from '../src/dive/race.js';
import * as orbit from '../src/orbit/course.js';
import * as dive from '../src/dive/course.js';
import {cockpitAppearance,drivingView,drySettings,eventCamera,eventViews,replayOnly} from '../src/flight/camera.js';

const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,a+' != '+b);

test('Earthrise chase stays steady through a deck strike and pull away on either side',()=>{
  for(const side of [-1,1])for(const view of [1,drivingView(3)]){
    const race=new OrbitRace({solo:true,assist:false});
    const p=race.player,car=new Object3D(),camera=new PerspectiveCamera(53,16/9);
    const glance=new FreeLook(),tape=new FlightReplay();
    const input={steer:side,pitch:0,digital:true,throttle:1,brake:0};
    race.countdown=0;
    const start={x:side*6,speed:45,heading:side*.75};
    Object.assign(p,start);
    Object.assign(race.road.cars[0],start,{yaw:start.heading});
    let hit,previous;
    function draw(c,t){
      const {x,z,yaw}=orbit.sample(c.s);
      car.position.set(x+c.x*Math.cos(yaw),c.ride+.009,z-c.x*Math.sin(yaw));
      car.rotation.set(c.pitch,yaw-c.heading,c.bank,'YXZ');
      eventCamera('orbit',orbit,camera,car,c,view,t,{motion:1},glance);
      assert.ok(camera.matrixWorld.elements.every(Number.isFinite));
      return camera.position.y-car.position.y;
    }
    for(let tick=0;tick<145;tick++){
      race.tick(1/120,input);
      tape.record(race);
      if(!hit&&p.impact)hit=race.time;
      if(hit&&race.time-hit>.2)input.steer=-side;
      const height=draw(p,race.time);
      if(hit)assert.ok(Math.abs(height-previous)<.012,'abrupt lift at wall');
      previous=height;
    }
    assert.ok(hit&&p.impact<.01&&side*p.x<8);
    const frame=tape.at(hit);
    draw(frame.player,frame.time);
    const pose=camera.matrixWorld.clone();
    draw(p,race.time);
    draw(frame.player,frame.time);
    assert.ok(camera.matrixWorld.equals(pose));
  }
});

test('High chase is a driving view, distinct from Flyby and Mechanism in replay',()=>{
  assert.deepEqual([0,1,2,3].map(drivingView),[0,1,2,5]);
  assert.deepEqual(eventViews.filter((_,v)=>!replayOnly(v)),['Cockpit','Low chase','T-cam','High chase']);
  assert.deepEqual(eventViews.filter((_,v)=>replayOnly(v)),['Flyby','Mechanism']);
});

for(const [id,kind,Race,route] of [
  ['canyon','flight',CanyonRace],['fjord','flight',CanyonRace],
  ['orbit','orbit',OrbitRace,orbit],['dive','dive',DiveRace,dive]
]){
  test(id+' reads live seat and helmet settings on the next frame and keeps chase controllable',()=>{
    const race=new Race({solo:true,course:id,assist:true});
    const course=route??race.route,p=race.player;
    const car=new Object3D(),camera=new PerspectiveCamera(53,16/9,.065,4300);
    const glance=new FreeLook();
    const driver={wet:true,motion:0,fov:55,helmet:false,seat:-2,reach:4,halo:0,dirt:true};
    const settings=kind==='flight'?driver:drySettings(driver);
    car.userData.haloPost={};
    let helmet;
    const canvas={classList:{toggle(name,on){assert.equal(name,'helmet');helmet=on}}};
    function draw(view,t=0,behind=false){
      cockpitAppearance(canvas,car,view===0&&!behind,settings);
      eventCamera(kind,course,camera,car,p,view,t,settings,glance,behind);
      assert.ok(camera.matrixWorld.elements.every(Number.isFinite));
      return camera.matrixWorld.clone();
    }
    function checkRear(){
      for(const view of [0,1,2,drivingView(3)]){
        const forward=draw(view);
        const rear=draw(view,0,true);
        assert.equal(helmet,false);
        assert.equal(camera.fov,62);
        assert.ok(camera.getWorldDirection(new Vector3()).applyQuaternion(car.quaternion.clone().invert()).z>.999);
        glance.update({axes:[0,0,-1,.3]},.1,.08,race);
        assert.ok(draw(view,0,true).equals(rear));
        glance.update(null,.1,.08,race);
        const restored=draw(view);
        restored.elements.forEach((n,i)=>near(n,forward.elements[i]));
      }
    }
    // Countersteering at rest must not pan either forward-facing lens.
    // A deliberate glance should still work while parked.
    for(const view of [0,2]){
      const parked=draw(view);
      p.steer=.16;
      assert.ok(draw(view).equals(parked));
      p.steer=-.21;
      assert.ok(draw(view).equals(parked));
      glance.update({axes:[0,0,.5,0]},.2,.08,race);
      assert.ok(!draw(view).equals(parked));
      glance.update(null,.2,.08,race);
      assert.ok(draw(view).equals(parked));
      // On the grid straight, automatic aim returns as speed builds.
      p.speed=2.5;
      draw(view);
      const half=camera.quaternion.clone();
      p.speed=5;
      draw(view);
      const full=camera.quaternion.clone();
      p.speed=p.steer=0;
      draw(view);
      assert.ok(camera.quaternion.angleTo(full)>.05);
      near(camera.quaternion.angleTo(half),camera.quaternion.angleTo(full)/2);
    }
    checkRear();
    draw(0);
    near(camera.position.y,1);near(camera.position.z,.34);
    assert.equal(camera.fov,55);
    assert.equal(helmet,false);
    near(car.userData.haloPost.opacity,.17);
    Object.assign(driver,{fov:71,seat:3,reach:-4,helmet:true,halo:2,dirt:false});
    draw(0,4);
    near(camera.position.y,1.076);near(camera.position.z,.298);
    assert.equal(camera.fov,74);
    assert.equal(helmet,true);
    assert.equal(car.userData.haloPost.opacity,0);
    assert.equal(settings.dirt,false);
    assert.equal(settings.wet,kind==='flight');
    assert.equal(driver.wet,true);
    draw(2);
    assert.equal(camera.fov,68);
    assert.equal(helmet,false);
    assert.equal(car.userData.haloPost.opacity,1);
    // Drive through the real takeoff rather than inventing a transformed pose.
    for(let i=0;i<2400&&p.s<course.gates[0].s;i++)race.tick(1/120,{throttle:1});
    assert.ok(p.air&&p.s>=course.gates[0].s);
    const f=course.sample(p.s);
    car.position.set(f.x+p.x*Math.cos(f.yaw),p.y,f.z-p.x*Math.sin(f.yaw));
    car.rotation.set(p.pitch,f.yaw-p.heading,p.bank,'YXZ');
    checkRear();
    draw(0);
    assert.equal(camera.fov,74);
    driver.motion=1;
    draw(0);
    assert.ok(camera.fov>74);
    driver.motion=0;
    const low=draw(1),eye=camera.position.clone();
    assert.ok(draw(1,3).equals(low));
    const high=draw(drivingView(3));
    assert.ok(camera.position.y>eye.y+.6);
    assert.ok(camera.position.distanceTo(car.position)>eye.distanceTo(car.position)+1);
    const centre=car.position.clone().add(new Vector3(0,.6,0)).project(camera);
    assert.ok(Math.abs(centre.x)<.7&&Math.abs(centre.y)<.8&&centre.z<1);
    assert.ok(draw(drivingView(3),3).equals(high));
    glance.update({axes:[0,0,.9,0]},.2,.08,race);
    assert.ok(!draw(drivingView(3)).equals(high));
    glance.update(null,.2,.08,race);
    assert.ok(draw(drivingView(3)).equals(high));
    assert.ok(!draw(3).equals(draw(3,3)));
    // The same replay sample must produce the same chase pose after a seek.
    const clip=new FlightReplay();
    clip.record(race);
    race.tick(1/120,{throttle:1});
    clip.record(race);
    for(const [view,pose] of [[1,low],[drivingView(3),high]]){
      const frame=clip.at(clip.start);
      eventCamera(kind,course,camera,car,frame.player,view,frame.time,settings,glance);
      assert.ok(camera.matrixWorld.equals(pose));
    }
  });
}

test('the flight Flyby rail holds position across a sudden loss of speed at touchdown',()=>{
  for(const course of ['canyon','fjord']){
    const race=new CanyonRace({solo:true,course}),{player:p,route:q}=race;
    const car=new Object3D(),camera=new PerspectiveCamera(53,16/9,.065,4300);
    Object.assign(p,{s:q.touchdown,deploy:1});
    car.position.set(0,.1,q.launch-p.s);
    const shot=speed=>{
      p.speed=speed;
      eventCamera('flight',q,camera,car,p,3,18.55,{motion:0},new FreeLook());
      return camera.matrixWorld.clone();
    };
    const impact=shot(60);
    for(const speed of [64,62,60])shot(speed).elements.forEach((n,i)=>near(n,impact.elements[i]));
  }
});

test('Canyon survey, driving and replay cameras follow the return below the landing strip',()=>{
  const race=new CanyonRace({course:'canyon',solo:true,assist:true});
  const {route,player:p}=race,{bridge,turns,sample,rampAngle}=route;
  const plot=coursePlot(route);
  near(Math.min(...plot.path.map(p=>p.z)),bridge.y);
  assert.ok(bridge.y<0);
  for(const [i,point] of plot.path.entries()){
    if(point.s>=route.landing)near(point.z,sample(point.s).y);
    const {x,y}=plot.point(point.s);
    assert.deepEqual(plot.line[i],[x.toFixed(1),y.toFixed(1)]);
  }
  const car=new Object3D(),camera=new PerspectiveCamera(53,16/9,.065,4300);
  const settings={motion:0,fov:60,helmet:false,apex:0};
  for(const s of [turns[2].start+15,bridge.start+210,route.south+125,route.length-80]){
    const f=sample(s),pitch=rampAngle(s);
    Object.assign(p,{s,x:0,y:f.y,pitch,heading:0,speed:48,deploy:0});
    car.position.set(f.x,f.y,f.z);
    car.rotation.set(pitch,f.yaw,0,'YXZ');
    for(const view of [0,1,2,3,5]){
      eventCamera('flight',route,camera,car,p,view,1,settings,new FreeLook());
      const rise=camera.position.y-f.y;
      assert.ok(rise>.8&&rise<5.3,'camera left the deck at '+s+' view '+view);
      if(view===0)near(camera.getWorldDirection(new Vector3()).y,Math.sin(pitch-.065));
      if(view===1||view===5){
        const gap=(view===1?6.28:7.88)+p.speed*.003;
        near(rise,(view===1?2.26:3.38)-gap*Math.sin(pitch));
      }
    }
  }
});

test('Canyon cockpit and T-cam preview turn-in and both ridge reversals without a step or replay lag',()=>{
  const {route,player:p}=new CanyonRace({course:'canyon',solo:true});
  const car=new Object3D(),camera=new PerspectiveCamera(53,16/9,.065,4300);
  const glance=new FreeLook();
  Object.assign(p,{speed:55,steer:0,heading:0,bank:0,gear:4});
  function aim(view,s,apex){
    p.s=s;
    p.pitch=route.rampAngle(s);
    car.rotation.set(p.pitch,route.sample(s).yaw,0,'YXZ');
    eventCamera('flight',route,camera,car,p,view,1,{motion:0,fov:60,apex},glance);
    return camera.quaternion.clone();
  }
  for(const view of [0,2])for(const turn of route.turns){
    const at=turn.start-.36*p.speed;
    const before=aim(view,at-.01,1),after=aim(view,at+.01,1);
    assert.ok(before.angleTo(after)<.001);
    // Retain an actual look into the bend, even on a backwards seek.
    const on=aim(view,at+12,1),off=aim(view,at+12,0);
    assert.ok(on.angleTo(off)>.01);
    assert.ok(before.angleTo(aim(view,at-.01,1))<1e-7);
  }
});

test('Earthrise looks into both banks without stepping at the edge or lagging on a seek',()=>{
  const {player:p}=new OrbitRace({solo:true});
  const car=new Object3D(),camera=new PerspectiveCamera(53,16/9,.065,4300);
  const glance=new FreeLook();
  Object.assign(p,{speed:85,gear:5,air:false,pitch:0,bank:0,steer:0,heading:0});
  function aim(view,s,apex=1){
    p.s=s;
    car.rotation.set(0,orbit.sample(s).yaw,-orbit.bank(s),'YZX');
    eventCamera('orbit',orbit,camera,car,p,view,1,{motion:0,fov:60,apex},glance);
    return camera.quaternion.clone();
  }
  for(const view of [0,2])for(const {start,end,radius} of orbit.stationBends){
    for(const edge of [start,end]){
      const s=edge-.36*p.speed;
      const before=aim(view,s-.01),after=aim(view,s+.01);
      assert.ok(before.angleTo(after)<.001);
      const mid=(start+end)/2-.36*p.speed;
      const relative=aim(view,mid,0).invert().multiply(aim(view,mid));
      assert.ok(-Math.sign(radius)*relative.y>.005);
      assert.ok(before.angleTo(aim(view,s-.01))<1e-7);
    }
  }
});

test('Ice Slot · both chase orbits clear the rim through a held glance',()=>{
  const race=new DiveRace({solo:true,assist:true}),p=race.player;
  const car=new Object3D(),camera=new PerspectiveCamera(53,16/9,.065,4300);
  const gate=dive.gates[1],plane=dive.sample(gate.s);
  const driver={motion:1,apex:1,fov:63,seat:0,reach:0};
  const c=Math.cos(plane.yaw),a=Math.sin(plane.yaw);
  const glances=[];
  for(const view of [1,5]){
    for(const u of [-1,-.75,-.6,-.35,0,.35,.6,.75,1]){
      for(const v of [-1,0,1]){
        const look=new FreeLook();
        glances.push({view,look,pad:{axes:[0,0,u,v]}});
      }
    }
  }
  let count=0;
  for(let i=0;i<4200&&p.s<gate.s+50;i++){
    race.tick(1/120,{throttle:1});
    if(i%2||p.s<gate.s-80)continue;
    const f=dive.sample(p.s);
    car.position.set(f.x+p.x*Math.cos(f.yaw),p.y+p.ride+.017,f.z-p.x*Math.sin(f.yaw));
    car.rotation.set(p.pitch,f.yaw-p.heading,p.bank,'YXZ');
    for(const g of glances){
      g.look.update(g.pad,1/60,.08,race);
      eventCamera('dive',dive,camera,car,p,g.view,race.time,driver,g.look);
      const dx=camera.position.x-plane.x,dz=camera.position.z-plane.z;
      const lateral=dx*c-dz*a-gate.x,vertical=camera.position.y-gate.y-.6;
      if(Math.abs(dx*a+dz*c)<1.5){
        assert.ok(Math.hypot(lateral,vertical)<gate.radius-.5,'lens outside clear aperture');
        count++;
      }
      assert.ok(camera.position.distanceTo(car.position)>4);
      // Even a steady stick must not cause a one-frame cut at the hoop.
      if(g.previous&&p.s>gate.s-48)assert.ok(g.previous.angleTo(camera.quaternion)<.04);
      g.previous=camera.quaternion.clone();
    }
  }
  assert.ok(count>120&&p.s>=gate.s+50&&p.route===1&&!p.resets);
});

test('Ice Slot · a delayed lap keeps the Flyby lens inside the ring at replay speed',()=>{
  const gate=dive.gates[1],ring=dive.sample(gate.s),c=Math.cos(ring.yaw),a=Math.sin(ring.yaw);
  const car=new Object3D(),camera=new PerspectiveCamera(53,16/9,.065,4300);
  const look=new FreeLook(),settings={motion:1,apex:1,fov:63,seat:0,reach:0};
  for(const [hold,cars,power] of [[0,5,.3],[0,1,.4],[4,1,.4],[12,1,.4],[18,1,.4],[32,1,.4]]){
    const race=new DiveRace({cars,laps:3}),p=race.player,tape=new FlightReplay();
    let seen=0,previous;
    for(let k=0;k<10000&&p.s<gate.s+2;k++){
      race.tick(1/120,{throttle:race.time<hold?0:p.air?power:1});
      tape.record(race);
      if(p.s<gate.s-40||k%2)continue;
      const t=race.time-.05,frame=tape.at(t).player,f=dive.sample(frame.s);
      car.position.set(f.x+frame.x*Math.cos(f.yaw),frame.y+frame.ride+.017,f.z-frame.x*Math.sin(f.yaw));
      car.rotation.set(frame.pitch,f.yaw-frame.heading,frame.bank,'YXZ');
      eventCamera('dive',dive,camera,car,frame,3,t,settings,look);
      const dx=camera.position.x-ring.x,dz=camera.position.z-ring.z;
      if(Math.abs(dx*a+dz*c)<1.5){
        const r=Math.hypot(dx*c-dz*a-gate.x,camera.position.y-gate.y-.6);
        assert.ok(r<gate.radius-.5,'Flyby at '+t+' s, '+r+' m from ring centre');
        seen++;
      }
      assert.ok(camera.position.distanceTo(car.position)>7);
      if(previous)assert.ok(previous.angleTo(camera.quaternion)<.04);
      previous=camera.quaternion.clone();
    }
    assert.ok(seen>2&&!p.resets);
  }
});
