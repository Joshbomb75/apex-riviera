// Garage models. Local +Y is up and -Z is forward. All dimensions are in metres.
import * as THREE from 'three';
import {rearSignals} from './rearSignals.js';
import {headNod} from './helmet.js';
import {wingService,tyreService,tyreTime} from './damage.js';
import {bodyPlan, getChassis, getLivery} from './constructor.js';
import { mirrorGlass, enamel, tyreSurface, coachworkTextures } from './coachwork.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const TAU = 2 * Math.PI;
const dark = 0x131820, black = 0x080b11, slate = 0x303740, silver = 0xaeb7c1;
const sides = [-1,1];
const V = arr => new THREE.Vector3(...arr);
const signedPow = (v,p) => Math.sign(v) * Math.pow(Math.abs(v),p);
let shared;

// Mesh traversal only finds the current tread and compound. Include all
// versions that a driver might have used before a pit stop or weather change.
export function cachedCarAssets(){
  if(!shared)return [];
  const rims=[];
  for(const templates of [rivalWheels,driverWheels]){
    for(const wheel of templates.values())wheel.traverse(node=>{
      if(node.geometry)rims.push(node.geometry);
    });
  }
  return [...Object.values(shared).filter(x=>x?.isMaterial||x?.isTexture),
    ...shared.rings,...Object.values(shared.markings).flat(),...shared.treads,
    ...rims,rotorGeometry,rotorMaterial,linkProfile,...coachworkTextures()].filter(Boolean);
}

// Pair each colour with its own entry number and team, including the six
// AI drivers. The emblems are drawn into the paint layer once at startup.
const teams = ['APEX','SORO','VICO','NIVAL','ORBIT','LUCIA','DALTO'];
const numbers = ['27','91','04','38','72','16','53'];
const visors = [0x257699,0x9b5628,0x14548c,0x943c35,0x492e72,0x126b63,0x436486];
function livery(paint,id,accent=0xf0f5fb,existing) {
  const keyline='#'+new THREE.Color(accent).getHexString();
  const trim = '#' + new THREE.Color(paint).getHexString();
  const brand = texture(1024,128,c=>{
    const ink=c.createLinearGradient(0,0,0,128);
    ink.addColorStop(0,'#283444');
    ink.addColorStop(.36,'#121925');
    ink.addColorStop(1,'#070b10');
    c.fillStyle=ink;c.fillRect(0,0,1024,128);
    c.save();c.transform(1,0,-.48,1,0,0);
    for(const d of sides){
      const x=d===1?0:1090;
      c.fillStyle=trim;c.fillRect(x,0,d*166,128);
      for(let i=0;i<4;i++){
        c.fillStyle=i===3?keyline:trim;
        c.fillRect(x+d*(179+i*21),0,d*(12-2*i),128);
      }
    }
    c.restore();
    c.fillStyle='#ffffff';
    if(id===0){
      // Match the garage lettering at both ends of the car.
      c.translate(284,21);c.scale(1.11,1.11);
      c.fill(new Path2D('M0 77L65 1H97L106 77H79L74 24L31 77Z M44 77L69 47L72 77Z'));
      c.translate(132,1);c.transform(1,0,-.306,1,0,0);
      c.fill(new Path2D('M0 0H72Q94 0 94 19V33Q94 54 72 54H27V76H0ZM27 18V36H62Q67 36 67 31V23Q67 18 62 18Z M101 0H184V18H128V29H177V45H128V58H184V76H101Z M188 0H222L278 76H244Z'),'evenodd');
      c.fillStyle=paint===0xff5d0a?trim:keyline;c.fill(new Path2D('M189 76L246 0H277L220 76Z'));
    }else{
      c.font='italic 900 121px barlow,sans-serif';c.textAlign='center';
      c.fillText(teams[id].split('').join(' '),512,106,445);
    }
  },existing?.brand.map);
  const number = texture(256,256,c=>{
    c.fillStyle='#101722';c.fillRect(0,0,256,256);
    c.fillStyle=id===0&&paint!==0xff5d0a?keyline:trim;
    c.fillRect(0,0,256,16);c.fillRect(0,244,256,12);
    c.fill(new Path2D('M0 8H57L0 128ZM256 248H199L256 128Z'));
    c.font='italic 900 158px barlow,sans-serif';c.fillStyle='#fff';
    c.textAlign='center';c.fillText(numbers[id],128,165,187);
    c.font='bold 32px barlow,sans-serif';c.fillText(teams[id].split('').join(' '),128,215,160);
  },existing?.number.map);
  if(existing)return;
  const coated=map=>new THREE.MeshStandardMaterial({map,emissiveMap:map,emissive:0x41414b,roughness:.31,metalness:.1});
  return {brand:coated(brand),number:coated(number)};
}

function texture(w,h,draw,existing) {
  if(existing){
    const ctx=existing.image.getContext('2d');
    ctx.reset();
    draw(ctx);
    existing.needsUpdate=true;
    return existing;
  }
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d'));
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
// A tangent-frame relief and roughness pair. Canvas maps have their origin
// at the top left, so the tangent-space green derivative has a positive sign.
function relief(w,h,height,roughness,gain){
  const texels=new Uint8Array(4*w*h), micro=new Uint8Array(4*w*h);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=y*w+x;
    const dx=gain*(height[y*w+(x+w-1)%w]-height[y*w+(x+1)%w]);
    const dy=gain*(height[((y+1)%h)*w+x]-height[((y+h-1)%h)*w+x]);
    const z=127/Math.hypot(dx,dy,1);
    texels[4*i]=128+dx*z;
    texels[4*i+1]=128+dy*z;
    texels[4*i+2]=128+z;
    texels[4*i+3]=255;
    micro[4*i+1]=Math.round(255*THREE.MathUtils.clamp(roughness[i],0,1));
    micro[4*i+3]=255;
  }
  function tile(values){
    const t=new THREE.DataTexture(values,w,h);
    t.wrapS=t.wrapT=THREE.RepeatWrapping;
    t.flipY=t.generateMipmaps=true;
    t.needsUpdate=true;
    t.magFilter=THREE.LinearFilter;
    t.minFilter=THREE.LinearMipmapLinearFilter;
    t.anisotropy=4;
    return t;
  }
  return {normalMap:tile(texels),roughnessMap:tile(micro)};
}

function carbonFiber(){
  // Two-over, two-under twill. Each bundle has six filament highlights and
  // falls into the grooves between its neighbours. The clear resin is smooth.
  const n=256;
  const height=new Float32Array(n*n),roughness=new Float32Array(n*n);
  const map=texture(n,n,c=>{
    const tile=c.createImageData(n,n);
    for(let y=0;y<n;y++)for(let x=0;x<n;x++){
      const i=y*n+x;
      const u=(x+.5)/32,v=(y+.5)/32;
      const step=(Math.floor(u)+Math.floor(v))%4;
      const h=step<2;
      const along=((h?u:v)%1+step%2)*.5;
      const across=(h?v:u)%1;
      const fiber=Math.cos(6*TAU*across+Math.sin(TAU*along)*.37);
      const curve=Math.pow(Math.sin(Math.PI*along)*Math.sin(Math.PI*across),.36);
      const l=7+(h?33:15)*curve+4*fiber;
      tile.data.set([l,l+3,l+8,255],4*i);
      height[i]=curve+.052*fiber;
      roughness[i]=.97-curve*(h?.43:.15);
    }
    c.putImageData(tile,0,0);
  });
  return {map,...relief(n,n,height,roughness,.71),roughness:.44,metalness:.42};
}

function compound(map,wet){
  const {width:w,height:h}=map.image;
  const pixels=map.image.getContext('2d').getImageData(0,0,w,h).data;
  const height=new Float32Array(w*h),roughness=new Float32Array(w*h);
  for(let i=0;i<height.length;i++){
    const y=Math.floor(i/w);
    const shoulder=THREE.MathUtils.smoothstep(Math.abs(y/h-.5),.28,.445);
    const grain=pixels[4*i]/255;
    const cut=wet?1-THREE.MathUtils.smoothstep(grain,.06,.093):0;
    height[i]=grain*.95-cut*.43;
    roughness[i]=(wet?.63:.86)+shoulder*.15-grain+cut*.32;
  }
  return {map,...relief(w,h,height,roughness,.74)};
}

function materials() {
  const weave=carbonFiber();
  let seed = 7826;
  function random() {seed=seed*16807%2147483647;return seed/2147483647}
  const rubber = texture(512,256,c=>{
    c.fillStyle='#24252a';c.fillRect(0,0,512,256);
    for(let j=0;j<256;j++) {
      let v = Math.round(21+random()*6+10*Math.sin(Math.PI*j/256));
      c.fillStyle='rgb('+v+','+(v+1)+','+(v+3)+')';
      c.fillRect(0,j,512,1);
    }
    for(let i=0;i<10000;i++){
      c.fillStyle=random()<.35?'rgba(172,162,155,.04)':'rgba(0,0,0,.13)';
      c.fillRect(512*random(),256*random(),24*random(),random()*1.8);
    }
  });
  // Water grooves in the wet compound follow the tyre circumference. Reuse
  // the same UV layout so the material can swap without shader recompilation.
  const wetRubber=texture(512,256,c=>{
    c.drawImage(rubber.image,0,0);
    for(const d of sides){
      c.save();c.translate(0,128);c.scale(1,d);
      c.lineJoin='round';
      for(let x=-64;x<=576;x+=32){
        c.beginPath();c.moveTo(x,3);c.lineTo(x+16,22);
        c.lineTo(x+20,45);c.lineTo(x+41,76);c.lineTo(x+44,103);
        c.strokeStyle='#393d44';c.lineWidth=5;c.stroke();
        c.strokeStyle='#0c0f15';c.lineWidth=3;c.stroke();
      }
      for(const y of [1,42,77]){
        c.fillStyle='#42444d';c.fillRect(0,y,512,5);
        c.fillStyle='#101218';c.fillRect(0,y,512,3);
      }
      c.restore();
    }
  });
  const dryTread=compound(rubber,false),wetTread=compound(wetRubber,true);
  const label = texture(512,512,c=>{
    c.translate(256,256);
    c.strokeStyle='#ffffff';
    c.lineWidth=4;
    c.beginPath();c.arc(0,0,235,0,TAU);c.stroke();
    c.lineWidth=3;
    c.beginPath();c.arc(0,0,181,0,TAU);c.stroke();
    c.fillStyle='#ffffff';
    c.save();
    c.font='bold 10px Arial';c.textAlign='center';
    const code='AX   03  /  720   R18';
    for(let group=0;group<2;group++){
      c.save();
      for(let i=0;i<code.length;i++){
        c.rotate(.033);
        c.fillText(code[i],0,-240);
      }
      c.restore();
      c.rotate(Math.PI);
    }
    c.restore();
    c.font='italic 900 41px barlow,sans-serif';c.textAlign='center';
    for(let n=0;n<2;n++){
      const word='V E C T O R';
      for(let i=0;i<word.length;i++){
        c.save();c.rotate((i-(word.length-1)/2)*.115+n*Math.PI);
        c.fillText(word[i],0,-192);c.restore();
      }
      c.rotate(Math.PI/2+n*Math.PI);
      for(let j=0;j<6;j++){
        c.fillRect(-24,-207,48,9);c.rotate(.069);
      }
      c.rotate(-Math.PI/2-.414-n*Math.PI);
    }
  });
  // Average the procedural lettering along a wheel arc, and the contact
  // texture along its circumference. These short exposures suppress wagon-
  // wheel strobing at speed without adding a screen-space blur to the tyres.
  // Each tyre selects its own pair, so locked wheels stay in sharp focus.
  const striped=texture(512,256,c=>{
      c.globalCompositeOperation='lighter';
      c.globalAlpha=1/16;
      for(let j=0;j<16;j++){
        const dx=j*2;
        c.drawImage(wetRubber.image,dx,0);
        if(dx)c.drawImage(wetRubber.image,dx-512,0);
      }
    });
  const fastTread=compound(striped,true);
  const rolling=[.19,.54,1.33].map(arc=>{
    const markings=texture(512,512,c=>{
      c.translate(256,256);
      c.globalCompositeOperation='lighter';
      c.globalAlpha=1/64;
      for(let k=0;k<64;k++){
        c.save();
        c.rotate(arc*((k+.5)/64-.5));
        c.drawImage(label.image,-256,-256);
        c.restore();
      }
    });
    return markings;
  });
  const shadow = texture(128,128,c=>{
    const g=c.createRadialGradient(64,64,0,64,64,64);
    g.addColorStop(0,'rgba(0,0,0,.95)');
    g.addColorStop(.5,'rgba(0,0,0,.72)');
    g.addColorStop(1,'rgba(0,0,0,0)');
    c.fillStyle=g;c.fillRect(0,0,128,128);
  });
  // A single glowing cell tiles across both the rear grid and the end strips.
  const cell=texture(64,64,c=>{
    const g=c.createRadialGradient(32,32,0,32,32,40);
    for(const [stop,rgb] of [[0,'#fff9db'],[.22,'#ffcab3'],[.39,'#ff6556'],[.56,'#fc2418'],[.7,'#8d0c07'],[1,'#280508']])g.addColorStop(stop,rgb);
    c.fillStyle=g;c.fillRect(0,0,64,64);
  });
  const flare=texture(128,128,c=>{
    const g=c.createRadialGradient(64,64,0,64,64,64);
    for(const [stop,a] of [[0,1],[.16,.73],[.34,.29],[.64,.07],[1,0]])g.addColorStop(stop,'rgba(255,255,255,'+a+')');
    c.fillStyle=g;c.fillRect(0,0,128,128);
  });
  const standard = opts => new THREE.MeshStandardMaterial({ vertexColors:true, ...opts });
  const mats={
    paint:standard({roughness:.22,metalness:.27}),
    metal:standard({roughness:.28,metalness:.76}),
    matte:standard({roughness:.68,metalness:.12}),
    twill:standard(weave),
    rubber:standard({...dryTread,roughness:.96}),
    sidewall:standard({map:label,color:0xffdd56,alphaTest:.32,roughness:.58}),
    cell,
    flare,
    // The white contact patches can share the rear lamp halo program in
    // the mirrors. Keep their texture, opacity and normal blending.
    shadow:new THREE.MeshBasicMaterial({map:shadow,vertexColors:true,depthWrite:false,transparent:true,opacity:.8}),
  };
  mats.treads=[dryTread,wetTread,fastTread].flatMap(tread=>Object.values(tread).filter(t=>t?.isTexture));
  mats.fastRubber=standard({...fastTread,roughness:.78});
  mats.rings=rolling.map(map=>standard({map,alphaTest:.109,roughness:.58}));
  // Separate markings let cars on the same track change compounds during
  // a stop, without tinting other cars or duplicating the texture atlas.
  mats.markings = {};
  for(const [name,tint] of Object.entries({Soft:0xff3749, Medium:0xffdd56, Hard:0xf8fafc, Wet:0x5dbdff})){
    mats.markings[name]=[mats.sidewall,...mats.rings].map((base,i)=>{
      const decal=base.clone();
      decal.color.setHex(tint).multiplyScalar([1,.60,.41,.26][i]);
      return decal;
    });
  }
  mats.setWet=wet=>{
    mats.paint.roughness=wet?.145:.22;
    mats.paint.envMapIntensity=wet?1.32:1;
    mats.twill.roughness=wet?.36:.46;
    Object.assign(mats.rubber,wet?wetTread:dryTread);
    mats.rubber.roughness=wet?.78:.96;
  };
  return mats;
}

