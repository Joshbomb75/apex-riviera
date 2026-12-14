import * as T from 'three';
import {bank,launch,dock,length,ring,sample,reference,gates,width} from './course.js';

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
    for(const x of [512,320,704])for(const sign of [-1,1]){
      c.fillStyle='#0a122609';
      for(let i=0;i<50;i++)c.fillRect(x+sign*(24+random()*22),random()*h,1,random()*300);
    }
  },true);
  const mat=std(0xffffff,.46,.425);
  mat.map=surface;
  // Near the guide rails light spills onto brushed metal. Around the
  // acceleration notch the reflections taper towards the centre lane.
  mat.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>',`
      #include <emissivemap_fragment>
      float lane=min(vMapUv.x,1.-vMapUv.x);
      float pool=pow(max(.0,sin(18.849556*vMapUv.y)),4.);
      float bounce=exp(-lane*24.);
      totalEmissiveRadiance+=vec3(.019,.125,.22)*bounce*(.47+.53*pool);
      totalEmissiveRadiance+=vec3(.13,.045,.009)*pool*exp(-abs(lane-.063)*42.);
    `);
  };
  return mat;
}

function ribbon(scene,x1,x2,y,mat,repeat=24){
  const pos=[],uv=[],indices=[];
  const n=Math.ceil((length+launch-dock)/2);
  for(let i=0;i<=n;i++){
    const s=dock+i*(length+launch-dock)/n,f=frame(s);
    for(const x of [x1,x2]){
      pos.push(...f(x,y).toArray());
      uv.push((x-x1)/(x2-x1),(s-length)/repeat);
    }
    if(i){
      const k=i*2;
      indices.push(k-2,k-1,k,k-1,k+1,k);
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
  const dark=[],lit=[];
  function beam(a,b,w,h,color,glow=false,roll=0){
    const obj=new T.Object3D();
    obj.position.copy(a).lerp(b,.5);
    const axis=b.clone().sub(a);
    obj.scale.set(w,h,axis.length());
    if(roll){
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
      const texture=map(768,128,(c,p,q)=>{
        c.fillStyle='#111c2c';c.fillRect(0,0,p,q);
        c.fillStyle=accent;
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
    m.name=label;m.position.copy(position);m.scale.set(w,h,1);
    m.rotation.set(0,yaw,roll,'YXZ');
    scene.add(m);
  };
}

function decks(scene,structure,sign){
  const {beam,finish}=structure;
  ribbon(scene,-half,half,0,deckFinish());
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
    const open=s<dock+72||s>end-72;
    const enclosed=s>ring-96&&s<length-165;
    beam(f(0,-1.43),g(0,-1.43),30,2.08,i%5===0?steel:ink,false,bank(s+4));
    for(const side of [-1,1]){
      const X=(x,y)=>f(x*side,y),Y=(x,y)=>g(x*side,y);
      const nudge=d=>side*d;
      beam(X(13,.14),Y(13,.14),1.59,.31,ceramic);
      beam(X(14.5,-.45),Y(14.5,-.45),1.7,1.4,blue);
      beam(X(15,-1.96),Y(15,-1.96),1.57,.69,steel);
      if(!open){
        beam(X(12.88,.64),Y(12.88,.64),1.46,.87,i%4===0?amber:ceramic);
        beam(X(12.48,1.17),Y(12.48,1.17),.64,.19,ink);
        beam(X(12.29,1.29),Y(12.29,1.29),.14,.105,ice,true);
        beam(X(14.1,1),Y(14.1,1),.71,1.6,steel);
        beam(X(13.72,1.85),Y(13.72,1.85),.32,.13,blue);
      }
      if(enclosed){
        // Window bays give a deliberate alternation of shadow and light
        // approaching the start/finish gantry.
        beam(X(15.3,2),Y(15.3,2),1.48,3.25,blue);
        beam(X(15.3,10.2),Y(15.3,10.2),1.48,2.6,steel);
        beam(X(14.4,3.39),Y(14.4,3.39),.25,.21,ice,true);
        beam(X(14.44,9.14),Y(14.44,9.14),.24,.32,ink);
        beam(X(14.4,2.4),Y(14.4,2.4),.27,.28,i%5?blue:gold,i%5===0);
        if(i%6<3){
          beam(X(15,6),Y(15,6),1.3,6,ink);
          for(let j=0;j<6;j++){
            const q=frame(s+j+1);
            beam(q(nudge(14.25),4.5),q(nudge(14.25),7.68),.13,.36,j===2?gold:steel,j===2);
          }
        }else beam(X(14.7,3),Y(14.7,9),.41,.62,steel);
        if(i%3){
          beam(X(10,12.1),Y(10,12.1),10.2,.86,blue);
          beam(X(5,11.8),Y(5,11.8),.28,.25,ice,true);
          beam(X(8,11.55),Y(8,11.55),.42,.32,ink);
        }
        if(side===-1&&i%2===0){
          beam(X(13.8,5.4),X(13.8,7),.43,.54,gold,true);
          beam(X(13.8,7),X(13.8,8.6),.43,.54,gold,true);
        }
      }
      if(i%2===0){
        const y=open?.52:2.4;
        beam(X(13.17,y-.32),X(13.17,y+.22),.52,1.21,blue);
        beam(X(13.17,y+.21),X(13.17,y+.38),.58,.94,open?gold:ice,true);
      }
      if(!open&&s>length+63&&s<length+286){
        const x=side*8.93;
        const col=s>length+179?gold:ice;
        beam(f(x,.03),m(x,.03),.22,.024,col,true);
        for(let j=0;j<3;j++){
          const q=frame(s+2+j),r=frame(s+2.69+j);
          beam(q(8.4*side,.025),r(7.13*side,.025),.23,.022,col,true);
        }
      }
      if(open){
        const lamp=side<0?gold:ice;
        beam(f(10*side,.035),m(10*side,.035),.25,.024,lamp,true);
        for(let j=0;j<4;j++){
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
      beam(p(9.22,10.92),p(2,10.92),.72,.21,accent?gold:ice,true);
    }
    if(label)sign(label,f(0,11.84,-1.96),yaw,16,2.66,accent?'#ff872a':'#64eafc',-bank(s));
  }
  for(let s=ring-96;s<length-165;s+=24)arch(s);
  arch(dock+67,'CAPTURE',true);
  arch(dock+190,'EARTHRISE');
  arch(dock+312,'TURN  01',true);
  arch(length,'APEX  /  01');
  arch(length+89,'SEAL');
  arch(length+189,'DEPLOY');
  arch(end-88,'LAUNCH',true);
  for(let i=0;i<48;i++)for(let row=0;row<2;row++){
    const f=frame(length-row*.5),g=frame(length-row*.5-.5),x=(i-23.5)*.5;
    beam(f(x,.023),g(x,.023),.5,.02,(i+row)%2?ceramic:ink);
  }
  finish();
}


// The two docking pylons sit outside the full capture envelope. The
// beacons illuminate in sequence from the edge towards the wheel locks.
function approach(scene,structure,sign){
  const {beam,finish}=structure,rows=[];
  const bulb=new T.BoxGeometry(.58,.24,1.93);
  const hot=new T.MeshBasicMaterial({color:new T.Color(.23,2.2,3.37)});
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
      for(let d=0;d<60;d+=4){
        const b=new T.Mesh(bulb,hot);
        b.position.copy(point(12.97,.43,d));scene.add(b);
        rows.push([b,d*dir]);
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
  return t=>{
    for(const [lamp,d] of rows)lamp.visible=(d-t*51+24000)%24<11;
  };
}

function solarArray(){
  const texture=map(512,1024,(c,w,h)=>{
    c.fillStyle='#121932';c.fillRect(0,0,w,h);
    const fill=c.createLinearGradient(0,0,w,h);
    fill.addColorStop(0,'#605794');fill.addColorStop(.29,'#283c78');
    fill.addColorStop(.73,'#31558f');fill.addColorStop(1,'#5d4387');
    c.fillStyle=fill;
    for(let i=0;i<16;i++)for(let j=0;j<32;j++)c.fillRect(32*i+1,32*j+1,30,30);
    c.fillStyle='#8f98aa';
    for(let y=0;y<=h;y+=128)c.fillRect(0,y,w,2);
    for(let x=0;x<=w;x+=128)c.fillRect(x,0,2,h);
    c.fillStyle='#d09054';
    for(let x=0;x<=w;x+=256)c.fillRect(x-4,0,8,h);
  });
  const mat=std(0xffffff,.29,.28);
  mat.map=mat.emissiveMap=texture;mat.emissive.setScalar(.29);
  return mat;
}

function habitat(scene,structure){
  const {beam,block,finish}=structure;
  const cells=solarArray(),panel=new T.BoxGeometry(36,88,1.2);
  const silver=std(0xd5e0eb),dark=std(ink),brass=std(0xe0995e);
  function drum(x,y,z,r,h,mat){
    const m=new T.Mesh(new T.CylinderGeometry(r,r,h,64),mat);
    m.position.set(x,y,z);scene.add(m);
  }
  // Station spine anchored below the two decks, with transfer tubes and
  // a central observation torus. All habitation is off the flight path.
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
    }
  }
  for(const z of [147,376])spine(310,-11,z,640);
  for(const z of [147,376]){
    drum(310,12,z,30,212,silver);
    for(let j=-3;j<=4;j++){
      const y=22*j;
      drum(310,y,z,35,6,dark);
      drum(310,y+3,z,35.2,1,brass);
      for(let i=0;i<32;i++){
        const p=i*tau/32;
        block(V(310+35*cos(p),y,z+35*sin(p)),2.2,1.4,2.2,i%4?ice:gold,true);
      }
    }
    drum(310,119,z,25,12,dark);
    drum(310,126,z,15,3,silver);
    block(V(310,154,z),1.4,56,1.4,ceramic);
    block(V(310,182,z),2.6,2.6,2.6,gold,true);
    for(let i=0;i<12;i++){
      const a=i*tau/12;
      const p=(r,y)=>V(310+r*cos(a),y,z+r*sin(a));
      beam(p(16,17),p(99,36),5,7,steel);
      beam(p(16,53),p(99,36),3,5,ceramic);
      beam(p(98,27),p(98,45),16,14,blue);
      beam(p(102,33),p(102,39),14,12,amber);
    }
    for(let i=0;i<5;i++){
      const belt=new T.Mesh(new T.TorusGeometry(98,i===2?8:5,12,96),i===2?dark:silver);
      belt.position.set(310,27+i*4.4,z);belt.rotation.x=PI/2;
      scene.add(belt);
    }
    finish(false);
  }
  for(const [x,y,z,span] of [[310,-42,8,820],[310,14,246,400],[310,73,448,420],
    [-246,28,204,300],[866,48,164,320],[310,-104,-273,380]]){
    spine(x,y,z,span);
    for(let i=0;i<Math.floor(span/43);i++){
      const u=x+(i+.5)*43-span*.5;
      if(abs(u)<51||abs(620-u)<51)continue;
      for(const side of [-1,1]){
        const sheet=new T.Mesh(panel,cells);
        sheet.position.set(u,y+side*50,z+side*8);sheet.rotation.x=.16;
        scene.add(sheet);
        for(const dy of [6,94])block(V(u,y+dy*side,z+dy*.16*side),38,1.7,2,steel);
        beam(V(u-18,y+side*6,z+side),V(u-18,y+94*side,z+15*side),1.3,1.5,brass.color);
      }
    }
    finish(false);
  }
}

function beacons(scene,structure,sign){
  const {beam,block,finish}=structure;
  const rotating=[],flares=[];
  for(let i=0;i<gates.length;i++){
    const {x,y,s,radius:r}=gates[i],origin=frame(s),{yaw}=sample(s);
    const p=(a,r,d=0)=>origin(x+r*cos(a),y+r*sin(a),d);
    const group=new T.Group();
    group.position.copy(origin(x,y));group.rotation.y=yaw;scene.add(group);
    for(const [R,tint,w,d] of [[r+1.6,ink,1.17,0],[r+.35,ice,.32,-.85],[r+2.6,steel,.49,.92],[r+1,gold,.15,1.3]]){
      const m=new T.Mesh(new T.TorusGeometry(R,w,8,120),
        tint===ice||tint===gold?new T.MeshBasicMaterial({color:tint}):std(tint));
      m.position.z=d;group.add(m);
    }
    const rotor=new T.Group();
    group.add(rotor);rotating.push(rotor);
    for(let j=0;j<12;j++){
      const a=j*tau/12;
      beam(p(a,r+.08),p(a,r+3.1),3.27,3.81,j%3?ceramic:amber);
      beam(p(a,r+3.1),p(a,r+4.2),2.1,2.74,ink);
      beam(p(a,r+4.2),p(a,r+4.7),1.8,2.24,j%3?ice:gold,true);
      const m=new T.Mesh(new T.TorusGeometry(r+3.27,.16,5,12,tau/16),new T.MeshBasicMaterial({color:ice}));
      m.rotation.z=a;rotor.add(m);
    }
    sign('GATE  0'+(i+1),origin(x,y+r+3.2,-2.85),yaw,20,3.3);
    finish(false);
  }
  // Twin strings of low beacons let drivers read the curvature and height
  // of the racing line without painting a solid ribbon across the sky.
  for(let s=launch+44,i=0;s<dock;s+=48,i++){
    if(gates.some(g=>abs(g.s-s)<8))continue;
    const {x,y}=reference(s),f=frame(s);
    const flare=new T.Group();
    flare.position.copy(f(x,y-6));flare.rotation.y=sample(s).yaw;
    for(const side of [-1,1]){
      const u=side*20;
      const p=(d,h,along=0)=>f(x+u+side*d,y-6+h,along);
      beam(p(0,0,-3),p(0,0,3),1.2,1.2,blue);
      beam(p(0,0,3),p(0,0,4),.74,.74,ice,true);
      beam(p(0,0,-3),p(0,0,-3.26),.91,.91,side<0?gold:ice,true);
      beam(p(0,0),p(0,1.46),.64,.6,ceramic);
      const bulb=new T.Mesh(new T.SphereGeometry(.57,8,6),
        new T.MeshBasicMaterial({color:side<0?gold:ice}));
      bulb.position.set(u,1.84,0);flare.add(bulb);
    }
    scene.add(flare);flares.push([s,flare]);
  }
  finish(false);
  return t=>{
    for(const r of rotating)r.rotation.z=t*.37;
    for(const [s,f] of flares)f.visible=(s-t*155+48000)%240<190;
  };
}

export function createStation(scene){
  const structure=framework(scene),sign=lettering(scene);
  decks(scene,structure,sign);
  habitat(scene,structure);
  const navigate=beacons(scene,structure,sign),capture=approach(scene,structure,sign);
  return t=>{navigate(t);capture(t)};
}
