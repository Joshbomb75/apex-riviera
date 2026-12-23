import {speedUnit} from '../speed.js';
// Pressure shell, wheel skirts and twin pump jets. Each pose comes from the
// sampled car, never from a running tween, so replay can seek through a dive.
import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {shell,pressureCycle} from '../orbit/canopy.js';
import {serviceLine} from '../service-lines.js';
import {createWheel} from '../wheel.js';
import {random} from './base.js';
import {cavitation} from './hydrodynamics.js';
import {diveCue} from './race.js';

const {sin,cos,PI,round,abs}=Math;
const {smoothstep,clamp}=T.MathUtils;
const alloy=0x354862,seal=0x0d192a,ceramic=0xdce6e7,steel=0x879eb3;
const strip=new T.Color(.06,1.8,2.35);
// Shared hinge stations for the bay journals, links and pump feet.
const stations=[.095,.694],locks=[.222,.636],pivot=.467,armLength=.482,centre=.53;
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

// A carrier follows the upright (steer, camber and travel), never the
// wheel spindle. The stationary crown is part of the road car. Four
// shells park concentrically inside it; none translate through the tyre.
function fairing(kit,mounts,model,side,front,color){
  const key=(front?'F':'R')+(side<0?'L':'R');
  let body,upright;
  const half=front?.154:.196;
  const crown=new T.Group(),carrier=new T.Group();
  crown.name=key+' cassette';
  carrier.name=key+' fairing';
  mounts.add(crown);
  kit.add(carrier);

  const sweep=(parts,col,profile,start,end,n=18)=>{
    parts.add(col,skin(profile,n,([x,r],u)=>{
      const a=start+(end-start)*u;
      return [side*x,r*cos(a),r*sin(a)];
    }),col===strip);
  };
  const hub=batch(crown);
  // The axle head projects 12 mm beyond the rim. A labyrinth seal and
  // a flanged bearing support the overlapping cheeks behind the hub cap.
  for(const [x,r,d,col] of [[.032,.064,.034,seal],[.049,.111,.008,alloy],
    [.056,.097,.007,steel],[.062,.088,.006,seal],[.067,.06,.006,color],[.071,.035,.007,alloy]]){
    hub.add(col,new T.CylinderGeometry(r,r,d,32).rotateZ(PI/2).translate(side*(half+x),0,0));
  }
  for(let i=0;i<8;i++){
    hub.add(steel,new T.CylinderGeometry(.006,.006,.005,6).rotateZ(PI/2)
      .translate(side*(half+.066),.076,0).rotateX(i*PI/4));
  }
  const h=half+.041;
  const hood=(col,profile,start=-.513,end=.513,n=18)=>sweep(hub,col,profile,start,end,n);
  // The inner bead stops short of the wheel carrier and rear diffuser.
  hood(seal,[[half+.006,.079],[half+.006,.345],[half-.005,.364],[-half+.018,.364]]);
  hood(color,[[h,.085],[h,.328],[h-.003,.375],[h-.013,.392],
    [h-.034,.399],[-half+.028,.399],[-half+.014,.396]]);
  hood(alloy,[[h+.001,.088],[h+.005,.175],[h+.001,.278]],-.17,.17);
  hood(steel,[[h+.002,.292],[h+.001,.31]]);
  hood(seal,[[h-.048,.4],[-half+.05,.4]],-.083,.083,5);
  for(const d of [-1,1]){
    hood(alloy,[[h+.002,.115],[h+.002,.323],[h-.002,.376],[h-.013,.394],
      [h-.034,.401],[-half+.014,.401]],d*.464,d*.515,3);
    hood(steel,[[h-.052,.402],[-half+.042,.402]],d*.418,d*.432,2);
  }
  hub.finish();

  const panels=[];
  for(const dir of [-1,1])for(const end of [false,true]){
    const leaf=new T.Group();
    leaf.name=key+' skirt shutter';
    carrier.add(leaf);
    const parts=batch(leaf);
    // Radial and axial steps leave a separate track for every leaf on
    // both sides of the crown. The tyre's maximum rolling radius is .36.
    const lane=(dir>0?2:0)+(end?0:1);
    const x=half+.012+.006*lane,r=.37+.0065*lane;
    const arc=(col,profile,a=0,b=.938,n=16)=>sweep(parts,col,profile,dir*a,dir*b,n);
    arc(color,[[x,.079],[x,.324],[x-.002,r-.019],[x-.009,r-.006],[x-.023,r],
      [-half+.019,r],[-half+.014,r-.001]]);
    arc(alloy,[[x+.001,.081],[x+.001,.148]]);
    arc(ceramic,[[x+.001,.158],[x+.001,.179]]);
    arc(seal,[[x+.001,.271],[x+.001,.292]]);
    arc(steel,[[x+.001,.094],[x+.001,.322],[x-.001,r-.019],
      [x-.008,r-.005],[x-.023,r+.001],[-half+.014,r+.001]],.891,.938,2);
    if(end){
      arc(strip,[[x+.002,.276],[x+.002,.287]],.137,.869);
      arc(strip,[[x-.04,r+.0015],[x-.051,r+.0015]],.119,.85);
      for(let i=0;i<4;i++){
        const a=.297+i*.119;
        arc(seal,[[x-.067,r+.001],[-half+.048,r+.001]],a,a+.047,2);
      }
    }
    parts.finish();
    panels.push({leaf,dir,end});
  }
  return amount=>{
    // Garage keeps the moving cassettes when the body underneath changes.
    const current=model.userData.chassisRoot?.()??model;
    if(body!==current){
      body=current;
      upright=body.getObjectByName(key+' upright');
    }
    crown.position.copy(upright.position);
    crown.quaternion.copy(upright.quaternion);
    carrier.visible=amount>0;
    if(!carrier.visible)return;
    carrier.position.copy(upright.position);
    carrier.quaternion.copy(upright.quaternion);
    // The terminal shutter pulls its follower through the last half of
    // travel. Their trailing edges overlap even at full deployment.
    const first=smoothstep(amount,.22,1),tip=smoothstep(amount,0,.74);
    for(const {leaf,dir,end} of panels){
      // The leading rear shutter has a shorter hard stop to clear
      // the venturi floor even at maximum compression and camber.
      const travel=!front&&dir<0 ? .755 : .907;
      leaf.rotation.x=dir*(-.469+travel*first+(end?travel*tip:0));
    }
  };
}

