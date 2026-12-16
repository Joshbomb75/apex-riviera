// Two pressure-shell leaves close over the existing halo. The nacelles
// then extend on telescoping rails. Pose everything from the recorded car
// state so the mechanism can also run backwards on a replay seek.
import * as T from 'three';
import {shell,pressureCycle} from './canopy.js';
import {serviceLine} from '../service-lines.js';
export {shell};
import {liveries} from '../constructor.js';
import {ports as manifold} from './systems.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

const V=(...p)=>new T.Vector3(...p);
const {PI,sin,cos}=Math;
const {smoothstep}=T.MathUtils;
const front=V(0,0,-1),back=V(0,0,1);
const up=V(0,1,0),down=V(0,-1,0);
const material=(color,metalness=.5,roughness=.32)=>new T.MeshStandardMaterial({color,metalness,roughness});

function assembly(parent){
  const batches=new Map();
  function add(mat,geo){
    if(!batches.has(mat))batches.set(mat,[]);
    batches.get(mat).push(geo);
  }
  function finish(){
    for(const [mat,parts] of batches){
      const m=new T.Mesh(mergeGeometries(parts),mat);
      m.castShadow=m.receiveShadow=!!mat.isMeshStandardMaterial&&!mat.transparent;
      parent.add(m);
      for(const g of parts)g.dispose();
    }
  }
  return {add,finish};
}

