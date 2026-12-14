// Pressure shell, wheel skirts and twin pump jets. Each pose comes from the
// sampled car, never from a running tween, so replay can seek through a dive.
import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {shell} from '../orbit/kit.js';
import {createWheel} from '../wheel.js';
import {random} from './base.js';
import {cavitation} from './hydrodynamics.js';
import {diveCue} from './race.js';

const {sin,cos,PI,round,abs}=Math;
const {smoothstep,clamp}=T.MathUtils;
const V=(...p)=>new T.Vector3(...p);
const alloy=0x354862,seal=0x0d192a,ceramic=0xdce6e7,steel=0x879eb3;
const strip=new T.Color(.06,1.8,2.35);
const body=new T.MeshStandardMaterial({vertexColors:true,metalness:.38,roughness:.26,side:T.DoubleSide});
const lamp=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide});

// One painted skin and one self-lit strip per moving assembly.
function batch(parent){
  const paint=[],lights=[];
  function add(color,geometry,lit=false){
    const geo=geometry;
    const n=geo.attributes.position.count,colors=new Float32Array(n*3);
    const tint=new T.Color(color);
    for(let i=0;i<n;i++)tint.toArray(colors,3*i);
    geo.setAttribute('color',new T.BufferAttribute(colors,3));
    geo.deleteAttribute('uv');
    (lit?lights:paint).push(geo);
  }
  function finish(){
    for(const [geos,mat] of [[paint,body],[lights,lamp]]){
      if(!geos.length)continue;
      const mesh=new T.Mesh(mergeGeometries(geos),mat);
      mesh.castShadow=mesh.receiveShadow=mat===body;
      parent.add(mesh);
      geos.forEach(g=>g.dispose());
    }
  }
  return {add,finish};
}

// Loft a section over a span. Material is two-sided for the hollow intakes
// and the open wheel wells. Use a continuous ring for smooth highlights.
function skin(section,steps,point){
  const p=[],index=[],span=section.length;
  for(let i=0;i<=steps;i++)for(let j=0;j<span;j++){
    p.push(...point(section[j],i/steps));
    const k=i*span+j;
    if(i*j)index.push(k-span-1,k-span,k,k-span-1,k,k-1);
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(p,3));
  g.setIndex(index);g.computeVertexNormals();
  return g;
}

function fairing(kit,model,side,front,color){
  // The upright follows steering and suspension travel, but not tyre spin.
  const key=(front?'F':'R')+(side<0?'L':'R');
  const upright=model.getObjectByName(key+' upright');
  const carrier=new T.Group();
  carrier.name=key+' fairing';
  kit.add(carrier);
  const half=front?.154:.196;
  const cap=new T.Group();
  carrier.add(cap);
  const hub=batch(cap);
  for(const [offset,r,d,col] of [[.026,.132,.04,alloy],[.05,.101,.012,steel],[.06,.077,.01,seal],[.067,.048,.011,strip]]){
    hub.add(col,new T.CylinderGeometry(r,r,d,24).rotateZ(PI/2).translate(side*(half+offset),0,0),col===strip);
  }
  for(let i=0;i<6;i++){
    hub.add(seal,new T.CylinderGeometry(.009,.009,.006,6).rotateZ(PI/2)
      .translate(side*(half+.056),.089,0).rotateX(i*PI/3));
  }
  hub.finish();
  // Two pairs of nested shutters slide out of a cassette above the hub.
  // Each sector retains its radius as the farther pair sweeps around the
  // axle. Leave 70 degrees of tread exposed for rolling on the slipway.
  const panels=[];
  for(const direction of [-1,1])for(const outer of [0,1]){
    const leaf=new T.Group();
    leaf.name=key+' skirt shutter';
    carrier.add(leaf);
    const {add,finish}=batch(leaf);
    const h=half+.016+.017*outer,r=.38+.013*outer;
    const arc=(col,profile,start=0,end=1.28,n=12)=>{
      add(col,skin(profile,n,([x,r],u)=>{
        const angle=direction*(start+(end-start)*u);
        return [side*x,r*cos(angle),r*sin(angle)];
      }),col===strip);
    };
    arc(color,[[h+.003,.108],[h+.006,.265],[h,.34],[h-.01,r-.025],
      [h-.04,r-.002],[.015,r],[-h+.042,r-.002],[-h+.018,r-.014],[-h,.33],[-h,.266]]);
    arc(seal,[[h+.008,.11],[h+.011,.17],[h+.009,.185]]);
    arc(ceramic,[[h+.011,.177],[h+.013,.207],[h+.011,.24]]);
    arc(steel,[[h+.009,.327],[h+.002,.35],[h-.022,r],[-h+.024,r+.003],[-h-.002,.339]],0,.04,2);
    arc(seal,[[h-.02,r+.002],[h-.071,r+.005]],.05,1.24);
    if(outer){
      arc(strip,[[h+.011,.31],[h+.006,.324]],.09,1.09);
      arc(strip,[[h-.039,r+.005],[h-.052,r+.007]],.08,.52);
      for(let i=0;i<4;i++){
        const a=.63+i*.137;
        arc(seal,[[h-.079,r+.004],[-h+.072,r+.004]],a,a+.057,2);
      }
    }
    finish();
    panels.push({leaf,direction,outer});
  }
  return amount=>{
    carrier.visible=amount>0;
    if(!carrier.visible)return;
    carrier.position.copy(upright.position);
    carrier.quaternion.copy(upright.quaternion);
    cap.position.x=-side*.116*(1-smoothstep(amount,0,.29));
    const tucked=1-smoothstep(amount,.09,.42);
    const sweep=smoothstep(amount,.36,1);
    for(const {leaf,direction,outer} of panels){
      leaf.position.set(-side*.075*tucked,-.116*tucked,0);
      leaf.rotation.x=direction*(1.25*outer*sweep-.62*tucked);
    }
  };
}

