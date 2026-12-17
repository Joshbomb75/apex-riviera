import {landmarks} from './landmarks.js';
import {terminal} from './terminal.js';
import {quarters} from './quarters.js';
import {spaceport,portPosition} from './spaceport.js';
import {salvage} from './salvage.js';
import * as T from 'three';
import {guidanceRails,guideSection} from './guides.js';
import {coilLength,railSpacing} from './dock.js';
import {photovoltaicWing,instrumentBus,trackingDish,relays,relayPose} from './hardware.js';
import {bank,distance,launch,dock,length,ring,sample,gates,width,stationBends,flightBends} from './course.js';

const {PI,cos,sin,abs}=Math,half=width/2,tau=PI*2;
const V=(...p)=>new T.Vector3(...p);
const ceramic=0xe2e8f3,blue=0x354866,steel=0x899ab2,ink=0x192436,amber=0xff6120;
const ice=0x55f8ff,gold=0xff9824;
const zAxis=V(0,0,1);
const std=(color,metalness=.42,roughness=.39)=>new T.MeshStandardMaterial({color,metalness,roughness});

// Tangents of the deck also carry the bank through the pit buildings,
// safety barriers, start lights and lane markings.
function frame(s){
  const {x,z,yaw}=sample(s),a=bank(s),u=cos(a),v=sin(a),sn=sin(yaw),cs=cos(yaw);
  return (right=0,up=0,ahead=0)=>{
    const r=right*u+up*v;
    return V(x+r*cs-ahead*sn,up*u-right*v,z-r*sn-ahead*cs);
  };
}
function map(w,h,paint,repeat=false){
  const canvas=document.createElement('canvas');
  canvas.width=w;canvas.height=h;
  paint(canvas.getContext('2d'),w,h);
  const t=new T.CanvasTexture(canvas);
  t.colorSpace=T.SRGBColorSpace;t.anisotropy=8;
  if(repeat)t.wrapS=t.wrapT=T.RepeatWrapping;
  return t;
}

// One 8 m repeat, aligned with the rail sections that start at the dock.
// Filter the inlaid lights with the deck instead of resolving each raised
// emitter as an occasional full-bright sample near the horizon.
function launchLights(){
  const lights=map(768,256,(c,w,h)=>{
    c.fillStyle='#000';c.fillRect(0,0,w,h);
    c.setTransform(w/width,0,0,-h/8,w/2,h);
    c.strokeStyle='#fff';
    for(const side of [-1,1]){
      c.lineWidth=.22;
      c.beginPath();
      c.moveTo(side*8.93,0);c.lineTo(side*8.93,4);
      c.stroke();
      c.lineWidth=.23;
      c.beginPath();
      for(let j=0;j<3;j++){
        c.moveTo(side*8.4,2+j);c.lineTo(side*7.13,2.69+j);
      }
      c.stroke();
    }
  },true);
  lights.repeat.y=3;
  lights.offset.y=(length-dock)/8;
  return lights;
}

