import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Group,PerspectiveCamera,Vector3} from 'three';
import {openingCamera} from '../src/opening.js';
import {shot,introLength} from '../src/film.js';
import {arrival} from '../src/openingTime.js';
import {openingBarSeconds,openingNotes} from '../src/music.js';
import {cueBars} from '../src/score.js';

const courses=['azur','summit','dune','canyon','fjord','orbit','dive'];
for(const [index,course] of courses.entries()){
  test(course+' approaches the actual grid box continuously at 30 and 60 Hz',()=>{
    const car=new Group();
    // Exercise translated, turned and banked local axes.
    car.position.set(-27,14,166);
    car.rotation.set(.07,1.1,-.03);
    const box=car.position.clone(),heading=car.quaternion.clone();
    for(const hz of [30,60]){
      const camera=new PerspectiveCamera(65,16/9,.1,1200);
      const previous=camera.clone();
      for(let n=0;n<=Math.round(hz*arrival);n++){
        const time=n/hz;
        openingCamera(camera,car,course,{time});
        const [x,y,z]=shot('intro',time,course);
        const local=new Vector3(x,y,z).applyQuaternion(heading).add(box);
        assert.ok(camera.position.distanceTo(local)<1e-7);
        assert.ok(camera.fov>=37&&camera.fov<=61);
        assert.ok(y>2);
        if(index<3 && y<9)assert.ok(z>25||Math.abs(x)<1.7);
        if(course==='orbit')assert.ok(y<7&&Math.abs(x)<4);
        if(n){
          assert.ok(camera.quaternion.angleTo(previous.quaternion)*hz<.54);
          assert.ok(camera.position.distanceTo(previous.position)*hz<255);
          assert.ok(Math.abs(camera.fov-previous.fov)*hz<16);
        }
        previous.copy(camera);
      }
      const player=new Vector3(0,.9,0).applyQuaternion(heading).add(box).project(camera);
      assert.ok(Math.abs(player.x)<.1&&Math.abs(player.y)<.4&&player.z<1&&player.z>0);
      assert.deepEqual(car.position,box);
      assert.ok(car.quaternion.equals(heading));
    }
  });
  test(course+' fanfare resolves with the picture, leaving room for the lights',()=>{
    const bars=cueBars.intro;
    assert.equal((bars-1)*openingBarSeconds,arrival);
    assert.equal(introLength,4);
    assert.ok(introLength-arrival>.5);
    for(let bar=0;bar<bars;bar++){
      const notes=openingNotes(bar,course);
      assert.ok(notes.some(n=>n.at===0));
      for(const n of notes){
        assert.ok(n.at>=0&&n.at<openingBarSeconds&&n.duration>0);
        assert.ok(bar*openingBarSeconds+n.at+n.duration<introLength-.15);
      }
    }
  });
}
test('each landmark has its own opening composition',()=>{
  assert.equal(new Set(courses.map(id=>shot('intro',0,id).join())).size,courses.length);
});
