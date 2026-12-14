import * as T from 'three';
import {lip,flight} from './path.js';
const tau=Math.PI*2;
const V=(...p)=>new T.Vector3(...p);
function asphalt(){
  const c=document.createElement('canvas');
  c.width=1024;c.height=2048;
  const g=c.getContext('2d'),img=g.createImageData(c.width,c.height);
  let seed=1287;
  const rnd=()=>((seed=Math.imul(48271,seed)>>>0)/4294967296);
  for(let x=0;x<c.width;x++){
    const offset=(rnd()-.5)*8-14*Math.exp(-(((Math.abs(x-512)-56)/23)**2));
    for(let y=0;y<c.height;y++){
      const p=4*(x+1024*y),l=80+offset+48*(rnd()+rnd()-1);
      img.data.set([l,l+1,l+4,255],p);
    }
  }
  g.putImageData(img,0,0);
  for(const mirror of [false,true]){
    g.save();
    if(mirror){g.translate(1024,0);g.scale(-1,1)}
    g.fillStyle='#edede5';g.fillRect(103,0,9,2048);g.fillRect(282,128,9,540);
    g.fillStyle='#ef6424';g.fillRect(0,0,89,2048);
    for(let i=0;i<16;i++){
      g.fillStyle='#ffeed9';g.beginPath();
      for(const [x,y] of [[0,50],[89,0],[89,42],[0,92]])g.lineTo(x,i*128+y);
      g.fill();
    }
    for(let i=0;i<2400;i++){
      g.fillStyle=rnd()<.55?'#0b091644':'#ede0dc1c';
      g.fillRect(rnd()*512,rnd()*2048,1.5,1+rnd()**5*70);
    }
    for(let i=0;i<3;i++){
      g.fillStyle='#fff6db';g.beginPath();
      for(const [x,y] of [[156,51],[211,0],[211,60],[156,111],[139,101],[139,41]])g.lineTo(x,300+i*134+y);
      g.fill();
    }
    g.restore();
  }
  const tex=new T.CanvasTexture(c);tex.anisotropy=8;tex.wrapT=T.RepeatWrapping;tex.colorSpace=T.SRGBColorSpace;
  return tex;
}
export function buildRunway(scene){
  const paint=new T.MeshLambertMaterial({map:asphalt()});
  const boxes=[],lights=[];
  function box(x,y,z,w,h,d,color,rot=0,lit=false){
    const m=new T.Matrix4().makeRotationX(rot);
    m.scale(V(w,h,d));m.setPosition(x,y,z);
    (lit?lights:boxes).push([m,new T.Color(color)]);
  }
  for(const start of [true,false]){
    const z0=start?0:-1120;
    const y=z=>start?lip(z):0;
    const geom=new T.PlaneGeometry(16,500,1,300);
    geom.rotateX(-Math.PI/2);
    const a=geom.attributes.position,uv=geom.attributes.uv;
    for(let i=0;i<a.count;i++){
      const z=a.getZ(i)+z0+250;
      a.setZ(i,z);a.setY(i,y(z));uv.setY(i,-z/32);
    }
    geom.computeVertexNormals();
    const track=new T.Mesh(geom,paint);track.receiveShadow=true;scene.add(track);
    for(let i=0;i<250;i++){
      const z=z0+1+2*i,h=y(z),r=Math.atan((y(z-1)-y(z+1))*.5);
      for(const side of [-1,1]){
        box(side*8.13,h+.12,z,.38,.59,2.04,0x363a43,r);
        box(side*8.13,h+.426,z,.39,.042,2.04,i%4<2?0xff5a12:0xfff3de,r);
        if(i%3===0){
          box(side*8.13,h+.53,z,.25,.16,.62,0x10202b,r);
          box(side*8.13,h+.64,z,.21,.055,.52,0xbaf5ff,r,true);
        }
        if(i%14===2){
          const x=side*8.55;
          box(x,h+1.55,z,.16,3.9,.24,0x182431);
          box(x,h+3.5,z,.31,1.72,.3,0x1b2533);
          box(x,h+3.5,z,.32,1.44,.32,0xff7836,0,true);
        }
        if(h>.04)box(side*7.9,h/2-.14,z,.4,h+.14,2.03,0x20232b);
      }
    }
    const end=start?488:-1108;
    for(const x of [-8.6,8.6])box(x,4.5,end,.78,9,1.6,0x1d2936);
    box(0,8.4,end,18.1,2.2,1.5,0x1b2533);
    for(const side of [-1,1])box(side*5.25,8.4,end,7,1.05,1.52,0xff5d1c,0,true);
    box(0,7.3,end,16,.17,1.53,0xacfbff,0,true);
    if(start)box(0,1.335,0,16,3.28,.08,0x292b34);
  }
  for(const batch of [boxes,lights]){
    const m=new T.InstancedMesh(new T.BoxGeometry(),batch===boxes?new T.MeshLambertMaterial():new T.MeshBasicMaterial({toneMapped:false}),batch.length);
    batch.forEach(([matrix,tint],i)=>{m.setMatrixAt(i,matrix);m.setColorAt(i,tint)});
    m.receiveShadow=true;scene.add(m);
  }
  // Two full-scale navigational hoops mark the aerial hairpins.
  for(const t of [7.8,11.5]){
    const p=flight(t),gate=new T.Group();
    gate.position.set(...p.point);gate.rotation.y=p.yaw;
    for(const [r,w,color,glow] of [[13,.92,0x182935],[12.2,.22,0x55fff2,true],[14,.18,0xff753a,true]]){
      const material=glow?new T.MeshBasicMaterial({color,toneMapped:false}):new T.MeshStandardMaterial({color,roughness:.49,metalness:.34});
      gate.add(new T.Mesh(new T.TorusGeometry(r,w,9,96),material));
    }
    const clips=new T.InstancedMesh(new T.BoxGeometry(2.1,1.45,2.24),new T.MeshLambertMaterial({color:0xff5b1d}),16);
    for(let i=0;i<16;i++){
      const m=new T.Matrix4().makeRotationZ(tau*i/16);
      m.setPosition(V(13.2,0,0).applyMatrix4(m));clips.setMatrixAt(i,m);
    }
    gate.add(clips);scene.add(gate);
  }
}