function deckFinish(){
  let seed=23847;
  const random=()=>{seed=(seed*16807)%2147483647;return seed/2147483647};
  const surface=map(1024,1024,(c,w,h)=>{
    c.fillStyle='#41495c';c.fillRect(0,0,w,h);
    for(let j=0;j<8;j++)for(let i=0;i<6;i++){
      const x=i*w/6,y=j*128;
      c.fillStyle='rgba(204,221,250,'+(.02+.075*random())+')';
      c.fillRect(x,y,170,127);
      c.fillStyle='#172131'; c.fillRect(x,y,1,128);
      c.fillStyle='#6f7885'; c.fillRect(x+1,y,1,128);
      c.fillStyle='#192432'; c.fillRect(x,y,171,1);
      c.fillStyle='#2c3647';
      for(const u of [6,163])for(const v of [7,121])c.fillRect(x+u,y+v,3,2);
    }
    for(let i=0;i<125000;i++){
      c.fillStyle=random()<.5?'#e9f4ff0f':'#13162618';
      c.fillRect(random()*w,random()*h,1,random()*12);
    }
    for(const x of [96,928,319,705]){
      c.fillStyle='#f6fcff'; c.fillRect(x,0,3,h);
      c.fillStyle='#0b1c2f';
      for(let y=0;y<h;y+=128)c.fillRect(x+6,y,3,74);
    }
    for(const x of [33,991]){
      c.fillStyle='#17212f'; c.fillRect(x-18,0,36,h);
      c.fillStyle='#808b9f';
      for(let y=0;y<h;y+=8)c.fillRect(x-13,y,26,3);
    }
    for(const x of [0,256,512,768,1024]){
      c.fillStyle='#bdcde2'; c.fillRect(x-3,0,6,120);
      for(let i=0;i<12;i++)c.fillRect(x-5,200+i*10,10,3);
      c.fillStyle='#ffffff';c.fillRect(x-2,340,4,48);
    }
    // Recessed inspection covers, tie-downs and hazard paint sit outside
    // the wheel paths on the two deck shoulders.
    for(const x of [72,952])for(let j=0;j<8;j++){
      const y=j*128+53;
      c.fillStyle='#101927';c.fillRect(x-13,y-16,26,38);
      c.fillStyle='#808b9f';c.fillRect(x-12,y-15,24,35);
      c.fillStyle='#353f52';c.fillRect(x-11,y-14,22,34);
      c.fillStyle='#1b2435';c.fillRect(x-7,y-4,14,13);
      c.fillStyle='#a9b6c2';c.fillRect(x-5,y+1,10,3);
      c.fillStyle=j%4?'#cbd8e1':'#ff8633';
      for(let i=0;i<4;i++)c.fillRect(x-11,y+28+6*i,22,3);
    }
    for(const x of [512,320,704])for(const sign of [-1,1]){
      c.fillStyle='#0a122609';
      for(let i=0;i<50;i++)c.fillRect(x+sign*(24+random()*22),random()*h,1,random()*300);
    }
  },true);
  const mat=std(0xffffff,.46,.425);
  const [left,arc,last]=stationBends;
  const fromDock=s=>(s-dock).toFixed(3);
  mat.map=surface;
  mat.emissiveMap=launchLights();
  mat.emissive.setScalar(2.8);
  // Near the guide rails light spills onto brushed metal. Around the
  // acceleration notch the reflections taper towards the centre lane.
  mat.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>',`
      #include <emissivemap_fragment>
      // The deck texture repeats every 24 m. Keep the two rows of 0.5 m
      // squares on the last metre only. Integrate the alternating colours
      // over each pixel using the triangular integral of the square wave.
      vec2 metres=vMapUv*24.;
      vec2 span=max(fwidth(metres),vec2(.00001));
      vec2 lo=metres-.5*span,hi=metres+.5*span;
      // Dampen the grazing reflection across the station shoulders.
      // Restore the original finish before the grid and chequers.
      float sheen=mix(.30,1.,smoothstep(-120.,-80.,metres.y));
      if(lo.y<0.&&hi.y>-1.){
        float a=max(-1.,lo.y),b=min(0.,hi.y);
        float coverage=clamp((b-a)/span.y,0.,1.);
        float column=(abs(fract(lo.x)-.5)-abs(fract(hi.x)-.5))/span.x;
        float row=(abs(a+.5)-abs(b+.5))/span.y;
        float white=clamp(.5*(coverage+column*row),0.,coverage);
        diffuseColor.rgb*=1.-coverage;
        diffuseColor.rgb+=vec3(.761,.807,.896)*white+vec3(.010,.018,.037)*(coverage-white);
        // Matte paint keeps the chequers readable under the sun's reflection.
        // Filter the finish and its sheen over the same pixel footprint.
        roughnessFactor=mix(roughnessFactor,.94,coverage);
        metalnessFactor*=1.-coverage;
        sheen-=.55*coverage;
      }
      // Keep the cyan-to-amber launch cue, fading to the deck when a
      // pixel spans a whole bank of arrows. No hard cut at a camera range.
      vec3 lamp=mix(vec3(.091,.939,1.),vec3(1.,.314,.018),step(179.,metres.y));
      float zone=step(68.,metres.y)*(1.-step(286.,metres.y));
      totalEmissiveRadiance*=lamp*zone*(1.-smoothstep(1.,8.,span.y));
      // Recess three magnetic guides into the capture plate. Warm is
      // port, cool is starboard, white runs down the centre. Integrate
      // the short ticks with their gaps as they shrink towards the dock.
      float capture=metres.y+${(length-dock).toFixed(5)};
      float offset=metres.x-12.;
      float centre=abs(offset);
      float spacing=${railSpacing.toFixed(4)};
      float rail=min(centre,abs(centre-spacing));
      float glow=exp(-rail*3.4);
      float ticks=mix(.5,1.-smoothstep(.16,.32,abs(fract(capture/8.)-.5)),
        1.-smoothstep(1.,5.,span.y));
      float band=1.-smoothstep(.062,.15,abs(rail-.26));
      vec3 tint=centre<.5*spacing ? vec3(.78,.91,1.) :
        (offset<0. ? vec3(1.,.38,.046) : vec3(.039,.75,1.));
      float guide=1.-smoothstep(${(coilLength-26).toFixed(3)},${coilLength.toFixed(3)},capture);
      diffuseColor.rgb*=1.-guide*.52*(1.-smoothstep(.32,.48,rail));
      totalEmissiveRadiance+=guide*tint*(.24*glow+.94*band*(.21+ticks));
      float lane=min(vMapUv.x,1.-vMapUv.x);
      // Low indirect light from the trusses over each bank. Aim the
      // broadest pools at the shoulders under the strips. The bridge
      // and the straight through the timing line stay open to space.
      float induction=smoothstep(${fromDock(left.start-47)},${fromDock(left.start)},capture)*
        (1.-smoothstep(${fromDock(left.end)},${fromDock(left.end+38)},capture));
      float hall=smoothstep(${fromDock(last.start-45)},${fromDock(last.start)},capture)*
        (1.-smoothstep(${fromDock(last.end-30)},${fromDock(last.end+8)},capture));
      float gallery=smoothstep(${fromDock(arc.start-28)},${fromDock(arc.start+21)},capture)*
        (1.-smoothstep(${fromDock(arc.end-79)},${fromDock(arc.end)},capture));
      vec3 spill=vec3(.082,.032,.008)*(hall+induction)+vec3(.008,.039,.079)*gallery;
      totalEmissiveRadiance+=spill*(.22+.65*exp(-abs(lane-.123)*8.));
      float pool=pow(max(.0,sin(18.849556*vMapUv.y)),4.);
      float bounce=exp(-lane*24.);
      totalEmissiveRadiance+=vec3(.019,.125,.22)*bounce*(.47+.53*pool);
      totalEmissiveRadiance+=vec3(.13,.045,.009)*pool*exp(-abs(lane-.063)*42.);
    `).replace('#include <lights_physical_fragment>',`
      #include <lights_physical_fragment>
      // Reduce specular intensity on the paint even at grazing angles.
      material.specularColor*=sheen;
      material.specularF90*=sheen;
    `);
  };
  return mat;
}

function ribbon(scene,x1,x2,y,mat,columns=1){
  const pos=[],uv=[],indices=[];
  // A full-width diagonal cuts across a twisting plane as the bank
  // changes. Sample at 2 m across the driving surface to follow the tyres.
  const n=Math.ceil((length+launch-dock)/2),stride=columns+1;
  for(let i=0;i<=n;i++){
    const s=dock+i*(length+launch-dock)/n,f=frame(s);
    for(let j=0;j<=columns;j++){
      const u=j/columns;
      pos.push(...f(x1+(x2-x1)*u,y).toArray());
      uv.push(u,(s-length)/24);
      if(i&&j){
        const k=i*stride+j;
        indices.push(k-stride-1,k-stride,k-1,k-stride,k,k-1);
      }
    }
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  g.setIndex(indices);g.computeVertexNormals();
  const m=new T.Mesh(g,mat);
  m.name='Magnetic deck';m.receiveShadow=true;
  scene.add(m);
}

// Static truss parts share geometry. Keep separate batches per section so
// a mirror or a shadow frustum need not submit the entire orbital complex.
function framework(scene){
  const cube=new T.BoxGeometry(1,1,1);
  const metal=std(0xffffff),light=new T.MeshBasicMaterial({color:new T.Color(2.8,2.8,2.8)});
  // Measure each exposed box face in metres using its instance transform.
  // Engrave face plates and edge seams directly in the existing material,
  // filtering each recess out once it falls below pixel size.
  metal.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec4 plate;\n'+shader.vertexShader.replace('#include <uv_vertex>',`
      #include <uv_vertex>
      vec3 dims=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
      vec2 faceSize=abs(normal.x)>.5?dims.zy:abs(normal.y)>.5?dims.xz:dims.xy;
      plate=vec4(uv*faceSize,faceSize);
    `);
    shader.fragmentShader='varying vec4 plate;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 scale=plate.zw/max(vec2(1.),floor(plate.zw*.39+.5));
      vec2 sd=abs(fract(plate.xy/scale+.5)-.5)*scale;
      float edge=min(sd.x,sd.y);
      vec2 span=fwidth(plate.xy);
      float fade=(1.-smoothstep(.034,.151,max(span.x,span.y)))*smoothstep(.18,.64,min(scale.x,scale.y));
      float recess=1.-smoothstep(.017,.038,edge);
      float lip=1.-smoothstep(.006,.023,abs(edge-.053));
      float bolt=1.-smoothstep(.022,.043,length(sd-.129));
      diffuseColor.rgb*=1.-fade*(.68*recess+.66*bolt-.31*lip);
      diffuseColor.rgb+=vec3(.05,.061,.077)*lip*fade;
    `);
  };
  const dark=[],lit=[];
  function beam(a,b,w,h,color,glow=false,roll,normal){
    const obj=new T.Object3D();
    obj.position.copy(a).lerp(b,.5);
    const axis=b.clone().sub(a);
    obj.scale.set(w,h,axis.length());
    if(normal)obj.quaternion.setFromRotationMatrix(new T.Matrix4().lookAt(b,a,normal));
    else if(roll!==undefined){
      obj.rotation.set(-Math.asin(axis.y/axis.length()),Math.atan2(axis.x,axis.z),roll,'YXZ');
    }else if(abs(axis.y)<1e-6)obj.rotation.y=Math.atan2(axis.x,axis.z);
    else obj.quaternion.setFromUnitVectors(zAxis,axis.normalize());
    obj.updateMatrix();
    (glow?lit:dark).push([obj.matrix,new T.Color(color)]);
  }
  function block(p,x,y,z,color,glow=false){
    const d=V(0,0,z*.5);
    beam(p.clone().sub(d),p.clone().add(d),x,y,color,glow);
  }
  function finish(shadow=true){
    for(const batch of [lit,dark]){
      if(!batch.length)continue;
      const m=new T.InstancedMesh(cube,batch===lit?light:metal,batch.length);
      m.name='Station steelwork';
      m.castShadow=m.receiveShadow=shadow&&batch===dark;
      batch.forEach(([matrix,color],i)=>{m.setMatrixAt(i,matrix);m.setColorAt(i,color)});
      scene.add(m);
      batch.length=0;
    }
  }
  return {beam,block,finish};
}

