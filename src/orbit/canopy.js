// The two halves of the pressure roof run in fixed tracks. A transparent
// laminate feeds from each sill cassette. The seal rides ON the outside of
// the laminate, never on a chord cutting through the driver's roll hoop.
import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

const sill=.87, width=.456, top=1.484, radius=.268;
const rise=top-radius-sill, bend=rise+Math.PI*radius/2, travel=bend+width-radius;
const fore=-.558,aft=.448,span=aft-fore,mid=(fore+aft)/2;
const {clamp}=T.MathUtils;
function section(d){
  const a=clamp((d-rise)/radius,0,Math.PI/2),c=Math.cos(a),s=Math.sin(a);
  return {x:width-radius*(1-c)-Math.max(0,d-bend),y:sill+Math.min(d,rise)+radius*s,c,s,a};
}

function coating(){
  const mat=new T.MeshStandardMaterial({color:0x78caff,metalness:.31,roughness:.108,
    opacity:.052,transparent:true,side:T.DoubleSide,depthWrite:false,forceSinglePass:true});
  mat.name='Pressure glazing';
  mat.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
      float angle=clamp(abs(dot(normal,normalize(vViewPosition))),0.,1.);
      float rim=pow(1.-angle,3.);
      float edge=1.-smoothstep(.0,.17,angle);
      outgoingLight+=rim*mix(vec3(.035,.37,.69),vec3(.55,.24,.112),edge);
      diffuseColor.a+=.49*rim+.1*smoothstep(.42,1.6,length(totalSpecular));
      #include <opaque_fragment>
    `);
  };
  return mat;
}

function batch(parent){
  const parts=new Map();
  function add(mat,geometry){
    if(!parts.has(mat))parts.set(mat,[]);
    parts.get(mat).push(geometry);
  }
  function box(mat,x,y,z,dx,dy,dz){
    add(mat,new T.BoxGeometry(dx,dy,dz).translate(x,y,z));
  }
  function finish(){
    for(const [mat,items] of parts){
      const m=new T.Mesh(mergeGeometries(items),mat);
      m.castShadow=m.receiveShadow=!!mat.isMeshStandardMaterial&&!mat.transparent;
      parent.add(m);
      for(const item of items)item.dispose();
    }
  }
  return {add,box,finish};
}

// Fixed windscreen and aft fairing between the two guide bows. Rake the
// windscreen down to the nose. Keep posts out of the driver's field of view.
function screens(parent){
  const p=[],index=[];
  for(const z of [fore-.014,aft+.014]){
    for(const side of [-1,1]){
      for(let i=0;i<=64;i++){
        const {x,y}=section(i*travel/64);
        const j=p.length/3;
        p.push(side*x,y,z);
        if(z<0)p.push(side*x*.83,.774+.082*(x/width)**2,z-.42*(1-(x/width)**2));
        else p.push(side*x,.85,z+.035*(x/width)**2);
        if(i)index.push(j-2,j-1,j,j,j-1,j+1);
      }
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(p,3));
  geo.setIndex(index);
  const m=new T.Mesh(geo,new T.MeshBasicMaterial({color:0x7ddcff,side:T.DoubleSide,
    transparent:true,opacity:.032,depthWrite:false,forceSinglePass:true}));
  m.name='Wind deflector';
  parent.add(m);
}

function guides(parent,side,alloy,ceramic,light){
  const {add,box,finish}=batch(parent);
  const x=side*width;
  // Split spool housing. A 40 mm slot between the lips lets the lock strip
  // park flush and leaves an unobstructed way out of the drum.
  box(alloy,x,.795,mid,.088,.054,span+.06);
  for(const edge of [-1,1]){
    box(alloy,x+edge*.032,.841,mid,.024,.038,span+.06);
    box(ceramic,x+edge*.032,.864,mid,.024,.008,span+.06);
  }
  for(const z of [-.394,-.16,.079,.324]){
    box(alloy,side*.39,.792,z,.105,.047,.054);
    add(ceramic,new T.CylinderGeometry(.013,.013,.006,12).rotateZ(Math.PI/2).translate(side*.503,.81,z));
    box(light,side*.501,.843,z,.003,.005,.076);
  }
  for(const z of [fore-.015,aft+.015]){
    const points=Array.from({length:65},(_,i)=>{
      const {x,y}=section(travel*i/64);
      return new T.Vector3(side*x,y,z);
    });
    add(alloy,new T.TubeGeometry(new T.CatmullRomCurve3(points),64,.012,8,false));
    box(ceramic,side*.037,top,z,.074,.03,.028);
    box(light,side*.027,top+.016,z,.037,.003,.012);
  }
  finish();
}

export function shell(kit,side,alloy,ceramic,light){
  const base=new T.Group();
  base.name='Canopy guides';
  kit.parent.add(base);
  if(side<0)screens(base);
  guides(base,side,alloy,ceramic,light);
  const leaf=new T.Group();
  leaf.name='Pressure leaf';
  base.add(leaf);
  const {box,finish}=batch(leaf);
  // Local +Y points in the direction of travel. The leading faces of
  // the rubber strips meet on the centreline, with no overlapping halves.
  box(alloy,side*.004,0,mid,.008,.016,span);
  box(ceramic,side*.009,0,mid,.002,.014,span-.11);
  for(const z of [fore+.018,mid,aft-.018]){
    box(ceramic,side*.012,0,z,.008,.015,.035);
    box(light,side*.017,0,z,.002,.008,.023);
  }
  // The marker switches from amber to ice blue when the two locks
  // seat. Keep it on the outside so the driver sees a dark overhead seam.
  const signal=new T.MeshBasicMaterial();
  for(const z of [mid-.237,mid+.237])box(signal,side*.011,0,z,.002,.006,.382);
  finish();
  // Each station is a fixed length of film behind the shoe. Only the
  // trailing station is shortened where it disappears into the slot.
  const n=56,stride=travel/n;
  const geo=new T.BufferGeometry(),indices=[];
  for(let j=0;j<2*n;j+=2)indices.push(j,j+2,j+1,j+1,j+2,j+3);
  if(side===1)indices.reverse();
  geo.setIndex(indices);
  const attribute=()=>new T.BufferAttribute(new Float32Array(6*(n+1)),3).setUsage(T.DynamicDrawUsage);
  const pos=attribute(),normal=attribute();
  geo.setAttribute('position',pos);
  geo.setAttribute('normal',normal);
  geo.boundingSphere=new T.Sphere(new T.Vector3(side*width/2,(sill+top)/2,mid),.67);
  const pane=new T.Mesh(geo,coating());
  pane.name='Roll-up laminate';
  kit.add(pane);
  let last;
  function pose(amount){
    const distance=clamp(amount,0,1)*travel;
    if(distance===last)return;
    last=distance;
    const {x,y,a}=section(distance-.008);
    const lock=T.MathUtils.smoothstep(distance,travel-.016,travel);
    signal.color.setRGB(.93-.88*lock,.18+1.9*lock,.018+2.7*lock);
    leaf.position.set(side*x,y,0);
    leaf.rotation.z=side*a;
    pane.visible=distance>0;
    for(let i=0;i<=n;i++){
      const {x,y,c,s}=section(Math.max(0,distance-i*stride));
      pos.setXYZ(2*i,side*x,y,fore);
      pos.setXYZ(2*i+1,side*x,y,aft);
      normal.setXYZ(2*i,side*c,s,0);
      normal.setXYZ(2*i+1,side*c,s,0);
    }
    geo.setDrawRange(0,Math.min(n,Math.ceil(distance/stride))*6);
    pos.needsUpdate=normal.needsUpdate=true;
  }
  pose(0);
  return pose;
}