// Air entrained at the nozzle breaks up into a narrow, turbulent wake. The
// analytic swirl, expansion, buoyancy and lifetime all rewind with the clock.
function wake(parent,side){
  const geo=new T.BufferGeometry(),n=608;
  const seeds=[],rand=random(5907+side);
  for(let i=0;i<n;i++)seeds.push(i/n,rand(),rand());
  geo.setAttribute('position',new T.Float32BufferAttribute(seeds,3));
  const uniforms={clock:{value:0},power:{value:0},vapor:{value:0},trim:{value:new T.Vector2()}};
  const mat=new T.ShaderMaterial({
    uniforms,transparent:true,depthWrite:false,
    vertexShader:`
      uniform float clock,power,vapor;
      uniform vec2 trim;
      varying float alpha,ratio;
      void main(){
        float f=fract(position.x+clock*(1.2+.6*position.z));
        float a=position.y*6.28318+f*(3.+5.*vapor);
        float width=(.145+.29*f+.54*f*f*vapor)*sqrt(position.z);
        // Distinct impeller eddies merge as the wake slows. Larger
        // pockets rise faster and flatten as pressure drops.
        float size=pow(fract(position.y*13.+position.z*31.),2.);
        float swirl=a+f*(.85+.34*sin(clock*3.1+position.y*9.));
        vec3 p=vec3(width*cos(swirl),width*sin(swirl)+f*f*(.26+.49*size), f*(1.25+power*3.1+7.8*vapor));
        ratio=1.+size*(.22+.16*sin(27.*f+swirl));
        p.xy+=p.z*trim+f*f*vec2(sin(3.*clock+f*17.),cos(5.*clock+f*14.))*.51*vapor;
        vec4 view=modelViewMatrix*vec4(p,1.);
        float d=max(.01,-view.z);
        alpha=(.111+.23*power+.24*vapor)*(1.-f*f)*smoothstep(0.,.08,f)*(1.-smoothstep(8.,62.,d));
        gl_Position=projectionMatrix*view;
        gl_PointSize=clamp(projectionMatrix[1][1]*(3.+size*(11.+9.*vapor))/d,1.,16.);
      }`,
    fragmentShader:`
      varying float alpha,ratio;
      void main(){
        vec2 p=2.*gl_PointCoord-1.;
        p.y*=ratio;
        float r=dot(p,p);
        if(r>1.)discard;
        float gleam=smoothstep(.29,.86,-dot(p,vec2(.62,.78)))+.36*smoothstep(.35,.81,p.y);
        gl_FragColor=vec4(mix(vec3(.29,.69,.9),vec3(1.4,1.8,1.9),gleam),
          alpha*(.12+.64*r+.35*gleam)*(1.-smoothstep(.7,1.,r)));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const bubbles=new T.Points(geo,mat);
  bubbles.name='Waterjet wake';
  bubbles.frustumCulled=false;
  bubbles.position.z=.354;
  parent.add(bubbles);
  return (c,t,power)=>{
    bubbles.visible=!!c.air;
    uniforms.clock.value=t+side*.371;
    uniforms.power.value=power;
    uniforms.vapor.value=cavitation(c);
    uniforms.trim.value.set(-.065*c.jetX,-.075*c.jetY);
  };
}

function hydroplane(pod,side,color){
  const vane=new T.Group();
  vane.name='Dive plane';
  vane.position.set(side*.061,.194,-.151);
  pod.add(vane);
  const {add,finish}=batch(vane);
  // A swept foil with a knuckle on the pump crown. Stow it in a vertical
  // pocket alongside the impeller shaft and feather under fin load.
  const section=[[0,0],[.086,.027],[.24,.036],[.51,.03],[1,.004],[1,-.004],[.25,-.027],[.07,-.021],[0,0]];
  function foil(col,x1,x2){
    add(col,skin(section,5,([z,y],u)=>{
      const q=x1+(x2-x1)*u;
      return [side*q*.383,y*(1-.36*q),q*.54+z*(.667-.416*q)];
    }),col===strip);
  }
  foil(color,0,.69);
  foil(alloy,.69,.86);
  foil(ceramic,.86,.955);
  foil(strip,.955,1);
  add(steel,new T.CylinderGeometry(.039,.039,.699,16).rotateX(PI/2).translate(0,0,.33));
  for(const z of [.05,.42,.61]){
    add(alloy,new T.CylinderGeometry(.048,.048,.08,16).rotateX(PI/2).translate(0,0,z));
  }
  finish();
  return c=>{
    vane.visible=c.fins>0;
    const f=smoothstep(c.fins,0,1);
    vane.rotation.z=side*(-PI/2+(PI/2+.42)*f+.14*c.jetX*side*f);
    vane.rotation.x=f*(.24*c.jetY+side*.16*c.jetX);
  };
}

// A longitudinal hinge runs along the inboard lip of the pump bay. The
// hatch first lifts off its seal, swings clear and re-seats over the spars.
function bay(kit,side,color){
  const hatch=new T.Group();
  hatch.name='Pump bay hatch';
  kit.add(hatch);
  const {add,finish}=batch(hatch);
  const profile=[[0,0],[.13,.015],[.36,.01],[.46,-.023],[.485,-.071],
    [.48,-.104],[.452,-.112],[.425,-.068],[.35,-.028],[.08,-.032],[0,0]];
  const plate=(col,section)=>add(col,skin(section,18,([x,y],u)=>{
    const taper=1-.28*u*u;
    return [side*x*taper,y-.249*u*u,.02+u*1.22];
  }),col===strip);
  plate(color,profile);
  plate(alloy,[[.482,-.072],[.489,-.09],[.482,-.11],[.451,-.119]]);
  plate(strip,[[.4,.002],[.419,-.005]]);
  plate(seal,[[.012,-.023],[.31,-.036],[.413,-.065]]);
  for(const z of [.14,.54,.88,1.14]){
    const y=-.249*((z-.02)/1.22)**2;
    add(steel,new T.CylinderGeometry(.026,.026,.11,14).rotateX(PI/2).translate(0,y,z));
    add(alloy,new T.BoxGeometry(.28,.023,.032).translate(side*.158,y-.042,z));
  }
  finish();
  return jets=>{
    const lift=smoothstep(jets,0,.115)*(1-smoothstep(jets,.93,1));
    const angle=smoothstep(jets,.045,.304)*(1-smoothstep(jets,.71,.97));
    hatch.visible=jets>0;
    hatch.position.set(side*.414,.466+.164*lift,0);
    hatch.rotation.z=side*1.43*angle;
  };
}

// Two shrouded slide rails share a common axis. The moving section hides
// inside the fixed sleeve, leaving a short lap joint even at full stroke.
function rails(kit,side){
  const root=new T.Group(),slide=new T.Group();
  root.name='Pump yoke';
  root.add(slide);
  kit.add(root);
  const tube=batch(root),rod=batch(slide);
  for(const z of [.304,.85]){
    tube.add(alloy,new T.BoxGeometry(.478,.114,.125).translate(side*.239,0,z));
    tube.add(seal,new T.BoxGeometry(.061,.126,.14).translate(side*.45,0,z));
    tube.add(strip,new T.BoxGeometry(.226,.012,.024).translate(side*.307,.058,z));
    for(const end of [-1,1]){
      rod.add(steel,new T.CylinderGeometry(.025,.025,.536,12).rotateZ(PI/2)
        .translate(-side*.268,0,z+end*.032));
    }
    rod.add(alloy,new T.CylinderGeometry(.073,.073,.169,14).translate(-side*.134,0,z));
  }
  tube.finish();
  rod.finish();
  root.position.set(side*.355,.315,0);
  return (dx,dy)=>{
    root.visible=dx>.35;
    root.rotation.z=side*Math.atan2(dy,dx);
    slide.position.x=side*Math.hypot(dx,dy);
  };
}

function waterjet(kit,side,color){
  const pump=new T.Group(),nozzle=new T.Group(),rotor=new T.Group();
  pump.name=(side<0?'Port':'Starboard')+' waterjet';
  nozzle.name='Vector nozzle';
  rotor.name='Pump impeller';
  kit.add(pump);
  pump.add(nozzle);
  nozzle.add(rotor);
  const {add,finish}=batch(pump),tail=batch(nozzle),blades=batch(rotor);
  const duct=(col,profile,target=add)=>target(col,skin(profile,32,([z,r],u)=>
    [r*cos(2*PI*u),r*sin(2*PI*u),z]),col===strip);
  // Ram intake and stator grille. The exhaust bell sits on a spherical
  // swivel so the wake follows both pitch and yaw of the outlet.
  duct(seal,[[-.68,.09],[-.815,.143],[-.81,.158]]);
  duct(steel,[[-.811,.144],[-.825,.152],[-.818,.165],[-.756,.189]]);
  duct(color,[[-.756,.189],[-.46,.228],[.04,.231],[.4,.216],[.581,.193]]);
  duct(ceramic,[[-.622,.21],[-.581,.216],[-.54,.22]]);
  duct(steel,[[.55,.2],[.589,.202],[.611,.193],[.616,.169]]);
  duct(seal,[[.542,.157],[.641,.182],[.69,.164],[.75,.119]]);
  duct(alloy,[[.005,.183],[.096,.187],[.2,.16],[.294,.18]],tail.add);
  duct(steel,[[.287,.18],[.333,.18],[.341,.171],[.333,.145]],tail.add);
  duct(seal,[[.335,.146],[.126,.122],[.124,0]],tail.add);
  duct(strip,[[.266,.181],[.289,.185]],tail.add);
  duct(strip,[[.165,.125],[.283,.13]],tail.add);
  duct(steel,[[.1,.064],[.206,.067],[.307,.021],[.319,0]],blades.add);
  for(let i=0;i<7;i++){
    const x=(i-3)*.036;
    add(alloy,new T.BoxGeometry(.009,2*Math.sqrt(.148**2-x*x),.025).translate(x,0,-.805));
    blades.add(steel,new T.BoxGeometry(.04,.091,.012).rotateY(-.71)
      .translate(0,.082,.246).rotateZ(i*2*PI/7));
  }
  for(let i=0;i<12;i++){
    const a=i*PI/6;
    tail.add(steel,new T.BoxGeometry(.029,.018,.19).rotateX(.143).translate(0,.184,.071).rotateZ(a));
  }
  for(const y of [-.06,.06]){
    add(seal,new T.BoxGeometry(.028,.048,.87).translate(side*.218,y,-.046));
    add(strip,new T.BoxGeometry(.015,.018,.63).translate(side*.231,y,-.14));
  }
  finish();
  tail.finish();
  blades.finish();
  const hatch=bay(kit,side,color),spar=rails(kit,side);
  const plane=hydroplane(pump,side,color),trail=wake(nozzle,side);
  return (c,t)=>{
    const j=c.jets;
    hatch(j);
    const spread=smoothstep(j,.19,.82),lift=smoothstep(j,.41,.87);
    const dx=.066+.836*spread,dy=.015+.238*lift;
    spar(dx,dy);
    pump.visible=j>.19;
    if(!pump.visible)return;
    pump.position.set(side*(.355+dx),.315+dy,.579+.067*lift);
    nozzle.position.z=.345+.295*smoothstep(j,.52,1);
    nozzle.rotation.set(.135*c.jetY,-.145*c.jetX,0);
    rotor.rotation.z=side*c.impeller;
    plane(c);
    trail(c,t,clamp(c.thrust+.62*c.reverse+.13*abs(c.jetX),0,1));
  };
}

export function createDiveKit(model,color){
  const kit=new T.Group();
  kit.name='Borealis dive kit';
  model.add(kit);
  const rim=new T.MeshStandardMaterial({color:alloy,metalness:.72,roughness:.25});
  const collar=new T.MeshStandardMaterial({color:ceramic,metalness:.25,roughness:.3});
  const light=new T.MeshBasicMaterial({color:strip});
  const canopy=[],skirts=[],pumps=[];
  for(const side of [-1,1]){
    canopy.push(shell(kit,side,rim,collar,light));
    skirts.push(fairing(kit,model,side,true,color),fairing(kit,model,side,false,color));
    pumps.push(waterjet(kit,side,color));
  }
  return (c,t)=>{
    // Include raised pressure panels and outboard pump jets in the car's
    // motion envelope for both the shutter and temporal reconstruction.
    model.userData.thrusters=kit.visible=!!(c.canopy||c.jets||c.covers);
    if(!kit.visible)return;
    for(const pose of canopy)pose(c.canopy);
    for(const pose of skirts)pose(c.covers);
    for(const pose of pumps)pose(c,t);
  };
}

// A depth sounder replaces the tachometer underwater. Keep actual depth and
// signed vertical velocity above the lower edge of the 16:9 cockpit crop.
export function divePage(ctx,c,speed,lap){
  if(!c.air)return false;
  const depth=round(c.depth),climb=round(c.vertical),delta=c.targetDepth-c.depth;
  const mint='#41ffe0',dim='#a3cedd',black='#041420',alert='#ffc05b';
  const lane=c.route||c.selection||0;
  const route=['DIVE','ICE SLOT','CURRENT'][lane];
  const {pitch}=diveCue(c);
  const cue=c.capture?'EXIT':pitch<0?'↓ DIVE':pitch>0?'↑ RISE':'LEVEL';
  function fill(color,x,y,w,h){
    ctx.fillStyle=color;
    ctx.fillRect(x,y,w,h);
  }
  function label(s,x,y,size,color='#fff'){
    ctx.font='900 '+size+'px Arial, sans-serif';
    ctx.fillStyle=color;
    ctx.textAlign='center';
    ctx.fillText(s,x,y);
  }
  fill(black,0,0,512,360);
  fill(mint,10,9,492,6);
  label(route,130,61,41,lane===2?alert:mint);
  label('LAP '+lap,394,61,39,dim);
  fill('#123043',10,77,242,151);
  fill('#123043',260,77,242,151);
  label(depth,131,182,108);
  label('DEPTH  M',131,218,32,dim);
  label((climb>0?'+':'')+climb,381,182,108,abs(delta)>5?alert:mint);
  label('VERT  M/S',381,218,32,dim);
  fill(abs(delta)>5?alert:mint,10,237,242,111);
  label(cue,131,309,49,black);
  label(speed,381,313,86);
  label('KM/H',381,348,28,dim);
  return true;
}

export function createDiveWheel(livery){return createWheel(livery,divePage)}
