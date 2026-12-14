// Two pressure-shell leaves close over the existing halo. The nacelles
// then extend on telescoping rails. Pose everything from the recorded car
// state so the mechanism can also run backwards on a replay seek.
import * as T from 'three';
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

export function shell(kit,side,alloy,ceramic,light){
  const leaf=new T.Group();
  leaf.name='Pressure leaf';
  kit.add(leaf);
  const {add,finish}=assembly(leaf);
  // A curved windscreen with an unbroken central field of view. The hinge
  // sits below the mirror stalks. The top seal meets above the halo.
  const shape=new T.CatmullRomCurve3([
    V(.003,.015,-1.11),V(.267,.24,-.86),V(.43,.58,-.63),
    V(.465,.73,-.32),V(.47,.75,.13),V(.415,.67,.42),V(.34,.38,.68),V(.30,.04,.73)
  ]);
  const point=(u,v)=>{
    const f=shape.getPoint(u),a=PI*.5*v;
    // The halo is wider than an ellipse at shoulder height. A cubic
    // superellipse clears the hoop without raising the roofline.
    const x=f.x*Math.cbrt(cos(a)**2),y=f.y*Math.cbrt(sin(a)**2);
    return V(side*(x-.45),y,f.z);
  };
  const positions=[],indices=[],tex=[];
  const rings=44,segments=20,stride=segments+1;
  for(let i=0;i<=rings;i++)for(let j=0;j<=segments;j++){
    const u=i/rings,v=j/segments,a=i*stride+j;
    positions.push(...point(u,v).toArray());tex.push(u,v);
    if(i*j)indices.push(a-stride-1,a-1,a,a-stride-1,a,a-stride);
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(tex,2));
  geo.setIndex(indices);geo.computeVertexNormals();
  const glass=material(0x78caff,.31,.108);
  glass.name='Pressure glazing';
  Object.assign(glass,{opacity:.052,transparent:true,side:T.DoubleSide,depthWrite:false,forceSinglePass:true});
  // Keep a clear field ahead of the driver. The coating shows a cool
  // reflection near the rim and a thin warm fringe at grazing angles.
  glass.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
      float angle=clamp(abs(dot(normal,normalize(vViewPosition))),0.,1.);
      float rim=pow(1.-angle,3.);
      float edge=1.-smoothstep(.0,.17,angle);
      outgoingLight+=rim*mix(vec3(.035,.37,.69),vec3(.55,.24,.112),edge);
      diffuseColor.a+=.49*rim+.1*smoothstep(.42,1.6,length(totalSpecular));
      #include <opaque_fragment>
    `);
  };
  add(glass,geo);
  function rail(mat,r,fn){
    const points=Array.from({length:33},(_,i)=>fn(i/32));
    add(mat,new T.TubeGeometry(new T.CatmullRomCurve3(points),32,r,6,false));
  }
  rail(ceramic,.025,u=>point(u,.01));
  rail(alloy,.014,u=>point(.79,u));
  rail(alloy,.014,u=>point(.443,u));
  rail(light,.004,u=>point(.461,u*.72));
  rail(light,.003,u=>point(.17+u*.55,.083));
  rail(alloy,.01,u=>point(.36+u*.63,.992));
  rail(alloy,.009,u=>point(.093,u));
  // Rubber seals and metal locking dogs along the lower sill.
  rail(alloy,.009,u=>point(.14+u*.69,.062));
  for(const u of [.22,.35,.49,.63,.74]){
    const at=point(u,.04);
    add(alloy,new T.BoxGeometry(.026,.041,.047).translate(...at.toArray()));
    add(ceramic,new T.CylinderGeometry(.009,.009,.031,8)
      .rotateZ(PI*.5).translate(...at.toArray()));
  }
  // Paired bearing races travel with the leaf as it rolls out of the sill.
  for(const z of [-.34,.15]){
    add(alloy,new T.CylinderGeometry(.034,.034,.14,16).rotateX(PI/2).translate(0,0,z));
    for(const end of [-1,1]){
      add(ceramic,new T.CylinderGeometry(.038,.038,.021,16).rotateX(PI/2).translate(0,0,z+end*.063));
      add(light,new T.CylinderGeometry(.035,.035,.008,16).rotateX(PI/2).translate(0,0,z+end*.042));
    }
  }
  finish();
  // First lift out of the side rails, then sweep over the driver.
  return amount=>{
    leaf.visible=amount>0;
    const lift=smoothstep(amount,0,.49),sweep=smoothstep(amount,.32,.97);
    // The rigid glass nests nearly flat in the sidepod. Raise the pivots
    // clear of the hoop before rolling the two roof seals together.
    leaf.position.set(side*(-.094+.544*lift),.126+.604*lift,-.03);
    leaf.rotation.z=-side*(2.13-.67*lift)*(1-sweep);
  };
}

function pod(kit,side,paint,alloy,ceramic,light){
  const steel=material(0x94acc7,.83,.22);
  const bay=new T.Group();
  bay.name='Engine bay';
  kit.add(bay);
  function mount(parent,name){
    const part=new T.Group();
    part.name=name;
    parent.add(part);
    return part;
  }
  const root=mount(bay,'Orbital nacelle');
  const arm=mount(bay,'Outrigger');
  const hinge=mount(bay,'Door hinge');
  const door=mount(hinge,'Bay door');
  const forward=mount(root,'Retro sleeve');
  const aft=mount(root,'Thrust sleeve');
  const bell=mount(aft,'Vector bell');
  const ring=mount(root,'Bayonet lock');
  // A single painted mesh per moving part. Keep glazing, light strips
  // and the powered throat separate so their optical responses survive.
  const enamel=material(0xffffff,.45,.26);
  enamel.vertexColors=true;
  const panels=new Set([alloy,steel,ceramic,paint]);
  function hardware(node){
    const batch=assembly(node);
    return {finish:batch.finish,add(mat,geo){
      if(!panels.has(mat))return batch.add(mat,geo);
      const n=geo.attributes.position.count,color=new Float32Array(n*3);
      for(let i=0;i<n;i++)mat.color.toArray(color,i*3);
      geo.setAttribute('color',new T.BufferAttribute(color,3));
      batch.add(enamel,geo);
    }};
  }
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
  function cone(mat,point,axis,r1,r2,depth,place=add){
    const q=new T.Quaternion().setFromUnitVectors(up,axis);
    const p=point.clone().addScaledVector(axis,depth*.5);
    place(mat,new T.CylinderGeometry(r2,r1,depth,24).applyQuaternion(q).translate(...p.toArray()));
  }
  const hull=(target,offset=0)=>(mat,r1,r2,z1,z2)=>
    cone(mat,V(0,0,z1-offset),back,r1,r2,z2-z1,target);
  const barrel=hull(add),intake=hull(nose.add),sleeve=hull(tail.add);
  const pivot=.754,nozzle=hull(exhaust.add,pivot);
  bell.position.z=pivot;
  // The barrel remains fixed on its outrigger. Both ends telescope out
  // once the short transport package has cleared the rear tyres.
  barrel(paint,.227,.222,-.502,.315);
  barrel(alloy,.233,.233,-.509,-.452);
  barrel(ceramic,.23,.23,-.447,-.428);
  barrel(alloy,.227,.227,.223,.322);
  intake(alloy,.123,.207,-.922,-.67);
  intake(ceramic,.207,.214,-.67,-.62);
  intake(steel,.214,.214,-.62,-.463);
  intake(alloy,.219,.219,-.595,-.543);
  intake(ceramic,.112,.112,-.938,-.92);
  intake(rim,.093,.092,-.943,-.932);
  nose.add(steel,new T.TorusGeometry(.054,.006,6,24).translate(0,0,-.944));
  nose.finish();
  sleeve(alloy,.205,.19,.285,.587);
  sleeve(ceramic,.19,.198,.587,.665);
  sleeve(steel,.19,.152,.665,.752);
  sleeve(light,.16,.165,.739,.759);
  for(let i=0;i<12;i++){
    const a=i*PI/6;
    tail.add(steel,new T.BoxGeometry(.021,.019,.264).rotateX(.056).translate(0,.198,.455).rotateZ(a));
  }
  tail.finish();
  // A quarter-turn lock cams home onto the extended thrust sleeve.
  const signal=new T.MeshBasicMaterial();
  const race=hull(lock.add);
  race(steel,.233,.235,-.04,.04);
  race(signal,.237,.237,-.018,.018);
  for(let i=0;i<8;i++){
    const a=i*PI/4;
    lock.add(alloy,new T.BoxGeometry(.103,.027,.108).translate(0,.233,0).rotateZ(a));
    lock.add(ceramic,new T.BoxGeometry(.033,.012,.075).translate(0,.25,.021).rotateZ(a));
  }
  lock.finish();
  // The entire bell, including the extraction rings and the plume, pivots
  // about the throat. The spherical joint keeps the throat sealed at trim.
  exhaust.add(alloy,new T.SphereGeometry(.163,24,12));
  nozzle(collar,.163,.206,.75,.98);
  nozzle(steel,.208,.21,.97,1);
  nozzle(alloy,.182,.182,.999,1.002);
  nozzle(core,.113,.113,1.002,1.005);
  exhaust.add(plasma,new T.TorusGeometry(.151,.012,6,32).translate(0,0,1.01-pivot));
  exhaust.add(plasma,new T.TorusGeometry(.068,.005,6,32).translate(0,0,1.013-pivot));
  exhaust.add(collar,new T.TorusGeometry(.123,.009,6,32).translate(0,0,1.011-pivot));
  for(let i=0;i<16;i++){
    const a=i*PI/8;
    exhaust.add(steel,new T.BoxGeometry(.025,.04,.013).translate(0,.181,1.005-pivot).rotateZ(a));
    exhaust.add(collar,new T.BoxGeometry(.017,.033,.017).translate(0,.182,1.007-pivot).rotateZ(a));
    exhaust.add(ceramic,new T.BoxGeometry(.028,.021,.19).rotateX(-.2).translate(0,.186,.879-pivot).rotateZ(a));
  }
  for(const angle of [-1.05,-.61,.61,1.05]){
    exhaust.add(paint,new T.BoxGeometry(.078,.019,.125).rotateX(-.2).translate(0,.2,.87-pivot).rotateZ(angle));
    add(steel,new T.CylinderGeometry(.012,.012,.78,8).rotateX(PI/2).translate(0,.225,-.104).rotateZ(angle));
    for(const z of [-.395,-.198,.087]){
      const clamp=new T.CylinderGeometry(.019,.019,.027,10).rotateX(PI/2);
      add(ceramic,clamp.translate(0,.225,z).rotateZ(angle));
    }
  }
  exhaust.finish();
  add(ceramic,new T.BoxGeometry(.086,.035,.55).translate(0,.216,-.104));
  add(light,new T.BoxGeometry(.024,.008,.482).translate(0,.235,-.106));
  finish();
  // Front and rear trim ports ride on matching radial guides. Keep their
  // order identical to systems.ports, which also drives the audio.
  const nozzles=[];
  for(const [axis,z] of [[up,-.36],[down,-.36],[out,-.36],[out,.479],[up,.479],[down,.479]]){
    const port=mount(z>0?aft:root,'Attitude port'),outlet=hardware(port);
    const origin=V(0,0,z);
    cone(alloy,origin,axis,.085,.07,.235,outlet.add);
    cone(steel,origin.addScaledVector(axis,.235),axis,.056,.065,.04,outlet.add);
    const ignition=new T.MeshBasicMaterial();
    cone(ignition,origin.addScaledVector(axis,.04),axis,.052,.052,.003,outlet.add);
    outlet.finish();
    const jet=plume(port,origin,axis,.055);
    nozzles.push((power,t,ready)=>{
      port.position.copy(axis).multiplyScalar((ready-1)*.094);
      ignition.color.setRGB(.023+power,.14+power*2.4,.34+power*4.);
      jet(power,t);
    });
  }
  // Each gullwing hatch rolls up from the sidepod then folds in against
  // the cockpit. The two runners stay below its hinge through the stroke.
  const bracket=hardware(hinge);
  bracket.add(alloy,new T.CylinderGeometry(.03,.03,.91,16).rotateX(PI/2));
  for(const z of [-.34,.34]){
    // Seat both hinge ends into a gusset on the body, including where
    // the cooling duct slopes down toward the rear axle.
    bracket.add(steel,new T.BoxGeometry(.306,.043,.112)
      .rotateZ(side*.827).translate(-side*.099,-.109,z));
    bracket.add(alloy,new T.CylinderGeometry(.045,.045,.247,16).rotateX(PI/2).translate(0,0,z));
  }
  bracket.finish();
  const cover=hardware(door);
  cover.add(paint,new T.BoxGeometry(.03,.31,.972).translate(0,-.155,0));
  cover.add(alloy,new T.BoxGeometry(.022,.264,.911).translate(-side*.017,-.153,0));
  cover.add(ceramic,new T.BoxGeometry(.041,.027,.97).translate(0,-.296,0));
  cover.add(light,new T.BoxGeometry(.057,.01,.79).translate(0,-.27,0));
  for(const z of [-.34,.34]){
    cover.add(alloy,new T.CylinderGeometry(.049,.049,.218,16).rotateX(PI/2).translate(0,0,z));
    for(const end of [-1,1]){
      cover.add(ceramic,new T.CylinderGeometry(.052,.052,.032,16).rotateX(PI/2).translate(0,0,z+end*.086));
    }
  }
  for(let i=0;i<6;i++){
    cover.add(ceramic,new T.BoxGeometry(.055,.081,.018).rotateX(.45).translate(0,-.162,.12+i*.047));
  }
  cover.finish();
  const stages=[];
  for(let i=0;i<3;i++){
    const slide=mount(arm,'Rail slide'),parts=hardware(slide);
    for(const z of [-.25,.22]){
      parts.add(i===1?steel:alloy,new T.BoxGeometry(.31,.127-i*.024,.195-i*.038).translate(side*.155,0,z));
      parts.add(ceramic,new T.BoxGeometry(.04,.14-i*.024,.205-i*.038).translate(side*.283,0,z));
      parts.add(light,new T.BoxGeometry(.23,.011,.032).translate(side*.14,.064-i*.012,z));
    }
    parts.finish();
    stages.push(slide);
  }

  const main=plume(bell,V(0,0,1.01-pivot),back,.185);
  const retro=plume(forward,V(0,0,-.95),front,.103,true);
  return (c,t)=>{
    bay.visible=c.jets>0;
    if(!bay.visible)return;
    // One reversible stroke. Stagger the lid, carriage, sleeves, lock
    // and verniers. Seeking to any point reconstructs every joint.
    const phase=c.jets;
    const hatch=smoothstep(phase,0,.26),travel=smoothstep(phase,.18,.66);
    const lift=smoothstep(phase,.41,.76),extend=smoothstep(phase,.55,.88);
    const seated=smoothstep(phase,.82,.99),ready=smoothstep(phase,.84,1);
    hinge.position.set(side*(.515+.269*smoothstep(phase,0,.12)),.405+.203*hatch,.624);
    door.rotation.z=side*3.86*hatch;
    const dx=.035+.772*travel,dy=.282*lift;
    const base=.354+.146*smoothstep(phase,.14,.394);
    const height=.337+.058*travel;
    root.position.set(side*(base+dx),height+dy,.624+.201*lift);
    arm.position.set(side*base,height,root.position.z);
    arm.rotation.z=side*Math.atan2(dy,dx);
    const span=Math.max(0,Math.hypot(dx,dy)-.31);
    stages[1].position.x=side*Math.min(.275,span);
    stages[2].position.x=side*span;
    forward.position.z=.45*(1-smoothstep(phase,.52,.82));
    aft.position.z=-.605*(1-extend);
    ring.position.z=.168+.146*seated;
    ring.rotation.z=side*seated*PI/2;
    signal.color.setRGB(2.5-2.43*seated,.35+1.65*seated,.025+3.97*seated);
    const trim=c.air&&!c.capture?ready:0;
    bell.rotation.set(.195*trim*(c.jetY??0),-.195*trim*(c.jetX??0),0);
      const burn=c.air?c.thrust:0;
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

export function createOrbitalKit(model,color){
  const kit=new T.Group();
  kit.name='Orbital flight kit';
  model.add(kit);
  const alloy=material(0x324660,.71,.27),ceramic=material(0xd8e4ed,.28,.22);
  const light=new T.MeshBasicMaterial({color:new T.Color(.07,2,4)});
  const paint=material(color,.27,.21),panels=[],jets=[];
  for(const side of [-1,1]){
    panels.push(shell(kit,side,alloy,ceramic,light));
    jets.push(pod(kit,side,paint,alloy,ceramic,light));
  }
  return (c,t)=>{
    model.userData.thrusters=c.jets>0;
    kit.visible=c.canopy>0||c.jets>0;
    if(!kit.visible)return;
    for(const pose of panels)pose(c.canopy);
    for(const pose of jets)pose(c,t);
  };
}
