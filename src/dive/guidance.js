import * as T from 'three';
import {structure,panel} from './base.js';
import {launch,landing,split,merge,gates,reference,sample} from './course.js';
import {section,along} from './channel.js';

const steel=0x34516c,frame=0x192f4b,white=0xf3ffff,mint=0x00df62,amber=0xff7803;
const {sin,cos,PI}=Math;
const {smoothstep}=T.MathUtils;

// Paired light trails share both route splines with the physics. Narrower
// pairs mark limited passing space. White bars mark each common gate.
export function guidance(scene){
  const kit=structure(scene,true),{beam,add,box}=kit;
  function lightbox(...args){
    const sign=panel(scene,...args);
    sign.material.onBeforeCompile=kit.glow.onBeforeCompile;
  }
  function aperture(s,x,y,r,color,name){
    const frameAt=section(s),{yaw}=sample(s);
    const center=y+.6;
    const at=(a,radius=r,z=0)=>frameAt(x+cos(a)*radius,center+sin(a)*radius,z);
    // Use a continuous face so the rim has no cracks when seen edge-on.
    const trim=new T.Mesh(new T.TorusGeometry(r+.39,.47,9,72),
      new T.MeshStandardMaterial({color:steel,roughness:.24,metalness:.71}));
    trim.name='Pressure gate';
    trim.position.copy(frameAt(x,center));trim.rotation.y=yaw;scene.add(trim);
    for(let j=0;j<72;j++){
      const a=j*PI/36,b=(j+1)*PI/36;
      const p=r+.16;
      beam(at(a,p,.503),at(b,p,.503),.41,.36,color,color===mint?1.44:2.6);
      if(j%6===0){
        beam(at(a,r+.04),at(a,r+1.54),1.34,1.34,frame);
        beam(at(a,r+.19,.722),at(a,r+1.39,.722),.34,.31,color,5.2);
        // The rear markers show the aperture while backing up. Keep
        // them dimmer than the forward racing line.
        beam(at(a,r+.19,-.722),at(a,r+1.39,-.722),.32,.25,color,2.4);
      }else if(j%6<4){
        beam(at(a,r+.83),at(b,r+.83),.15,.14,white,2.8);
      }
    }
    if(name){
      const deep=color===amber;
      const high=center+r+(deep?1.17:1.38),width=deep?16.6:13;
      add(box,frameAt(x,high,1.01),width+.2,2.23,.62,frame,0,yaw);
      lightbox(frameAt(x,high,1.35),yaw,width,2.18,name,deep?'#ffd67a':'#6dffda');
    }
  }
  for(const g of gates){
    aperture(g.s,g.x,g.y,g.radius,g.y2?mint:0x92ecff,g.y2?'ICE   SLOT':null);
    if(g.y2)aperture(g.s,g.x2,g.y2,g.radius2,amber,'CURRENT   CHANNEL');
  }
  function beacon(s,lane,d){
    const middle=smoothstep(Math.min(s-split,merge-s),0,140);
    const at=section(s),ref=reference(s,lane);
    const edge=(10+(lane===2?4:-3.6)*middle)*d;
    const powered=lane===2?amber:mint;
    const color=middle?powered:0x96eeff;
    // Vertical outriggers and an arrow read as a pair from both directions.
    const point=(dx,h,v)=>at(ref.x+edge+dx*d,ref.y+h,v);
    beam(point(.48,-1.9,0),point(.48,.11,0),.23,.27,steel);
    beam(point(.48,-1.8,0),point(.48,-.42,0),.32,.34,color,color===mint?1.28:1.88);
    beam(point(.62,-.06,0),point(-.21,-.06,0),.16,.24,color,2.6);
    beam(point(.48,-1.95,-.75),point(.48,-1.95,.75),.54,.24,frame);
    // Keep the segmented tracks smooth over each change of heading.
    beam(point(.51,-1.05,0),along(s+12,lane,edge+.51*d,-1.05),.09,.09,color,color===mint?1.2:1.62);
    if(!middle)return;
    if(lane===2){
      for(const dir of [-1,1]){
        beam(point(0,.16,0),along(s-2.62,lane,edge+dir*.51,.16),.13,.13,amber,2.5);
      }
    }
    // On the outside only, a pair of chevrons points into the corner.
    // Look ahead so the arrow leads the change of steering.
    const turn=sample(s+24).curvature;
    if(d*turn>=-.0022)return;
    for(const i of [1.7,3.25])for(const v of [-1,1]){
      beam(point(i,.92,0),point(i+1.1,.92+v*1.14,0),.35,.32,color,color===mint?1.14:2.4);
    }
  }
  for(const d of [-1,1]){
    for(let s=launch+12;s<landing-5;s+=20){
      beacon(s,1,d);
      if(s>split+32&&s<merge-32)beacon(s,2,d);
    }
  }
  // Place a choice board alongside each gate in advance of the fork.
  for(const d of [-1,1]){
    const x=d*23,s=split-59,board=section(s),{yaw}=sample(s);
    // Suspend both boards from the surface. Their backs are visible
    // through the split gate in the rear camera.
    for(const offset of [-4.8,4.8]){
      const at=y=>board(x+offset,y,-.52);
      beam(at(-17.3),at(-10),.42,.42,steel);
      beam(at(-10),at(.1),.16,.16,steel);
    }
    for(const [y,name,ink] of [[-11.89,'ICE  SLOT','#4cfdda'],[-15.54,'DIVE  /  CURRENT','#ffbf6b']]){
      add(box,board(x,y),12.3,3.72,.9,frame,0,yaw);
      lightbox(board(x,y,.5),yaw,12,3.1,name,ink);
      beam(board(x-5.94,y,-.5),board(x+5.94,y,-.5),.21,.21,y>-13?mint:amber,1.9);
    }
  }
  kit.render();
}
