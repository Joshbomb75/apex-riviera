// Shared rigid geometry for station wings, service craft and survey relays.
import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {sample,reference} from './course.js';

const {PI,cos,sin}=Math,tau=2*PI;
const V=(...a)=>new T.Vector3(...a);
const shell=0xe5ecf1,graphite=0x212f43,steel=0x95a8c1,copper=0xf7973b;

// Each panel has clipped corners, a black backing edge and a small gap
// around the hinge. Both collecting faces have their own flat normals.
export function photovoltaicWing(w,h,d,cols,rows){
  const mesh=new T.BufferGeometry(),xyz=[],uv=[],colour=[],indices=[];
  const dx=w/cols,dy=h/rows,x=dx*.484,y=dy*.484,k=Math.min(x,y)*.122;
  const rim=[[-x+k,-y],[x-k,-y],[x,-y+k],[x,y-k],[x-k,y],[-x+k,y],[-x,y-k],[-x,-y+k]];
  for(let i=0;i<cols;i++)for(let j=0;j<rows;j++){
    const cx=(i+.5)*dx-w*.5,cy=(j+.5)*dy-h*.5;
    const shade=.76+.24*(.5+.5*cos(19.41*i+3.3*j));
    for(const side of [-1,1]){
      const n=xyz.length/3;
      for(const [u,v] of rim){
        xyz.push(cx+u,cy+v,side*d/2);
        uv.push(.5+u/(2*x),.5+v/(2*y));
        colour.push(shade,shade,.99);
      }
      for(let a=1;a<7;a++)indices.push(n,side>0?n+a:n+a+1,side>0?n+a+1:n+a);
    }
    for(let a=0;a<8;a++){
      const n=xyz.length/3;
      for(const side of [-1,1])for(const b of [a,(a+1)%8]){
        xyz.push(cx+rim[b][0],cy+rim[b][1],side*d/2);
        uv.push(.5,.5);colour.push(.085,.085,.11);
      }
      indices.push(n,n+1,n+3,n,n+3,n+2);
    }
  }
  mesh.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  mesh.setAttribute('color',new T.Float32BufferAttribute(colour,3));
  mesh.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  mesh.setIndex(indices);mesh.computeVertexNormals();
  return mesh;
}

// Collapse the machined pieces into one static draw per articulated part.
function casting(parent,name,double=false){
  const parts=[];
  function add(g,tint){
    g.deleteAttribute('uv');
    const c=new T.Color(tint),n=g.attributes.position.count;
    const rgb=new Float32Array(n*3);
    for(let i=0;i<n;i++)c.toArray(rgb,3*i);
    g.setAttribute('color',new T.BufferAttribute(rgb,3));
    parts.push(g);
  }
  function tube(a,b,r,tint,r2=r,n=16){
    const axis=b.clone().sub(a),p=a.clone().lerp(b,.5);
    const q=new T.Quaternion().setFromUnitVectors(V(0,1,0),axis.normalize());
    add(new T.CylinderGeometry(r2,r,a.distanceTo(b),n).applyQuaternion(q).translate(...p.toArray()),tint);
  }
  function hoop(z,r,t,tint){
    add(new T.TorusGeometry(r,t,6,32).translate(0,0,z),tint);
  }
  function finish(){
    const mesh=new T.Mesh(mergeGeometries(parts),new T.MeshStandardMaterial({
      vertexColors:true,metalness:.47,roughness:.27,side:double?T.DoubleSide:T.FrontSide
    }));
    mesh.name=name;parent.add(mesh);
    for(const g of parts)g.dispose();
  }
  return {add,tube,hoop,finish};
}

// Mylar blankets are cinched by straps at each end. Displace the cloth
// itself so the ridges pick up the orbital light under a grazing sun.
function insulation(){
  const g=new T.CylinderGeometry(1.52,1.52,4.58,64,24,true).rotateX(PI/2);
  const p=g.attributes.position;
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i),a=Math.atan2(y,x);
    const wrinkle=sin(a*13+z*4.4)+.38*cos(a*23-z*11)+.55*sin(7*z+2*sin(6*a));
    const f=1+.022*wrinkle*(1-(z/2.29)**2);
    p.setXYZ(i,f*x,f*y,z);
  }
  g.computeVertexNormals();
  const foil=new T.Mesh(g,new T.MeshStandardMaterial({
    color:0xf09833,metalness:.69,roughness:.34,emissive:0x301203
  }));
  foil.name='Pleated thermal blankets';
  return foil;
}