// Bake body parts into one indexed mesh per material. The four spinning assemblies stay independent.
function assembly() {
  const group = new THREE.Group();
  const batches = new Map();
  function add(g,m,tint=0xffffff){
    let batch=batches.get(m);
    if(!batch){batch={parts:[],vertices:0,elements:0};batches.set(m,batch)}
    // Each part is complete before it joins the batch. Retain its packed
    // arrays until the final sizes are known, without expanding them into
    // five growable JS arrays and then converting them back to floats.
    const {position,normal,uv} = g.attributes;
    batch.parts.push({position:position.array,normal:normal.array,uv:uv?.array,
      indices:g.index?.array,color:new THREE.Color(tint)});
    batch.vertices+=position.count;
    batch.elements+=g.index?.count??position.count;
  }
  function finish(){
    for(const [m,b] of batches){
      const g=new THREE.BufferGeometry();
      const position=new Float32Array(b.vertices*3),normal=new Float32Array(b.vertices*3);
      const color=new Float32Array(b.vertices*3),uv=new Float32Array(b.vertices*2);
      const Index=b.vertices>65535?Uint32Array:Uint16Array;
      const indices=new Index(b.elements);
      let offset=0,element=0;
      for(const part of b.parts){
        position.set(part.position,offset*3);
        normal.set(part.normal,offset*3);
        if(part.uv)uv.set(part.uv,offset*2);
        const count=part.position.length/3,tint=part.color;
        for(let i=offset*3;i<(offset+count)*3;i+=3){
          color[i]=tint.r;color[i+1]=tint.g;color[i+2]=tint.b;
        }
        const list=part.indices;
        if(list)for(let i=0;i<list.length;i++)indices[element++]=offset+list[i];
        else for(let i=0;i<count;i++)indices[element++]=offset+i;
        offset+=count;
      }
      for(const [key,array] of Object.entries({position,normal,uv,color}))
        g.setAttribute(key,new THREE.BufferAttribute(array,key==='uv'?2:3));
      g.setIndex(new THREE.BufferAttribute(indices,1));
      const mesh=new THREE.Mesh(g,m);
      mesh.castShadow=mesh.receiveShadow=!m.transparent && !m.isMeshBasicMaterial;
      if(m.transparent) mesh.renderOrder=m===shared.shadow?-1:1;
      group.add(mesh);
    }
    batches.clear();
    return group;
  }
  return {group,add,finish};
}

function surface(sections,n,point,reverse=false){
  const positions=[],uv=[],indices=[];
  sections.forEach((row,j)=>{
    for(let i=0;i<=n;i++){
      const [x,y,z,u,v] = point(row,i/n,j);
      positions.push(x,y,z);
      uv.push(u,v);
      if(i && j){
        const d=j*(n+1)+i, b=d-n-1;
        if(reverse) indices.push(b-1,d,b,b-1,d-1,d);
        else indices.push(b-1,b,d,b-1,d,d-1);
      }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  g.setIndex(indices);g.computeVertexNormals();
  return g;
}

// Each station specifies z, half width, floor, roof and optional lateral offset.
function shell(rows,n=24,exponent=.66,lining=false){
  return surface(rows,n,([z,w,lo,hi,x=0],f)=>{
    const a=f*TAU-Math.PI/2;
    // Bias the weave at the cockpit edge. Both circumferential terms
    // must wrap on whole repeats to avoid a seam under the bolster.
    const u=lining?20*f+21*z:14*f-5.44*z;
    const v=lining?31*z-12*f:16*z;
    return [x+w*signedPow(Math.cos(a),exponent),(lo+hi+(hi-lo)*signedPow(Math.sin(a),exponent))*.5,z,u,v];
  });
}
function rod(a,b,r,rb=r,sides=10){
  const axis=V(b).sub(V(a));
  const g=new THREE.CylinderGeometry(rb,r,axis.length(),sides);
  const center=V(a).lerp(V(b),.5);
  return g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),axis.normalize())).translate(...center.toArray());
}
function tube(path,r,quality=true) {
  const curve=new THREE.CatmullRomCurve3(path.map(V));
  const g=new THREE.TubeGeometry(curve,quality?48:22,r,quality?12:6);
  const uv=g.attributes.uv;
  for(let i=0;i<uv.count;i++) uv.setXY(i,uv.getX(i)*curve.getLength()*19,uv.getY(i)*r*TAU*19);
  return g;
}
function block(p,size,r=0,rx=0,ry=0,rz=0){
  const geom=r?new RoundedBoxGeometry(...size,2,r):new THREE.BoxGeometry(...size);
  return geom.rotateX(rx).rotateY(ry).rotateZ(rz).translate(...p);
}

// Each class has identical rigid wheels. Each gets its own steering and spin
// transforms, but the meshes share one set of GPU buffers per corner.
const rivalWheels=new Map(),driverWheels=new Map();
function makeWheel(side,front,player) {
  const key=side*(front?1:2);
  const templates=player?driverWheels:rivalWheels;
  if(templates.has(key))return templates.get(key).clone();
  const wheel=assembly(), add=wheel.add;
  const m=shared;
  const half=front?.154:.196;
  const seg=player?72:32;
  const profile=[
    [-half+.041,.227],[-half+.011,.236],[-half,.285],[-half+.001,.328],
    [-half+.009,.350],[-half+.022,.358],[-half+.043,.36],
    [half-.043,.36],[half-.022,.358],[half-.009,.350],[half-.001,.328],
    [half,.285],[half-.011,.236],[half-.041,.227]
  ];
  add(surface(profile,seg,([x,r],f)=>[x,r*Math.cos(TAU*f),r*Math.sin(TAU*f),2*f,.5+x/(2*half)]),m.rubber);
  const axial=(x1,x2,r,col,mat=m.metal)=>add(rod([x1,0,0],[x2,0,0],r,r,seg),mat,col);
  axial(-half+.023,half-.023,.239,slate);
  for(const s of sides){
    const at = half*s;
    if(!player && side!==s) continue;
    add(new THREE.PlaneGeometry(.706,.706).rotateY(s*Math.PI/2).translate(at+.001*s,0,0),m.sidewall);
    axial(at-.023*s,at-.012*s,.225,dark);
    axial(at-.012*s,at-.008*s,.075,slate);
    axial(at-.009*s,at+.002*s,.042,s===1?0x3aa2d6:0xdf2934);
    if(player){
      for(const [radius,thickness,col] of [[.224,.004,silver],[.079,.003,silver],[.048,.006,slate]]){
        add(new THREE.TorusGeometry(radius,thickness,5,56).rotateY(Math.PI/2).translate(at-s*.009,0,0),m.metal,col);
      }
      axial(at+.002*s,at+.003*s,.027,black);
      add(rod([at+.002*s,0,0],[at+.011*s,0,0],.021,.019,6),m.metal,0x838d94);
      add(rod([at+.011*s,0,0],[at+.012*s,0,0],.011,.011,8),m.metal,black);
      for(let n=0;n<7;n++){
        const y=.063*Math.cos(TAU*n/7), z=.063*Math.sin(TAU*n/7);
        add(rod([at-.01*s,y,z],[at-.007*s,y,z],.005,.005,6),m.metal,0x747e8c);
      }
      for(let n=0;n<14;n++){
        const a=n*TAU/14;
        add(block([at-s*.011,.143*Math.cos(a),.143*Math.sin(a)],[.009,.127,.013],0,a+.176),m.metal,slate);
      }
    }
  }
  const mesh=wheel.finish();
  // Preserve a pristine template. Updates swap tread and sidewall materials on live cars.
  templates.set(key,mesh.clone());
  return mesh;
}

// The second set shares the original wheel buffers. Its paint and surface
// state must be independent, including when both sets are the same compound.
function usedWheel(w,player,m){
  const tire=makeWheel(w.s,w.front,player);
  const tread=tire.children.find(o=>o.material===m.rubber);
  const markings=tire.children.find(o=>o.material===m.sidewall);
  const contact=player?tyreSurface(tread,w.index):null;
  tire.name='Outgoing tyre';
  tire.visible=false;
  w.pivot.add(tire);
  return {tire,tread,markings,contact};
}

// Wheel and crew coordinates share the level service bay. Undo camber,
// toe and chassis tilt as the wheel comes clear of the stub axle.
function pitMotion(){
  const inv=new THREE.Quaternion(),level=new THREE.Quaternion();
  function place(w,part,pull,offset,lift,spin,ride){
    const {pivot,s}=w,{tire}=part;
    inv.copy(pivot.quaternion).invert();
    const x=pivot.position.x+s*.46, z=pivot.position.z+offset;
    tire.position.set(x,.35-ride-.75*(1-lift),z)
      .applyQuaternion(level).sub(pivot.position).applyQuaternion(inv).multiplyScalar(pull);
    tire.quaternion.identity().slerp(inv.multiply(level),pull);
    const angle=spin+offset/.36;
    tire.rotateX(angle);
    return angle;
  }
  const corner=new THREE.Vector3();
  function shade(pad,w,slot,pull,offset,lift,ride){
    const x=w.pivot.position.x+w.s*.46*pull,z=w.pivot.position.z+offset;
    const size=THREE.MathUtils.smoothstep(lift,.87,1);
    const a=size*(w.front?.633:.751)/2,b=size*.435;
    for(let i=0;i<4;i++){
      corner.set(x+(i&1?a:-a),.018-(ride??0),z+(i&2?b:-b));
      if(ride!=null)corner.applyQuaternion(level);
      pad.setXYZ(slot+i,corner.x,corner.y,corner.z);
    }
  }
  return {level,place,shade};
}

