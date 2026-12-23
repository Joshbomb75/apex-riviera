// Each half bubble runs from a shaped sill up to the centre seam. Its
// ends stay anchored at the nose and tail for the entire stroke.
import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

const {clamp,lerp:mix,smoothstep:ramp}=T.MathUtils;
function coating(dive){
  const mat=new T.MeshStandardMaterial({
    color:dive?0x67cdd9:0x82b1f2,metalness:dive?.24:.40,roughness:dive?.136:.085,
    opacity:.17,transparent:true,side:T.DoubleSide,
    envMapIntensity:dive?1.1:1.42,depthWrite:false,forceSinglePass:true
  });
  mat.name='Pressure glazing';
  mat.customProgramCacheKey=()=>`shell-${dive}`;
  mat.onBeforeCompile=shader=>{
    // Catch light along the exposed edge of the clear windshield bond.
    // When the halves touch the optical joint disappears from view.
    const varying='varying vec2 vLip;\n';
    shader.vertexShader=varying+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vLip=vec2(uv.x,abs(position.x));
    `);
    shader.fragmentShader=varying+shader.fragmentShader.replace('#include <opaque_fragment>',`
      vec3 eyeDir=normalize(vViewPosition);
      float angle=clamp(abs(dot(normal,eyeDir)),0.,1.);
      float rim=pow(1.-angle,3.);
      float edge=1.-smoothstep(.0,.17,angle);
      // Refraction is an environment lookup, so it follows the car even
      // when the game is rendering without a screen-space effects pass.
      #if defined(USE_ENVMAP) && defined(ENVMAP_TYPE_CUBE_UV)
        vec3 through=refract(-eyeDir,normal,${dive?'.875':'.656'});
        vec3 dir=envMapRotation*inverseTransformDirection(through,viewMatrix);
        outgoingLight+=.10*envMapIntensity*textureCubeUV(envMap,dir,.15).rgb;
      #endif
      vec3 tint=${dive?'vec3(.023,.58,.72)':'vec3(.11,.31,.79)'};
      vec3 fringe=${dive?'vec3(.30,.96,.83)':'vec3(.88,.44,.16)'};
      outgoingLight+=mix(tint,fringe,edge)*(.055+.82*rim);
      diffuseColor.a+=(.49*rim+.17*smoothstep(.42,1.6,length(totalSpecular)));
      // Anti-glare treatment on the cabin side preserves the view ahead.
      float lip=(1.-smoothstep(.001,.009,vLip.x))*smoothstep(.01,.06,vLip.y);
      outgoingLight+=lip*vec3(.21,.53,.62);
      diffuseColor.a=(diffuseColor.a+.40*lip)*(gl_FrontFacing?1.:.26);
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

// The last tenth of the actuator stroke drives the deadbolts only. Ease
// the closing shoe to rest before engaging them. This also guarantees
// that they withdraw before either panel is free to open on a rewind.
export function pressureCycle(pose){
  return amount=>{
    const t=clamp(amount/.90,0,1);
    const feed=t+(1-t)*Math.max(0,10*t-9)**2;
    pose(feed,ramp(amount,.90,.985));
  };
}

// Half width, crown height and longitudinal position, in metres. Round the
// shoulders above the halo and pull both ends down into the coaming.
const profile=new T.CatmullRomCurve3([
  [0,.79,-1.10],[.26,1.06,-.95],[.39,1.27,-.743],[.452,1.411,-.535],
  [.484,1.478,-.285],[.492,1.495,-.025],[.482,1.465,.218],
  [.448,1.37,.455],[.398,1.225,.58],[.28,1.07,.671],[0,.938,.715]
].map(row=>new T.Vector3(...row)));
const ribs=40,steps=80,resolution=4*steps;
const stations=profile.getPoints(ribs).map(({x:w,y:top,z},i)=>{
  const sill=.79+.114*ramp(z,-1.10,-.55)+.034*ramp(z,.18,.715);
  return {w,top,z,sill,anchor:i===0||i===ribs};
});

// Resample a path by distance so the laminate travels at a uniform rate
// through the mouth of the cassette and around the curved shoulder.
function byDistance(points){
  const length=[0];
  for(let i=1;i<points.length;i++)length.push(length[i-1]+points[i].distanceTo(points[i-1]));
  let k=1;
  const samples=Array.from({length:resolution+1},(_,i)=>{
    const d=length.at(-1)*i/resolution;
    while(k<length.length-1&&length[k]<d)k++;
    return points[k-1].clone().lerp(points[k],(d-length[k-1])/(length[k]-length[k-1]));
  });
  return {samples,length:length.at(-1)};
}

// A tapered take-up roll in each rail stores the same length of material
// as the deployed arch. Its radius decreases towards the two fixed ends.
const winding=[new T.Vector2()];
for(let i=0;i<=512;i++){
  const a=14*Math.PI*i/512,r=1-.16*i/512;
  winding.push(new T.Vector2(1-r*Math.cos(a),-2.58-r*Math.sin(a)));
}
const roll=byDistance(winding);
function path({w,sill,top,anchor}){
  if(anchor)return;
  const arc=byDistance(Array.from({length:257},(_,i)=>{
    const a=Math.PI*i/512;
    return new T.Vector2(i===256?0:w*Math.cos(a)**.72,sill+(top-sill)*Math.sin(a)**.72);
  }));
  const below=roll.samples.slice(1).reverse().map(p=>p.clone()
    .multiplyScalar(arc.length/roll.length).add(arc.samples[0]));
  return below.concat(arc.samples);
}
const paths=stations.map(path);
const point=(i,j)=>paths[i]?.[j]??{x:0,y:stations[i].sill};
// Smooth 3D normals follow the taper as well as the transverse arch.
// Compute the lookup once for the entire field, outside the render loop.
for(let i=1;i<ribs;i++){
  const row=paths[i],dz=stations[i+1].z-stations[i-1].z;
  for(let j=0;j<row.length;j++){
    const a=row[Math.max(0,j-1)],b=row[Math.min(row.length-1,j+1)];
    const before=point(i-1,j),after=point(i+1,j);
    const nx=j===2*resolution?0:b.y-a.y,ny=j===resolution?0:a.x-b.x;
    row[j].normal=new T.Vector3(nx,ny,-(nx*(after.x-before.x)+ny*(after.y-before.y))/dz).normalize();
  }
}

// Shared vertices at the two tips give each side a triangle fan there
// and leave just one continuous perimeter to seal against the tub.
function film(parent,side,dive){
  const g=new T.BufferGeometry(),idx=[],stride=steps+1;
  const end=1+(ribs-1)*stride;
  for(let i=1;i<ribs;i++){
    for(let j=0;j<steps;j++){
      const a=1+(i-1)*stride+j,b=a+stride;
      if(i===1)idx.push(0,a+1,a);
      if(i===ribs-1)idx.push(a,a+1,end);
      else idx.push(a,a+1,b,b,a+1,b+1);
    }
  }
  g.setIndex(side===1?idx:idx.reverse());
  const buffer=()=>new T.BufferAttribute(new Float32Array((end+1)*3),3).setUsage(T.DynamicDrawUsage);
  const pos=buffer(),normal=buffer();
  g.setAttribute('position',pos);
  g.setAttribute('normal',normal);
  const uv=new T.BufferAttribute(new Float32Array((end+1)*2),2);
  for(let k=1;k<end;k++)uv.setXY(k,1-(k-1)%stride/steps,1);
  g.setAttribute('uv',uv);
  g.boundingSphere=new T.Sphere(new T.Vector3(side*.24,1.12,-.19),1.06);
  const pane=new T.Mesh(g,coating(dive));
  pane.name='Roll-up laminate';
  parent.add(pane);
  for(const [k,i,sign] of [[0,0,-1],[end,ribs,1]]){
    pos.setXYZ(k,0,stations[i].sill,stations[i].z);
    normal.setXYZ(k,0,.4,sign*.9165);
  }
  return amount=>{
    const phase=amount*resolution,start=Math.floor(phase),f=phase-start;
    let k=1;
    for(let i=1;i<ribs;i++){
      const row=paths[i],z=stations[i].z;
      for(let j=0;j<=steps;j++){
        const h=start+j*(resolution/steps),a=row[h],b=row[h+1]??a;
        const u=a.normal,v=b.normal;
        pos.setXYZ(k,side*mix(a.x,b.x,f),mix(a.y,b.y,f),z);
        normal.setXYZ(k++,side*mix(u.x,v.x,f),mix(u.y,v.y,f),mix(u.z,v.z,f));
      }
    }
    pos.needsUpdate=normal.needsUpdate=true;
  };
}

function liner(parent){
  const rim=stations.map(({w,sill,z})=>[w,sill,z]);
  rim.push(...rim.slice(1,-1).reverse().map(([x,y,z])=>[-x,y,z]));
  const n=rim.length,idx=[],pos=rim.flat();
  for(const [x,y,z] of rim)pos.push(x*.94,y-.085,z*.972);
  for(const [x,,z] of rim)pos.push(x*.52,.536,z*.72);
  pos.push(0,.536,-.16);
  for(let i=0;i<n;i++){
    const j=(i+1)%n;
    for(const offset of [0,n]){
      const a=i+offset,b=j+offset;
      idx.push(a,b,b+n,a,b+n,a+n);
    }
    idx.push(3*n,i+2*n,j+2*n);
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const mesh=new T.Mesh(g,new T.MeshStandardMaterial({color:0x112031,roughness:.61,side:T.DoubleSide}));
  mesh.name='Continuous pressure gasket';
  parent.add(mesh);
}

// Sweep a section around the cockpit. The same construction makes the
// fixed cassette lips and the flexible strip on the leading edge.
function ribbon(side,section,first=0,last=ribs){
  const g=new T.BufferGeometry(),indices=[],n=section.length;
  const pos=new T.BufferAttribute(new Float32Array((last-first+1)*n*3),3);
  g.setAttribute('position',pos);
  g.setAttribute('uv',new T.BufferAttribute(new Float32Array(pos.count*2),2));
  for(let i=first;i<last;i++){
    for(let j=0;j<n;j++){
      const a=(i-first)*n+j,b=(i-first)*n+(j+1)%n;
      indices.push(a,b,a+n,b,b+n,a+n);
    }
  }
  g.setIndex(side===1?indices:indices.reverse());
  function move(i,x,y,c,s){
    if(i<first||i>last)return;
    const {w,z}=stations[i],taper=Math.min(1,w/.46);
    let k=(i-first)*n;
    for(const [out,up] of section){
      pos.setXYZ(k++,side*(x+taper*(c*out-s*up)),y+taper*(c*up+s*out),z);
    }
  }
  function finish(){
    pos.needsUpdate=true;
    g.computeVertexNormals();
    return g;
  }
  return {move,finish};
}

function guides(parent,side,alloy,ceramic,light){
  const {add,finish}=batch(parent);
  function rail(mat,section,first,last){
    const band=ribbon(side,section,first,last);
    stations.forEach(({w,sill},i)=>band.move(i,w,sill,1,0));
    add(mat,band.finish());
  }
  // A C-section wraps around the drum. The two bright lips either side
  // of the slot make the feed point readable even in the open cockpit.
  rail(alloy,[[-.021,-.086],[.036,-.086],[.054,-.055],[.054,-.012],[.04,0],
    [.026,0],[.026,-.034],[.046,-.034],[.046,-.077],[-.012,-.077],[-.012,0],[-.021,0]]);
  // Overhang both cabin-facing walls by 1 mm. Flush ceramic and alloy
  // compete for depth along the entire sunlit edge as the camera moves.
  rail(ceramic,[[-.022,-.004],[-.011,-.004],[-.011,.002],[-.022,.002]]);
  rail(ceramic,[[.025,-.004],[.041,-.004],[.039,.002],[.025,.002]]);
  rail(light,[[.052,-.028],[.055,-.028],[.055,-.024],[.052,-.024]],9,32);
  // A continuous bolster seats the rail on the tub. The heads of the
  // through-fasteners are recessed in the sloping inner face.
  rail(alloy,[[-.14,-.108],[-.029,-.135],[.025,-.086],[-.019,-.057]]);
  for(const i of [13,18,22,27]){
    const {w,sill,z}=stations[i];
    add(ceramic,new T.CylinderGeometry(.008,.008,.003,12).rotateZ(-side*1.17)
      .translate(side*(w-.091),sill-.087,z));
    add(ceramic,new T.CylinderGeometry(.012,.012,.005,18).rotateZ(Math.PI/2)
      .translate(side*(w+.055),sill-.041,z));
    add(alloy,new T.CylinderGeometry(.006,.006,.006,6).rotateZ(Math.PI/2)
      .translate(side*(w+.056),sill-.041,z));
  }
  finish();
}

// Paired cross pins slide from the port shoe into the opposite sleeves.
// Local +Y is the feed direction, which points inboard at full closure.
function latch(leaf,side,fore,alloy,ceramic){
  const shoe=new T.Group(),parts=batch(shoe),pins=[];
  leaf.add(shoe);
  parts.box(alloy,.009,-.015,0,.007,.03,.035);
  for(const z of [-.009,.009]){
    const profile=[[.0035,-.029],[.006,-.029],[.006,-.003],[.0035,-.003],[.0035,-.029]];
    parts.add(ceramic,new T.LatheGeometry(profile.map(p=>new T.Vector2(...p)),12)
      .translate(.016,0,z));
    if(side<0)pins.push(new T.CylinderGeometry(.0029,.0029,.026,12).translate(.016,-.016,z));
  }
  parts.finish();
  if(side<0){
    const pair=new T.Mesh(mergeGeometries(pins),new T.MeshStandardMaterial({
      color:0xffb24b,metalness:.72,roughness:.22
    }));
    pair.name=fore?'Fore seal pins':'Aft seal pins';
    shoe.add(pair);
    for(const pin of pins)pin.dispose();
    return {shoe,engage:lock=>{pair.position.y=.017*lock;}};
  }
  return {shoe};
}

export function shell(kit,side,alloy,ceramic,light){
  const base=new T.Group(),leaf=new T.Group();
  base.name='Canopy guides';
  leaf.name='Pressure leaf';
  kit.parent.add(base);
  base.add(leaf);
  if(side<0)liner(base);
  guides(base,side,alloy,ceramic,light);
  const feed=film(base,side,kit.name==='Borealis dive kit');
  const signal=new T.MeshBasicMaterial();
  const bands=[];
  function strip(mat,section,first,last){
    const band=ribbon(side,section,first,last);
    const mesh=new T.Mesh(band.finish(),mat);
    mesh.geometry.boundingSphere=new T.Sphere(new T.Vector3(side*.24,1.12,-.19),1.06);
    leaf.add(mesh);
    bands.push(band);
  }
  // The joint ahead of the driver's eyes is an optically clear bond.
  // Keep the metal backing and lock telltale out of that sightline.
  const spine=[[-.003,-.009],[.005,-.009],[.007,-.006],[.007,0],[-.003,0]];
  strip(alloy,spine,10,ribs);
  strip(signal,[[.006,-.005],[.008,-.005],[.008,-.001],[.006,-.001]],11,36);
  const locks=[16,24].map(i=>({i,...latch(leaf,side,i===16,alloy,ceramic)}));
  let last,lastLock;
  function pose(amount,lock=amount>=1?1:0){
    if(lock!==lastLock){
      lastLock=lock;
      for(const {engage} of locks)engage?.(lock);
      const blue=ramp(lock,.89,1);
      signal.color.setRGB(.93-.88*blue,.18+1.9*blue,.018+2.7*blue);
    }
    amount=clamp(amount,0,1);
    if(amount===last)return;
    last=amount;
    feed(amount);
    const phase=amount*resolution,h=resolution+Math.floor(phase),f=phase%1;
    for(let i=1;i<ribs;i++){
      const a=paths[i][h],b=paths[i][h+1]??a;
      const x=mix(a.x,b.x,f),y=mix(a.y,b.y,f);
      const angle=Math.atan2(mix(a.normal.y,b.normal.y,f),mix(a.normal.x,b.normal.x,f));
      const c=Math.cos(angle),s=Math.sin(angle);
      for(const band of bands)band.move(i,x,y,c,s);
      for(const {i:index,shoe} of locks)if(i===index){
        shoe.position.set(side*x,y,stations[i].z);
        shoe.rotation.z=side*angle;
      }
    }
    for(const band of bands){
      band.move(0,0,stations[0].sill,1,0);
      band.move(ribs,0,stations[ribs].sill,1,0);
      band.finish();
    }
  }
  pose(0);
  return pose;
}