// Air entrained at the nozzle breaks up into a narrow, turbulent wake. The
// analytic swirl, expansion, buoyancy and lifetime all rewind with the clock.
function wakeGeometry(side){
  const geo=new T.BufferGeometry(),n=608;
  const seeds=[],rand=random(5907+side);
  for(let i=0;i<n;i++)seeds.push(i/n,rand(),rand());
  geo.setAttribute('position',new T.Float32BufferAttribute(seeds,3));
  return geo;
}

// The two seed fields are identical on every hull. Keep the buffers local
// to one renderer and leave power, trim and cavitation per nozzle.
function wake(parent,side,wakes){
  if(!wakes.has(side))wakes.set(side,wakeGeometry(side));
  const geo=wakes.get(side);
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
  bubbles.position.z=.308;
  parent.add(bubbles);
  return (c,t,power)=>{
    bubbles.visible=!!c.air;
    uniforms.clock.value=t+side*.371;
    uniforms.power.value=power;
    uniforms.vapor.value=cavitation(c);
    uniforms.trim.value.set(-.065*c.jetX,-.075*c.jetY);
  };
}

// Permanent, hollow cooling body. Front and rear bulkheads bracket the
// lateral opening. Its roof carries the mirror foot and the outer hinge.
// All coordinates in this module are metres in the chassis frame.
function bay(mounts,side,color){
  const housing=new T.Group(),hatch=new T.Group();
  housing.name='Pump bay housing';
  hatch.name='Pump bay hatch';
  mounts.add(housing,hatch);
  const shell=batch(housing),door=batch(hatch);
  const box=(w,h,d,x,y,z)=>new T.BoxGeometry(w,h,d).translate(side*x,y,z);
  const tube=(r,l,x,y,z,n=16)=>new T.CylinderGeometry(r,r,l,n).rotateX(PI/2).translate(side*x,y,z);
  const plate=(parts,col,profile,z0,z1,steps=1)=>{
    parts.add(col,skin(profile,steps,([x,y],u)=>[side*x,y,z0+(z1-z0)*u]),col===strip);
  };
  // Stepped coaming above the floor fences, recessed seal and backing.
  plate(shell,alloy,[[.33,.096],[.79,.097],[.829,.146],[.828,.194],[.414,.194],
    [.411,.589],[.419,.62],[.36,.636],[.33,.096]],-.196,1.269);
  plate(shell,color,[[.362,.591],[.382,.646],[.482,.663],[.676,.658],[.787,.648],
    [.852,.63],[.865,.609],[.824,.601],[.413,.601],[.362,.591]],-.194,1.274);
  plate(shell,ceramic,[[.769,.651],[.791,.648],[.818,.641]],-.194,1.274);
  plate(shell,seal,[[.457,.664],[.516,.665],[.535,.663]],.066,1.216);
  for(let i=0;i<7;i++){
    const z=.176+.132*i;
    shell.add(seal,box(.191,.012,.062,.649,.655,z));
    shell.add(steel,box(.182,.009,.013,.649,.664,z+.024));
  }
  // The forward carbon return joins the tub under the mirror foot.
  shell.add(alloy,skin([[.285,.136],[.349,.181],[.377,.466],[.365,.577],[.311,.543],[.285,.136]],
    10,([x,y],u)=>[side*(x+.043*u),y-.022*(1-u),-.471+.308*u]));
  // Taper from the stern back into the engine cover. A bridge links the
  // aft half of the cooling deck to the centre spine behind the driver.
  shell.add(color,skin([[.17,.56],[.356,.656],[.437,.655],[.399,.585],[.174,.315],[.17,.56]],
    16,([x,y],u)=>[side*x,y-.03*u*u,.692+u*.58]));
  // Sculpted intake face and truncated tail. Keep the inner surfaces
  // planar so even the full-length pump can travel straight through.
  for(const aft of [false,true]){
    const d=aft?1:-1,z=aft?1.255:-.164;
    shell.add(seal,box(.45,.416,.038,.637,.399,z+d*.019));
    const outline=[[.359,.592],[.395,.644],[.488,.664],[.673,.659],[.813,.645],
      [.861,.62],[.904,.566],[.926,.43],[.91,.291],[.842,.21],[.74,.167],
      [.408,.154],[.375,.211],[.359,.592]];
    const ring=(col,a,b,start,end)=>{
      shell.add(col,skin(outline,4,([x,y],u)=>{
        const f=a+u*(b-a);
        return [side*(.627+(x-.627)*f),.408+(y-.408)*f,z+d*(start+u*(end-start))];
      }));
    };
    ring(color,1,.925,.007,.064);
    ring(ceramic,.925,.872,.064,.067);
    ring(alloy,.872,.786,.067,.046);
    shell.add(seal,box(.376,.308,.031,.63,.415,z+d*.047));
    for(let i=0;i<9;i++){
      shell.add(alloy,box(.011,.296,.014,.463+i*.041,.417,z+d*.066));
    }
    for(let i=0;i<4;i++){
      shell.add(steel,box(.355,.004,.007,.627,.325+i*.057,z+d*.073));
    }
  }
  // Coaxial journals rise from the bay floor into the lower arm bearings.
  for(const z of stations){
    shell.add(steel,new T.CylinderGeometry(.033,.044,.009,16).translate(side*pivot,.1985,z));
  }
  // Mirror foot, hatch hinge journals and a recessed sill. The moving
  // hinge rotates around this fixed pin, with alternating bearing sleeves.
  shell.add(alloy,tube(.014,1.415,.893,.632,.543));
  for(const z of [-.061,.384,.835,1.166]){
    shell.add(alloy,box(.073,.031,.058,.853,.631,z));
    shell.add(steel,tube(.023,.056,.893,.632,z));
    for(const dz of [-.053,.053])door.add(alloy,tube(.022,.041,0,0,z+dz));
  }
  shell.add(steel,new T.CylinderGeometry(.036,.037,.022,16).translate(side*.617,.66,-.132));
  shell.finish();
  // Convex door shell, machined inner ribs and a narrow seal along the
  // sill. The arms travel below the closed door rather than through it.
  const panel=(col,profile,a=-.159,b=1.248)=>plate(door,col,profile,a,b);
  const section=[[0,-.023],[.019,-.038],[.051,-.115],[.061,-.21],[.052,-.281],
    [.029,-.343],[.008,-.35],[-.009,-.333],[.018,-.258],[.022,-.14],
    [-.009,-.052],[0,-.023]];
  panel(color,section);
  const cheek=new T.Shape(section.map(([x,y])=>new T.Vector2(side*x,y)));
  for(const z of [-.159,1.248])door.add(alloy,new T.ShapeGeometry(cheek).translate(0,0,z));
  panel(steel,[[.026,-.346],[.009,-.353],[-.01,-.338]]);
  panel(alloy,[[.019,-.258],[.014,-.228],[.018,-.143]],-.138,1.202);
  panel(seal,[[.052,-.111],[.058,-.154],[.063,-.211],[.057,-.259]],-.132,1.161);
  panel(ceramic,[[.052,-.285],[.046,-.302]],-.124,1.168);
  panel(strip,[[.061,-.249],[.062,-.234]],-.126,1.179);
  // Direction marks on the leading end of the service cover.
  for(let i=0;i<3;i++){
    door.add(i===0?ceramic:steel,skin([[.065,-.194],[.062,-.163],[.059,-.136]],4,
      ([x,y],u)=>[side*x,y,-.057+.053*i+.026*u-1.1*abs(y+.163)]));
  }
  for(let i=0;i<5;i++){
    const z=.752+i*.072;
    door.add(alloy,box(.009,.087,.033,.063,-.175,z));
    door.add(steel,box(.012,.087,.007,.068,-.175,z-.015));
  }
  for(const z of [-.107,.116,.392,.668,.942,1.186]){
    door.add(steel,box(.018,.232,.014,.005,-.182,z));
    for(const y of [-.078,-.298]){
      door.add(alloy,new T.CylinderGeometry(.009,.009,.009,6).rotateZ(PI/2)
        .translate(side*(y<-.1?.046:.037),y,z));
    }
  }
  // Set the service ports flush into the convex section. A witness
  // stripe follows the upper contour and ends before the louvres.
  panel(alloy,[[.026,-.049],[.037,-.075],[.042,-.089]],-.126,1.175);
  panel(ceramic,[[.029,-.055],[.032,-.061]],-.122,.753);
  for(let j=0;j<4;j++){
    const z=.292+j*.055;
    door.add(j===0?ceramic:steel,skin([[.06,-.157],[.064,-.192],[.065,-.206]],3,
      ([x,y],u)=>[side*x,y,z+u*.022-.63*(y+.157)]));
  }
  for(const z of locks){
    door.add(alloy,box(.014,.062,.084,.069,-.226,z));
    door.add(steel,box(.005,.036,.053,.078,-.226,z));
    for(const s of [-1,1]){
      door.add(ceramic,box(.004,.011,.009,.078,-.226,z+s*.034));
    }
  }
  door.finish();
  hatch.position.set(side*.893,.632,0);
  return jets=>{
    const open=smoothstep(jets,0,.256)*(1-smoothstep(jets,.74,.909));
    hatch.rotation.z=side*1.563*open;
  };
}