// Both friction faces sit between the spokes and the hub. A single
// instanced draw per car follows all four uprights, including during a
// wheel change. Drive linear radiance with actual per-corner temperatures.
let rotorGeometry,rotorMaterial;
function brakeDiscs(car,wheels){
  if(!rotorGeometry){
    const g=rotorGeometry=new THREE.RingGeometry(.089,.196,64,8);
    const colors=[];
    // Hot centre of the swept annulus and cooler edges, with wear rings.
    const band=[.13,.41,.74,.87,.69,1,.88,.44,.11];
    for(const k of band)for(let i=0;i<=64;i++){
      const vent=k<.5 && (i%4===0||i%4===1)?.46:1;
      colors.push(k*vent,k*k*vent,k*k*vent);
    }
    g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    g.rotateY(Math.PI/2);
    rotorMaterial=new THREE.MeshBasicMaterial({vertexColors:true});
  }
  const discs=new THREE.InstancedMesh(rotorGeometry,rotorMaterial,8);
  discs.name='Carbon brake discs';
  discs.boundingSphere=new THREE.Sphere(new THREE.Vector3(0,.36,0),2.45);
  discs.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const pose=new THREE.Object3D(),color=new THREE.Color();
  car.add(discs);
  return (c,wheelSpin)=>{
    discs.visible=!!c?.brakeTemp && (c.pitPhase==='service'||Math.max(...c.brakeTemp)>445);
    if(!discs.visible)return;
    for(const {index,pivot,front} of wheels){
      const h=THREE.MathUtils.clamp((c.brakeTemp[index]-445)/610,0,1.25);
      color.setRGB(.018+4*h*h,.014+.83*h**4,.013+.093*h**6);
      for(const side of sides){
        const i=2*index+(side>0?1:0);
        pose.position.set(side*(front?.144:.186),0,0).applyQuaternion(pivot.quaternion).add(pivot.position);
        pose.rotation.set(-(c[hubSpin[index]]??wheelSpin),side<0?Math.PI:0,0);
        pose.quaternion.premultiply(pivot.quaternion);
        pose.updateMatrix();
        discs.setMatrixAt(i,pose.matrix);
        discs.setColorAt(i,color);
      }
    }
    discs.instanceMatrix.needsUpdate=discs.instanceColor.needsUpdate=true;
  };
}

// Batch the six links, spindle, brake duct and collars on all four
// uprights. The inner bearings are anchored to the tub. The outboard
// joints follow the steered, sprung hub carrier.
const hubSpin=['spinFL','spinFR','spinRL','spinRR'];
const hubSpeed=['omegaFL','omegaFR','omegaRL','omegaRR'];
let linkProfile;

// The driver sees both upper wishbones against the road. Feather the
// carbon fairings into bright locknuts at each end and hold their thin
// edge towards the wind as the upright moves.
function suspensionBlade(){
  // Radius, span, thickness ratio, linear tint. The two adjacent collars
  // carry a witness band that makes travel visible at cockpit distance.
  const rows=[
    [.31,0,1,.19],[.81,.003,1,.25],[1,.016,1,.72],[1,.058,1,.36],
    [.94,.064,1,.95],[.75,.07,1,.15],[.75,.074,1,.38],
    [.83,.103,.64,1],[.87,.16,.48,1],[.78,.80,.48,1],[.69,.855,.76,.95],
    [.69,.86,1,.25],[.76,.866,1,.91],[.76,.892,1,.39],[.76,.898,1,.9],
    [.76,.914,1,.9],[.76,.924,1,.28],[.69,.929,1,.18],[.66,.94,1,.92],
    [.66,.99,1,.35],[.42,1,1,.12]
  ];
  const geo=new THREE.LatheGeometry(rows.map(([r,y])=>new THREE.Vector2(r,y)),12);
  const {position,uv}=geo.attributes,colors=[];
  const metal=[],fiber=[];
  for(let i=0;i<=12;i++)for(let j=0;j<rows.length;j++){
    const k=i*rows.length+j,[,y,thickness,l]=rows[j];
    position.setX(k,position.getX(k)*thickness);
    colors.push(.85*l,.93*l,l);
    uv.setXY(k,i/12*3,y*16);
    if(i<12&&j<rows.length-1){
      // A narrow alloy edge against the tyre keeps the dark weave legible.
      const bucket=j>=6&&j<11&&i!==0&&i!==11?fiber:metal;
      const offset=6*(i*(rows.length-1)+j);
      for(let n=0;n<6;n++)bucket.push(geo.index.getX(offset+n));
    }
  }
  geo.setIndex(metal.concat(fiber));
  geo.addGroup(0,metal.length,0);
  geo.addGroup(metal.length,fiber.length,1);
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geo.computeVertexNormals();
  return geo;
}
function suspension(car,wheels,hero,nose){
  // Locate the inner joints between adjacent stations of the actual nose.
  // Seat each collar in the side of the shell, below the sloping crown and
  // above the raised floor. The wheel pivot and the simulation stay fixed.
  function pickup(dz,height){
    const z=-1.63+dz;
    const i=nose.findIndex(row=>row[0]>=z);
    const [a,w0,lo0,hi0]=nose[i-1], [b,w1,lo1,hi1]=nose[i];
    const mix=(u,v)=>THREE.MathUtils.lerp(u,v,(z-a)/(b-a));
    const y=THREE.MathUtils.lerp(mix(lo0,lo1),mix(hi0,hi1),height);
    return [mix(w0,w1)-.021,y,dz];
  }
  if(!linkProfile){
    const stations=[
      [.31,0,.19],[.81,.003,.25],[1,.016,.72],[1,.067,.52],[.91,.069,.95],
      [.77,.073,.1],[.92,.11,.064],[.83,.81,.064],[.7,.86,.1],
      [.78,.865,.91],[.78,.926,.34],[.7,.929,.18],[.67,.94,.92],[.67,.99,.35],[.42,1,.12]
    ];
    linkProfile=new THREE.LatheGeometry(stations.map(([r,y])=>new THREE.Vector2(r,y)),8);
    const colors=[];
    for(let i=0;i<=8;i++)for(const [,,c] of stations)colors.push(.85*c,.93*c,c);
    linkProfile.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  }
  const links=[];
  for(const {front,pivot} of wheels){
    const s=Math.sign(pivot.position.x),z=pivot.position.z;
    const x=front?.665:.585;
    const hub=(u,v,w)=>new THREE.Vector3(s*u,v,z+w).sub(pivot.position);
    function link(a,b,r,moving=false,tint=0xd1e0ee){
      const base=moving?hub(...a):new THREE.Vector3(a[0]*s,a[1],a[2]+z);
      links.push({pivot,base,tip:hub(...b),r,moving,tint});
    }
    for(const i of [-1,1]){
      const lower=i*.413,upper=i*.284+.16;
      link(front?pickup(lower,.26):[.13,.262,lower],[x,.226,.012],front?.024:.021);
      link(front?pickup(upper,.74):[.13,.537,upper],[x,.502,-.014],front?.028:.025);
    }
    // Mount the pushrod above the lower pin so its locknut clears the aft arm.
    link(front?pickup(.082,.79):[.19,.557,.431],front?[x,.252,.012]:[x,.205,.035],.018);
    link(front?pickup(.321,.48):[.185,.408,.321],[x,.364,.126],.015);
    // Hub carrier, lower + upper joint pins, and a protected hard brake line.
    link([x,.174,.014],[x,.56,-.014],front?.039:.035,true,front?0xffffff:0xd1e0ee);
    link([x-.035,.36,0],[x+.086,.36,0],.174,true,0x686c73);
    link([x-.073,.36,0],[x-.025,.36,0],.072,true,0xbebec2);
    if(hero||front){
      for(const [y,offset] of [[.226,.012],[.5,-.014]]){
        link([x-.031,y,offset],[x+.034,y,offset],.036,true);
      }
    }
    if(hero){
      link([x-.062,.315,0],[x-.062,.504,.107],.009,true,0xab5448);
      link([x-.022,.357,.126],[x+.084,.357,.126],.022,true);
    }
  }
  function hardware(name,profile,material,items){
    const mesh=new THREE.InstancedMesh(profile,material,items.length);
    mesh.name=name;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.castShadow=mesh.receiveShadow=true;
    mesh.boundingSphere=new THREE.Sphere(new THREE.Vector3(0,.36,0),2.45);
    items.forEach(({tint},i)=>mesh.setColorAt(i,new THREE.Color(tint)));
    car.add(mesh);
    return mesh;
  }
  const hubs=hero?links.filter(l=>l.moving):links;
  const arms=hero?links.filter(l=>!l.moving):[];
  const rack=hardware('Articulated wishbones and uprights',linkProfile,shared.metal,hubs);
  const blades=hero&&hardware('Carbon suspension links',suspensionBlade(),[shared.metal,shared.twill],arms);
  const axis=new THREE.Vector3(0,1,0),a=new THREE.Vector3(),b=new THREE.Vector3();
  const up=new THREE.Vector3(),chord=new THREE.Vector3();
  const scale=new THREE.Vector3(),q=new THREE.Quaternion(),matrix=new THREE.Matrix4();
  function pose(mesh,items,foil){
    for(let i=0;i<items.length;i++){
      const {pivot,base,tip,r,moving}=items[i];
      a.copy(base);
      if(moving)a.applyQuaternion(pivot.quaternion).add(pivot.position);
      b.copy(tip).applyQuaternion(pivot.quaternion).add(pivot.position).sub(a);
      scale.set(r,b.length(),r);
      b.normalize();
      if(foil){
        chord.crossVectors(axis,b).normalize();
        up.crossVectors(b,chord);
        q.setFromRotationMatrix(matrix.makeBasis(up,b,chord));
      }else q.setFromUnitVectors(axis,b);
      mesh.setMatrixAt(i,matrix.compose(a,q,scale));
    }
    mesh.instanceMatrix.needsUpdate=true;
  }
  return ()=>{
    pose(rack,hubs,false);
    if(blades)pose(blades,arms,true);
  };
}

// Keep the chest in the exterior-only assembly to preserve the view at
// the driver's lowest eye height and furthest rearward seat position.
function torso(add,m,color){
  add(new THREE.SphereGeometry(1,20,12).scale(.217,.138,.136).translate(0,.785,.324),m.matte,0x132435);
  for(const s of sides){
    add(new THREE.SphereGeometry(1,16,10).scale(.061,.082,.115).translate(.154*s,.797,.243),m.matte,0x203247);
    add(block([.141*s,.805,.155],[.045,.153,.014],0,.48,0,s*.19),m.matte,color);
    add(block([.153*s,.824,.168],[.049,.021,.018],0,.48,0,s*.19),m.metal,silver);
  }
}

// Each wing station is lofted around a thin closed section. The leading
// edge, tip rise and chord vary across the span. Deflector fences and
// retention pins use the same station coordinates as the wing itself.
// Keep the standard wing's centre rigid when either outer tip folds.
// A single face across the span would lift the central handholds too.
function standardFlap(player){
  if(!player)return new THREE.BoxGeometry(1.946,.031,.176,8);
  // Round the leading and trailing edges inside the endplates.
  const part=new THREE.BoxGeometry(1.946,1,1,8,5,5);
  const {position:p,normal:n}=part.attributes;
  for(let i=0;i<p.count;i++){
    const y=p.getY(i),z=p.getZ(i);
    const a=Math.sign(y)*Math.max(0,Math.abs(y)-.100001);
    const b=Math.sign(z)*Math.max(0,Math.abs(z)-.100001);
    const length=Math.hypot(a,b)||1;
    p.setY(i,.0035*Math.sign(y)+.012*a/length);
    p.setZ(i,.076*Math.sign(z)+.012*b/length);
    if(!n.getX(i))n.setXYZ(i,0,a/length,b/length);
  }
  return part;
}

