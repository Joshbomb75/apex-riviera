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