// A pair of identical, equal-length folding linkages runs in the narrow
// channel between the floor and the lower door seal. The elbows sweep aft
// as the pump retracts. Two separated links keep the pump exactly parallel.
function yoke(kit,side){
  const frame=new T.Group(),arms=[];
  frame.name='Pump yoke';
  kit.add(frame);
  const span=armLength;
  for(const at of stations){
    const inner=new T.Group(),outer=new T.Group();
    inner.name='Inboard swing arm';
    outer.name='Outboard swing arm';
    frame.add(inner,outer);
    const fore=batch(inner),aft=batch(outer);
    for(const [parts,y] of [[fore,.215],[aft,.24]]){
      if(parts===aft){
        // Recess the line in the upper arm, preserving the outer
        // bearing height and the gap under the pump bosses.
        parts.add(alloy,new T.BoxGeometry(span,.009,.067).translate(side*span/2,y-.005,0));
        for(const d of [-1,1]){
          parts.add(seal,new T.BoxGeometry(span,.01,.018).translate(side*span/2,y+.0045,d*.0245));
          const x=side*(span/2+d*(span/2-.05));
          parts.add(steel,new T.BoxGeometry(.02,.012,.031).translate(x,y+.005,0));
        }
      }else parts.add(alloy,new T.BoxGeometry(span,.019,.067).translate(side*span/2,y,0));
      for(const dz of [-.026,.026]){
        parts.add(steel,new T.BoxGeometry(.387,.022,.009).translate(side*span/2,y,dz));
      }
      if(parts===fore)parts.add(seal,new T.BoxGeometry(.345,.022,.029).translate(side*span/2,y,0));
      for(const x of [0,span]){
        parts.add(steel,new T.CylinderGeometry(.04,.04,.022,16).translate(side*x,y,0));
        parts.add(seal,new T.CylinderGeometry(.023,.023,.024,6).translate(side*x,y,0));
      }
    }
    fore.finish();
    aft.finish();
    inner.position.set(side*pivot,0,at);
    const line=serviceLine(outer,side*.06,side*(span-.06),.2455,0,.01,0x35e3fa);
    arms.push({inner,outer,at,line});
  }
  return x=>{
    const dx=(x-pivot)/2;
    const a=Math.acos(clamp(dx/span,0,1));
    for(const {inner,outer,at,line} of arms){
      line(a*1.93);
      inner.rotation.y=-side*a;
      outer.position.set(side*(pivot+dx),0,at+span*sin(a));
      outer.rotation.y=side*a;
    }
  };
}