function frontWing(plan,scheme,add,m) {
  const {primary,secondary,trim}=scheme;
  const count=plan.wingCount, narrow=count===3;
  const section=[[0,0],[.038,.63],[.29,1],[.76,.64],[1,.07],[1,-.06],[.31,-.83],[.07,-.69],[0,0]];
  const station=(i,x,f,h)=>{
    const reach=Math.abs(x)/.972;
    const sweep=narrow?.085*reach**2:.035*Math.sin(5*reach);
    const span=narrow?.042*Math.cos(3.1*reach):.102*reach**4-.017*Math.sin(5*reach);
    const y=.11+span+i*(narrow?.048:.046)+f*(narrow?.045:.053)+h*.013;
    const chord=narrow?.214:.143;
    const z=-2.699+sweep+f*chord+i*(narrow?.147:.10);
    return [x,y,z,reach*14,f*3];
  };
  for(let i=0;i<count;i++){
    add(surface(section,48,([f,h],u)=>station(i,.972*(2*u-1),f,h),true),
      m.paint,i===count-1?primary:i===1?secondary:dark);
    add(surface([[.86,.604],[.94,.409]],48,([f,h],u)=>station(i,.972*(2*u-1),f,h),true),m.paint,i===count-1?trim:primary);
  }
  for(const s of sides){
    for(const x of [.338,.773])for(let i=1;i<count;i++){
      add(rod(station(i-1,x*s,.87,.1).slice(0,3),station(i,x*s,.32,0).slice(0,3),.007,.011,6),m.metal,silver);
    }
    const height=narrow?.204:.373;
    const lip=narrow?-2.626:-2.757;
    const y=narrow?.151:.263;
    // Endplates on the narrow car follow the low tip. The Manta keeps
    // a deeper sail and two outwash slots above the road.
    add(block([s*.974,y,lip+.308],[.022,height,.618],.009,-.053),m.paint,secondary);
    add(block([s*.974,y+height*.5,lip+.308],[.027,.011,.619],0,-.053),m.paint,primary);
    add(block([s*.953,.063,lip+.314],[.071,.014,.634],0,-.013),m.paint,trim);
    add(new THREE.PlaneGeometry(.425,.069).rotateY(s*Math.PI/2).rotateX(-.09)
      .translate(s*.987,y,lip+.321),m.brand);
    if(!narrow){
      for(let j=0;j<2;j++){
        add(block([s*.986,.118+j*.049,lip+.341],[.005,.027,.356],0,-.076),m.matte,black);
      }
      add(tube([[s*.84,.207,-2.71],[s*.87,.295,-2.493],[s*.895,.388,-2.215]],.016,false),m.paint,primary);
    }else{
      add(rod([s*.086,.237,-2.475],[s*.124,.154,-2.571],.019,.015),m.metal,slate);
    }
  }
}

// Carry each team's graphic on the radiators' true outside contour. The
// slot below the high shoulder is a separate channel on the Manta.
function coolingPod(plan,scheme,s,side,add,m){
  const {primary,secondary,trim}=scheme;
  const road=plan.pod, narrow=plan.wingCount===3;
  const exp=narrow?.6:.432;
  side(road,m.paint,primary,exp);
  function sash(rows,begin,end,mat,tint){
    const length=rows[rows.length-1][0]-rows[0][0];
    add(surface(rows,7,([z,w,a,b,x],v)=>{
      const t=begin+(end-begin)*v;
      const edge=(1-Math.abs(2*t-1)**(2/exp))**(exp*.5);
      const u=(z-rows[0][0])/length;
      return [s*(x+w*edge+.002),a+(b-a)*t,z,s<0?u:1-u,v];
    },s<0),mat,tint);
  }
  sash(road.slice(2,-1),.112,.275,m.paint,secondary);
  sash(road.slice(2,-1),.281,.301,m.paint,trim);
  sash(road.slice(2,6),.334,.749,m.brand,0xffffff);
  const [lip,w,a,b,x]=road[1];
  side([[lip-.029,.001,a+.03,b-.033,x],[lip-.017,w*.85,a+.015,b-.014,x],
    [lip+.019,w*.906,a+.006,b-.011,x],[lip+.072,.001,a+.017,b-.03,x]],m.matte,black,.4);
  add(block([s*x,b-.003,lip-.01],[w*1.94,.015,.06],.006,-.11),m.paint,trim);
  for(let j=0;j<(narrow?2:4);j++){
    const dx=x+w*(j-(narrow?.5:1.5))*(narrow?.5:.332);
    add(rod([s*dx,a+.013,lip-.024],[s*dx,b-.008,lip-.024],.005,.005,6),m.metal,slate);
  }
  const top=road.slice(2,-1);
  // Sweep the contrasting shoulder over the roof rather than floating a
  // planar stripe above the downward slope towards the gearbox.
  add(surface(top,9,([z,w,a,b,x],v)=>{
    const t=narrow?-.37+.71*v:.27+.57*v;
    const u=(1-Math.abs(t)**(2/exp))**(exp*.5);
    return [s*(x+w*t),.5*(a+b+(b-a)*u)+.0014,z,v,z];
  },s>0),m.paint,secondary);
  if(narrow){
    side([[-.20,.078,.366,.405,.488],[.049,.139,.193,.396,.472],
      [.588,.15,.092,.381,.441],[1.337,.105,.081,.226,.369],[1.556,.006,.117,.125,.352]],m.metal,dark);
    add(rod([s*.675,.281,.366],[s*.82,.134,.71],.008,.006),m.metal,slate);
  }else{
    side([[-.242,.126,.31,.387,.593],[-.06,.217,.207,.407,.585],
      [.346,.207,.102,.375,.573],[1.18,.164,.094,.299,.484],[1.556,.021,.125,.169,.41]],m.paint,secondary,.41);
    add(block([s*.587,.33,-.238],[.296,.072,.021],.009),m.matte,black);
    add(block([s*.592,.29,-.243],[.31,.009,.048]),m.paint,trim);
    for(let j=0;j<6;j++){
      const z=.261+.049*j;
      const y=.682-.154*(z-.19);
      add(block([s*.59,y,z],[.151,.016,.029],0,.159,s*.09),m.matte,black);
      add(block([s*.59,y+.007,z+.012],[.151,.007,.006],0,.159,s*.09),m.metal,slate);
    }
    add(block([s*.867,.298,.19],[.027,.027,.79],0,.092),m.paint,trim);
  }
}

// Flex the outer elements and fold the endplates only when damage changes.
// Always start from an untouched mesh, including when rewinding the replay.
function fitFrontWing(car,wing,seat,grip){
  wing.name='Front wing';
  car.add(wing);
  const level=new THREE.Quaternion();
  car.userData.wingPickup=(side,tip)=>wing.localToWorld(tip.set(.39*side,grip,-2.60));
  let inService=false,previousLeft=0,previousRight=0,original;
  return (c,remaining)=>{
    const job=c?.wingChange?wingService(remaining):null;
    if(job){
      inService=true;
      // The two saddles touch the underside at x = ±.31, z = -2.40.
      // Transfer from the loaded car to the level cradle in pit space.
      const height=(.465-seat-(c.ride??0))*job.lift-job.drop;
      wing.quaternion.identity().slerp(level.copy(car.quaternion).invert(),job.lift);
      wing.position.set(0,height,job.z).applyQuaternion(wing.quaternion);
    }else if(inService){
      inService=false;
      wing.position.set(0,0,0);
      wing.quaternion.identity();
    }
    const fitted=c?.wingChange && c.pitPhase==='service' && (job?.fresh||remaining<=tyreTime);
    const left=fitted?0:c?.wingLeft||0,right=fitted?0:c?.wingRight||0;
    if(left===previousLeft&&right===previousRight)return;
    previousLeft=left;
    previousRight=right;
    original??=wing.children.map(m=>{
      const {position,normal}=m.geometry.attributes;
      return {xyz:position.array.slice(),normals:normal.array.slice()};
    });
    wing.children.forEach(({geometry},i)=>{
      const {xyz,normals}=original[i];
      const {position,normal}=geometry.attributes;
      for(let j=0;j<xyz.length;j+=3){
        const x=xyz[j],y=xyz[j+1],z=xyz[j+2];
        const fold=THREE.MathUtils.smoothstep(Math.abs(x),.49,.99)*(x<0?left:right);
        position.setXYZ(j/3,x*(1-fold*.38*y),y+fold*(.11-.23*(z+2.4)),z+.12*fold);
      }
      position.needsUpdate=true;
      if(left||right)geometry.computeVertexNormals();
      else{normal.array.set(normals);normal.needsUpdate=true}
    });
  };
}

export function createCar(...args){
  const job=buildCar(...args);
  let step;
  do step=job.next();while(!step.done);
  return step.value;
}

