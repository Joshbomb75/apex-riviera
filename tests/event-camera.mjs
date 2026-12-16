import test from 'node:test';
import assert from 'node:assert/strict';
import {Object3D,PerspectiveCamera,Vector3} from 'three';
import {FreeLook} from '../src/freeLook.js';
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