function lettering(scene){
  const cache=new Map(),plane=new T.PlaneGeometry();
  return (label,position,yaw,w,h,accent='#50f6fc',roll=0)=>{
    if(!cache.has(label)){
      const countdown=typeof label==='number';
      const texture=map(countdown?256:768,countdown?160:128,(c,p,q)=>{
        c.fillStyle='#111c2c';c.fillRect(0,0,p,q);
        c.fillStyle=accent;
        if(countdown){
          c.fillRect(0,0,p,19);
          c.font='900 125px sans-serif';c.textAlign='center';
          c.fillStyle='#fff';c.fillText(String(label),p/2,137,p-20);
          return;
        }
        for(let i=0;i<6;i++){
          c.fillRect(9+i*9,8,4,90);
          c.fillRect(p-9-i*9,8,4,90);
        }
        c.fillRect(0,q-7,p,7);
        c.font='italic 900 78px sans-serif';c.textAlign='center';
        c.fillStyle='#f4f8fe';c.fillText(label,p*.5,85,p-136);
      });
      cache.set(label,new T.MeshBasicMaterial({map:texture}));
    }
    const m=new T.Mesh(plane,cache.get(label));
    m.name=typeof label==='number'?label+' m to turn':label;m.position.copy(position);m.scale.set(w,h,1);
    m.rotation.set(0,yaw,roll,'YXZ');
    scene.add(m);
  };
}