// The foil folds down the outside of the pump. A short gimbal supports
// the pitch trunnion, so steering and pitch act on an already-open foil.
function hydroplane(pump,side,color){
  const vane=new T.Group();
  vane.name='Dive plane';
  vane.position.set(side*.19,.121,.01);
  pump.add(vane);
  const {add,finish}=batch(vane);
  const section=[[0,0],[.086,.018],[.24,.021],[.51,.015],[1,.002],[1,-.002],[.25,-.015],[.07,-.013],[0,0]];
  function foil(col,x1,x2){
    add(col,skin(section,4,([z,y],u)=>{
      const q=x1+(x2-x1)*u;
      return [side*q*.294,y*(1-.34*q),-.275+q*.367+z*(.496-.274*q)];
    }),col===strip);
  }
  foil(color,0,.61);
  foil(alloy,.61,.848);
  foil(ceramic,.848,.937);
  foil(strip,.937,1);
  const tip=new T.Shape(section.map(([z,y])=>new T.Vector2(-(.092+.222*z),y*.66)));
  add(strip,new T.ShapeGeometry(tip).rotateY(PI/2).translate(side*.294,0,0),true);
  // The ball travels with the foil. Its fixed thrust face is on the
  // opposite side of the joint and tangent to the sphere at every trim.
  add(steel,new T.SphereGeometry(.034,18,12));
  add(steel,new T.CylinderGeometry(.023,.023,.531,16).rotateX(PI/2).translate(0,0,-.026));
  for(const z of [-.241,-.113,.132,.212]){
    add(alloy,new T.CylinderGeometry(.028,.028,.042,16).rotateX(PI/2).translate(0,0,z));
  }
  finish();
  return (c,ready)=>{
    const f=smoothstep(c.fins,0,1)*ready;
    vane.rotation.z=side*(-PI/2+(PI/2+.43)*f+.12*c.jetX*side*f);
    vane.rotation.x=f*(.21*c.jetY+side*.142*c.jetX);
  };
}