function plume(parent,point,axis,radius,reverse=false){
  // A soft-edged volume aligned to each nozzle. View-space normals fade
  // the rim and let the exhaust be visible even when viewed from behind.
  const mat=new T.ShaderMaterial({
    uniforms:{time:{value:0},power:{value:0},tint:{value:reverse?V(1,.12,.018):radius<.08?V(.022,.83,1):V(.085,.186,1)}},
    vertexShader:`varying vec2 vUv;
      varying vec3 eye,axis;
      void main(){
        vUv=uv;
        vec4 mv=modelViewMatrix*vec4(position,1.);
        eye=-mv.xyz;
        axis=normalMatrix*normal;
        gl_Position=projectionMatrix*mv;
      }`,
    fragmentShader:`varying vec2 vUv;
      varying vec3 eye,axis;
      uniform vec3 tint;
      uniform float time,power;
      void main(){
        float f=abs(dot(normalize(eye),normalize(axis)));
        // Two emissive layers across the optical thickness of the plume.
        // A narrower white core tapers into the lower-density ion stream.
        float z=vUv.y;
        float angular=6.2831853*vUv.x;
        float ion=sin(angular*7.+z*22.-time*19.)*.083+
          sin(angular*13.+z*14.+time*24.)*.037;
        float stream=.79+.108*sin(z*44.-time*9.)+.049*sin(z*27.+time*15.);
        // A narrow ion beam inside a diffuse, fainter sheath. Letting
        // both decay continuously avoids a hard-edged cone at full power.
        float falloff=max(0.,1.-z);
        float film=smoothstep(.07,.8,f+ion*.62)*falloff*falloff;
        float core=smoothstep(.68,.99,f+.061*sin(z*37.-time*5.)+ion*.46-.12*z);
        float tail=pow(falloff,.71)*core;
        float stripe=pow(.5+.5*cos(angular*10.+z*4.),4.);
        float glow=.32+.68*smoothstep(.03,.89,f);
        vec3 colour=mix(tint*2.1,vec3(.96,1.92,2.68),core*glow);
        float intensity=film*(.55+.31*stripe)+tail*.95;
        gl_FragColor=vec4(colour,power*stream*intensity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent:true,blending:T.AdditiveBlending,depthWrite:false,side:T.DoubleSide,forceSinglePass:true
  });
  const geo=new T.CylinderGeometry(.12,1,1,radius>.1?32:14,1,true).translate(0,.5,0);
  const jet=new T.Mesh(geo,mat);
  jet.position.copy(point);
  jet.quaternion.setFromUnitVectors(up,axis);
  parent.add(jet);
  return (amount,t)=>{
    jet.visible=amount>.005;
    if(!jet.visible)return;
    const fire=Math.sqrt(amount);
    jet.scale.set(radius,radius*(2.7+fire*10.9+sin(t*117)*.37),radius);
    mat.uniforms.power.value=.12+.88*fire;
    mat.uniforms.time.value=t;
  };
}

// The payload stays inside a through-opening in the sidepod. Keep the
// shell and doors on the car even when the stowed drive is culled.
function pod(model,kit,side,paint,alloy,ceramic,light,trim){
  const accent=material(trim??liveries.find(l=>l.name===model.userData.livery)?.trim??0xffb459);
  const steel=material(0x94acc7,.83,.22),carbon=material(0x101c2a),brass=material(0xf29944);
  function mount(parent,name){
    const part=new T.Group();
    part.name=name;
    parent.add(part);
    return part;
  }
  const cassette=mount(model,'Orbital sidepod');
  const bay=mount(kit,'Engine bay');
  const root=mount(bay,'Orbital nacelle');
  const forward=mount(root,'Retro sleeve');
  const aft=mount(root,'Thrust sleeve');
  const bell=mount(aft,'Vector bell');
  const ring=mount(root,'Bayonet lock');
  const enamel=material(0xffffff,.45,.26);
  enamel.vertexColors=true;
  const panels=new Set([alloy,steel,ceramic,paint,carbon,brass,accent]);
  // Merge the machined parts on every link. Only the lamps and moving
  // parts require separate draws.
  function hardware(node){
    const batch=assembly(node);
    return {finish:batch.finish,add(mat,geo){
      if(!panels.has(mat))return batch.add(mat,geo);
      if(geo.hasAttribute('color'))return batch.add(enamel,geo);
      const n=geo.attributes.position.count,color=new Float32Array(n*3);
      for(let i=0;i<n;i++)mat.color.toArray(color,i*3);
      geo.setAttribute('color',new T.BufferAttribute(color,3));
      batch.add(enamel,geo);
    }};
  }
  function block(w,h,d,x,y,z,r=0){
    if(Math.min(w,h,d)<.022)r=0;
    const g=new T.BoxGeometry(w,h,d,...(r?[3,3,3]:[]));
    if(r){
      // Round only the edges. The flat central planes still meet the
      // adjoining fairing, and the door thickness remains well defined.
      const {position:p,normal:n}=g.attributes,a=V(),b=V(),limit=V(w/2-r,h/2-r,d/2-r);
      const min=limit.clone().negate();
      for(let i=0;i<p.count;i++){
        a.fromBufferAttribute(p,i);
        // Move the internal subdivisions to the edge of the fillet.
        for(const k of ['x','y','z']){
          if(Math.abs(a[k])<limit[k])a[k]=Math.sign(a[k])*limit[k];
        }
        b.copy(a).clamp(min,limit);
        a.sub(b).normalize();
        n.setXYZ(i,a.x,a.y,a.z);
        b.addScaledVector(a,r);
        p.setXYZ(i,b.x,b.y,b.z);
      }
    }
    return g.translate(side*x,y,z);
  }
  function spindle(x,y,z,r,length){
    return new T.CylinderGeometry(r,r,length,10).rotateX(PI/2).translate(side*x,y,z);
  }

  const mid=.615,level=.439,wall=hardware(mount(cassette,'Cassette shell'));
  // A dark, lined service recess between two swept shoulders.
  wall.add(carbon,block(.072,.457,1.24,.402,.44,mid));
  wall.add(alloy,block(.56,.022,1.238,.69,.208,mid,.008));
  wall.add(paint,block(.59,.039,1.24,.675,.681,mid,.013));
  wall.add(steel,block(.447,.007,1.179,.689,.662,mid));
  wall.add(alloy,block(.088,.165,1.197,.474,.282,mid,.013));
  for(const z of [-.011,1.242]){
    wall.add(carbon,block(.573,.481,.032,.685,.441,z,.014));
    wall.add(steel,block(.036,.378,.025,.943,.44,z,.009));
  }
  // Taper both ends of the cassette into the coolant intake and exit.
  // A rounded superellipse retains a broad shoulder at the door seam.
  function loft(mat,stations){
    const pos=[],uv=[],idx=[],n=28;
    for(let i=0;i<stations.length;i++){
      const [z,x,w,lo,hi]=stations[i];
      for(let j=0;j<n;j++){
        const a=2*PI*j/n,p=side*cos(a),q=sin(a);
        const curve=u=>Math.sign(u)*Math.abs(u)**.5;
        pos.push(side*(x+w*curve(p)),(lo+hi+(hi-lo)*curve(q))*.5,z);
        uv.push(j/n,i/(stations.length-1));
        if(!i)continue;
        const v=i*n+j,next=i*n+(j+1)%n;
        idx.push(v-n,next-n,v,next-n,next,v);
      }
    }
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    geo.setIndex(idx);geo.computeVertexNormals();
    wall.add(mat,geo);
  }
  loft(paint,[
    [-.346,.641,.157,.443,.528],[-.338,.645,.192,.421,.552],
    [-.304,.648,.216,.391,.59],[-.218,.653,.236,.333,.637],
    [-.126,.67,.262,.254,.674],[-.074,.683,.28,.221,.694],[-.022,.691,.284,.205,.698]
  ]);
  loft(paint,[
    [1.252,.691,.284,.205,.698],[1.291,.682,.265,.205,.669],
    [1.363,.634,.217,.214,.567],[1.415,.581,.159,.235,.43],[1.443,.563,.115,.248,.37]
  ]);
  wall.add(carbon,block(.324,.091,.024,.641,.486,-.346,.011));
  wall.add(alloy,block(.231,.125,.018,.563,.309,1.442,.008));
  for(let j=0;j<7;j++){
    wall.add(steel,block(.008,.068,.011,.518+.041*j,.486,-.359));
    wall.add(steel,block(.007,.09,.009,.473+.03*j,.309,1.452));
  }
  wall.add(accent,block(.334,.008,.037,.641,.535,-.338,.003));
  wall.add(carbon,block(.214,.009,.702,.713,.704,.634));
  for(let i=0;i<10;i++){
    wall.add(steel,block(.191,.012,.029,.713,.712,.332+i*.067,.005));
  }
  wall.add(steel,block(.027,.006,1.127,.929,.699,mid));
  wall.add(accent,block(.009,.006,1.127,.906,.699,mid));
  // Put the stationary knuckles between the rotating ones, with open
  // gaps at the ends of each journal.
  for(const y of [.22,.658]){
    wall.add(alloy,spindle(.999,y,mid,.008,1.21));
    for(const z of [-.533,0,.533]){
      wall.add(steel,spindle(.999,y,mid+z,.018,.113));
      wall.add(alloy,block(.063,.026,.104,.969,y,mid+z));
    }
  }
  for(const end of [-1,1]){
    const z=mid+end*.441;
    wall.add(steel,block(.063,.041,.059,.464,.38,z,.008));
    wall.add(steel,new T.CylinderGeometry(.009,.009,.061,16).translate(side*.477,.412,z));
  }
  wall.finish();

  const doors=[1,-1].map(sign=>{
    const door=mount(cassette,sign>0?'Upper bay door':'Lower bay door');
    door.position.set(side*.999,level+sign*.219,mid);
    const skin=hardware(door);
    skin.add(paint,block(.031,.195,1.194,0,-sign*.118,0,.012));
    skin.add(carbon,block(.008,.164,1.144,-.016,-sign*.115,0));
    skin.add(alloy,block(.007,.056,1.163,.016,-sign*.17,0));
    skin.add(light,block(.006,.006,.824,.02,-sign*.185,0));
    skin.add(steel,block(.026,.01,1.171,0,-sign*.209,0));
    for(const end of [-1,1]){
      const z=end*.267;
      tube(skin.add,alloy,.016,.016,z-.205,z+.205,.009);
      skin.add(alloy,block(.019,.015,.37,0,-sign*.019,z));
      for(const dz of [-.181,.181]){
        tube(skin.add,ceramic,.018,.018,z+dz-.015,z+dz+.015,.016);
      }
      skin.add(accent,block(.011,.061,.054,.018,-sign*.17,end*.515));
    }
    for(let j=0;j<5;j++){
      skin.add(alloy,new T.BoxGeometry(.014,.063,.017).rotateX(.45*sign)
        .translate(side*.016,-sign*.083,.28+j*.052));
    }
    // The two stowed doors share a painted shoulder and a contrasting
    // service label. The fittings sit below the height of the vent louvres.
    skin.add(accent,block(.003,.009,.801,.016,-sign*.047,-.083));
    skin.add(alloy,block(.004,.053,.28,.017,-sign*.097,-.3));
    for(let i=0;i<7;i++){
      skin.add(i<3?accent:ceramic,new T.BoxGeometry(.003,.038,.011)
        .rotateX(-sign*.52).translate(side*.020,-sign*.098,-.412+i*.037));
    }
    for(const z of [-.53,-.075,.155,.544]){
      skin.add(steel,new T.CylinderGeometry(.011,.011,.005,12).rotateZ(PI/2)
        .translate(side*.018,-sign*.087,z));
      skin.add(carbon,new T.CylinderGeometry(.005,.005,.003,6).rotateZ(PI/2)
        .translate(side*.021,-sign*.087,z));
    }
    skin.finish();
    return door;
  });

  // Parallel folding linkages collapse along the length of the recess,
  // keeping a clear passage for the motor. Vertical rams on the carrier
  // make the final lift after the whole package has cleared the doors.
  const reach=.414,base=.477,offset=.263;
  const lift=mount(bay,'Lift carriage'),bracket=hardware(lift);
  const links=[-1,1].map(end=>{
    const inner=mount(bay,'Inboard link'),outer=mount(bay,'Outboard link');
    const z=end*.441;
    for(const [node,dy,mat] of [[inner,-.019,alloy],[outer,.019,steel]]){
      const link=hardware(node);
      if(node===outer){
        // Open channel in the upper link. Guide rails protect the braided
        // supply as the elbow folds into the 40 mm gap behind the doors.
        link.add(alloy,block(reach-.033,.02,.039,reach/2,.014,0));
        for(const r of [-1,1]){
          link.add(mat,block(reach-.033,.01,.007,reach/2,.029,r*.016));
          link.add(brass,block(.059,.002,.006,reach/2,.035,r*.016));
          link.add(alloy,block(.024,.011,.026,reach/2+r*(reach/2-.029),.0295,0));
        }
      }else{
        link.add(mat,block(reach-.033,.03,.039,reach/2,dy,0,.009));
        link.add(brass,block(reach-.11,.004,.013,reach/2,dy+.016,0));
      }
      for(const x of [0,reach]){
        link.add(alloy,raceway(.022,.022,dy-.017,dy+.017,.011,12).translate(side*x,0,0));
        link.add(ceramic,raceway(.016,.016,dy+.017,dy+.0185,.011,12).translate(side*x,0,0));
      }
      if(node===inner){
        link.add(steel,new T.CylinderGeometry(.009,.009,.079,12).translate(side*reach,0,0));
      }
      link.finish();
    }
    inner.position.set(side*base,level,mid+z);
    bracket.add(alloy,block(.043,.015,.039,.017,.048,z,.005));
    bracket.add(steel,new T.CylinderGeometry(.009,.009,.059,12).translate(0,.024,z));
    bracket.add(alloy,raceway(.021,.021,-.165,.112,.013).translate(side*.052,0,z));
    bracket.add(steel,raceway(.023,.023,.081,.118,.013).translate(side*.052,0,z));
    bracket.add(brass,raceway(.023,.023,-.133,-.111,.013).translate(side*.052,0,z));
    const feed=serviceLine(outer,side*.041,side*(reach-.041),.030,0,.007);
    return {end,inner,outer,z,feed};
  });
  bracket.finish();
  const {add,finish}=hardware(root);
  const nose=hardware(forward),tail=hardware(aft),exhaust=hardware(bell),lock=hardware(ring);
  const out=V(side,0,0);
  const rim=new T.MeshBasicMaterial(),core=new T.MeshBasicMaterial();
  const plasma=new T.MeshBasicMaterial();
  // The accelerator has a dark throat and a bright ionisation annulus.
  // Fade the lattice into its mean at distance so it never aliases.
  core.name='Ion accelerator';
  core.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec2 disk;\n'+shader.vertexShader.replace('#include <uv_vertex>',
      '#include <uv_vertex>\ndisk=uv*2.-1.;');
    shader.fragmentShader='varying vec2 disk;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      float r=length(disk);
      float detail=1.-smoothstep(.024,.21,fwidth(r));
      float annulus=exp(-56.*(r-.71)*(r-.71));
      float lattice=cos(disk.x*35.)*cos(disk.y*35.);
      float light=.21+.42*annulus+.16*r;
      diffuseColor.rgb*=mix(.49,light*(1.-.24*lattice*detail),detail);
      diffuseColor.rgb+=vec3(.012,.22,.51)*annulus;
    `);
  };
  // Bounce from the powered coils reaches the outer shroud only.
  const collar=material(0x416080,.8,.24);
  collar.name='Nozzle shroud';
  // True annular sections leave the through-bore clear. A flat end cap
  // would hide an extending nozzle until it broke through the barrel.
  function cylinder(target,mat,r0,r1,z0,z1){
    target(mat,new T.CylinderGeometry(r1,r0,z1-z0,r0>.08?24:16)
      .rotateX(PI/2).translate(0,0,(z0+z1)*.5));
  }
  function raceway(r0,r1,z0,z1,inside,segments=r0>.08?24:r0>.03?14:10){
    return new T.LatheGeometry([[inside,z0],[r0,z0],[r1,z1],[inside,z1],[inside,z0]]
      .map(([r,z])=>new T.Vector2(r,z)),segments);
  }
  function tube(target,mat,r0,r1,z0,z1,inside){
    target(mat,raceway(r0,r1,z0,z1,inside).rotateX(PI/2));
  }
  const pivot=.788;
  bell.position.z=pivot;
  // Aft and forward stops are separated even with both sleeves parked.
  // The nose fills the socket at rest and retains 34 mm of engagement.
  tube(add,paint,.174,.174,-.464,.464,.16);
  for(const end of [-1,1]){
    const z=end*.441;
    tube(add,alloy,.18,.18,z-.022,z+.022,.174);
    tube(add,ceramic,.181,.181,z-.005,z+.005,.179);
    // The hydraulic shaft moves with a saddle on each end of the barrel.
    add(steel,new T.CylinderGeometry(.011,.011,.247,16).translate(-side*.211,.021,z));
    add(brass,new T.CylinderGeometry(.021,.021,.021,16).translate(-side*.211,.153,z));
    add(alloy,block(.115,.028,.034,-.164,.141,z,.009));
  }
  cylinder(nose.add,steel,.147,.15,-.681,-.43);
  cylinder(nose.add,ceramic,.147,.147,-.707,-.681);
  cylinder(nose.add,alloy,.081,.147,-.915,-.707);
  cylinder(nose.add,steel,.074,.081,-.937,-.915);
  cylinder(nose.add,rim,.063,.063,-.941,-.937);
  nose.add(steel,new T.TorusGeometry(.039,.005,6,24).translate(0,0,-.942));
  for(const z of [-.632,-.598,-.564])cylinder(nose.add,alloy,.152,.152,z-.006,z+.006);
  nose.finish();

  cylinder(tail.add,alloy,.146,.131,.43,.618);
  cylinder(tail.add,ceramic,.131,.134,.618,.66);
  tube(tail.add,steel,.134,.133,.66,.714,.111);
  tube(tail.add,light,.135,.135,.695,.708,.133);
  for(let i=0;i<12;i++){
    tail.add(steel,new T.BoxGeometry(.013,.012,.146)
      .rotateX(.076).translate(0,.14,.54).rotateZ(i*PI/6));
  }
  tail.finish();

  const signal=new T.MeshBasicMaterial();
  tube(lock.add,steel,.182,.182,-.032,.032,.176);
  tube(lock.add,signal,.184,.184,-.014,.014,.182);
  // After the ring turns, eight keys slide into split keepers. A thin
  // witness line on either side makes a partially seated key visible.
  const keys=new T.Group();
  keys.userData.lockKeys=true;
  ring.add(keys);
  const sliders=hardware(keys);
  for(let i=0;i<8;i++){
    const a=i*PI/4;
    lock.add(carbon,new T.BoxGeometry(.066,.006,.058).translate(0,.184,0).rotateZ(a));
    for(const d of [-1,1]){
      lock.add(alloy,new T.BoxGeometry(.019,.006,.058).translate(d*.0235,.19,0).rotateZ(a));
      lock.add(brass,new T.BoxGeometry(.011,.002,.007).translate(d*.019,.194,-.016).rotateZ(a));
    }
    sliders.add(steel,new T.BoxGeometry(.024,.007,.024).translate(0,.1905,0).rotateZ(a));
    sliders.add(ceramic,new T.BoxGeometry(.019,.001,.007).translate(0,.1945,0).rotateZ(a));
  }
  sliders.finish();
  lock.finish();
  // The sphere turns in a socket. At full diagonal trim the flared
  // bell and its retaining blades still clear the stationary throat.
  exhaust.add(alloy,new T.SphereGeometry(.125,24,12));
  cylinder(exhaust.add,collar,.119,.145,.012,.188);
  cylinder(exhaust.add,steel,.146,.15,.188,.209);
  cylinder(exhaust.add,alloy,.135,.135,.209,.211);
  cylinder(exhaust.add,core,.081,.081,.211,.213);
  for(const [mat,r,t] of [[plasma,.111,.009],[plasma,.048,.004],[collar,.089,.006]]){
    exhaust.add(mat,new T.TorusGeometry(r,t,6,32).translate(0,0,.215));
  }
  // Heat disrupts the oxide layer from the lip towards the cooler ball
  // joint. Bake temper colours into the petals, independent of throttle.
  const patina=[0xb6c6cf,0xc99a64,0x985e44,0x765785,0x405484,0x53728d,0x405878];
  const oxide=new T.Color();
  for(let i=0;i<16;i++){
    const a=i*PI/8;
    exhaust.add(steel,new T.BoxGeometry(.018,.026,.01).translate(0,.132,.212).rotateZ(a));
    exhaust.add(collar,new T.BoxGeometry(.012,.02,.012).translate(0,.133,.215).rotateZ(a));
    const blade=new T.BoxGeometry(.026,.014,.136,1,1,6);
    const p=blade.attributes.position,shade=new T.BufferAttribute(new Float32Array(p.count*3),3);
    for(let k=0;k<p.count;k++){
      const band=Math.round((p.getZ(k)/.136+.5)*6);
      oxide.setHex(patina[band]);
      if(band===0&&i%2===0)oxide.copy(paint.color);
      oxide.multiplyScalar(i%2?.98:.75);
      shade.setXYZ(k,oxide.r,oxide.g,oxide.b);
    }
    blade.setAttribute('color',shade);
    exhaust.add(steel,blade.rotateX(-.143).translate(0,.137,.108).rotateZ(a));
  }
  exhaust.finish();

  // Same port order as systems.ports. The six short-stroke trims sit
  // outside the main bore. A sprung piston recoils as its valve fires.
  const nozzles=[];
  for(const [axis,z] of [[up,-.233],[down,-.233],[out,-.233],[out,.216],[up,.216],[down,.216]]){
    const port=mount(root,'Attitude port'),outlet=hardware(port);
    const q=new T.Quaternion().setFromUnitVectors(up,axis);
    const origin=V(0,0,z);
    add(alloy,raceway(.053,.046,.164,.192,.035).applyQuaternion(q).translate(0,0,z));
    outlet.add(steel,new T.CylinderGeometry(.032,.033,.018,16)
      .translate(0,.185,0).applyQuaternion(q).translate(0,0,z));
    const ignition=new T.MeshBasicMaterial();
    outlet.add(ignition,new T.CylinderGeometry(.026,.026,.002,16)
      .translate(0,.195,0).applyQuaternion(q).translate(0,0,z));
    outlet.finish();
    const jet=plume(port,origin.addScaledVector(axis,.196),axis,.031);
    nozzles.push((power,t,ready)=>{
      const recoil=power*(.002+.002*sin(t*71));
      port.position.copy(axis).multiplyScalar(ready*.013-recoil);
      ignition.color.setRGB(.023+power,.14+power*2.4,.34+power*4.);
      jet(power,t);
    });
  }
  for(const angle of [-1.02,-.62,.62,1.02]){
    add(steel,spindle(0,.176,-.058,.007,.674).rotateZ(angle));
    for(const z of [-.371,-.135,.096,.251]){
      add(ceramic,spindle(0,.176,z,.012,.02).rotateZ(angle));
    }
  }
  add(alloy,block(.086,.018,.298,0,.177,-.01,.007));
  add(light,block(.026,.006,.266,0,.187,-.01));
  finish();

  const main=plume(bell,V(0,0,.216),back,.132);
  const retro=plume(forward,V(0,0,-.944),front,.068,true);
  return (c,t)=>{
    // Close onto a narrow slot for the links after the package clears
    // the sill. The same cam profile opens again before retrieval.
    const phase=c.jets;
    const open=smoothstep(phase,0,.192),close=smoothstep(phase,.644,.913);
    doors[0].rotation.z=side*(2.18*open-1.52*close);
    doors[1].rotation.z=-side*(1.799*open-1.139*close);
    bay.visible=phase>0;
    if(!bay.visible)return;
    const reachOut=smoothstep(phase,.198,.637),raise=smoothstep(phase,.53,.771);
    const x=.776+.688*reachOut;
    root.position.set(side*x,level+.206*raise,mid);
    lift.position.set(side*(x-offset),level,mid);
    // Solve each elbow analytically. Half-span is always smaller than
    // the link length, so no singularity occurs at either end stop.
    const half=(x-offset-base)*.5;
    const angle=Math.acos(half/reach),fold=Math.sqrt(reach*reach-half*half);
    for(const {inner,outer,end,z,feed} of links){
      feed(end*(angle*1.65+.08*raise));
      outer.position.set(side*(base+half),level,mid+z-end*fold);
      inner.rotation.y=side*end*angle;
      outer.rotation.y=-side*end*angle;
    }
    const seated=smoothstep(phase,.83,.955),ready=smoothstep(phase,.84,1);
    forward.position.z=.398*(1-smoothstep(phase,.534,.818));
    aft.position.z=-.414*(1-smoothstep(phase,.565,.879));
    ring.position.z=.328+.049*seated;
    ring.rotation.z=side*seated*PI/2;
    keys.position.z=.016-.032*smoothstep(phase,.955,1);
    const locked=smoothstep(phase,.855,1);
    signal.color.setRGB(2.5-2.43*locked,.35+1.65*locked,.025+3.97*locked);
    const trim=c.air&&!c.capture?ready:0;
    const burn=c.air?c.thrust:0;
    // Two harmonics of the mounting flexure. Keep the gimbal inside
    // its normal trim limit at the control stops.
    const ripple=.012*burn*(.69*sin(t*83+side)+.31*sin(t*121));
    bell.rotation.set(.195*trim*T.MathUtils.clamp((c.jetY??0)+ripple,-1,1),
      -.195*trim*T.MathUtils.clamp((c.jetX??0)-side*ripple,-1,1),0);
    const power=Math.sqrt(burn)*(.92+.08*sin(t*111));
    core.color.setRGB(.008+power,.067+3*power,.18+6*power);
    plasma.color.setRGB(.038+.49*power,.47+1.16*power,1.45+3.5*power);
    collar.emissive.setRGB(.015+.023*power,.037+.16*power,.085+.71*power);
    rim.color.setRGB(.4+3.55*c.reverse,.043+.72*c.reverse,.012+.13*c.reverse);
    main(burn,t);
    retro(c.reverse,t);
    const powerSplit=manifold(c,side);
    nozzles.forEach((fire,i)=>fire(powerSplit[i],t+.019*i,ready));
  };
}

export function createOrbitalKit(model,color,trim){
  const kit=new T.Group();
  kit.name='Orbital flight kit';
  model.add(kit);
  const alloy=material(0x324660,.71,.27),ceramic=material(0xd8e4ed,.28,.22);
  const light=new T.MeshBasicMaterial({color:new T.Color(.07,2,4)});
  const paint=material(color,.27,.21),panels=[],jets=[];
  for(const side of [-1,1]){
    panels.push(pressureCycle(shell(kit,side,alloy,ceramic,light)));
    jets.push(pod(model,kit,side,paint,alloy,ceramic,light,trim));
  }
  return (c,t)=>{
    model.userData.thrusters=c.jets>0;
    kit.visible=c.canopy>0||c.jets>0;
    for(const pose of panels)pose(c.canopy);
    for(const pose of jets)pose(c,t);
  };
}