function decks(scene,structure,sign,quality){
  const {beam,finish}=structure;
  ribbon(scene,-half,half,0,deckFinish(),12);
  for(const side of [-1,1]){
    const x=side*(half-.33);
    ribbon(scene,x-.11,x+.11,.018,new T.MeshBasicMaterial({color:ice}));
    const x2=side*(half-.89);
    ribbon(scene,x2-.052,x2+.052,.016,new T.MeshBasicMaterial({color:0xff8844}));
  }
  const end=length+launch;
  for(let s=dock,i=0;s<end;s+=8,i++){
    const n=Math.min(end,s+8);
    const f=frame(s),g=frame(n),m=frame(s+4);
    const rail=(a,b,w,h,c,lit=false)=>beam(a,b,w,h,c,lit,bank((s+n)/2));
    const open=s<dock+coilLength||s>end-72;
    const beforeTurn=s>ring-275&&s<ring||
      s>stationBends[2].start-310&&s<stationBends[2].start;
    const doorSlot=s<length+portPosition+1.7&&n>length+portPosition-1.7;
    beam(f(0,-1.43),g(0,-1.43),30,2.08,i%5===0?steel:ink,false,bank(s+4));
    for(const side of [-1,1]){
      const X=(x,y)=>f(x*side,y),Y=(x,y)=>g(x*side,y);
      const nudge=d=>side*d;
      if(!doorSlot)rail(X(13,.14),Y(13,.14),1.59,.31,ceramic);
      rail(X(14.5,-.45),Y(14.5,-.45),1.7,1.4,blue);
      rail(X(15,-1.96),Y(15,-1.96),1.57,.69,steel);
      if(!open&&!doorSlot){
        rail(X(12.88,.64),Y(12.88,.64),1.46,.87,i%4===0?amber:ceramic);
        rail(X(12.48,1.17),Y(12.48,1.17),.64,.19,ink);
        rail(X(12.29,1.29),Y(12.29,1.29),.14,.105,ice,true);
        rail(X(14.1,1),Y(14.1,1),.71,1.6,steel);
        rail(X(13.72,1.85),Y(13.72,1.85),.32,.13,blue);
        if(quality>=2){
          // A pair of recessed coolant conduits run beneath the light
          // rail. Leave the centre of the deck clear even at peak bank.
          rail(X(12.14,.68),Y(12.14,.68),.11,.41,ink);
          rail(X(12.07,.59),Y(12.07,.59),.09,.107,steel);
          rail(X(12.07,.74),Y(12.07,.74),.09,.063,amber);
          for(const fp of [f,m]){
            const v=(x,y)=>fp(nudge(x),y);
            beam(v(12.05,.41),v(12.05,.92),.14,.27,blue);
            beam(v(12.13,.88),v(12.34,1.14),.18,.27,steel);
          }
          rail(X(13.33,1.72),Y(13.33,1.72),.083,.14,ceramic);
          beam(X(13.31,.94),X(13.31,1.78),.15,.25,blue);
        }
      }
      if(i%2===0){
        const y=open?.52:beforeTurn?1.96:2.4;
        beam(X(13.17,open?.2:1),X(13.17,y+.22),.52,1.21,blue);
        beam(X(13.17,y+.21),X(13.17,y+.38),.58,.94,open?gold:ice,true);
      }
      if(open){
        const lamp=side<0?gold:ice;
        beam(f(10*side,.035),m(10*side,.035),.25,.024,lamp,true);
        for(let j=0;j<4&&s+j*2+1.63<=n;j++){
          const q=frame(s+j*2+.62),r=frame(s+j*2+1.63);
          beam(q(7*side,.022),r(5.2*side,.022),.34,.016,ceramic);
        }
      }
    }
    if(i%18===17)finish();
  }
  finish();
  function arch(s,label,accent=false){
    const f=frame(s),{yaw}=sample(s);
    for(const side of [-1,1]){
      const p=(x,y)=>f(x*side,y);
      beam(p(15,-1),p(15,8.8),1.62,2.7,blue);
      beam(p(14,-1),p(14,7.7),.46,2.98,ceramic);
      beam(p(13.68,2.2),p(13.68,7.42),.17,2,accent?gold:ice,true);
      beam(p(15,8.1),p(10,12.6),1.9,2.8,steel);
      beam(p(13.64,7.45),p(9.18,11.26),.44,.54,ink);
      beam(p(13.53,7.35),p(9.15,11.04),.15,.25,ice,true);
      beam(p(16,-2),p(16,3),1.2,4.47,ink);
      beam(p(16,3),p(15,6),.89,1.76,amber);
      beam(p(10,12.4),p(0,12.4),3.2,1.95,ceramic);
      beam(p(10,11.21),p(0,11.21),.84,.48,ink);
      if(quality>=2){
        // Cross ties and ribbing on the angled gantry shoulders.
        for(let j=0;j<6;j++){
          const d=j*.7;
          beam(p(13.76-d,7.6+d),p(14.72-d,8.63+d),.18,.22,ceramic);
          beam(p(9.3-1.47*j,11.36),p(9.3-1.47*j,12.92),.24,3.42,blue);
        }
        beam(p(13.46,3.8),p(13.46,5.4),.35,2.51,ink);
        for(let j=0;j<5;j++)beam(p(13.22,4+j*.29),p(13.6,4+j*.29),.127,1.88,steel);
      }
      beam(p(9.22,10.92),p(2,10.92),.72,.21,accent?gold:ice,true);
    }
    if(label)sign(label,f(0,11.84,-1.96),yaw,16,2.66,accent?'#ff872a':'#64eafc',-bank(s));
  }
  terminal(structure,frame,sign,quality);
  arch(dock+coilLength+7,'CAPTURE',true);
  arch(ring-244,'TURN  01',true);
  arch(length,'APEX  /  01');
  arch(length+89,'SEAL');
  arch(length+189,'DEPLOY');
  sign('LAUNCH',frame(portPosition)(0,20,-4.46),0,17.9,2.98,'#ff872a');
  finish();
}


// One instanced draw for an entire string of chase lights. Time comes
// from the race clock, so cycling the replay restores every lamp phase.
export function chaseLights(scene,shape,lamps,speed,period,duty){
  const lights=new T.InstancedMesh(shape,new T.MeshBasicMaterial(),lamps.length);
  lights.name='Sequenced landing lights';
  const transform=new T.Matrix4(),shade=new T.Color();
  lamps.forEach(({p},i)=>lights.setMatrixAt(i,transform.makeTranslation(p.x,p.y,p.z)));
  scene.add(lights);
  function update(t){
    for(let i=0;i<lamps.length;i++){
      const {phase,color}=lamps[i];
      const x=T.MathUtils.euclideanModulo(phase-t*speed,period);
      const gain=T.MathUtils.smoothstep(x,0,period*.055)*
        (1.-T.MathUtils.smoothstep(x,duty,duty+period*.101));
      lights.setColorAt(i,shade.copy(color).multiplyScalar(.08+.92*gain));
    }
    lights.instanceColor.needsUpdate=true;
  }
  update(0);
  return update;
}

