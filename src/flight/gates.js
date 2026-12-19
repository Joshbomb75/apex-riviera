import * as T from 'three';

const {cos,sin,PI}=Math;
const tau=2*PI;
const teal=0x38fff4,orange=0xff6623;

// A full chase glance can put the eye inside Frostfjord's second truss.
// Fade only nearby fragments. A fixed screen pattern avoids a whole-ring
// cut, time-dependent shimmer and sorting translucent faces on a seek.
function clearGlance(shader){
  const eye='varying vec3 gateEye;\n';
  shader.vertexShader=eye+shader.vertexShader.replace('#include <project_vertex>',`
    #include <project_vertex>
    gateEye=mvPosition.xyz;`);
  shader.fragmentShader=eye+shader.fragmentShader.replace('#include <clipping_planes_fragment>',`
    #include <clipping_planes_fragment>
    float coverage=smoothstep(3.,6.,length(gateEye));
    float threshold=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
    if(coverage<=threshold) discard;`);
}

// Keep the luminous inner edge exactly on the scoring radius. The truss,
// numbered headboard and mounting cleats sit outside the flight aperture.
function ring(scene,{s,x,y,radius},index,wet,launch,steady){
  const gate=new T.Group();
  gate.position.set(x,y,launch-s);
  scene.add(gate);
  const rim=new T.MeshBasicMaterial({color:teal});
  const trim=new T.MeshBasicMaterial({color:orange});
  trim.color.multiplyScalar(3.2);
  const metal=new T.MeshStandardMaterial({color:0x172431,metalness:.35,roughness:.44});
  for(const [r,w,mat] of [[1.28,1.0,metal],[.31,.31,rim],[2.46,.23,trim]])
    gate.add(new T.Mesh(new T.TorusGeometry(radius+r,w,10,96),mat));
  const blocks=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshLambertMaterial(),96+4+16*5);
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
  // Bolt saddles on the outside of the luminous rim. The board has
  // a physical rear panel and a pair of mounts visible in replays.
  let n=96;
  function plate(a,r,w,h,z,d,colour){
    segment(blocks,n,a,r,w,h,z,d);
    blocks.setColorAt(n++,new T.Color(colour));
  }
  for(let i=0;i<16;i++){
    const a=tau*i/16;
    plate(a,radius+2.63,.32,1.58,.14,1.83,0x252f3e);
    for(const sign of [-1,1]){
      plate(a+.029*sign,radius+1.86,.41,.22,1.09,.19,0xadbed1);
      plate(a+.035*sign,radius+2.59,.56,.15,.91,.17,0x879aac);
    }
  }
  plate(PI*.5,radius+2.86,4.29,14.17,.97,.67,0x152930);
  plate(PI*.5,radius+5.08,.23,14.27,1.01,.87,orange);
  for(const sign of [-1,1])plate(PI*.5+sign*.38,radius+2.41,2.59,.44,.01,1.67,0x394d5e);
  gate.add(blocks,bars);
  if(steady&&index===1){
    for(const material of [rim,trim,metal,blocks.material])material.onBeforeCompile=clearGlance;
  }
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
  const level=wet?4.6:2.4;
  rim.color.multiplyScalar(level);
  return t=>{
    if(!steady)rim.color.setHex(teal).multiplyScalar(level+.65*sin(4.1*t-2*index));
  };
}

export function flightGates(scene,wet,{id,gates,launch,landing,reference}){
  const lights=gates.map((g,i)=>ring(scene,g,i,wet,launch,id==='fjord'));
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
  if(id==='fjord'){
    // The paired arms share a depth plane. Use only the far Z face from
    // either direction. Side walls would cut across the neighbouring arm
    // during an oblique glance. The last two BoxGeometry faces are ±Z.
    const outline=new T.BoxGeometry(.62,1.76,.39);
    outline.setDrawRange(24,12);
    const backs=new T.InstancedMesh(outline,
      new T.MeshBasicMaterial({color:0x0b1c2b,side:T.BackSide}),markers.length);
    backs.instanceMatrix.copy(route.instanceMatrix);
    backs.name='Glide light surrounds';
    scene.add(backs);
  }
  scene.add(route);
  return t=>{for(const light of lights)light(t)};
}