// Garage can spread the very same construction over idle slices. Yield only
// between complete assemblies, before anything reaches the renderer.
export function* buildCar(color,isPlayer=false,id=0,chassisIndex=0,liveryIndex=0,kit=null,palette){
  // The specialised cars have their own structural sidepods. Leave the
  // space between the cockpit tub and the floor fences clear for the bay.
  const pressure=kit==='orbit'||kit==='dive';
  const serviceBay=kit==='flight'||pressure;
  shared??=materials();
  const frame=getChassis(isPlayer?chassisIndex:0);
  const plan=bodyPlan[frame.code];
  const finish=getLivery(isPlayer?liveryIndex:0);
  const scheme=palette??finish;
  if(isPlayer)color=scheme.primary;
  const {secondary,trim}=scheme;
  const kestrel=frame.code==='VX-12', manta=frame.code==='RX-8';
  const m={...shared,...livery(isPlayer?finish.primary:color,id,finish.trim)};
  const body=assembly(), add=body.add, car=body.group;
  car.name=teams[id]+' '+frame.code+' #'+numbers[id];
  if(!serviceBay){
    // The jack meets the centreline of the sloping nose between these
    // two sections, with a different height and grade on each chassis.
    const [a,,low]=plan.nose[3], [b,,high]=plan.nose[4];
    const slope=(high-low)/(b-a);
    car.userData.nosePickup={height:low+(-2-a)*slope,slope};
  }
  if(kit==='flight')car.userData.registration={number:numbers[id],model:frame.code};
  if(isPlayer)car.userData.livery=finish.name;
  // Keep the additional dielectric clear layer on the hero paint only.
  if(isPlayer){
    m.paint=new THREE.MeshPhysicalMaterial({
      vertexColors:true,roughness:.22,metalness:finish.name==='Titanium'?.61:.28,
      clearcoat:.74,clearcoatRoughness:.118
    });
  }
  let rain=false;
  // A hidden body's construction must not replace the shared carbon
  // shader or its active rain uniform beneath the car on screen.
  const shells=isPlayer?[enamel(m.paint),shared.coatCarbon??=enamel(m.twill)]:[];
  car.userData.coat=m.paint.userData.local;
  car.userData.setWet=wet=>{
    rain=wet;
    m.setWet(wet);
    if(isPlayer){
      shells.forEach(setWet=>setWet(wet));
      mirrors.forEach(glass=>glass.userData.setWet(wet));
      m.paint.clearcoat=wet?.84:.74;
      m.paint.clearcoatRoughness=wet?.095:.118;
      m.paint.roughness=wet?.196:.22;
      m.paint.envMapIntensity=wet?1.14:1;
    }
  };
  const carbon=isPlayer?m.twill:m.metal;
  const weave=isPlayer?0xffffff:dark;
  const mirrors=[], wheels=[];
  // Transfer-print the chassis data and calibration marks onto the tub.
  const plateMap=(scheme,existing)=>texture(768,144,ctx=>{
    ctx.fillStyle='#0a0d12';ctx.fillRect(0,0,768,144);
    const tint='#'+new THREE.Color(scheme.primary).getHexString();
    ctx.fillStyle=tint;ctx.fillRect(6,6,16,132);
    ctx.fillStyle='#f6f6f8';ctx.font='italic 900 77px barlow, Arial';
    ctx.fillText(frame.code,40,99,249);
    ctx.fillStyle='#9dadbd';ctx.font='bold 36px Arial';
    ctx.fillText(kestrel?'KESTREL':manta?'MANTA':'CHASSIS   04',310,62);
    ctx.fillText('APEX   /   '+scheme.name.toUpperCase(),310,110,252);
    for(let i=0;i<28;i++){
      ctx.fillStyle=i===0?tint:'#b6bfd1';
      ctx.fillRect(586+i*5.7,31,i%3<2?2:5,77);
    }
  },existing);
  const plate=isPlayer?new THREE.MeshStandardMaterial({map:plateMap(finish),roughness:.36,metalness:.22}):null;
  if(palette)car.userData.repaint=next=>{
    if(car.userData.livery===next.name)return;
    livery(next.primary,id,next.trim,m);
    plateMap(next,plate.map);
    m.paint.metalness=next.name==='Titanium'?.61:.28;
    car.userData.livery=next.name;
  };
  const shellRes=isPlayer?32:16;
  const haloPost = isPlayer?new THREE.MeshStandardMaterial({color:dark,transparent:true,depthWrite:false,opacity:.18,roughness:.53}):m.metal;
  let nextPad=0,pads;
  const shade=(x,z,w,d)=>{
    add(new THREE.PlaneGeometry(w,d).rotateX(-Math.PI/2).translate(x,.018,z),m.shadow);
    nextPad+=4;
    return nextPad-4;
  };
  shade(0,.15,2.87,5.97);
  shade(0,-1.65,2.45,1.86);
  shade(0,1.81,2.55,1.85);

  // Monocoque, nose and floor.
  const wing=assembly();
  // Detach the nose at the forward bulkhead, ahead of the jack.
  // Cap both halves so looking into the gap never reveals the road.
  if(serviceBay)add(shell(plan.nose,shellRes,.56),m.paint,color);
  else{
    const joint=plan.nose[3], [z,,lo,hi]=joint, h=(lo+hi)*.5;
    add(shell(plan.nose.slice(3),shellRes,.56),m.paint,color);
    add(shell([[z+.002,0,h,h],joint],shellRes,.56),m.metal,dark);
    wing.add(shell(plan.nose.slice(0,4),shellRes,.56),m.paint,color);
    wing.add(shell([joint,[z-.002,0,h,h]],shellRes,.56),m.metal,dark);
  }
  add(shell([[-.55,.32,.079,.649],[-.4,.346,.061,.618],[.64,.347,.062,.618],[1.13,.3,.071,.662],[1.86,.13,.096,.45],[2.01,.001,.201,.203]],shellRes,.4),m.matte,dark);
  add(shell([[-.63,.37,.06,.075],[-.51,.831,.054,.083],[-.245,.901,.045,.089],[1.36,.907,.043,.074],[1.69,.61,.063,.093],[2.17,.54,.208,.245]],16,.16),m.metal,dark);
  // Nose stripe and twin pinstripes follow the rising deck.
  function stripes(deck,apply){
    const stripe=(u,v,mat,tint)=>apply(surface(deck,4,([z,w,a,b],f)=>{
      const t=u+(v-u)*f;
      const top=(1-Math.abs(t)**(2/.56))**(.56/2);
      return [w*t,(a+b+(b-a)*top)*.5+.0022,z,f,z*8];
    },v>u),mat,tint);
    const broad=kestrel?.156:manta?.35:.209;
    stripe(-broad,broad,carbon,weave);
    for(const s of sides){
      stripe(s*(broad+.027),s*(broad+.062),m.paint,trim);
      if(kestrel||manta){
        stripe(s*.548,s*.827,m.paint,secondary);
        stripe(s*.48,s*.517,m.paint,trim);
      }
    }
  }
  if(serviceBay)stripes(plan.nose.slice(1,-1),add);
  else{
    stripes(plan.nose.slice(1,4),wing.add);
    stripes(plan.nose.slice(3,-1),add);
  }
  const y0=plan.nose[4][3],grade=(plan.nose[5][3]-y0)/.54;
  add(new THREE.PlaneGeometry(.19,.19).rotateZ(Math.PI).rotateX(-Math.PI/2-Math.atan(grade))
    .translate(0,y0+.35*grade+.0054,-1.31),m.number);

  yield;
  // High downforce front wing with staggered flaps and endplates.
  if(kestrel||manta)frontWing(plan,scheme,wing.add,m);
  else for(let i=0;i<4;i++){
    const flap=serviceBay?block([0,0,0],[1.946,.031,.176],isPlayer?.012:0):standardFlap(isPlayer);
    wing.add(flap.rotateX(-.26).translate(0,.108+i*.053,-2.603+i*.107),
      i===2?m.paint:m.metal,i===2?color:dark);
  }
  for(const s of sides){
    if(!kestrel&&!manta){
      wing.add(block([s*.967,.181,-2.398],[.026,.213,.592],isPlayer?.011:0,-.13),m.metal,dark);
      wing.add(block([s*.967,.284,-2.395],[.029,.02,.585],isPlayer?.007:0,-.13),m.paint,color);
      wing.add(block([s*.707,.179,-2.468],[.018,.087,.447],0,-.422),m.metal,dark);
      if(isPlayer){
        wing.add(new THREE.PlaneGeometry(.432,.068).rotateY(s*Math.PI/2).rotateX(-.13).translate(s*.981,.184,-2.398),m.brand);
        for(let i=0;i<4;i++){
          wing.add(block([s*(.844-i*.014),.121+i*.053,-2.598+i*.107],[.02,.008,.172],0,-.26,-s*.12),m.paint,trim);
          wing.add(block([s*(.891-i*.014),.121+i*.053,-2.598+i*.107],[.063,.01,.172],0,-.26,-s*.12),m.paint,i===2?dark:color);
        }
        for(let i=0;i<3;i++){
          wing.add(block([s*(.41+.013*i),.115+i*.055,-2.55+i*.107],[.012,.031,.092],0,-.85),m.metal,slate);
        }
      }
    }
  }
  const frontAssembly=wing.finish();
  // Leave room for the forward wheel shutters on the Kestrel dive chassis.
  if(kit==='dive'&&kestrel)for(const mesh of frontAssembly.children)mesh.geometry.translate(0,0,-.08);
  yield;
  // Underside saddle datum and upper pickup surface measured on each
  // wing. Both points stay inside the rigid section when the tip folds.
  const updateWing=fitFrontWing(car,frontAssembly,
    kestrel?.2056:manta?.2012:.195,kestrel?.1533:manta?.1334:.1248);
  for(const s of sides){
    // Cockpit surrounds and bolsters.
    const side = (rows,mat,tint,exp=.53)=>add(shell(rows.map(([z,w,a,b,x])=>[z,w,a,b,s*x]),shellRes,exp,isPlayer&&mat===carbon),mat,tint);
    side([[-.56,.013,.42,.661,.292],[-.436,.072,.166,.791,.279],[-.275,.062,.12,.787,.309],[.18,.065,.124,.771,.328],[.555,.097,.084,.753,.316],[.8,.083,.071,.644,.309]],m.paint,color);
    side([[-.512,.005,.769,.776,.228],[-.45,.078,.717,.821,.261],[-.355,.068,.658,.832,.293],[-.167,.06,.634,.829,.315],[.22,.077,.619,.803,.33],[.537,.109,.607,.83,.306],[.692,.09,.63,.811,.288]],carbon,weave);
    side([[-.499,.001,.794,.795,.216],[-.418,.008,.813,.823,.302],[-.342,.011,.821,.836,.321],[-.172,.009,.818,.834,.343],[.06,.01,.805,.82,.368],[.33,.009,.795,.811,.367]],m.paint,color);
    add(block([s*.254,.562,.053],[.039,.335,.881]),m.matte,black);
    if(isPlayer){
      // Bolstered knee wells and the cable runs behind the instrument pod.
      add(block([s*.127,.647,-.252],[.219,.166,.444],.066),m.matte,0x0a0e16);
      add(block([s*.171,.727,-.28],[.032,.013,.278],.006),m.metal,slate);
      for(let i=0;i<3;i++){
        const dz=.013*i;
        add(tube([[s*.228,.705,-.122+dz],[s*.184,.695,-.216+dz],
          [s*.093,.69,-.245+dz],[s*.021,.778,-.259+dz]],.005,false),m.matte,i===1?0x6e3220:dark);
      }
      // Countersunk inspection fasteners with a small orange witness line.
      for(let i=0;i<5;i++){
        const z=-.328+.092*i,x=s*(.29+.008*i),y=[.834,.832,.83,.8235,.817][i];
        // Recessed cup, polished chamfer and the hex socket. Use the
        // existing alloy and matte batches, including the inspection mark.
        add(rod([x,y-.009,z],[x,y-.001,z],.0105,.0105,20),m.matte,black);
        add(rod([x,y-.001,z],[x,y+.0001,z],.009,.0079,20),m.metal,0x8e9dad);
        add(rod([x,y,z],[x,y+.00045,z],.0079,.0055,20),m.metal,slate);
        add(rod([x,y,z],[x,y+.001,z],.0051,.0051,6),m.metal,silver);
        add(rod([x,y+.001,z],[x,y+.0015,z],.003,.003,6),m.matte,dark);
        const angle=.6*i-.3;
        add(block([x+.0071*s*Math.cos(angle),y+.0015,z-.0071*s*Math.sin(angle)],
          [.0071,.0005,.0014],0,0,angle),m.paint,i%2?color:trim);
      }
      yield;
      // A laminated calibration plate on the high point of each bolster.
      const panel=new THREE.PlaneGeometry(.108,.020);
      panel.rotateZ(-s*Math.PI*.5).rotateX(-Math.PI*.5).rotateX(.061);
      panel.translate(s*.326,.830,-.123);
      add(panel,plate);
      // Loom following the crown of the inner cockpit wall. The alloy
      // saddles sit at the tongue of each section of the elbow cushion.
      const run=[[.239,.815,-.37],[.249,.811,-.25],[.253,.796,-.13],
        [.249,.782,.01],[.244,.773,.106]];
      for(let j=0;j<3;j++){
        add(tube(run.map(([x,y,z])=>[s*(x-.004*j),y-.006*j,z]),.0032,false),
          m.matte,[0x161f2d,0x8a3717,0x283449][j]);
      }
      for(const [x,y,z] of run.slice(1,-1)){
        add(rod([s*(x+.012),y+.005,z],[s*(x-.016),y-.01,z],.004,.004,8),m.metal,slate);
        add(block([s*(x-.004),y-.004,z],[.016,.022,.008],0,0,0,-s*.56),m.matte,dark);
      }
      // Moulded seal where the cockpit coating meets the interior lining.
      const edge=[[s*.231,.803,-.427],[s*.252,.819,-.349],[s*.271,.811,-.186],
        [s*.273,.802,.011],[s*.274,.79,.24]];
      add(tube(edge,.007,true),m.matte,0x20212a);
      // Contrast thread around the leather-bound cockpit opening. Keep the
      // stitches on the rounded top edge and out of the moving glove path.
      const binding=new THREE.CatmullRomCurve3(edge.map(V));
      const stitch=t=>{
        const p=binding.getPointAt(t);
        return [p.x-.003*s,p.y+.0063,p.z];
      };
      for(let i=0;i<71;i++)add(rod(stitch(i/71),stitch((i+.67)/71),.00068,.00068,5),
        m.matte,i%6===0?color:0x9daab9);
    }
    yield;
    if(serviceBay){
      // Bridge the recessed nose bulkhead and the side of the tub under
      // the mirrors. The casing stops ahead of the moving equipment.
      side([[-.68,.003,.536,.541,.274],[-.575,.044,.246,.734,.285],
        [-.485,.061,.162,.767,.286],[-.4,.067,.144,.757,.287],
        [-.286,.024,.17,.732,.309],[-.19,.003,.49,.501,.329]],m.paint,color,.58);
      if(kit!=='flight'){
        // Faired saddle joining the windscreen rim to the cassette.
        side([[-.802,.005,.759,.767,.208],[-.668,.053,.716,.802,.302],
          [-.58,.093,.706,.838,.365],[-.537,.09,.723,.828,.372],
          [-.405,.056,.723,.808,.379],[-.337,.001,.745,.752,.391]],carbon,weave);
        side([[.276,.003,.758,.766,.397],[.432,.07,.723,.812,.393],
          [.48,.066,.721,.833,.383],[.581,.05,.702,.822,.33],
          [.728,.001,.715,.718,.271]],m.paint,color,.64);
      }
    }
    // Radiator side pods and recessed intakes.
    if(!serviceBay){
      if(plan.pod)coolingPod(plan,scheme,s,side,add,m);
      else{
        side([[-.246,.001,.5,.502,.558],[-.222,.194,.438,.565,.558],[-.17,.238,.387,.61,.574],[.12,.247,.245,.632,.617],[.47,.27,.147,.586,.589],[.88,.259,.126,.488,.533],[1.33,.214,.118,.344,.426],[1.67,.114,.126,.233,.31],[1.82,.001,.167,.17,.21]],m.paint,color);
        side([[-.233,.001,.421,.44,.47],[-.17,.105,.352,.543,.428],[.12,.219,.098,.579,.539],[.47,.24,.081,.535,.555],[.88,.227,.077,.433,.48],[1.33,.201,.078,.297,.407],[1.69,.098,.079,.182,.29],[1.77,.001,.125,.126,.204]],m.metal,dark);
        side([[-.258,.001,.498,.5,.57],[-.248,.182,.451,.551,.57],[-.191,.209,.413,.569,.57],[-.012,.002,.504,.506,.57]],m.matte,black);
        add(surface([[-.112,.826,.488],[.12,.868,.446],[.47,.863,.391],[.88,.796,.318]],4,
          ([z,x,y],v)=>[s*(x-.006*(2*v-1)**2),y+(v-.5)*.124,z,s<0?z+.112:.88-z,v],s<0),m.brand);
        if(isPlayer){
          for(let i=0;i<6;i++){
            const y=i<2?.61-.011*i:.599-.024*(i-1);
            add(block([s*(.58-.01*i),y,.313+i*.093],[.193,.012,.04],0,.176,-s*.23),m.metal,dark);
            add(block([s*(.58-.01*i),y+.006,.326+i*.093],[.193,.006,.007],0,.176,-s*.23),m.metal,slate);
          }
        }
      }
    }
    add(block([s*.847,.117,.474],[.024,.063,1.52]),m.paint,color);
    add(block([s*.87,.138,.474],[.016,.105,1.533]),m.metal,dark);
    // An S-shaped undercut connects the inlet to the venturi floor.
    if(!serviceBay)side([[-.532,.003,.118,.127,.374],[-.455,.049,.073,.298,.365],
      [-.282,.097,.073,.512,.384],[.104,.098,.062,.508,.368],
      [.513,.068,.068,.267,.363]],m.metal,0x111a23);
    if(isPlayer){
      // Floor fences and exposed titanium wear pads.
      for(let i=0;i<3;i++){
        const x=s*(.486+.137*i);
        add(block([x,.135,-.378+i*.038],[.009,.108,.243],0,-.19,-s*.28),carbon,weave);
        add(block([x+s*.001,.189,-.388+i*.038],[.013,.006,.243],0,-.19,-s*.28),m.metal,slate);
      }
      for(let i=0;i<10;i++){
        const z=-.195+i*.148;
        add(rod([s*.841,.15,z],[s*.845,.15,z],.006,.006,6),m.metal,silver);
      }
      if(!serviceBay)add(rod([s*.66,.253,1.31],[s*.846,.116,1.23],.008,.006),m.metal,silver);
      if(!serviceBay)add(rod([s*.722,.29,.9],[s*.846,.116,1.03],.007,.006),m.metal,silver);
    }
    yield;
    // Wing mirrors, mounting arms and thin retaining rim.
    // Lift the complete pod clear of the pressure rails. Shifting it
    // toward the nose and inboard keeps the glass in the narrow view.
    const offset=pressure?[-s*.065,.112,-.255]:[0,0,0];
    const tip=(x,y,z)=>[s*x+offset[0],y+offset[1],z+offset[2]];
    const mount=(g,mat,tint)=>add(pressure?g.translate(...offset):g,mat,tint);
    // On the sealed cars the inner foot and brace sit on the carbon
    // saddle outside the cassette, clear of the winding pressure glass.
    const foot=pressure?[s*.443,.748,-.575]:[s*.318,.689,-.413];
    add(rod(foot,tip(.624,.805,-.52),.017,.012),m.metal,dark);
    add(rod([s*.617,serviceBay?.638:.604,-.132],tip(.637,.799,-.509),.014,.009),m.metal,dark);
    if(kit==='orbit'){
      add(block([s*.617,.659,-.168],[.065,.041,.103],.01,.35),carbon,weave);
      add(rod([s*.617,.65,-.168],[s*.617,.684,-.168],.023,.017,12),m.metal,slate);
    }
    if(kestrel){
      // Thin stabilising fins mounted flush to the mirror's trailing lip.
      mount(shell([[-.643,.002,.827,.828,.678],[-.58,.084,.805,.844,.65],
        [-.524,.113,.789,.872,.642],[-.46,.105,.79,.871,.642]].map(([z,w,a,b,x])=>[z,w,a,b,s*x]),shellRes,.49),m.paint,color);
      mount(block([s*.652,.875,-.549],[.24,.008,.147],.003,.036),m.paint,trim);
      mount(block([s*.766,.862,-.55],[.009,.042,.146],0,.036),m.paint,secondary);
    }else if(manta){
      mount(block([s*.642,.825,-.532],[.231,.1,.135],.021),m.paint,secondary);
      mount(block([s*.644,.879,-.536],[.244,.014,.151],.006),m.paint,color);
      mount(block([s*.753,.836,-.526],[.013,.146,.127],.006),m.paint,color);
      mount(block([s*.753,.888,-.484],[.014,.015,.081]),m.paint,trim);
      const brace=pressure?[s*.436,.749,-.527]:[s*.433,.807,-.448];
      add(rod(brace,tip(.643,.787,-.526),.009,.005),m.metal,dark);
    }else mount(block([s*.642,.83,-.522],[.218,.089,.11],.026),m.paint,color);
    mount(block([s*.642,.83,-.465],[.198,.077,.018],.008),m.metal,dark);
    if(isPlayer){
      // The mirror is isolated from its housing by a rubber gasket.
      mount(block([s*.642,.83,-.455],[.186,.068,.0016]),m.matte,0x070910);
      mount(block([s*.642,.792,-.481],[.172,.005,.037]),m.metal,slate);
      for(const dz of [-.566,-.493]){
        mount(rod([s*.713,.865,dz],[s*.713,.876,dz],.004,.004,6),m.metal,slate);
      }
      const roof=manta?.887:kestrel?.88:.875;
      mount(block([s*.652,roof,-.52],[.025,.002,.069],0,0,-s*.26),m.paint,trim);
      mount(block([s*.624,roof,-.52],[.013,.002,.069],0,0,-s*.26),m.paint,secondary);
      const mirror=mirrorGlass(s);
      mirrors.push(mirror);
      // Rubber seal, bowed glass and a recessed outer bevel.
      const panes=[-.5,-.475,-.45,-.415,-.3,0,.3,.415,.45,.475,.5];
      mount(surface(panes,20,(q,u)=>{
        const edge=Math.max(0,Math.abs(q)-.39)/.11;
        const x=(2*u-1)*(.088-.006*(1-Math.sqrt(Math.max(0,1-edge*edge))));
        return [s*.642+x,.83+q*.061,-.4536+.0015*(1-130*x*x)*(1-4*q*q),.5+x/.176,q+.5];
      }),mirror);
      for(const d of sides){
        mount(block([s*.642,.83+d*.031,-.454],[.167,.001,.0007]),m.metal,0x697383);
        mount(block([s*.642,.83+d*.035,-.456],[.155,.002,.005]),m.matte,0x171d28);
      }
      for(const x of [.552,.732]) mount(rod([s*x,.83,-.456],[s*x,.83,-.453],.0025),m.metal,silver);
    }

    yield;
    for(const front of [true,false]){
      const z=front?-1.63:1.855;
      const pivot=new THREE.Group();
      pivot.position.set(s*(front?.839:.801),.36,z);
      const tire=makeWheel(s,front,isPlayer);
      const index=(front?0:2)+(s>0?1:0);
      pivot.name=hubSpin[index].slice(-2)+' upright';
      pivot.add(tire);car.add(pivot);
      const tread=tire.children.find(mesh=>mesh.material===m.rubber);
      const markings=tire.children.find(mesh=>mesh.material===m.sidewall);
      const contact=isPlayer?tyreSurface(tread,index):null;
      const pad=shade(pivot.position.x,z,front?.633:.751,.87);
      const usedPad=serviceBay?null:shade(pivot.position.x,z,0,0);
      wheels.push({pivot,tire,front,index,s,tread,markings,contact,pad,usedPad});
    }

  }
  yield;
  // Halo, continuous woven hoop with a thin team-colour inlay.
  const halfHoop=[[0,1.326,-.477],[.177,1.325,-.428],[.305,1.314,-.275],[.367,1.276,-.044],[.36,1.206,.237],[.313,1.063,.476],[.293,.789,.587]];
  const hoop=halfHoop.slice(1).reverse().map(([x,y,z])=>[-x,y,z]).concat(halfHoop);
  add(tube(hoop,.034,isPlayer),carbon,weave);
  add(tube(hoop.map(([x,y,z])=>[x,y-.033,z]),.005,isPlayer),m.paint,color);
  if(kestrel||manta){
    const direction=kestrel?1:-1;
    add(tube(hoop.map(([x,y,z])=>[x,y+.014*direction,z+.03]),.005,false),m.paint,trim);
    add(tube(hoop.map(([x,y,z])=>[x,y+.003*direction,z+.033]),.0062,false),m.paint,secondary);
  }
  add(rod([0,.812,-.47],[0,1.311,-.477],.016,.019),haloPost,dark);
  add(rod([0,.815,-.474],[0,.854,-.472],.053,.016),carbon,weave);
  add(rod([0,1.281,-.477],[0,1.318,-.477],.018,.058),carbon,weave);
  add(shell([[-.52,.309,.4,.811],[-.444,.323,.431,.829],[-.39,.281,.448,.82],[-.373,.057,.588,.59]],shellRes,.41),carbon,weave);
  add(block([0,.728,.61],[.593,.27,.15],.06),m.matte,dark);
  add(block([0,.581,.08],[.546,.166,.926]),m.matte,black);
  add(block([0,.707,.304],[.415,.299,.312],.129),m.matte,dark);
  add(rod([0,.789,.309],[0,.907,.299],.13,.101),m.matte,black);

  if(isPlayer){
    // Reinforced upper fairing with a flush optical port, rain gutter and
    // quick-release tabs. Keep detail attached to the hoop, above sightline.
    add(tube(hoop.map(([x,y,z])=>[x,y-.025,z+.022]),.0032,false),m.matte,dark);
    add(tube(hoop.map(([x,y,z])=>[x,y-.021,z+.027]),.00145,false),m.metal,slate);
    add(block([0,1.315,-.445],[.09,.043,.03],.011,-.28),carbon,weave);
    add(rod([0,1.311,-.44],[0,1.305,-.426],.015,.013,24),m.metal,slate);
    add(rod([0,1.305,-.426],[0,1.304,-.424],.0107,.0107,24),m.matte,black);
    add(rod([0,1.304,-.424],[0,1.303,-.423],.0072,.0072,24),m.metal,0x12507f);
    add(rod([.003,1.306,-.424],[.003,1.306,-.422],.0016,.0016,8),m.paint,0x8be1ff);
    for(const s of sides){
      for(let i=0;i<3;i++){
        const x=.101+i*.012;
        add(block([s*x,1.319,-.445+.28*x],[.0048,.023,.0014],0,-.31,-s*.3,s*.1),m.paint,i===0?trim:color);
      }
      add(rod([.033*s,1.317,-.436],[.033*s,1.314,-.427],.0038,.0038,8),m.metal,silver);
      add(rod([.033*s,1.314,-.427],[.033*s,1.313,-.426],.0025,.0025,6),m.matte,dark);
    }
    // Fasteners and a paired alignment mark at each halo mounting shoe.
    // Follow the local hoop tangent so both marks sit just above the resin.
    const rim=new THREE.CatmullRomCurve3(hoop.map(V));
    for(const side of sides){
      for(const [offset,width,metal] of [[.182,.004,true],[.193,.002,false]]){
        const u=.5+side*offset/12*5;
        const p=rim.getPoint(u),axis=rim.getTangent(u).multiplyScalar(width*.5);
        add(rod(p.clone().sub(axis).toArray(),p.add(axis).toArray(),.03465,.03465,32),
          metal?m.metal:m.paint,metal?0x63717c:trim);
      }
    }
    // A narrow resin lip at the base of the halo pillar. Keep the vertical
    // member separate so the visibility option works in the cockpit.
    for(const s of sides){
      add(rod([s*.039,.803,-.448],[s*.039,.82,-.443],.008,.008,8),m.metal,slate);
      add(rod([s*.039,.82,-.443],[s*.039,.821,-.443],.004,.004,6),m.metal,silver);
    }
  }

  yield;
  // Roll hoop, driver and tapered engine cover.
  // On the two pressure cars the intake sits just behind the tapered
  // canopy. Blend the offset out before the tail and rear suspension.
  const cowlZ=z=>pressure?z+.24*THREE.MathUtils.clamp((1.45-z)/.8,0,1):z;
  const fairing=rows=>pressure?rows.map(([z,...r])=>[cowlZ(z),...r]):rows;
  const cover=fairing(plan.cowling);
  add(shell(cover,shellRes,.8),m.paint,color);
  const tail=cover.slice(1,-1);
  // Follow the contour of the engine cowling with a tapered carbon sash
  // and a painted centre spine beneath the camera mount.
  for(const s of sides){
    const sweep=(low,high,tint)=>add(surface(tail,5,([z,w,a,b],u)=>{
      const t=low+(high-low)*u;
      return [s*((w+.004)*(1-Math.abs(2*t-1)**2.5)**.4),a+t*(b-a),z,u,z];
    },s<0),m.paint,tint);
    sweep(.38,.68,secondary);
    sweep(.698,.717,trim);
    if(kestrel){
      // Split the cooling flow across two faired exhaust channels.
      add(tube([[s*.18,.836,.9],[s*.172,.772,1.13],[s*.136,.665,1.546],
        [s*.108,.548,1.89]],.021,false),m.paint,trim);
    }else if(manta){
      for(let i=0;i<4;i++){
        add(block([s*.256,.995-.046*i,1.226+.041*i],[.007,.025,.306],0,.20),m.matte,black);
        add(block([s*.26,1.001-.046*i,1.226+.041*i],[.005,.008,.306],0,.20),m.paint,trim);
      }
    }else if(isPlayer){
      // Slotted cooling ducts in the broadest part of the fairing.
      for(let j=0;j<8;j++){
        const z=1.028+.069*j,y=.906-.029*j,x=s*(.228-.0018*j);
        add(block([x,y,z],[.006,.139-.005*j,.033],0,.34,-s*.029),m.matte,black);
        add(block([x+s*.004,y+.004,z-.016],[.004,.136-.005*j,.004],0,.34,-s*.029),m.metal,0x939aa0);
      }
    }
    add(block([s*.216,.854,.292],[.091,.066,.421],isPlayer?.026:0),m.matte,dark);
  }
  add(surface(tail,1,([z,w,,y],u)=>[(u-.5)*w*.44,y+.002,z,u,z*8],true),carbon,weave);
  add(shell(fairing([[.482,.001,1.17,1.172],[.49,.12,1.079,1.248],[.553,.118,1.071,1.249],[.66,.001,1.12,1.124]]),16,.69),m.matte,black);
  add(block([0,1.271,cowlZ(.722)],[.049,.067,.048]),m.metal,dark);
  add(block([0,1.309,cowlZ(.722)],[.204,.044,.063],.014),m.metal,dark);
  if(kestrel){
    // Continuous knife-edged fairing on the otherwise low engine cover.
    const fin=fairing([[.80,1.177,1.218],[1.08,1.03,1.211],[1.479,.846,1.148],
      [1.884,.699,1.076],[2.08,.568,.921],[2.092,.564,.59]]);
    add(shell(fin.map(([z,a,b])=>[z,.009,a,b]),12,.223),m.paint,secondary);
    for(const s of sides){
      add(surface(fin.slice(0,-1),1,([z,a,b],v)=>[s*.010,b-.022+v*.017,z,v,z],s<0),m.paint,trim);
      add(new THREE.PlaneGeometry(.171,.171).rotateY(s*Math.PI/2).translate(s*.011,.975,1.652),m.number);
    }
  }else if(manta){
    // A pair of over-shoulder inlets and an elevated rear stabiliser.
    for(const s of sides){
      add(shell(fairing([[.607,.001,1.079,1.081,s*.197],[.635,.084,1.018,1.174,s*.189],
        [.758,.081,.99,1.181,s*.194],[1.174,.036,.908,1.093,s*.214],
        [1.389,.001,1.021,1.022,s*.211]]),20,.6),m.paint,secondary);
      add(rod([s*.197,1.094,cowlZ(.605)],[s*.197,1.094,cowlZ(.647)],.051,.057,18),m.matte,black);
      add(new THREE.TorusGeometry(.054,.005,6,24).translate(s*.197,1.094,cowlZ(.603)),m.paint,trim);
      add(rod([s*.122,.851,1.746],[s*.133,1.125,1.875],.018,.012),m.metal,dark);
      add(block([s*.408,1.135,1.858],[.013,.091,.151],.005,-.11),m.paint,color);
    }
    add(block([0,1.131,1.859],[.814,.023,.129],.009,-.123),m.paint,secondary);
    add(block([0,1.148,1.924],[.819,.009,.011]),m.paint,trim);
  }
  // Use one driver per rival. Special events pose this same head from
  // the flight or dive record, independently of the rolling tyre state.
  if(!isPlayer){
    const suit={primary:color,secondary:dark,trim:color===0xfafcfc?0xe42939:0xfaf5db};
    car.userData.driver=createHelmet(0,pressure,suit,id);
    car.add(car.userData.driver);
  }
  yield;
  // Lift the slotted upper element around a lateral hinge at its trailing
  // edge. The plate, end strips and main plane stay fixed to the chassis.
  const flap=assembly(), axisY=plan.root+plan.flapHeight, axisZ=2.688;
  function vane(rows,mat,tint,span=.608,bow=plan.bow,moving=false){
    const store=moving?flap.add:add;
    store(surface(rows,isPlayer?32:12,([y,z],u,j)=>{
      const w=2*u-1;
      const lift=moving?plan.root+(y-.899)*plan.flapHeight/.18:
        y+(y>.7?plan.root-.899:0);
      return [w*span,lift+bow*w**4-(moving?axisY:0),z-plan.sweep*w*w-(moving?axisZ:0),
        u,j/(rows.length-1)];
    }),mat,tint);
  }
  vane([[.899,2.569],[.919,2.589],[.927,2.568],[1.056,2.64],[1.079,2.688],[1.07,2.69],[.899,2.569]],
    m.paint,color,.608,plan.bow,true);
  vane([[.912,2.586],[1.056,2.684]],m.brand,0xffffff,.603,plan.bow,true);
  const flapGroup=flap.finish();
  flapGroup.position.set(0,axisY,axisZ);
  flapGroup.name='DRS flap';
  car.add(flapGroup);
  vane([[.899,2.559],[.872,2.524],[.827,2.384],[.825,2.261],[.811,2.229],[.794,2.236],[.792,2.326],[.832,2.469],[.88,2.557],[.899,2.559]],m.metal,slate);
  vane([[.882,2.559],[.899,2.56]],m.paint,kestrel||manta?trim:color);
  vane([[.464,2.364],[.49,2.432],[.493,2.388],[.455,2.227],[.429,2.149],[.416,2.144],[.464,2.364]],m.metal,slate,.586,.075);
  vane([[.492,2.433],[.5,2.433]],m.paint,color,.584,.075);
  if(manta)vane([[.546,2.318],[.603,2.485],[.614,2.494],[.61,2.442],[.546,2.318]],m.paint,secondary,.597,.082);
  for(const s of sides){
    add(rod([s*.592,axisY+plan.bow,axisZ-plan.sweep],[s*.627,axisY+plan.bow,axisZ-plan.sweep],
      .015,.015,10),m.metal,slate);
  }
  // Carbon diffuser. Fine metal wear strips and longitudinal fences outline
  // the channels below the rain light.
  vane([[.264,2.467],[.282,2.467],[.19,2.141],[.119,1.868],[.102,1.868],[.264,2.467]],m.metal,dark,.604,.028);
  for(let i=-4;i<=4;i++){
    const x=i*.147,bow=.028*(x/.604)**4;
    const fin=[[1.923,.064,.122+bow],[2.141,.054,.18+bow],[2.464,.053,.271+bow]];
    for(const s of sides){
      add(surface(fin,1,([z,low,high],u)=>[x+s*.005,low+u*(high-low),z,u,z],s<0),m.metal,slate);
    }
    const h=.218+bow;
    add(block([x,.053+h*.5,2.464],[.01,h,.003]),m.metal,0x73777f);
  }
  yield;
  for(const s of sides){
    // Endplates taper in front of the rear tyre. Circular fasteners tie the
    // upper flap and its hinge into each endplate.
    const shape=new THREE.Shape();
    if(kestrel){
      shape.moveTo(-2.204,.774);
      shape.lineTo(-2.298,.96);
      shape.lineTo(-2.646,1.048);
      shape.lineTo(-2.688,1.041);
      shape.lineTo(-2.672,.914);
      shape.lineTo(-2.615,.65);
      shape.lineTo(-2.328,.715);
    }else if(manta){
      shape.moveTo(-2.185,.824);
      shape.bezierCurveTo(-2.194,1.115,-2.285,1.211,-2.449,1.204);
      shape.lineTo(-2.677,1.185);
      shape.lineTo(-2.651,.693);
      shape.lineTo(-2.556,.567);
      shape.lineTo(-2.407,.566);
      shape.lineTo(-2.389,.761);
    }else{
      shape.moveTo(-2.203,.843);
      shape.lineTo(-2.23,.956);
      shape.bezierCurveTo(-2.25,1.049,-2.47,1.12,-2.633,1.136);
      shape.quadraticCurveTo(-2.666,1.14,-2.666,1.11);
      shape.lineTo(-2.618,.675);
      shape.quadraticCurveTo(-2.615,.627,-2.566,.623);
      shape.lineTo(-2.462,.624);
      shape.lineTo(-2.239,.798);
    }
    shape.closePath();
    const plate=new THREE.ExtrudeGeometry(shape,{depth:.02,bevelThickness:.005,bevelSize:.005,bevelSegments:2,curveSegments:isPlayer?8:4});
    add(plate.rotateY(Math.PI/2).translate(s*.61-.01,0,0),m.paint,color);
    const idSize=kestrel?.19:.234;
    add(new THREE.PlaneGeometry(idSize,idSize).rotateY(s*Math.PI/2).translate(s*.627,kestrel?.843:.893,2.455),m.number);
    if(manta||kestrel){
      const tilt=kestrel?.231:-.083;
      add(block([s*.626,kestrel?.971:1.1,2.451],[.006,.025,.334],0,-tilt),m.paint,trim);
      add(block([s*.626,kestrel?.989:1.131,2.451],[.006,.008,.334],0,-tilt),m.paint,secondary);
    }
    for(const [y,z] of [[axisY+plan.bow-.019,2.623],[kestrel?.897:.93,2.328],[kestrel?.699:.681,2.56]]){
      add(rod([s*.625,y,z],[s*.628,y,z],.012,.012,10),m.metal,slate);
      add(rod([s*.627,y,z],[s*.629,y,z],.007,.007,6),m.metal,silver);
    }
    if(isPlayer&&!kestrel){
      // Endplate guide slots, pivot and inboard actuator service hatch.
      for(let i=0;i<3;i++){
        add(block([s*.586,1.009-.024*i,2.653-.012*i],[.009,.012,.04],0,-.4),m.metal,slate);
      }
      add(rod([s*.587,.917,2.59],[s*.6,.917,2.59],.016,.016,10),m.metal,slate);
      add(rod([s*.588,.917,2.59],[s*.592,.917,2.59],.009,.009,6),m.metal,silver);
    }
    add(block([s*.61,.834,2.647],[.035,.274,.025],0,.111),m.metal,dark);
    // Twin swan-neck wing mounts and gearbox bracing.
    const mount=[[.127,.323,2.324],[.114,.611,2.255],[.115,.764,2.197],[.123,.842,2.245],[.142,.843,2.372]];
    add(tube(mount.map(([x,y,z])=>[s*x,y,z]),.023,false),m.metal,slate);
    add(rod([s*.11,.358,2.335],[s*.552,.48,2.231],.011,.009,8),m.metal,silver);
    add(rod([s*.119,.569,2.257],[s*.499,.479,2.251],.012,.009,8),m.metal,slate);
    add(rod([s*.121,.355,2.332],[s*.118,.444,2.311],.024,.024,8),m.metal,0x81878d);
  }
  // Engine tail and hollow exhaust with a heat-darkened titanium lip.
  add(shell([[1.48,.172,.175,.674],[1.93,.183,.188,.642],[2.193,.136,.229,.587],[2.334,.08,.253,.51],[2.36,.001,.321,.324]],16,.48),m.metal,dark);
  add(rod([0,.594,2.021],[0,.632,2.428],.093,.082,24),m.metal,0x9f8d89);
  add(rod([0,.633,2.402],[0,.633,2.44],.087,.083,24),m.metal,silver);
  add(rod([0,.633,2.44],[0,.633,2.442],.073,.073,24),m.matte,0x020305);
  add(block([0,.346,2.382],[.155,.214,.271],isPlayer?.018:0),m.metal,slate);
  add(block([0,.346,2.515],[.136,.197,.023]),m.metal,black);
  if(isPlayer)for(const s of sides)for(const y of [.258,.434]){
    add(rod([s*.058,y,2.525],[s*.058,y,2.53],.005,.005,6),m.metal,silver);
  }

  yield;
  car.userData.mirrors=mirrors;
  car.userData.haloPost=haloPost;
  const updateLinks=suspension(car,wheels,isPlayer,plan.nose);
  const updateDiscs=brakeDiscs(car,wheels);
  const updateSignals=rearSignals(car,m.cell,m.flare,id);
  // Let the crew follow the actual wheel without depending on child order.
  if(!serviceBay){
    const fitted=[];
    for(const w of wheels)fitted[w.index]=w.tire;
    car.userData.serviceWheel=(front,side)=>fitted[(front?0:2)+(side>0?1:0)];
  }
  const motion=serviceBay?null:pitMotion();
  let lastWingTime=-1,wasWorking=false;
  car.userData.update=(steerRadians=0,wheelSpinRadians=0,time=0,c=null,travel=null,shutter=0,changingWeather=false)=>{
    const elapsed=time-lastWingTime;
    const opening=c?.drs ? .51 : 0;
    flapGroup.rotation.x=elapsed>0&&elapsed<.25
      ?THREE.MathUtils.damp(flapGroup.rotation.x,opening,21,elapsed):opening;
    lastWingTime=time;
    updateSignals(c,time,rain);
    // Match the wheel guns on track. Time comes from the pit clock so
    // scrubbing through a stop also moves the tyres back onto their hubs.
    const remaining=c?.pitPhase==='service' ? (c.serviceLeft??0) : 0;
    updateWing(c,remaining);
    const job=serviceBay?null:tyreService(remaining);
    if(job)motion.level.copy(car.quaternion).invert();
    const fitted=job&&c.replacement?c.replacement:c?.compound;
    const compoundName=fitted||(rain?'Wet':'Medium');
    const lettering=m.markings[compoundName]??m.markings.Medium;
    let changed=false;
    for(const w of wheels) {
      const {pivot,tire,front,index,s,tread,markings,contact}=w;
      const stroke=travel?.[index]??0;
      const steer=(front?-steerRadians:0)-(c?.toe?.[index]??0);
      // Keep the loaded contact patch on the road. Compensate for the
      // mesh's 10 mm floor clearance and ~4 mm of negative camber.
      const compression=contact?(c?.deflection?.[index]??Math.min(.012,(c?.loads?.[index]??1800)/850000)):0;
      // Suspension travel already includes the change in rolling radius
      // on road cars. Only subtract their static tyre compression here.
      const height=.354+stroke-(c?.deflection ? 800*9.81*(front?.225:.275)/650000 : compression);
      // A dented arm can change camber during a replay seek, even when
      // wheel height and steer happen to be identical.
      const camber=s*((front?.029:.02)+.24*stroke+.043*(c?.bent?.[index]??0));
      changed ||= pivot.rotation.order!=='YXZ'||pivot.position.y!==height||
        pivot.rotation.y!==steer||pivot.rotation.z!==camber;
      pivot.position.y=height;
      pivot.rotation.set(0,steer,camber,'YXZ');
      // Only the rim and tyre come off. The suspension and brake
      // assembly stay connected to the upright while the pit crew works.
      const spin=-(c?.[hubSpin[index]]??wheelSpinRadians);
      let angle=spin;
      if(!serviceBay&&!w.used&&(c?.pitting||job))w.used=usedWheel(w,isPlayer,m);
      if(w.used){
        w.used.tire.visible=!!job&&(job.used>0||job.usedDoor>0);
        tire.visible=!job||job.fresh>0||job.freshDoor>0;
      }
      if(job){
        const {remove,install,roll,used,fresh}=job;
        const old=w.used;
        angle=motion.place(w,w,install,roll-1,fresh,spin,c.ride??0);
        const departing=motion.place(w,old,remove,roll,used,spin,c.ride??0);
        if(old.contact){
          // Keep the wet tread and its grooves unchanged. The polish on
          // the discarded slick becomes visible as it clears the hub.
          const slick=!rain&&!changingWeather&&c.compound===c.replacement&&
            (c.compound==='Soft'||c.compound==='Medium'||c.compound==='Hard');
          old.contact(m.rubber,departing,c,0,compression*(1-remove),slick?remove:0);
        }
        else old.tread.material=m.rubber;
        old.markings.material=(m.markings[c.compound]??m.markings.Medium)[0];
        motion.shade(pads,w,w.pad,install,roll-1,fresh,c.ride??0);
        motion.shade(pads,w,w.usedPad,remove,roll,used,c.ride??0);
      }else{
        tire.position.set(0,0,0);
        tire.rotation.set(spin,0,0);
        if(wasWorking){
          motion.shade(pads,w,w.pad,0,0,1);
          motion.shade(pads,w,w.usedPad,0,0,0);
        }
      }
      const speed=Math.abs(c?.[hubSpeed[index]]??0)*shutter;
      const compound=rain&&speed>24?m.fastRubber:m.rubber;
      if(contact)contact(compound,angle,job?null:c,speed,compression*(1-(job?.install??0)));
      else tread.material=compound;
      markings.material=lettering[speed<14?0:speed<48?1:speed<112?2:3];
    }
    if(changed)updateLinks();
    if(job||wasWorking)pads.needsUpdate=true;
    wasWorking=!!job;
    updateDiscs(c,wheelSpinRadians);
    if(!isPlayer&&!serviceBay&&c)car.userData.driver.userData.update(c,0);
  };
  car.userData.update();
  yield;
  const ready=body.finish();
  if(!serviceBay){
    const ground=ready.children.find(o=>o.material===m.shadow).geometry;
    ground.boundingSphere=new THREE.Sphere(new THREE.Vector3(),3.9);
    pads=ground.attributes.position.setUsage(THREE.DynamicDrawUsage);
  }
  return ready;
}