// The two docking pylons sit outside the full capture envelope. The
// beacons illuminate in sequence from the edge towards the wheel locks.
function approach(scene,structure,sign){
  const {beam,finish}=structure,rows=[];
  const bulb=new T.BoxGeometry(.58,.24,1.93);
  const hot=new T.Color(.23,2.2,3.37);
  for(const [s,inbound] of [[dock,true],[length+launch,false]]){
    const f=frame(s),dir=inbound?1:-1;
    for(const side of [-1,1]){
      const point=(x,y,d=0)=>f(side*x,y,d*dir);
      const h=inbound?21:6.4;
      beam(point(17,-3),point(17,h),3.7,6.8,blue);
      beam(point(19,-4),point(19,h-2),2.4,4.9,steel);
      beam(point(17,h-2),point(17,h+.5),4.1,7.2,ceramic);
      beam(point(17,h+.5),point(17,h+.91),3.6,6.9,gold,true);
      beam(point(15,1),point(15,h-2),.41,2.71,ink);
      beam(point(14.66,1.4),point(14.66,h-2),.28,1.4,ice,true);
      beam(point(18,-5),point(23,3,13),2.17,2.87,steel);
      beam(point(22,2,11),point(22,-6,45),2.85,2.85,blue);
      beam(point(22,1,12),point(14,-4,12),1.32,1.6,steel);
      beam(point(22,1,12),point(18,h-2),1.63,1.65,ceramic);
      // Inward-facing illuminated arrows, placed on both outside faces.
      for(let y=2;y<h-2;y+=4){
        for(const delta of [-1,1]){
          beam(point(15.88,y,-3.53),point(17.94,y+delta*1.36,-3.53),.42,.63,gold,true);
        }
      }
      for(let d=0;d<(inbound?coilLength:60);d+=4){
        rows.push({p:point(12.97,.43,d),phase:d*dir,color:hot});
      }
    }
    beam(f(-16,-2.1),f(16,-2.1),4.1,3.75,ink);
    beam(f(-12,-1.4,-2.14),f(12,-1.4,-2.14),.54,.45,ice,true);
    if(inbound){
      beam(f(-17,19),f(17,19),2.9,2.4,steel);
      beam(f(-17,17.6),f(17,17.6),1.23,.33,ice,true);
      sign('DOCK   02',f(0,19,-1.53),sample(s).yaw,24,3.94,'#ff7135');
    }
  }
  finish();
  return chaseLights(scene,bulb,rows,51,24,11);
}

