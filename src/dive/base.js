import * as T from 'three';
export const V=(...args)=>new T.Vector3(...args);
export function random(seed){
  return ()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
}

// Keep structural shapes, illuminated surfaces and cast shadows in separate
// sections. The rear mirror and sun passes can skip entire stretches.
export function structure(scene,submerged=false){
  const groups=new Map();
  const box=new T.BoxGeometry(),cyl=new T.CylinderGeometry(.5,.5,1,12),ball=new T.IcosahedronGeometry(.5,2);
  const metal=new T.MeshStandardMaterial({roughness:.59,metalness:.27});
  const glow=new T.MeshBasicMaterial();
  if(submerged){
    // Beacon light travels only from the lamp to the viewer. Reflected
    // light has already travelled down through the ice to reach the hull.
    glow.onBeforeCompile=shader=>{
      const fog=T.ShaderChunk.fog_fragment.replace('fogDensity * fogDensity','.46 * fogDensity * fogDensity');
      shader.fragmentShader=shader.fragmentShader.replace('#include <fog_fragment>',fog);
    };
  }
  const transform=new T.Object3D();
  const z=V(0,0,1);
  function add(shape,point,w,h,d,color,power=0,yaw=0,pitch=0){
    const key=[Math.floor(point.x/300),Math.floor(point.z/320),shape.id,power>0].join('/');
    if(!groups.has(key))groups.set(key,{shape,light:power>0,parts:[]});
    transform.position.copy(point);
    if(typeof yaw==='number')transform.rotation.set(pitch,yaw,0,'YXZ');
    else transform.quaternion.setFromUnitVectors(z,yaw);
    transform.scale.set(w,h,d);transform.updateMatrix();
    groups.get(key).parts.push([transform.matrix.clone(),new T.Color(color).multiplyScalar(power||1)]);
  }
  function beam(a,b,w,h,color,power){
    const along=b.clone().sub(a);
    add(box,a.clone().lerp(b,.5),w,h,along.length()+.015,color,power,along.normalize());
  }
  function render(){
    for(const {shape,light,parts} of groups.values()){
      const mesh=new T.InstancedMesh(shape,light?glow:metal,parts.length);
      parts.forEach(([m,c],i)=>{mesh.setMatrixAt(i,m);mesh.setColorAt(i,c)});
      mesh.castShadow=mesh.receiveShadow=!(light||submerged);
      mesh.name=light?'Navigation lights':'Polar steelwork';
      scene.add(mesh);
    }
    groups.clear();
  }
  return {add,beam,render,box,cyl,ball,metal,glow};
}

export function panel(scene,point,yaw,w,h,title,ink='#66faff',paper='#061a31'){
  const canvas=document.createElement('canvas');
  canvas.height=144;canvas.width=Math.round(w/h*144);
  const c=canvas.getContext('2d'),W=canvas.width;
  c.fillStyle=paper;c.fillRect(0,0,W,144);
  c.fillStyle=ink;
  c.font='italic 900 111px Barlow, Arial, sans-serif';c.textAlign='center';c.textBaseline='middle';
  c.fillText(title,W/2,72,W*.925);
  c.fillRect(0,0,W,5);c.fillRect(0,139,W,5);
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;map.anisotropy=8;
  const plane=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map,toneMapped:false}));
  plane.position.copy(point);plane.rotation.y=yaw;scene.add(plane);
  return plane;
}
