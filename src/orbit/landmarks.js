// The hot radiators mark the left turns and the tracking dishes the
// rights. Keep the Earth reveal clear on the first kink and over the crest.
import * as T from 'three';
import {sample,reference,flightBends} from './course.js';
import {trackingDish} from './hardware.js';

const V=(...a)=>new T.Vector3(...a);
const {sin,cos,PI}=Math;
const white=0xf2ece1,blue=0x354861,ink=0x172436,alloy=0x99aec7;
const copper=0xef6825,ice=0x19a6ff,warm=0xff8022;

function bus(rig,lamp){
  const {block,beam}=rig;
  block(V(0,-14,0),13,42,13,ink);
  for(let k=0;k<8;k++){
    const p=(i,r,y)=>V(r*sin(i*PI/4),y,r*cos(i*PI/4));
    const row=(r,y,w,h,c,lit)=>beam(p(k,r,y),p(k+1,r,y),w,h,c,lit);
    row(10,-14,3,29,blue);
    row(11,-3,3,4,white);
    row(10.8,-19,4,12,k%2?alloy:white);
    row(10,-27,3,3,ink);
    row(10.5,-26,3,1.64,lamp,true);
    row(8,-31,3,6,copper);
    row(9,-7,6,1.7,lamp,true);
    beam(p(k,9,-29),p(k,9,-42),2,2,blue);
    beam(p(k,9,-36),p(k+1,9,-42),1,1,alloy);
    row(9,-42,2,2,white);
  }
  block(V(0,-39,0),8,11,8,ink);
  block(V(0,-45,0),8,1.8,8,lamp,true);
}

// A wide baseline antenna array mounted below a steered reflector.
function receiver(root,rig,dish){
  const {beam,block}=rig;
  block(V(0,4,0),12,15,12,white);
  block(V(0,10,0),14,5,14,blue);
  block(V(0,12,0),14.5,1.6,14.5,ice,true);
  block(V(0,15,0),6,8,6,blue);
  block(V(0,18,0),8.4,5.3,8.4,alloy);
  for(const side of [-1,1]){
    const point=(x,y,z=0)=>V(x*side,y,z);
    block(point(25,-13),34,5,6,blue);
    block(point(25,-10),34,1.2,6,alloy);
    block(point(25,-13,3),34,1.7,1.5,ice,true);
    beam(point(10,-29,2),point(35,-14,2),1.55,1.25,ice,true);
    beam(point(10,-30),point(35,-15),2,4,alloy);
    for(let j=0;j<4;j++){
      const x=17+j*8,y=9+j*3;
      block(point(x,-10),3,12,4,white);
      beam(point(x,-19),point(x,y),1.3,1.3,blue);
      block(point(x,y),3.3,3.3,3.3,ice,true);
      block(point(x,y-4,1.18),1.58,8.4,1.58,ice,true);
    }
  }
  dish.name='Deep space reflector';
  dish.scale.setScalar(17);
  dish.position.set(0,18,0);
  root.add(dish);
  return t=>dish.rotation.set(.59+.14*sin(t*.21),PI+.64*sin(t*.15),0,'YXZ');
}

// The fins stand clear of the rotating heat exchanger. The bright
// horizontal strips sit over the coolant headers at either end.
function radiator(root,rig,framework){
  const {beam,block}=rig;
  block(V(0,5,0),12,14,12,alloy);
  block(V(0,24,0),6,36,6,blue);
  block(V(0,41,0),9,4,9,white);
  block(V(0,44,0),7,2,7,warm,true);
  for(const side of [-1,1]){
    const point=(x,y,z=0)=>V(x*side,y,z);
    beam(point(8,-9),point(31,-9),4.5,7,white);
    beam(point(8,-28),point(32,-11),3,6,blue);
    block(point(30,3),14,75,6,ink);
    block(point(30,3),9,75,7,copper);
    for(const dx of [-7,7])block(point(30+dx,4),2,79,7,white);
    block(point(37.45,4,3.8),2,79,1.7,warm,true);
    for(const y of [-34,41]){
      block(point(30,y),18,6,10,blue);
      block(point(30,y),19,2,11,warm,true);
    }
    for(let i=0;i<14;i++){
      block(point(30,i*4.88-28),12.4,2.7,8.4,blue);
      block(point(30,i*4.88-28,4.6),10,1.45,1.6,i%2?copper:warm,i%2===0);
    }
  }
  const core=new T.Group(),rotor=framework(core);
  core.name='Heat exchanger';
  root.add(core);
  for(let j=0;j<12;j++){
    const a=j*PI/6;
    const p=(r,y)=>V(r*sin(a),y,r*cos(a));
    rotor.beam(p(10,12),p(10,37),3,3,j%2?white:blue);
    rotor.beam(p(12,13),p(12,35),2,2,warm,true);
    for(const y of [12,36])rotor.beam(p(2,y),p(12,y),3,3,alloy);
  }
  rotor.finish(false);
  return t=>{core.rotation.y=t*.38};
}

export function landmarks(scene,framework){
  const move=[],reflector=trackingDish();
  // Stand off far enough to clear the full ±105 m corridor even
  // while slewing. Face each rig towards the preceding approach.
  const along=[.74,.10,.65,.62];
  for(const [i,{start,end,radius}] of flightBends.slice(1).entries()){
    const s=start+along[i]*(end-start),side=Math.sign(radius);
    const f=sample(s),a=sample(s-290),x=side*174;
    const root=new T.Group(),rig=framework(root);
    root.name=side>0?'Tracking mast':'Radiator mast';
    root.position.set(f.x+x*cos(f.yaw),reference(s).y+59,f.z-x*sin(f.yaw));
    root.lookAt(a.x,root.position.y,a.z);
    scene.add(root);
    bus(rig,side>0?ice:warm);
    move.push(side>0?receiver(root,rig,reflector.clone()):radiator(root,rig,framework));
    rig.finish(false);
  }
  return t=>{for(const update of move)update(t)};
}
