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

// Match the panel's tessellation to the closed film. Both bows share the
// same vertices, including the tangent into the horizontal crown.
const stations=56, shoulder=.030, footSteps=32;
const mix=T.MathUtils.lerp, ramp=T.MathUtils.smoothstep;
const mount=end=>end<0?fore:aft;

// A light absorbing ceramic band around the end glazing. The rolling
// laminate uses the same coating without the stationary edge print.
function coating(dive,end=0){
  const mat=new T.MeshStandardMaterial({
    color:dive?0x67cdd9:0x82b1f2,metalness:dive?.24:.40,roughness:dive?.136:.085,
    opacity:end>0?.30:end<0?.17:.14,transparent:true,side:T.DoubleSide,
    envMapIntensity:dive?1.1:1.42,depthWrite:false,forceSinglePass:true
  });
  mat.name=end?'Bonded glass':'Pressure glazing';
  mat.customProgramCacheKey=()=>`shell-${dive}-${end}`;
  mat.onBeforeCompile=shader=>{
    if(end){
      shader.vertexShader='attribute float border; varying float vBond;\n'+
        shader.vertexShader.replace('#include <begin_vertex>',`
          #include <begin_vertex>
          vBond=border;`);
      shader.fragmentShader='varying float vBond;\n'+shader.fragmentShader;
    }
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
      vec3 eyeDir=normalize(vViewPosition);
      float angle=clamp(abs(dot(normal,eyeDir)),0.,1.);
      float rim=pow(1.-angle,3.);
      float edge=1.-smoothstep(.0,.17,angle);
      float bond=${end?'smoothstep(.945,.996,vBond)':'0.'};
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
      outgoingLight=mix(outgoingLight,vec3(.006,.018,.031),bond*.88);
      diffuseColor.a+=(.49*rim+.17*smoothstep(.42,1.6,length(totalSpecular)));
      // Anti-glare treatment on the cabin side preserves the view ahead.
      diffuseColor.a=mix(diffuseColor.a*(gl_FrontFacing?1.:.26),.97,bond);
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

// A surface is built from rings of points in chassis coordinates. Rings
// can be open along an arch or closed around a pane or the cockpit floor.
function skin(parent,name,material,reverse=false){
  const pos=[],idx=[],border=[];
  function ring(points,level=0){
    return points.map(([x,y,z])=>{
      pos.push(x,y,z);
      return border.push(level)-1;
    });
  }
  function bridge(a,b,closed=true){
    for(let i=0;i<a.length-(closed?0:1);i++){
      const j=(i+1)%a.length;
      idx.push(a[i],b[i],b[j],a[i],b[j],a[j]);
    }
  }
  function cap(p,r,back=false){
    const [c]=ring([p]);
    for(let i=0;i<r.length;i++){
      const j=(i+1)%r.length;
      idx.push(c,r[back?j:i],r[back?i:j]);
    }
  }
  function finish(){
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    if(material.transparent)g.setAttribute('border',new T.Float32BufferAttribute(border,1));
    g.setIndex(reverse?idx.reverse():idx);
    g.computeVertexNormals();
    const mesh=new T.Mesh(g,material);
    mesh.name=name;
    parent.add(mesh);
  }
  return {ring,bridge,cap,finish};
}

// Coordinates shared by the front and back panes, the rubber channel and
// the hidden tub liner. The front glass sweeps forward to meet the nose.
// Two curved recesses at the back clear the feet of the titanium halo.
function screen(end){
  const front=end<0, z=mount(end)+end*shoulder;
  const base=x=>sill-(front?.048:0)*(1-(x/width)**2);
  function profile(x,y){
    const u=Math.abs(x);
    if(front){
      const dx=Math.max(0,u-width+radius);
      const crown=top-radius+Math.sqrt(Math.max(0,radius*radius-dx*dx));
      const t=clamp((crown-y)/(crown-base(x)),0,1);
      return z-.345*(1-(x/width)**2)*t*(1.16-.16*t);
    }
    const socket=ramp(u,.193,.26)*(1-ramp(u,.37,width));
    const pad=(1-ramp(u,.155,.25))*(1-ramp(y,1.044,1.108));
    return z+.176*socket*(1-ramp(y,.925,1.228))+.009*pad;
  }
  const arch=[];
  for(let i=-stations;i<=stations;i++){
    const {x,y}=section(travel-Math.abs(i)*(travel/stations));
    arch.push([Math.sign(i)*x,y,z]);
  }
  const foot=[];
  for(let i=1;i<footSteps;i++){
    const x=width*(1-2*i/footSteps),y=base(x);
    foot.push([x,y,profile(x,y)]);
  }
  return {arch,foot,profile};
}

function screens(parent,dive){
  const gasket=new T.MeshStandardMaterial({color:0x112031,roughness:.61});
  const rubber=skin(parent,'Continuous pressure gasket',gasket);
  const edge=skin(parent,'Laminated edges',new T.MeshStandardMaterial({
    color:dive?0x549590:0x648bad,roughness:.19,metalness:.51
  }));
  const perimeter=[];
  for(const end of [1,-1]){
    const {arch,foot,profile}=screen(end);
    const glass=skin(parent,end<0?'Pressure windscreen':'Rear pressure window',coating(dive,end),end>0);
    const outline=arch.concat(foot);
    // Give the edge print a narrow, even falloff. Keep the central part
    // of the screen free of struts, dots or HUD graphics.
    const cy=end<0?1.132:1.105;
    let prior;
    for(const r of [.10,.20,.30,.40,.50,.60,.70,.80,.9,.945,.978,1]){
      const row=glass.ring(r===1?outline:outline.map(([x,y])=>{
        const h=mix(cy,y,r);
        return [x*r,h,profile(x*r,h)];
      }),r);
      if(prior)glass.bridge(prior,row);
      else glass.cap([0,cy,profile(0,cy)],row);
      prior=row;
    }
    glass.finish();

    // The clear end panel has an exposed 9 mm laminated edge. Its far
    // side meets the rubber extrusion, which extends all the way to the
    // rolling sheet. The trim rail sits on top of this pressure boundary.
    const along=d=>arch.map(([x,y])=>[x,y,mount(end)+end*d]);
    const lip=along(shoulder-.009),seat=along(0);
    function band(mesh,a,b){
      const rowA=mesh.ring(a),rowB=mesh.ring(b);
      if(end<0)mesh.bridge(rowA,rowB,false);
      else mesh.bridge(rowB,rowA,false);
    }
    band(edge,arch,lip);
    band(rubber,lip,seat);
    const path=[seat.at(-1),lip.at(-1),arch.at(-1),...foot,arch[0],lip[0],seat[0]];
    perimeter.push(...(end<0?path:path.reverse()));
  }
  edge.finish();

  // Locate the lower gasket on the moulded saddles. The same skin runs
  // down inside the carbon tub and across the floor, so the sill slots
  // do not leave openings into the pressure volume.
  const ledge=perimeter.map(([x,y,z])=>[x*.949,y-.024,z*.979]);
  const inside=perimeter.map(([x,y,z])=>[x*.68,Math.min(.736,y-.1),z*.862]);
  // Keep the recesses above the floor. Carrying their full depth into
  // the pan folds its corner triangles back against the direction of fit.
  const floor=perimeter.map(([x,,z])=>[x*.45,.536,(z-.79*Math.max(0,z-aft-shoulder))*.742]);
  const rim=rubber.ring(perimeter),lip=rubber.ring(ledge);
  const tub=rubber.ring(inside),pan=rubber.ring(floor);
  rubber.bridge(rim,lip);
  rubber.bridge(lip,tub);
  rubber.bridge(tub,pan);
  rubber.cap([0,.536,mid],pan,true);
  rubber.finish();
}

// Turn a bored sleeve with a lead-in chamfer on each face. The fixed
// barrels and travelling keepers share a 6.8 mm bore for the 5.8 mm pins.
function bearing(x,y,z,r,length){
  const half=length/2;
  const profile=[[.0034,-half+.00065],[.0041,-half],[r-.0006,-half],[r,-half+.0006],
    [r,half-.0006],[r-.0006,half],[.0041,half],[.0034,half-.00065],[.0034,-half+.00065]];
  return new T.LatheGeometry(profile.map(([x,y])=>new T.Vector2(x,y)),16)
    .rotateX(Math.PI/2).translate(x,y,z);
}

function deadbolts(base){
  const brass=new T.MeshStandardMaterial({color:0xffb24b,metalness:.72,roughness:.22});
  const bolts=[-1,1].map(end=>{
    const pins=[-1,1].map(side=>new T.CylinderGeometry(.0029,.0029,.038,12)
      .rotateX(Math.PI/2).translate(side*.008,top+.014,0));
    const pair=new T.Mesh(mergeGeometries(pins),brass);
    pair.name=end<0?'Fore seal pins':'Aft seal pins';
    base.add(pair);
    for(const pin of pins)pin.dispose();
    return pair;
  });
  return lock=>{
    bolts[0].position.z=fore-.022+.021*lock;
    bolts[1].position.z=aft+.022-.021*lock;
  };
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
  for(const end of [-1,1]){
    const z=mount(end)+end*.015;
    const points=Array.from({length:65},(_,i)=>{
      const {x,y}=section((travel-.034)*i/64);
      return new T.Vector3(side*x,y,z);
    });
    add(alloy,new T.TubeGeometry(new T.CatmullRomCurve3(points),64,.012,8,false));
    box(ceramic,side*.047,top+.004,z,.060,.021,.028);
    box(alloy,side*.017,top+.003,z,.034,.008,.028);
    box(light,side*.045,top+.016,z,.044,.003,.012);
    add(ceramic,bearing(side*.008,top+.014,mount(end)+end*.022,.006,.040));
    box(alloy,side*.016,top+.013,z,.004,.012,.026);
  }
  finish();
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

export function shell(kit,side,alloy,ceramic,light){
  const base=new T.Group();
  base.name='Canopy guides';
  kit.parent.add(base);
  const dive=kit.name==='Borealis dive kit';
  if(side<0)screens(base,dive);
  const engage=side<0?deadbolts(base):null;
  guides(base,side,alloy,ceramic,light);
  const leaf=new T.Group();
  leaf.name='Pressure leaf';
  base.add(leaf);
  const {add,box,finish}=batch(leaf);
  // Local +Y points in the direction of travel. The leading faces of
  // the rubber strips meet on the centreline, with no overlapping halves.
  box(alloy,side*.004,0,mid,.008,.016,span);
  box(ceramic,side*.009,0,mid,.002,.014,span-.11);
  for(const end of [-1,1]){
    const z=mount(end)-end*.016;
    add(ceramic,bearing(side*.014,0,z,.00525,.018));
    box(alloy,side*.0086,0,z,.0012,.004,.016);
  }
  box(ceramic,side*.012,0,mid,.008,.015,.035);
  box(light,side*.017,0,mid,.002,.008,.023);
  // The marker switches from amber to ice blue when the two locks
  // seat. Keep it on the outside so the driver sees a dark overhead seam.
  const signal=new T.MeshBasicMaterial();
  for(const z of [mid-.237,mid+.237])box(signal,side*.011,0,z,.002,.006,.382);
  finish();
  // Each station is a fixed length of film behind the shoe. Only the
  // trailing station is shortened where it disappears into the slot.
  const n=stations,stride=travel/n;
  const geo=new T.BufferGeometry(),indices=[];
  for(let j=0;j<2*n;j+=2)indices.push(j,j+2,j+1,j+1,j+2,j+3);
  // Preserve front-to-back face order on both sides. drawRange follows
  // the leading edge of each leaf, even with only one station deployed.
  if(side===1)for(let i=0;i<indices.length;i+=3){
    const first=indices[i];
    indices[i]=indices[i+2];
    indices[i+2]=first;
  }
  geo.setIndex(indices);
  const attribute=()=>new T.BufferAttribute(new Float32Array(6*(n+1)),3).setUsage(T.DynamicDrawUsage);
  const pos=attribute(),normal=attribute();
  geo.setAttribute('position',pos);
  geo.setAttribute('normal',normal);
  geo.boundingSphere=new T.Sphere(new T.Vector3(side*width/2,(sill+top)/2,mid),.67);
  const pane=new T.Mesh(geo,coating(dive));
  pane.name='Roll-up laminate';
  kit.add(pane);
  let last,lastLock;
  function pose(amount,lock=amount>=1?1:0){
    const distance=clamp(amount,0,1)*travel;
    if(lock!==lastLock){
      lastLock=lock;
      engage?.(lock);
      const blue=ramp(lock,.89,1);
      signal.color.setRGB(.93-.88*blue,.18+1.9*blue,.018+2.7*blue);
    }
    if(distance===last)return;
    last=distance;
    const {x,y,a}=section(distance-.008);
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