// Driver helmet for the external cameras. The visor wraps around towards the hinges.
export function createHelmet(liveryIndex=0,sealed=false,palette,team=0){
  shared??=materials();
  const m=shared, {add,finish}=assembly();
  const {primary,secondary,trim}=palette??getLivery(liveryIndex);
  function band(rows,mat,color,angle=Math.PI) {
    add(surface(rows,team?24:48,([y,xRadius,front,back=front],t,j)=>{
      const a=(.5-t)*2*angle;
      return [Math.sin(a)*xRadius,y,-Math.cos(a)*(Math.abs(a)>Math.PI/2?back:front),t,j/(rows.length-1)];
    }),mat,color);
  }
  band([[-.154,.001,.001],[-.143,.12,.175,.081],[-.119,.138,.197,.128],
    [-.092,.146,.199,.151],[-.041,.152,.178,.177],[.027,.153,.168,.18],
    [.081,.141,.141,.166],[.123,.112,.099,.131],[.153,.069,.058,.082],[.165,.001,.001]],m.paint,0xf6f7f6);
  band([[-.14,.127,.181,.096],[-.127,.138,.197,.129],[-.115,.144,.201,.138]],m.metal,dark);
  band([[-.114,.144,.202,.139],[-.098,.15,.206,.153]],m.paint,primary);
  band([[-.098,.15,.206,.153],[-.094,.15,.204,.154]],m.paint,secondary);
  band([[-.042,.157,.185],[.021,.16,.179],[.074,.151,.153]],m.metal,black,1.63);
  // The white visor vertices preserve each rival's tint and reuse the
  // bodywork shader when a helmet first comes into the mirrors.
  const glass=new THREE.MeshStandardMaterial({roughness:.09,metalness:.65,color:visors[team],
    vertexColors:team!==0,envMapIntensity:1.55});
  band([[-.032,.159,.187],[-.003,.164,.188],[.018,.163,.181],[.05,.159,.168]],glass,0xffffff,1.37);
  band([[.05,.159,.169],[.065,.155,.161]],m.paint,primary,1.52);
  band([[.065,.155,.161],[.069,.154,.158]],m.paint,trim,1.52);
  band([[.076,.145,.149,.173],[.121,.117,.104,.139],[.15,.078,.064,.093],[.166,.001,.001]],m.paint,secondary);
  band([[.079,.147,.149,.174],[.099,.134,.132,.158]],m.paint,primary);
  band([[.102,.132,.13,.155],[.107,.129,.125,.152]],m.paint,trim);
  band([[.122,.117,.106,.14],[.15,.08,.066,.095],[.167,.001,.001]],m.paint,primary);
  for(const s of sides){
    add(rod([s*.156,.013,-.019],[s*.164,.013,-.019],.027,.027,20),m.metal,dark);
    add(rod([s*.162,.013,-.019],[s*.166,.013,-.019],.012,.012,8),m.metal,silver);
    for(let i=0;i<4;i+=team?2:1){
      add(block([s*(.029+.014*i),-.074,-.194+i*.006],[.006,.026,.005],0,.224,-s*.25,-s*.15),m.metal,dark);
    }
  }
  add(block([0,.056,.159],[.218,.021,.065],.009,-.156),m.paint,primary);
  // The driver's shoulders stay inside the harness. Rotate only the head
  // about a pivot at the neck, with a soft response to sustained G loads.
  const seated=assembly();
  torso(seated.add,m,primary);
  const driver=seated.finish();
  const neck=new THREE.Group(),helmet=finish();
  driver.name='Driver';
  helmet.name='Helmet';
  // The pressure collar positions the headrest 48 mm forward of the airbox.
  const seatZ=sealed?.241:.289;
  neck.position.set(0,.916,seatZ);
  helmet.position.y=.109;
  driver.add(neck);
  neck.add(helmet);
  let lastCar=null;
  const {clamp,damp}=THREE.MathUtils;
  driver.userData.update=(p,dt)=>{
    const lat=clamp(p.latG||0,-4.5,4.5),fore=clamp(p.longG||0,-4.5,2.5);
    const yaw=clamp(-1.08*(p.steer||0)-.18*(p.yawRate||0),-.43,.43);
    const pitch=clamp(-.02+fore*.014+2.6*headNod(p)-.034*(p.impact||0),-.12,.025);
    const roll=lat*.023;
    // Rival heads follow the sampled pose without retaining a previous
    // playhead's orientation when replay jumps backwards.
    if(team||lastCar!==p)neck.rotation.set(pitch,yaw,roll,'YXZ');
    else neck.rotation.set(damp(neck.rotation.x,pitch,12,dt),damp(neck.rotation.y,yaw,9,dt),
      damp(neck.rotation.z,roll,10,dt),'YXZ');
    neck.position.x=-lat*.0022;
    neck.position.y=.916-.005*(p.shock||0)-.009*(p.impact||0);
    neck.position.z=seatZ+fore*.0018;
    lastCar=p;
  };
  return driver;
}
