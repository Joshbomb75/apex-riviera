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
  leaf.position.set(side*.45,.73,-.03);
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
  finish();
  // First lift out of the side rails, then sweep over the driver.
  return amount=>{
    leaf.visible=amount>0;
    const lift=smoothstep(amount,0,.63);
    leaf.scale.set(.2+.8*smoothstep(amount,.19,.99),.015+.985*lift,1);
    leaf.position.y=.54+.19*lift;
    leaf.rotation.z=-side*(1-smoothstep(amount,.27,1))*.72;
  };
}

function pod(kit,side,paint,alloy,ceramic,light){
  const root=new T.Group(),arm=new T.Group();
  kit.add(root,arm);
  const {add,finish}=assembly(root);
  const steel=material(0x94acc7,.83,.22);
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
  function hull(mat,r1,r2,z1,z2){cone(mat,V(0,0,z1),back,r1,r2,z2-z1)}
  hull(alloy,.123,.211,-.922,-.67);
  hull(ceramic,.211,.214,-.67,-.62);
  hull(paint,.215,.21,-.62,.315);
  hull(alloy,.214,.19,.315,.587);
  hull(ceramic,.19,.198,.587,.665);
  hull(steel,.19,.152,.665,.752);
  hull(light,.16,.165,.752,.775);
  hull(collar,.163,.206,.775,.98);
  hull(steel,.208,.21,.97,1);
  // Recessed accelerator rings keep the nacelle readable at idle. The
  // inner emitter and extraction ring respond to delivered thrust.
  hull(alloy,.182,.182,.999,1.002);
  hull(core,.113,.113,1.002,1.005);
  add(plasma,new T.TorusGeometry(.151,.012,6,32).translate(0,0,1.01));
  add(plasma,new T.TorusGeometry(.068,.005,6,32).translate(0,0,1.013));
  add(collar,new T.TorusGeometry(.123,.009,6,32).translate(0,0,1.011));
  for(let i=0;i<16;i++){
    const a=i*PI/8;
    add(steel,new T.BoxGeometry(.025,.04,.013).translate(0,.181,1.005).rotateZ(a));
    add(collar,new T.BoxGeometry(.017,.033,.017).translate(0,.182,1.007).rotateZ(a));
  }
  hull(ceramic,.112,.112,-.938,-.92);
  hull(rim,.093,.092,-.943,-.932);
  add(steel,new T.TorusGeometry(.054,.006,6,24).translate(0,0,-.944));
  hull(ceramic,.214,.214,.222,.258);
  hull(ceramic,.214,.214,.279,.294);
  hull(alloy,.218,.218,-.583,-.523);
  for(let i=0;i<12;i++){
    const a=i*PI/6;
    add(steel,new T.BoxGeometry(.021,.019,.28).translate(0,.2,.46).rotateX(-.068).rotateZ(a));
    add(ceramic,new T.BoxGeometry(.028,.021,.191).rotateX(-.19).translate(0,.186,.879).rotateZ(a));
  }
  for(const angle of [-1.05,-.61,.61,1.05]){
    const tube=new T.CylinderGeometry(.012,.012,.853,8).rotateX(PI/2);
    add(steel,tube.translate(0,.217,-.104).rotateZ(angle));
    for(const z of [-.453,-.198,.087,.242]){
      const clamp=new T.CylinderGeometry(.019,.019,.027,10).rotateX(PI/2);
      add(ceramic,clamp.translate(0,.217,z).rotateZ(angle));
    }
    add(paint,new T.BoxGeometry(.078,.019,.125).translate(0,.2,.87).rotateZ(angle));
  }
  // Retract the manoeuvring ports below the outer skin until the pods
  // have cleared the wheels. The paired side jets help read the turn.
  const ports=new T.Group(),nozzles=[];
  root.add(ports);
  const outlets=assembly(ports);
  for(const [axis,z] of [[up,-.425],[down,-.425],[out,-.425],[out,.425],[up,.425],[down,.425]]){
    const origin=V(0,0,z);
    cone(alloy,origin,axis,.09,.077,.235,outlets.add);
    cone(steel,origin.addScaledVector(axis,.235),axis,.056,.065,.04,outlets.add);
    const ignition=new T.MeshBasicMaterial();
    cone(ignition,origin.addScaledVector(axis,.04),axis,.052,.052,.003,outlets.add);
    const jet=plume(ports,origin,axis,.055);
    nozzles.push((power,t)=>{
      ignition.color.setRGB(.023+power,.14+power*2.4,.34+power*4.);
      jet(power,t);
    });
  }
  outlets.finish();
  add(ceramic,new T.BoxGeometry(.085,.045,1.05).translate(0,.2,-.099));
  add(light,new T.BoxGeometry(.024,.008,.715).translate(0,.224,-.028));
  finish();
  const supports=assembly(arm);
  for(const z of [-.25,.22]){
    supports.add(alloy,new T.BoxGeometry(.78,.13,.19).translate(side*.39,0,z));
    supports.add(steel,new T.BoxGeometry(.46,.1,.16).translate(side*.82,0,z));
    supports.add(light,new T.BoxGeometry(.47,.014,.06).translate(side*.46,.07,z));
  }
  supports.finish();
  arm.position.set(side*.5,.475,.683);
  const main=plume(root,V(0,0,1.01),back,.185);
  const retro=plume(root,V(0,0,-.95),front,.103,true);
  return (c,t)=>{
    root.visible=arm.visible=c.jets>0;
    if(!root.visible)return;
    const open=smoothstep(c.jets,0,.67),lift=smoothstep(c.jets,.29,1);
    const dx=.197+.61*open,dy=.202*lift;
    root.position.set(side*(.5+dx),.475+dy,.684+.141*lift);
    root.scale.set(.2+.8*open,.2+.8*open,.42+.58*lift);
    const spread=.63+.37*smoothstep(c.jets,.71,1);
    ports.scale.set(spread,spread,1);
    arm.scale.x=Math.hypot(dx,dy);
    arm.rotation.z=side*Math.atan2(dy,dx);
    const burn=c.air?c.thrust:0;
    const power=Math.sqrt(burn)*(.92+.08*sin(t*111));
    core.color.setRGB(.008+power,.067+3*power,.18+6*power);
    plasma.color.setRGB(.038+.49*power,.47+1.16*power,1.45+3.5*power);
    collar.emissive.setRGB(.015+.023*power,.037+.16*power,.085+.71*power);
    rim.color.setRGB(.4+3.55*c.reverse,.043+.72*c.reverse,.012+.13*c.reverse);
    main(burn,t);
    retro(c.reverse,t);
    const powerSplit=manifold(c,side);
    nozzles.forEach((fire,i)=>fire(powerSplit[i],t+.019*i));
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