function waterjet(kit,mounts,side,color,wakes){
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
  // The entire pump fits behind the door, including inlet vanes and a
  // ball-mounted outlet. There is no telescoping through the stator.
  duct(seal,[[-.549,0],[-.601,.097],[-.649,.109]]);
  duct(steel,[[-.647,.108],[-.662,.115],[-.656,.124],[-.608,.137]]);
  duct(color,[[-.608,.137],[-.385,.154],[.059,.159],[.279,.153],[.384,.142]]);
  duct(ceramic,[[-.553,.144],[-.522,.148],[-.48,.15]]);
  duct(alloy,[[-.353,.156],[-.336,.157]]);
  duct(strip,[[-.329,.157],[-.317,.157]]);
  duct(alloy,[[.272,.154],[.282,.16],[.315,.16],[.379,.145]]);
  duct(steel,[[.35,.153],[.39,.147],[.403,.138],[.403,.126]]);
  duct(seal,[[.383,.129],[.411,.12],[.46,.096],[.481,.072],[.496,0]]);
  duct(alloy,[[.071,.126],[.127,.135],[.213,.121],[.267,.131]],tail.add);
  duct(steel,[[.255,.13],[.289,.132],[.298,.124],[.295,.109]],tail.add);
  duct(seal,[[.296,.11],[.118,.103],[.115,0]],tail.add);
  duct(strip,[[.228,.126],[.244,.131]],tail.add);
  duct(strip,[[.146,.102],[.163,.102]],tail.add);
  duct(steel,[[.135,.048],[.206,.053],[.266,.021],[.273,0]],blades.add);
  for(let i=0;i<7;i++){
    const x=(i-3)*.029;
    add(alloy,new T.BoxGeometry(.007,2*Math.sqrt(.107**2-x*x),.019).translate(x,0,-.643));
    blades.add(steel,new T.BoxGeometry(.029,.057,.009).rotateY(-.71)
      .translate(0,.069,.201).rotateZ(i*2*PI/7));
  }
  for(let i=0;i<12;i++){
    const angle=i*PI/6;
    tail.add(steel,new T.BoxGeometry(.021,.012,.122).rotateX(.117)
      .translate(0,.134,.151).rotateZ(angle));
    add(seal,new T.BoxGeometry(.012,.008,.09).translate(0,.157,.235).rotateZ(angle));
  }
  // Arm bosses and a transverse pitch bearing connect to actual mounting
  // points. Keep all ducts above the arm channel under the sidepod.
  for(const z of stations){
    add(alloy,new T.CylinderGeometry(.045,.039,.035,16).translate(0,-.148,z-centre));
    add(steel,new T.CylinderGeometry(.025,.025,.012,12).translate(0,-.164,z-centre));
  }
  add(alloy,new T.CylinderGeometry(.031,.031,.07,16).rotateZ(PI/2).translate(side*.121,.121,.01));
  add(seal,new T.BoxGeometry(.052,.017,.499).translate(0,.156,.003));
  add(strip,new T.BoxGeometry(.014,.012,.431).translate(0,.164,.003));
  // Brace the cantilever from the side once the bay has latched.
  // Each stay parks along the inboard side of the pump for retraction.
  const braces=[];
  for(const at of locks){
    const brace=new T.Group();
    brace.name='Locking swing arm';
    brace.position.set(-side*.18,-.016,at-centre);
    pump.add(brace);
    const stay=batch(brace);
    // A hollow ram swings across with its tip pulled in. Feed the
    // chrome piston into the socket only after the pump is square.
    const gland=(tint,a,b,r)=>{
      const profile=[[.0095,a],[r,a],[r,b],[.0095,b],[.0095,a]];
      stay.add(tint,new T.LatheGeometry(profile.map(p=>new T.Vector2(...p)),14).rotateX(PI/2));
    };
    gland(alloy,.016,.158,.0175);
    gland(steel,.158,.169,.018);
    gland(0xe8a154,.169,.175,.017);
    gland(alloy,.175,.18,.016);
    stay.add(ceramic,new T.BoxGeometry(.012,.003,.089).translate(0,.018,.1));
    stay.add(steel,new T.CylinderGeometry(.019,.019,.041,16));
    const shaft=new T.Group(),slider=batch(shaft);
    shaft.userData.lockRam=true;
    brace.add(shaft);
    slider.add(0xdcecff,new T.CylinderGeometry(.008,.008,.14,12).rotateX(PI/2).translate(0,0,.151));
    slider.add(steel,new T.CylinderGeometry(.011,.011,.016,12).rotateX(PI/2).translate(0,0,.214));
    slider.add(seal,new T.CylinderGeometry(.014,.014,.034,16).translate(0,0,.235));
    slider.finish();
    stay.finish();
    // Split clevis. The pin rotates in the gap between two cheeks.
    for(const d of [-1,1]){
      add(alloy,new T.BoxGeometry(.061,.01,.048).translate(-side*.165,-.016+d*.0255,at-centre));
    }
    braces.push({brace,shaft});
  }
  finish();
  tail.finish();
  blades.finish();
  nozzle.position.z=.389;
  const hatch=bay(mounts,side,color),spar=yoke(kit,side);
  const plane=hydroplane(pump,side,color),trail=wake(nozzle,side,wakes);
  return (c,t)=>{
    const j=c.jets;
    hatch(j);
    // Swing out only with the door fully open. Release the outboard
    // fins once clear and turn the braces into the closed door sockets.
    const x=.647+.756*smoothstep(j,.256,.74);
    const ready=smoothstep(j,.75,.979);
    const latch=smoothstep(j,.91,.975);
    for(const {brace,shaft} of braces){
      brace.rotation.y=-side*PI/2*latch;
      shaft.position.z=-.024*(1-smoothstep(j,.975,1));
    }
    spar(x);
    pump.position.set(side*x,.422,centre);
    const vibration=.014*clamp(c.thrust+c.reverse,0,1)*sin(c.impeller*7+side);
    nozzle.rotation.set(.135*clamp(c.jetY+vibration,-1,1)*ready,
      -.145*clamp(c.jetX-side*vibration,-1,1)*ready,0);
    rotor.rotation.z=side*c.impeller;
    plane(c,ready);
    trail(c,t,clamp(c.thrust+.62*c.reverse+.13*abs(c.jetX),0,1));
  };
}

