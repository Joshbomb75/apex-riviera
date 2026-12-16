import * as T from 'three';
import {V,structure,panel} from './base.js';
import {launch,landing,split,merge,gates,reference} from './course.js';

const steel=0x34516c,frame=0x192f4b,white=0xf3ffff,mint=0x36ffdf,amber=0xff971f;
const {sin,cos,PI}=Math;
const {smoothstep}=T.MathUtils;

// Paired light trails share both route splines with the physics. Narrower
// pairs mark limited passing space. White bars mark each common gate.
export function guidance(scene){
  const kit=structure(scene,true),{beam,add,box}=kit;
  function aperture(s,y,r,color,name){
    const center=y+.6;
    const at=(a,radius=r,z=0)=>V(cos(a)*radius,center+sin(a)*radius,-s+z);
    // Use a continuous face so the rim has no cracks when seen edge-on.
    const trim=new T.Mesh(new T.TorusGeometry(r+.39,.47,9,72),
      new T.MeshStandardMaterial({color:steel,roughness:.24,metalness:.71}));
    trim.position.set(0,center,-s);scene.add(trim);
    for(let j=0;j<72;j++){
      const a=j*PI/36,b=(j+1)*PI/36;
      const p=r+.16;
      beam(at(a,p,.416),at(b,p,.416),.223,.213,color,4.2);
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
      const high=center+r+(color===amber?.62:1.29);
      add(box,V(0,high,-s+1.01),12,1.64,.62,frame);
      panel(scene,V(0,high,-s+1.35),0,11.7,1.51,name,color===amber?'#ffc569':'#6dfff6');
    }
  }
  for(const g of gates){
    aperture(g.s,g.y,g.radius,g.y2?mint:0x92ecff,g.y2?'ICE   SLOT':null);
    if(g.y2)aperture(g.s,g.y2,g.radius2,amber,'CURRENT   CHANNEL');
  }
  function beacon(s,lane,d){
    const middle=smoothstep(Math.min(s-split,merge-s),0,140);
    const x=(10+(lane===2?4:-3.6)*middle)*d;
    const y=reference(s,lane).y;
    const powered=lane===2?amber:mint;
    const color=middle?powered:0x96eeff;
    // Vertical outriggers and an arrow read as a pair from both directions.
    const point=(dx,h,v)=>V(x+dx*d,y+h,-s+v);
    beam(point(.48,-1.9,0),point(.48,.11,0),.23,.27,steel);
    beam(point(.48,-1.8,0),point(.48,-.42,0),.29,.31,color,2.45);
    beam(point(.62,-.06,0),point(-.21,-.06,0),.12,.2,color,4.4);
    beam(point(.48,-1.95,-.75),point(.48,-1.95,.75),.54,.24,frame);
    const target=s+8;
    const targetHeight=reference(target,lane).y;
    const slope=targetHeight-y;
    beam(point(.51,-1.05,0),point(.51,-1.05+slope,-8),.062,.062,color,1.79);
    if(!middle||lane!==2)return;
    for(const dir of [-1,1]){
      beam(point(0,.16,0),point(dir*.33,.16-.54*slope,2.62),.083,.09,amber,3.9);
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
    const x=d*23;
    // Suspend both boards from the surface. Their backs are visible
    // through the split gate in the rear camera.
    for(const offset of [-4.8,4.8]){
      const at=(y,z)=>V(x+offset,y,z);
      beam(at(-17.3,-606.52),at(-10,-606.52),.42,.42,steel);
      beam(at(-10,-606.52),at(.1,-606.52),.16,.16,steel);
    }
    for(const [y,name,ink] of [[-11.89,'ICE  SLOT','#4cfdda'],[-15.54,'DIVE  /  CURRENT','#ffbf6b']]){
      add(box,V(x,y,-606),12.3,3.72,.9,frame);
      panel(scene,V(x,y,-605.5),0,12,3.1,name,ink);
      beam(V(x-5.94,y,-606.5),V(x+5.94,y,-606.5),.21,.21,y>-13?mint:amber,1.9);
    }
  }
  kit.render();
}