function solarArray(){
  // A complete string of octagonal cells per hinged module. Texture
  // mipmaps integrate the fine collector fingers and welds at distance.
  const texture=map(512,512,(c,w,h)=>{
    c.fillStyle='#080f24';c.fillRect(0,0,w,h);
    const fill=c.createLinearGradient(0,0,w,h);
    fill.addColorStop(0,'#343784');fill.addColorStop(.29,'#18519a');
    fill.addColorStop(.73,'#293781');fill.addColorStop(1,'#5c498a');
    for(let i=0;i<8;i++)for(let j=0;j<8;j++){
      const x=i*64,y=j*64;
      c.fillStyle=fill;c.beginPath();
      for(const [u,v] of [[2,8],[8,2],[56,2],[62,8],[62,56],[56,62],[8,62],[2,56]])c.lineTo(x+u,y+v);
      c.closePath();c.fill();
      c.fillStyle=(i*31+19*j)%13<4?'#7ecfff26':'#0003312e';
      c.fillRect(x+3,y+3,58,58);
      c.fillStyle='#b1cefc34';
      for(let k=8;k<62;k+=4)c.fillRect(x+k,y+3,1,58);
      for(const k of [18,46]){
        c.fillStyle='#b5d1f36b';c.fillRect(x+2,y+k,60,1);
        c.fillStyle='#df954e';c.fillRect(x-5,y+k,10,2);
      }
    }
    c.fillStyle='#aebfd2';
    for(const i of [0,508]){
      c.fillRect(i,0,4,h);c.fillRect(0,i,w,4);
    }
    c.fillStyle='#d18a43';
    c.fillRect(254,0,4,h);c.fillRect(0,254,w,4);
  });
  const mat=std(0xffffff,.4,.25);
  mat.vertexColors=true;
  mat.map=mat.emissiveMap=texture;mat.emissive.setScalar(.28);
  // Thin cover glass develops a violet edge at grazing angles.
  mat.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
      float film=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),2.);
      outgoingLight+=film*mix(vec3(.076,.048,.32),vec3(.018,.21,.4),vMapUv.y);
      #include <opaque_fragment>
    `);
  };
  return mat;
}

function habitat(scene,structure,cells,quality){
  const {beam,block,finish}=structure;
  const panel=photovoltaicWing(36,88,.72,2,4);
  const brass=0xe0995e;
  function spine(x,y,z,span){
    block(V(x,y,z),span,7,8,steel);
    block(V(x,y+5,z),span,3,4,blue);
    for(let i=-span/2;i<span/2;i+=20){
      for(const side of [-1,1]){
        beam(V(x+i,y-5,z+4*side),V(x+i+20,y+5,z+4*side),1.35,1.6,ceramic);
        beam(V(x+i,y+5,z+4*side),V(x+i+20,y-5,z+4*side),1.35,1.6,ceramic);
      }
      block(V(x+i,y,z),2,13,14,blue);
      block(V(x+i,y+7,z),2,1,9,ice,true);
      // Exposed rails, copper busbars and driver-side cable junctions.
      for(const side of [-1,1]){
        block(V(x+i+10,y-3.7,z+side*5.64),20,.48,.46,steel);
        block(V(x+i+10,y+3.7,z+side*5.64),20,.72,.5,blue);
        block(V(x+i+10,y+2.78,z+side*5.74),20,.29,.24,amber);
        block(V(x+i,y,z+side*7.06),1.46,4,.47,ink);
        block(V(x+i,y,z+side*7.39),.62,2.15,.25,steel);
      }
    }
  }
  spine(510,-11,147,1040);
  spine(350,-11,376,720);
  beam(V(710,-11,376),V(766,-108,376),10,12,blue);
  for(const [x,z] of [[151,575],[485,679]]){
    beam(V(x,-23,376),V(x,-23,z),12,11,blue);
    beam(V(x,-17,376),V(x,-17,z),2,1,steel);
  }
  block(V(870,-108,393),294,9,188,blue);
  finish(false);
  for(const [x,y,z,span] of [[268,-85,22,330],[370,-25,246,326],[206,34,448,260],
    [-246,28,204,300],[1280,-79,147,280],[310,-154,-273,270]]){
    spine(x,y,z,span);
    const panels=new T.InstancedMesh(panel,cells,2*Math.floor(span/43));
    panels.name='Photovoltaic wings';
    const transform=new T.Matrix4().makeRotationX(.16);
    let count=0;
    for(let i=0;i<Math.floor(span/43);i++){
      const u=x+(i+.5)*43-span*.5;
      if(abs(u)<51||abs(620-u)<51)continue;
      for(const side of [-1,1]){
        panels.setMatrixAt(count++,transform.setPosition(u,y+side*50,z+side*8));
        for(const dy of [6,50,94])block(V(u,y+dy*side,z+dy*.16*side),38,1.15,2,steel);
        for(const s of [-1,1]){
          beam(V(u+18*s,y+side*6,z+side),V(u+18*s,y+94*side,z+15*side),1.22,1.42,s<0?brass:blue);
          for(const k of [6,50,94]){
            block(V(u+18*s,y+side*k,z+k*.16*side),2.67,3.46,3.1,blue);
            block(V(u+18*s,y+side*k,z+k*.16*side),2.82,1.3,3.3,steel);
          }
        }
        // A split hinge down the middle, spanwise joints and tension
        // braces support the individual arrays on the station spine.
        const joint=(offset,k,d=0)=>V(u+offset,y+side*k,z+side*k*.16+d);
        beam(joint(0,6),joint(0,94),.83,1.39,brass);
        for(const k of [28,72])block(joint(0,k),36,.63,1.13,blue);
        if(quality>=2)for(const end of [-1,1]){
          beam(joint(end*18,6),joint(end*11,18,-1),.56,.68,steel);
          beam(joint(end*11,18,-1),joint(0,6),.56,.68,steel);
          for(const k of [28,72])block(joint(end*18,k),1.55,2.63,2.23,ceramic);
        }
        for(const delta of [-1,1]){
          block(V(u,y+side*6,z+side+delta*1.75),9.45,2,1.78,ink);
          block(V(u,y+side*6,z+side+delta*2.59),6.63,.82,.66,amber);
        }
      }
    }
    panels.count=count;
    scene.add(panels);
    finish(false);
  }
}

// Maintenance skiffs, service satellites and a pair of cargo ferries.
// Use rigid instanced assemblies and analytic trajectories so replay
// scrubbing never leaves a moving craft or its tracking array behind.
function traffic(scene,quality,ultra,cell){
  const hull=instrumentBus(),dish=trackingDish(),rig=framework(hull);
  for(const side of [-1,1]){
    rig.beam(V(.85*side,1.24,2.16),V(1.66*side,2.74,2.96),.072,.08,ceramic);
    rig.block(V(1.66*side,2.74,2.96),.12,.12,.12,gold,true);
    rig.block(V(0,0,side*3.11),.48,.37,.037,ice,true);
    rig.block(V(side*1.66,.54,1.56),.08,.115,.74,ice,true);
  }
  rig.finish(false);

  const panel=new T.Group(),array=photovoltaicWing(8.2,4,.075,4,2);
  panel.name='Sun tracking array';
  const struts=framework(panel);
  for(const side of [-1,1]){
    const mesh=new T.Mesh(array,cell);
    mesh.position.set(side*7.3,0,0);panel.add(mesh);
    const p=(x,y,z=0)=>V(side*x,y,z);
    for(let k=0;k<=4;k++){
      const x=3.2+2.05*k;
      struts.block(p(x,0),.09,4.13,.16,steel);
      struts.block(p(x,0),.18,.35,.26,ink);
    }
    for(const dy of [-2,2]){
      struts.block(p(7.3,dy),8.32,.12,.15,ceramic);
      struts.beam(p(3.02,0),p(4.25,dy,.1),.08,.1,steel);
      struts.beam(p(3.02,0),p(5.26,dy,-.1),.085,.084,steel);
    }
    struts.block(p(7.3,0),8.56,.12,.18,amber);
    struts.block(p(11.39,0),.27,.42,.31,side===1?gold:ice,true);
  }
  struts.finish(false);
  // All travel bounds are outside the launch, flight and dock envelopes.
  const paths=[
    ...relays.map(({size,roll})=>[0,0,0,size,roll]),
    [735,143,-1437,4.32,.64], [240,119,902,3.2,.35],
    [57,14,33,.71,.28], [571,16,73,.61,-.15],
    [-371,-58,-788,3.3,-.41],
    [374,-127,-695,1.76,.29], [903,-92,549,2.63,-1.2]
  ];
  const fleet=paths.slice(0,ultra?10:quality>=2?8:4).map(([x,y,z,size,roll],i)=>{
    const vehicle=hull.clone(),wing=panel.clone(),antenna=dish.clone();
    const relay=i<relays.length,ferry=!relay&&size>3;
    vehicle.name=size<1?'Maintenance skiff':ferry?'Orbital cargo ferry':'Relay satellite';
    vehicle.add(antenna);
    vehicle.scale.setScalar(size);
    if(size<1){
      // Articulated inspection arm and a tool head under each service tug.
      const tool=framework(vehicle);
      for(const side of [-1,1]){
        tool.beam(V(side,-1.3,0),V(1.8*side,-3.4,-1.9),.33,.34,amber);
        tool.beam(V(1.8*side,-3.4,-1.9),V(1.7*side,-1.4,-4.1),.21,.24,steel);
        tool.block(V(1.75*side,-3.4,-1.9),.61,.68,.59,ceramic);
        tool.block(V(1.7*side,-1.4,-4.1),.55,.33,.69,ice,true);
      }
      tool.finish(false);
    }else{
      wing.position.y=.32;vehicle.add(wing);
      if(ferry){
        const cargo=framework(vehicle);
        for(let k=0;k<6;k++){
          cargo.block(V(0,-.11,3.4+k*1.4),2.7,2.51,1.23,k%3?ceramic:amber);
          cargo.block(V(0,1.14,3.4+k*1.4),1.93,.09,.72,blue);
        }
        const array=panel.clone();array.position.z=9;vehicle.add(array);
        cargo.finish(false);
      }
    }
    scene.add(vehicle);
    return t=>{
      const phase=t*(size<1?.29:.088)+1.78*i;
      const span=size<1?13:36;
      if(relay)relayPose(vehicle,i,t);
      else{
        vehicle.position.set(x+span*sin(phase),y+span*.53*sin(phase*.79),z+span*cos(phase));
        vehicle.rotation.set(.19*cos(phase),phase+PI/2,roll+.08*sin(t*.24),'YXZ');
      }
      antenna.rotation.set(.36+.27*sin(.31*t+i),.57*cos(.22*t+i),0,'YXZ');
      wing.rotation.x=sin(.22*t+i)*.54;
    };
  });
  return t=>{for(const f of fleet)f(t)};
}

// Moving coil banks and telescoping actuators sit beyond the 24 m deck.
// The attraction wave follows the actual car, including an early arrival.
function coils(scene,structure){
  const f=frame(dock),actuators=[],{beam,finish}=structure;
  const shoe=new T.Group(),piston=framework(shoe);
  piston.block(V(0,0,0),2,3.6,2.8,steel);
  piston.block(V(0,0,0),2.1,3.21,2.22,blue);
  for(let j=-3;j<=3;j++)piston.block(V(0,.37*j,0),2.23,.17,1.64,j%2?gold:ice,true);
  piston.block(V(2.7,0,0),4.4,.84,.94,ceramic);
  piston.finish(false);
  for(const side of [-1,1]){
    const p=(x,y,z)=>f(x*side,y,z);
    for(let z=5;z<coilLength;z+=12){
      beam(p(19,-3.2,z),p(19,5.3,z),3.3,5,blue);
      beam(p(19,5.3,z),p(19,5.83,z),3.16,4.86,amber);
      beam(p(18,5.68,z),p(18,5.97,z),.51,4.1,ice,true);
      beam(p(18,-2,z+6),p(19,4,z),1.28,1.34,steel);
      for(const offset of [-2.2,2.2]){
        beam(p(17.1,0,z+offset),p(17.1,4.9,z+offset),.58,.46,ceramic);
        beam(p(16.73,1,z+offset),p(16.73,4.72,z+offset),.13,.18,gold,true);
      }
      const m=shoe.clone();
      m.rotation.y=side>0?PI:0;
      m.position.copy(p(16.63,2.58,z));
      scene.add(m);actuators.push([m,p,z]);
    }
  }
  finish();
  return car=>{
    const s=distance(car.s)-dock;
    for(const [m,p,z] of actuators){
      const lock=1-T.MathUtils.smoothstep(abs(s-z),4,38);
      m.position.copy(p(16.63-2.65*lock,2.58,z));
    }
  };
}

// Project chevrons off the approach couplers, just above the moving
// rail lights. Hand off at turn-in so a short right into an immediate
// left never gives both directions, even in a slow-motion replay.
function turnSignals(scene){
  const banks=flightBends.map(({start,radius},i)=>{
    const side=Math.sign(radius),stripe=side<0?0xff9027:0x22baff;
    const group=new T.Group(),rig=framework(group);
    group.name='Flight cue '+(i+1);group.visible=false;
    for(let s=launch+44;s<dock;s+=48){
      if(s<start-115||s>start+46||gates.some(g=>abs(g.s-s)<100))continue;
      const {x,y,span}=guideSection(s),f=frame(s);
      const p=(d,h,z=0)=>f(x+side*(span+d),y+h,z);
      for(const a of [.82,4.28])for(const d of [-1,1]){
        rig.beam(p(a,9.37+d*1.89),p(a+2.62,9.37),1.07,1.07,ink);
        rig.beam(p(a,9.37+d*1.89,-.54),p(a+2.62,9.37,-.54),.8,.8,stripe,true);
      }
    }
    rig.finish(false);
    for(const m of group.children)m.material.transparent=true;
    scene.add(group);
    const from=Math.max(start-280,i?flightBends[i-1].start+14:launch);
    const fade=Math.min(65,.2*(start-from));
    return s=>{
      const gain=T.MathUtils.smoothstep(s,from,from+fade)*(1-T.MathUtils.smoothstep(s,start,start+14));
      group.visible=gain>0;
      if(group.visible)for(const m of group.children)m.material.opacity=gain;
    };
  });
  return car=>{
    const s=distance(car.s);
    for(const show of banks)show(s);
  };
}

function beacons(scene,structure,sign,quality){
  const {beam,block,finish}=structure;
  const rotating=[],flares=[];
  for(let i=0;i<gates.length;i++){
    const {x,y,s,radius:r}=gates[i],origin=frame(s),{yaw}=sample(s);
    const p=(a,r,d=0)=>origin(x+r*cos(a),y+r*sin(a),d);
    const group=new T.Group();
    group.position.copy(origin(x,y));group.rotation.y=yaw;scene.add(group);
    // The eclipse breaks over the first aperture. An unlit band between
    // broad light pipes keeps a silhouette against sun, cloud and stars.
    for(const [R,w,color] of [[.65,.61,0x8fffff],[2.61,1.42,0x061124],[4.32,.33,gold]]){
      const m=new T.Mesh(new T.TorusGeometry(r+R,w,8,120),new T.MeshBasicMaterial({color}));
      m.name='Gate '+(i+1)+' liner';
      group.add(m);
    }
    // On the return leg the pilot can see the back of the departure
    // gate. Shield its luminous face so only the next hoop reads as live.
    const back=new T.Mesh(new T.RingGeometry(r+.09,r+4.84,120),
      new T.MeshBasicMaterial({color:0x1e2a45,side:T.BackSide}));
    back.position.z=-1.52;
    back.name='Gate backplate';
    group.add(back);
    const rotor=new T.InstancedMesh(new T.TorusGeometry(r+4.9,.24,5,12,tau/16),
      new T.MeshBasicMaterial({color:ice}),12);
    group.add(rotor);rotating.push(rotor);
    for(let j=0;j<12;j++){
      const a=j*tau/12;
      beam(p(a,r+3.66),p(a,r+5.4),j%3?1.8:4,3.81,j%3?ceramic:amber);
      beam(p(a,r+5.38),p(a,r+5.97),2.1,2.74,ink);
      beam(p(a,r+5.97),p(a,r+6.38),1.8,2.24,j%3?ice:gold,true);
      rotor.setMatrixAt(j,new T.Matrix4().makeRotationZ(a));
    }
    if(quality){
      // Radial struts, paired service rails and lock indicators. All
      // steel is outside the calibrated gate radius.
      for(let j=0;j<72;j++){
        const a=j*tau/72,b=(j+1)*tau/72;
        const k=r+4.94;
        beam(p(a,k,-1.54),p(b,k,-1.54),.15,.19,steel);
        beam(p(a,k,-1.54),p(b,k,.78),.17,.21,blue);
        beam(p(a,k,.78),p(b,k,-1.54),.12,.15,ceramic);
        if(j%3===1)beam(p(a,k,-1.56),p(b,k,-1.56),.21,.26,ice,true);
        if(j%6===0){
          beam(p(a,k+.84),p(a,k+1.66),.87,1.79,blue);
          beam(p(a,k+1.66),p(a,k+1.97),.68,1.37,gold,true);
        }
      }
    }
    sign('GATE  0'+(i+1),origin(x,y+r+5.19,-2.85),yaw,20,3.3);
    finish(false);
  }
  // Twin strings of couplers and moving light let drivers read the
  // curvature and elevation while keeping the gate apertures clear.
  const rails=guidanceRails(quality>=2);
  scene.add(rails);
  for(let s=launch+44;s<dock;s+=48){
    const {x,y,span}=guideSection(s),f=frame(s);
    for(const side of [-1,1]){
      const p=(d,h,along=0)=>f(x+side*(span+d),y+h,along);
      beam(p(0,0,-3),p(0,0,3),1.2,1.2,blue);
      beam(p(0,0,3),p(0,0,4),.74,.74,ice,true);
      beam(p(0,0,-3),p(0,0,-3.26),.91,.91,side<0?gold:ice,true);
      beam(p(0,0),p(0,1.46),.64,.6,ceramic);
      beam(p(0,1.19),p(0,1.46),.96,.91,ink);
      if(quality>=2){
        for(const z of [-2.25,0,2.25])beam(p(0,0,z-.13),p(0,0,z+.13),1.32,1.32,steel);
        beam(p(-.63,0,-2.03),p(-.63,0,2.03),.11,.18,side<0?gold:ice,true);
        for(const z of [-1,1]){
          beam(p(0,.6,z*1.9),p(0,1.31),.16,.23,steel);
          beam(p(0,-.47,z*2.25),p(0,-.94,z*3.38),.33,.38,ceramic);
          // Upright seams keep the couplers neutral beside the chevrons.
          const t=-2.25+z*.42;
          beam(p(-.64,-.46,t),p(-.64,.46,t),.16,.22,side<0?gold:ice,true);
        }
        beam(p(0,-.94,-3.5),p(0,-.94,3.5),.38,.38,steel);
      }
      flares.push({phase:s,p:p(0,1.84),color:new T.Color(side<0?gold:ice).multiplyScalar(1.66)});
    }
  }
  // Paired ranging boards count down to the entrance to magnetic
  // capture, mounted outside the narrowing approach lights.
  for(const d of [150,100,50]){
    const s=dock-d,f=frame(s),{yaw}=sample(s),{x,y,span}=guideSection(s);
    for(const side of [-1,1]){
      const point=(u,h,z=0)=>f(x+side*(span+u),y+h,z);
      beam(point(0,0),point(0,7.6),.81,.91,steel);
      beam(point(0,1),point(6.6,5.5),.42,.48,ceramic);
      beam(point(3.58,6.42),point(3.58,6.42,-.72),8.3,2.88,blue);
      sign(d+' M',point(3.58,6.42,-.76),yaw,8,2.43,d===50?'#ff8547':'#50f6fc');
      for(const delta of [-1,1]){
        beam(point(0,3.06),point(2.21,3.06+delta*1.38),.44,.42,d===50?gold:ice,true);
      }
    }
  }
  finish(false);
  const pulse=chaseLights(scene,new T.SphereGeometry(.57,12,8),flares,155,240,190);
  return t=>{
    for(const r of rotating)r.rotation.z=t*.37;
    rails.material.uniforms.clock.value=t;
    pulse(t);
  };
}

export function createStation(scene,{quality=2,preset}={}){
  const structure=framework(scene),sign=lettering(scene);
  decks(scene,structure,sign,quality);
  const cells=solarArray();
  habitat(scene,structure,cells,quality);
  const steer=landmarks(scene,framework);
  const rotate=quarters(scene,structure,framework,map);
  const navigate=beacons(scene,structure,sign,quality),capture=approach(scene,structure,sign);
  const move=traffic(scene,quality,preset===8,cells),lock=coils(scene,structure);
  const drift=salvage(scene,quality,preset===8);
  const doors=spaceport(scene,quality),signal=turnSignals(scene);
  return (t,cars)=>{
    navigate(t);capture(t);move(t);drift(t);rotate(t);steer(t);
    if(cars?.length){lock(cars[0]);doors(cars);signal(cars[0])}
  };
}