export function createDiveKit(model,color,wakes=new Map()){
  const kit=new T.Group();
  kit.name='Borealis dive kit';
  const mounts=new T.Group();
  mounts.name='Borealis cassettes';
  model.add(kit,mounts);
  const rim=new T.MeshStandardMaterial({color:alloy,metalness:.72,roughness:.25});
  const collar=new T.MeshStandardMaterial({color:ceramic,metalness:.25,roughness:.3});
  const light=new T.MeshBasicMaterial({color:strip});
  const canopy=[],skirts=[],pumps=[];
  for(const side of [-1,1]){
    canopy.push(pressureCycle(shell(kit,side,rim,collar,light)));
    skirts.push(fairing(kit,mounts,model,side,true,color),fairing(kit,mounts,model,side,false,color));
    pumps.push(waterjet(kit,mounts,side,color,wakes));
  }
  return (c,t)=>{
    // Include raised pressure panels and outboard pump jets in the car's
    // motion envelope for both the shutter and temporal reconstruction.
    model.userData.thrusters=kit.visible=!!(c.canopy||c.jets||c.covers);
    for(const pose of canopy)pose(c.canopy);
    for(const pose of skirts)pose(c.covers);
    for(const pose of pumps)pose(c,t);
  };
}

// A depth sounder replaces the tachometer underwater. Keep actual depth and
// signed vertical velocity above the lower edge of the 16:9 cockpit crop.
export function divePage(ctx,c,speed,lap,settings){
  if(!c.air)return false;
  const depth=round(c.depth),climb=round(c.vertical),delta=c.targetDepth-c.depth;
  const mint='#41ffe0',dim='#a3cedd',black='#041420',alert='#ffc05b';
  const lane=c.route||c.selection||0;
  const route=['DIVE','ICE SLOT','CURRENT'][lane];
  const {pitch,steer}=diveCue(c);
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
  // The nose can point past the next bend. Keep the lateral correction
  // separate from the rise/dive tile, even with the screen HUD off.
  if(steer&&!c.aided&&!c.waterReverse&&c.vz<0)
    label(steer>0?'→':'←',269,59,54,alert);
  fill('#123043',10,77,242,151);
  fill('#123043',260,77,242,151);
  label(depth,131,182,108);
  label('DEPTH  M',131,218,32,dim);
  label((climb>0?'+':'')+climb,381,182,108,abs(delta)>5?alert:mint);
  label('VERT  M/S',381,218,32,dim);
  fill(abs(delta)>5?alert:mint,10,237,242,111);
  label(cue,131,309,49,black);
  label(speed,381,313,86);
  label((c.waterReverse||c.vz>0?'REV  ':'')+speedUnit(settings).toUpperCase(),381,348,28,dim);
  return true;
}

export function createDiveWheel(livery,mechanism){return createWheel(livery,divePage,undefined,mechanism)}
