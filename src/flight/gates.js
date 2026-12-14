import * as T from 'three';
import {gates,launch,landing,reference} from './course.js';

const {cos,sin,PI}=Math;
const tau=2*PI;
const teal=0x38fff4,orange=0xff6623;

// Keep the luminous inner edge exactly on the scoring radius. The truss,
// numbered headboard and mounting cleats sit outside the flight aperture.
function ring(scene,{s,x,y,radius},index,wet){
  const gate=new T.Group();
  gate.position.set(x,y,launch-s);
  scene.add(gate);
  const rim=new T.MeshBasicMaterial({color:teal});
  const trim=new T.MeshBasicMaterial({color:orange});
  trim.color.multiplyScalar(3.2);
  const metal=new T.MeshStandardMaterial({color:0x172431,metalness:.35,roughness:.44});
  for(const [r,w,mat] of [[1.28,1.0,metal],[.31,.31,rim],[2.46,.23,trim]])
    gate.add(new T.Mesh(new T.TorusGeometry(radius+r,w,10,96),mat));
  const blocks=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshLambertMaterial(),96);
  const bars=new T.InstancedMesh(new T.BoxGeometry(),rim,48);
  function segment(mesh,i,a,r,w,h,z,d){
    const transform=new T.Matrix4().makeRotationZ(a);
    transform.setPosition(r*cos(a),r*sin(a),z);
    transform.scale(new T.Vector3(w,h,d));mesh.setMatrixAt(i,transform);
  }
  for(let i=0;i<48;i++){
    const a=tau*i/48;
    segment(blocks,i,a,radius+1.61,2.12,i%3?.23:1.44,0,2.1);
    segment(blocks,i+48,a,radius+1.83,1.96,.24,1.09,.1);
    blocks.setColorAt(i,new T.Color(i%3?0x516475:orange));
    blocks.setColorAt(i+48,new T.Color(0x263747));
    segment(bars,i,a,radius+1.34,1.48,.135,1.16,.11);
  }
  gate.add(blocks,bars);
  // A physical billboard with a high-contrast gate index.
  const canvas=document.createElement('canvas');canvas.width=768;canvas.height=224;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#102434';ctx.fillRect(0,0,768,224);
  ctx.fillStyle='#6afef4';ctx.fillRect(0,0,768,13);ctx.fillRect(0,211,768,13);
  ctx.fillStyle='#fff8ea';ctx.font='italic 900 157px Barlow, Arial';
  ctx.textAlign='center';ctx.fillText('GATE  0'+(index+1),384,164,675);
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;map.anisotropy=8;
  const board=new T.Mesh(new T.PlaneGeometry(13.7,4),new T.MeshBasicMaterial({map,toneMapped:false}));
  board.position.set(0,radius+2.5,1.41);
  gate.add(board);
  return t=>{
    rim.color.setHex(teal).multiplyScalar((wet?4.6:2.4)+.65*sin(4.1*t-2*index));
  };
}

export function flightGates(scene,wet){
  const lights=gates.map((g,i)=>ring(scene,g,i,wet));
  // A sparse series of paired glide lights gives distance and lateral
  // references above the void, including the otherwise blind final descent.
  const markers=[];
  for(let s=launch+42;s<landing-9;s+=34){
    if(gates.some(g=>Math.abs(s-g.s)<27))continue;
    const p=reference(s);
    for(const side of [-1,1]){
      const x=p.x+side*12.8;
      for(const sign of [-1,1]){
        const matrix=new T.Matrix4().makeRotationZ(-side*sign*.67);
        matrix.setPosition(x,p.y+sign*.47,launch-s);
        markers.push(matrix);
      }
    }
  }
  const material=new T.MeshBasicMaterial({color:teal});
  material.color.multiplyScalar(wet?4.9:2.35);
  const route=new T.InstancedMesh(new T.BoxGeometry(.34,1.45,.21),material,markers.length);
  markers.forEach((m,i)=>route.setMatrixAt(i,m));
  route.name='Glide path';
  scene.add(route);
  return t=>{for(const light of lights)light(t)};
}