export function instrumentBus(){
  const hull=new T.Group(),{add,tube,hoop,finish}=casting(hull,'Instrument housing');
  hull.add(insulation());
  for(const side of [-1,1]){
    tube(V(0,0,side*2.22),V(0,0,side*2.69),1.55,shell,1.17,32);
    hoop(2.29*side,1.53,.092,graphite);
    hoop(2.37*side,1.46,.058,steel);
    hoop(2.68*side,1.12,.071,copper);
    tube(V(0,0,side*2.69),V(0,0,side*2.98),1.01,graphite,.88,24);
    hoop(side*2.97,.9,.076,shell);
    tube(V(0,0,side*2.97),V(0,0,side*3.07),.62,steel,.5);
    tube(V(0,0,side*3.07),V(0,0,side*3.1),.46,graphite);
    // Radial louvres, star trackers and rotary array journals.
    tube(V(side*1.24,.32,0),V(side*2.8,.32,0),.52,steel,.45);
    tube(V(side*2.23,.32,0),V(side*2.77,.32,0),.58,graphite);
    tube(V(side*2.77,.32,0),V(side*3.25,.32,0),.52,copper,.33);
    for(const z of [-1.57,1.57]){
      add(new T.BoxGeometry(.33,1.25,1.09).translate(side*1.51,0,z),shell);
      for(let i=0;i<5;i++)add(new T.BoxGeometry(.16,.115,.78)
        .rotateZ(side*.39).translate(side*1.715,.4-i*.2,z),graphite);
      add(new T.SphereGeometry(.39,12,8).translate(side*1.13,-1.11,z),steel);
    }
    for(let j=0;j<8;j++){
      const a=tau*j/8;
      const point=(r,z)=>V(r*cos(a),r*sin(a),side*z);
      tube(point(1.56,.58),point(1.56,2.21),.043,steel,.043,8);
      tube(point(1.55,2.31),point(.96,2.78),.084,shell,.06,8);
    }
  }
  for(const z of [-.65,.65])hoop(z,1.56,.091,graphite);
  tube(V(0,1.31,-1.63),V(0,2.74,-1.63),.37,steel,.25);
  tube(V(0,2.28,-1.63),V(0,2.61,-1.63),.39,graphite);
  add(new T.SphereGeometry(.38,16,8).translate(0,2.76,-1.63),copper);
  finish();
  return hull;
}

export function trackingDish(){
  const dish=new T.Group();
  dish.name='Tracking reflector';
  dish.position.set(0,2.76,-1.63);
  const {add,tube,hoop,finish}=casting(dish,'Parabolic reflector',true);
  const curve=Array.from({length:11},(_,i)=>new T.Vector2(i*.148,.22+.0049*i*i));
  add(new T.LatheGeometry(curve,40).rotateX(-PI/2),shell);
  hoop(-.71,1.48,.046,steel);
  hoop(-.704,1.388,.022,copper);
  for(let i=0;i<12;i++){
    const a=i*tau/12;
    const p=(r,z)=>V(r*cos(a),r*sin(a),z);
    tube(p(.21,-.11),p(1.44,-.66),.058,graphite,.024,6);
    if(i%3===0)tube(p(1.31,-.61),p(.09,-1.46),.033,steel,.033,6);
  }
  tube(V(),V(0,0,-.31),.23,graphite);
  tube(V(0,0,-1.23),V(0,0,-1.46),.19,copper,.11);
  tube(V(0,0,-1.46),V(0,0,-1.56),.132,graphite);
  finish();
  return dish;
}

// The relay array spans 23 m before scaling. Keep even its outermost
// corner clear of the ±105 m flight corridor as the station turns.
export const relays=[
  {s:766,side:1,size:4.3,roll:-.36},
  {s:2126,side:-1,size:4.5,roll:.42},
  {s:4620,side:-1,size:3.8,roll:.33}
];
export function relayPose(vehicle,index,t){
  const {s,side,size,roll}=relays[index],phase=t*.116+index*2.13;
  const {x,z,yaw}=sample(s+16*sin(phase));
  const offset=side*(120+size*12+5*cos(phase));
  vehicle.position.set(x+cos(yaw)*offset,reference(s).y+29+9*sin(phase*.72),z-sin(yaw)*offset);
  vehicle.rotation.set(.1*cos(phase),yaw+PI-side*.53+.13*cos(phase),roll+.09*sin(phase),'YXZ');
}
