// Rock to rock, all dimensions and navigation cues are in course metres.
// The same frame drives the racing surface, walls, gantries and reflections.
import * as T from 'three';
import {Surface} from '../surface.js';
import {rainSurface,drySurface,lampBloom,mistBanks} from '../wetroad.js';
import {flightCourse,width} from './course.js';
import {flightGates} from './gates.js';

const {sin,cos,abs,round}=Math;
const V=(...p)=>new T.Vector3(...p);
const half=width/2;
const steel=0x2b3743,papaya=0xff5316,white=0xfff4de;
const cyan=0x66ffef,amber=0xff7822;
const unitZ=V(0,0,1),vertical=V(0,1,0);

function asphalt(fjord){
  const canvas=document.createElement('canvas');
  const w=canvas.width=1024,h=canvas.height=2048,ctx=canvas.getContext('2d');
  const image=ctx.createImageData(w,h);
  let seed=24611;
  const random=()=>((seed=Math.imul(seed,48271)>>>0)/4294967296);
  for(let x=0;x<w;x++){
    const tint=82+10*(random()-.5)-11*Math.exp(-(((abs(x-w/2)-45)/19)**2));
    for(let y=0;y<h;y++){
      const l=tint+54*(random()+random()-1),i=4*(x+y*w);
      image.data[i]=l;image.data[i+1]=l+2;image.data[i+2]=l+6;image.data[i+3]=255;
    }
  }
  ctx.putImageData(image,0,0);
  // Overlapping passes leave a dark racing line. The edges feather out
  // before the longitudinal seam so the tiled surface has no hard end.
  ctx.save();
  ctx.globalCompositeOperation='multiply';
  for(let i=0;i<660;i++){
    const markWidth=1+3.5*random();
    const x=w*.5+(i%2?1:-1)*(39+(random()+random()+random()-1.5)*36);
    const y=random()*h,run=72+random()**3*860;
    const drift=18*(random()-.5);
    ctx.strokeStyle='rgba(15,21,33,'+(.022+random()*.034)+')';
    ctx.lineWidth=markWidth;
    for(const start of [y-h,y]){
      ctx.beginPath();
      ctx.moveTo(x,start);
      ctx.bezierCurveTo(x+drift,start+run*.3,x+drift,start+run*.6,x+drift*.3,start+run);
      ctx.stroke();
    }
  }
  ctx.restore();
  for(const side of [-1,1]){
    ctx.save();
    if(side===1){ctx.translate(w,0);ctx.scale(-1,1)}
    ctx.fillStyle=fjord?'#00a6ce':'#ea531a';ctx.fillRect(0,0,58,h);
    ctx.fillStyle=fjord?'#f9ffff':'#fdedcd';ctx.fillRect(72,0,9,h);
    ctx.fillRect(249,410,8,447);
    for(let i=0;i<16;i++){
      ctx.beginPath();
      for(const [x,y] of [[0,49],[58,0],[58,56],[0,105]])ctx.lineTo(x,i*128+y);
      ctx.fill();
    }
    for(let i=0;i<4300;i++){
      ctx.fillStyle=random()<.55?'#19162052':'#ecdcdd2d';
      ctx.fillRect(random()*w/2,random()*h,2.2*random(),1+random()**4*53);
    }
    ctx.restore();
  }
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  map.anisotropy=8;
  map.wrapT=T.RepeatWrapping;
  return map;
}

function localFrame({sample,rampAngle,distance,launch,landing,lip},s){
  const {x,y,z,yaw}=sample(s),grade=rampAngle(s),r=V(cos(yaw),0,-sin(yaw));
  const d=distance(s),pos=V(x,d<=launch?lip(z):d>=landing?y:0,z);
  const f=V(-sin(yaw)*cos(grade),sin(grade),-cos(yaw)*cos(grade));
  return {pos,right:r,forward:f,up:r.clone().cross(f)};
}

function ribbon(track,shade,settings){
  const {length,launch,landing,id}=track.route,frame=track.sample;
  const rows=Math.ceil(length+launch-landing),cols=10;
  const position=[],normal=[],uv=[],color=[],laneRight=[],indices=[];
  for(let j=0;j<=rows;j++){
    const s=j===rows?length+launch:landing+j;
    const {pos,right,up}=frame(s);
    for(let i=0;i<=cols;i++){
      const offset=(i/cols-.5)*width;
      const p=pos.clone().addScaledVector(right,offset);
      const shadeAt=shade(p.x,p.y,p.z);
      const k=(cols+1)*j+i;
      p.toArray(position,3*k);right.toArray(laneRight,3*k);up.toArray(normal,3*k);
      uv.push(i/cols,s/18);
      const line=.68+.32*T.MathUtils.smoothstep(abs(offset),0,6);
      for(let c=0;c<3;c++)color.push(line*shadeAt);
      if(j&&i)indices.push(k-cols-2,k-cols-1,k,k-cols-2,k,k-1);
    }
  }
  const geom=new T.BufferGeometry();
  for(const [key,data] of Object.entries({position,normal,color,uv,laneRight}))
    geom.setAttribute(key,new T.Float32BufferAttribute(data,key==='uv'?2:3));
  geom.setIndex(indices);
  const texture=asphalt(id==='fjord'),rain=rainSurface(track,texture);
  track.setQuality(settings.quality);
  track.updateSurface(new Surface(track,settings.wet));
  rain.userData.road.wetLighting.value=settings.wet;
  const mesh=new T.Mesh(geom,settings.wet?rain:drySurface(texture,rain));
  mesh.name=id==='fjord'?'Frostfjord circuit':'Canyon circuit';
  mesh.receiveShadow=true;
  track.road=mesh;
  track.coating=rain;
}

// A small number of instanced batches per sector. Both secondary cameras
// cull an entire hairpin or ramp at once, including its shadow pass.
function steelwork(scene,wet){
  const groups=new Map(),geometry=new T.BoxGeometry();
  const solid=new T.MeshLambertMaterial();
  const lamp=new T.MeshBasicMaterial();
  const position=V(),direction=V(),size=V(),rotation=new T.Quaternion();
  function beam(a,b,w,h,tint,lit=false,upright=false){
    const d=direction.subVectors(b,a).length();
    position.lerpVectors(a,b,.5);
    // The shortest rotation to a rising tangent can roll a barrier
    // through the road as it turns back towards -Z. Keep its posts upright.
    if(upright)rotation.setFromRotationMatrix(new T.Matrix4().lookAt(b,a,vertical));
    else rotation.setFromUnitVectors(unitZ,direction.normalize());
    const key=[Math.floor((position.x+54)/200),Math.floor(position.z/265),!!lit].join('/');
    if(!groups.has(key))groups.set(key,{lit,parts:[]});
    const color=new T.Color(tint);
    // The runway markings share lamp batches. Keep their signal colours
    // below the exposure that washes lit geometry out to white in rain.
    if(lit===true)color.multiplyScalar(wet?4.8:1.85);
    const transform=new T.Matrix4().compose(position,rotation,size.set(w,h,d));
    groups.get(key).parts.push({transform,color});
  }
  function box(x,y,z,w,h,d,color,lit){
    beam(V(x,y,z-d*.5),V(x,y,z+d*.5),w,h,color,lit);
  }
  function finish(){
    for(const {lit,parts} of groups.values()){
      const mesh=new T.InstancedMesh(geometry,lit?lamp:solid,parts.length);
      parts.forEach(({transform,color},i)=>{mesh.setMatrixAt(i,transform);mesh.setColorAt(i,color)});
      mesh.name=lit?'Navigation lighting':'Circuit steelwork';
      mesh.castShadow=mesh.receiveShadow=!lit;
      scene.add(mesh);
    }
  }
  return {box,beam,finish};
}

// A three-span suspension bridge. The road carries between two continuous
// cables, with pinned vertical stays and diagonal stiffening below the deck.
function bridge(structure,{x:centre,y:deck}){
  // Joints, piers, lighting and suspension all move with the deck.
  const box=(x,y,z,...rest)=>structure.box(x,y+deck,z,...rest);
  function beam(a,b,...rest){
    a.y+=deck;b.y+=deck;
    structure.beam(a,b,...rest);
  }
  const oxide=0xb43c21,stone=0x8d5435;
  const towers=[-505,-115];
  const z0=-670,z1=50;
  box(centre,-1.5,-310,24,2.96,720,steel);
  for(const side of [-1,1]){
    const x=centre+side*12.5;
    for(const z of towers){
      box(x,-68,z,10,130,13,stone);
      box(x,32,z,3.6,74,6.2,oxide);
      box(x,44,z,3.7,48,2.9,0xe4562c);
      box(x,69,z,4.2,3.2,7,steel);
      // Portal flanges, inspection decks and foundation collars.
      for(const face of [-1,1]){
        const zz=z+face*3.08;
        box(x,33,zz,1.51,71,.18,0x883320);
        for(const edge of [-1,1])box(x+edge*1.68,33,zz,.36,71,.27,0xef5d34);
        for(let h=2;h<67;h+=4)box(x,h,zz,3.59,.19,.4,0xbf482e);
      }
      for(const h of [14.9,43.9,61.9]){
        box(x,h,z,4.8,.28,7.42,steel);
        box(x,h+1,z,4.8,.11,7.42,oxide);
      }
      for(const h of [-7,-34,-79])box(x,h,z,12,3.5,14.8,0x653a2d);
      if(side>0){
        // Finger joints straddle the tower saddles. The restraint
        // bars are flush with the wearing surface.
        for(const end of [-1,1]){
          const joint=z+end*5;
          box(centre,-.015,joint,19.88,.051,.42,steel);
          for(let n=-19;n<=19;n++)box(centre+n*.49,.01,joint,.26,.012,.36,0x798993);
        }
      }
      // Maintenance walkways on the tower face. Guard rails and
      // landing brackets belong to the existing steelwork batches.
      for(const face of [-1,1]){
        const zz=z+face*3.66;
        for(const h of [14.9,43.9,61.9]){
          for(const post of [-2.29,-1.12,0,1.12,2.29])
            box(x+post,h+.67,zz,.087,1.14,.088,white);
          box(x,h+1.25,zz,4.73,.084,.091,0xe79439);
          box(x,h+.65,zz,4.73,.068,.085,steel);
          for(const n of [-1,1])beam(V(x+1.66*n,h-1.24,z+face*3),V(x+2.22*n,h,zz),.146,.156,steel);
        }
      }
      // The broad side of the portal faces the flight corridor. Carry the
      // saddle colour down that face so the towers read against the rock.
      if(side<0){
        box(x-1.82,33,z,.13,70,1.16,0xff9238,true);
        for(const h of [14.9,43.9,61.9])box(x-2.42,h,z,.11,.65,7.42,white,true);
      }
      box(x,71,z,1.4,.54,1.4,amber,true);
      box(x-side*1.85,35,z,.22,61,.58,amber,true);
      if(side>0){
        for(const y of [17,46,64]){
          box(centre,y,z,24,2.8,3.6,oxide);
          box(centre,y-1.49,z,23,.22,3.5,white,true);
        }
        for(const y of [18,47]){
          const top=y===18?45:63;
          for(const sign of [-1,1])beam(V(centre+sign*11,y,z),V(centre-sign*11,top,z),1.52,1.52,oxide);
        }
      }
    }
    const cable=z=>{
      if(z<towers[0])return -2+71*((z-z0)/165)**1.48;
      if(z>towers[1])return -2+71*((z1-z)/165)**1.48;
      return 11+58*((z+310)/195)**2;
    };
    for(let z=z0;z<z1;z+=5){
      const y=cable(z);
      beam(V(x,y,z),V(x,cable(z+5),z+5),.44,.44,oxide);
      if(y>0&&z%10===0){
        for(const strand of [-1,1]){
          const pin=x+strand*.19;
          beam(V(pin,-1,z),V(pin,y,z),.086,.086,steel);
          box(pin,1.04,z,.18,1.96,.18,0x884131);
        }
        box(x,y,z,.88,.89,.61,steel);
        box(x,1.96,z,1.07,.31,.51,0xc5a06d);
        box(x,-.11,z,1.42,.75,.81,oxide);
        box(x,y+.29,z,.34,.23,.34,white,true);
      }
      const d=z%10?5:-5;
      beam(V(x,-2,z),V(x,-9,z+d),.53,.53,oxide);
    }
    box(x,-9,-310,1,1.1,720,oxide);
    box(x,-1,-310,1.7,2.1,720,oxide);
    box(x-side*.87,-.17,-310,.31,.17,718,cyan,true);
  }
}

// Seven tied arches carry the double bend. Work in road coordinates so
// the hangers follow the outer edge of each radius through the S curves.
function viaduct({beam},track){
  const start=track.route.turns[0].end+340,span=174,stone=0x768fa3,snow=0xd7edf5;
  const point=(s,x,h)=>{
    const {pos,right}=track.sample(s);
    return pos.addScaledVector(right,x).add(V(0,h,0));
  };
  for(let i=0;i<7;i++){
    const at=start+i*span, rise=i===3?47:i%2?29:34;
    const height=u=>4*u*(1-u)*rise;
    // Glazed service rooms suspended beneath the seaward fascia of
    // the three middle arches. Keep all lamps below deck, off the glide line.
    if(i>=2&&i<=4){
      const mid=at+span/2;
      function strip(x,h,offset,length,w,d,color,lit=false){
        const s=mid+offset;
        beam(point(s-length/2,x,h),point(s+length/2,x,h),w,d,color,lit);
      }
      strip(-10,-5.35,0,36,5.7,5.6,steel);
      strip(-10,-8.15,0,37,6.8,.47,stone);
      for(let j=-4;j<=4;j++){
        strip(-12.98,-5.29,j*3.8,3.28,.38,2.54,j%3?0xff993e:0xffc877,true);
        strip(-13.19,-5.29,j*3.8,.14,.12,2.54,steel);
      }
    }
    for(let j=0;j<24;j++){
      const s=at+j*span/24,t=s+span/24;
      const h=height(j/24),k=height((j+1)/24);
      // Narrow parallel stringers avoid gaps on the outside of the bends.
      for(const x of [-8,0,8])beam(point(s-.18,x,-1.34),point(t+.18,x,-1.34),8.1,2.59,steel);
      for(const side of [-1,1]){
        const x=side*12.4, a=point(s,x-side*h*.09,h),b=point(t,x-side*k*.09,k);
        beam(point(s,x,-1),point(t,x,-1),1.26,2.3,snow);
        beam(point(s,x+side*.68,-.22),point(t,x+side*.68,-.22),.22,.21,cyan,true);
        beam(a,b,1.34,1.58,snow);
        beam(a.clone().add(V(-side*.68,0,0)),b.clone().add(V(-side*.68,0,0)),.17,.16,cyan,true);
        if(j){
          beam(point(s,x,0),a,.16,.16,steel);
          // Each cable terminates in a darker clevis and a reflector.
          beam(point(s,x,-.6),point(s,x,1.28),.43,.44,stone);
          beam(point(s,x,.9),point(s,x,1.05),.51,.53,amber,true);
          if(j%3===0)beam(a.clone().add(V(0,-1.29,0)),a,.37,.41,steel);
          if(j%3===0&&side>0&&h>12){
            beam(point(s,-x+h*.09,h),a,.65,.65,stone);
            beam(point(s,-x+h*.09,h-.36),point(s,x-h*.09,h-.36),.08,.08,white,true);
          }
        }else{
          beam(point(s,x,-58),point(s,x,.24),5.5,5.5,stone);
          beam(point(s,x,-1),point(s+22,x,-2.1),1.3,1.3,stone);
          beam(point(s,x,-25),point(s+22,x,-2.1),1.3,1.3,stone);
          beam(point(s,x,-25),point(s-22,x,-2.1),1.3,1.3,stone);
        }
      }
    }
  }
}

// High contrast, double-stroked numerals read against both sunlit canyon
// walls and the dark gorge. Each graphics panel reuses one canvas texture.
function crossSpan(route){
  return route.id==='fjord'?route.turns[0].end+269:route.bridge.start+36;
}

function signs(scene,structure,track){
  const {sample,launch,turns,id}=track.route,frame=track.sample;
  const {beam}=structure,designs=new Map();
  function panel(title,s,side,y,w,h,ink='#fcf6e1',paper='#142033'){
    const {pos,right,forward}=frame(s);
    if(!designs.has(title)){
      const canvas=document.createElement('canvas');
      canvas.height=192;canvas.width=round(w/h*192);
      const c=canvas.getContext('2d'),size=canvas.width;
      c.fillStyle=paper;c.fillRect(0,0,size,192);
      c.fillStyle=ink;
      c.font='italic 900 148px Barlow, Arial, sans-serif';c.textAlign='center';c.textBaseline='middle';
      c.fillText(title,size*.5,98,size*.875);
      c.fillRect(0,0,size,9);c.fillRect(0,183,size,9);
      const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;map.anisotropy=8;
      designs.set(title,new T.MeshBasicMaterial({map,toneMapped:false}));
    }
    const mesh=new T.Mesh(new T.PlaneGeometry(w,h),designs.get(title));
    const offset=Math.sign(side)*Math.max(abs(side),10.62+w*.5);
    mesh.position.copy(pos).addScaledVector(right,offset);
    mesh.position.y+=y;
    mesh.rotation.y=sample(s).yaw;
    scene.add(mesh);
    if(side){
      const a=mesh.position.clone().addScaledVector(forward,.18);
      beam(a,a.clone().add(V(0,-y,0)),.18,.18,steel);
      const b=a.clone();
      beam(a.addScaledVector(right,-w*.52),b.addScaledVector(right,w*.52),.25,h*1.07,steel);
    }
  }
  function gantry(title,s,color){
    const {pos,right}=frame(s);
    const col=(x,y)=>pos.clone().addScaledVector(right,x).add(V(0,y,0));
    for(const sign of [-1,1]){
      beam(col(sign*10.91,-.26),col(sign*10.91,9.4),.88,.88,steel);
      beam(col(sign*10.45,1),col(sign*10.45,8),.12,.52,color,true);
      for(const h of [1.1,3.4,5.7,7.9]){
        beam(col(sign*10.91,h-.13),col(sign*10.91,h+.13),1.04,1.06,0x677787);
      }
      beam(col(sign*10.91,5.29),col(sign*8.47,7.32),.41,.41,steel);
      const rail=x=>col(x,9.71);
      beam(rail(0),rail(sign*11),.46,.18,0x8ba1ab);
      for(let i=0;i<4;i++){
        const x=sign*(i*2.95+1.93);
        beam(col(x,9.74),col(x,10.08),.51,.51,steel);
        beam(col(x,10.08),col(x,10.21),.41,.41,amber,true);
      }
    }
    beam(col(-11.6,8.4),col(11.6,8.4),1.22,2.45,steel);
    beam(col(-11,7.08),col(11,7.08),.58,.19,color,true);
    panel(title,s-.65,0,8.4,21.7,2.03,color===cyan?'#60fff1':'#ff852f');
  }
  gantry(id==='fjord'?'A P E X    /    FROSTFJORD':'A P E X    /    CANYON  FLIGHT',0,cyan);
  gantry('W I N G S     /     D E P L O Y',launch-252,amber);
  gantry(id==='fjord'?'I C E F A L L    /    9 6 0  M':'S K Y B R I D G E     /     7 2 0  M',crossSpan(track.route),cyan);
  if(id==='canyon'){
    panel('❮  RIDGE',turns[1].start-60,11,2.45,6.5,1.8,'#60fff1');
  }
  for(const {start:s,dir,end,radius} of turns){
    // A braking board measures to one corner entry. The three radii
    // uphill share one entry. Use direction boards through the links.
    const braking=id==='fjord'?radius<300:s===track.route.north||s===track.route.south;
    if(braking){
      for(const n of [250,200,150,100,50])
        panel(String(n),s-n,-dir*10.98,2.24,2.82,1.57,n<=100?'#fff5df':'#122338',n<=100?'#e83f08':'#fff5df');
    }
    for(let p=s+14;p<end-5;p+=44){
      // The warning takes the place of the second chevron on the climb.
      if(id==='canyon'&&s===track.route.south&&p===s+58)
        panel('TIGHTENS',p,-11,2.35,6.5,1.65,'#fff5df','#c13b12');
      else panel(dir>0?'❯ ❯ ❯':'❮ ❮ ❮',p,-dir*10.87,2.1,4.6,1.7,'#ff7628');
    }
  }
  for(const side of [-1,1])panel('LAUNCH',launch-64,side*12.9,2.07,4.5,1.4,'#62fff1');
}

// The ideal touchdown and the last legal contact are distinct. All paint and
// lights use the same straight deck and metre coordinates as contact scoring.
export function landingZone({launch,landing,touchdown,cutoff,width},{beam,box}){
  const mint=0x00efb4,red=0xff0422,marker='marker';
  const paint=(x,s,w,d,color,lit=false)=>box(x,.008,launch-s,w,.016,d,color,lit);
  const edge=width/2-2.5;
  for(const side of [-1,1]){
    // Inset rails leave the centre clear. Tightening bars count down the
    // last 60 m in amber before the red limit.
    const from=landing+16,to=cutoff-4;
    paint(side*edge,(from+to)/2,.32,to-from,0xe1eee8);
    for(let s=from+5;s<to-3;s+=s<cutoff-60?16:8){
      if(abs(s-touchdown)<11)continue;
      paint(side*(edge-.88),s,1.08,3.4,s<cutoff-60?mint:amber,marker);
    }
    // Opposing chevrons converge at the ideal touchdown station.
    for(const d of [-1,1]){
      beam(V(side*5.9,.009,launch-touchdown+d*7),V(side*1.45,.009,launch-touchdown),1.48,.018,mint,marker);
    }
    // These vertical beacons remain readable at the shallow angle of the
    // cockpit view. Keep them outside the wing envelope and the brake boards.
    const x=side*(width/2+.5);
    for(const [s,color] of [[touchdown,mint],[cutoff,red]]){
      box(x,1.82,launch-s,1.02,3.65,.85,steel);
      box(x,2.21,launch-s+.44,.89,2.94,.078,color,marker);
      box(x,3.64,launch-s,1.22,.24,.98,color,marker);
    }
  }
  paint(0,touchdown,2.9,.95,mint,marker);
  // One full-width red stripe with white edges, unmistakable against rain.
  paint(0,cutoff,width,6,red,marker);
  for(const d of [-1,1])paint(0,cutoff+d*4.2,width,.94,white);
}

function roadFurniture(scene,track,structure,wet){
  const {beam,box}=structure,frame=track.sample;
  const {length,launch,landing,cutoff,curvature,lip,ramp,id}=track.route;
  const threshold=launch-landing, stripe=id==='fjord'?0x087eb5:papaya;
  const lamps=[],aim=[];
  const count=Math.ceil((length+launch-landing)/4),step=(length+launch-landing)/count;
  for(let i=0;i<count;i++){
    const s=landing+i*step,a=frame(s),b=frame(s+step);
    const bend=curvature(s),zone=s<landing+95||s>length+launch-195;
    for(const side of [-1,1]){
      const wall=(h,w,d,col,lit=false,shift=0,height=.108)=>{
        const p=a.pos.clone().addScaledVector(a.right,side*(half+.24+shift)).add(V(0,h,0));
        const q=b.pos.clone().addScaledVector(b.right,side*(half+.24+shift)).add(V(0,h,0));
        if(d<step){
          const centre=p.clone().lerp(q,.5);
          p.lerp(centre,1-d/step);q.lerp(centre,1-d/step);
        }
        beam(p,q,w,height,col,lit,id==='canyon'&&s<length&&a.pos.y!==b.pos.y);
      };
      wall(.25,.52,step,steel,false,0,.86);
      wall(.74,.53,step,(i>>1)%2?stripe:white);
      wall(.44,.066,zone||bend?2.93:1.06,zone?cyan:bend?amber:white,true,-.27);
      if(i%6===3&&zone){
        const post=a.pos.clone().addScaledVector(a.right,side*10.6);
        const height=1.93;
        beam(post,post.clone().add(V(0,height,0)),.26,.24,steel);
        beam(post.clone().add(V(0,height,0)),post.clone().add(V(0,height+1.27,0)),.23,.24,cyan,true);
        for(const h of [1.2,height,height+1.27])
          beam(post.clone().add(V(0,h-.097,0)),post.clone().add(V(0,h+.097,0)),.35,.33,h===1.2?stripe:steel);
        beam(post.clone().add(V(0,.5,0)),post.clone().add(V(0,1.07,0)),.44,.41,0xa6afb3);
      }
    }
  }
  // On the flying side of the gorge keep the entire approach free of
  // overhead lamps. The hard-deck lights resume after the landing flare.
  for(let i=0;i<round(length/track.lampSpacing);i++){
    const s=track.lampOffset+i*track.lampSpacing;
    if(s>=launch-140&&s<cutoff+12)continue;
    if([0,launch-252,crossSpan(track.route)].some(v=>abs(v-s)<10))continue;
    const {pos,right,forward}=frame(s);
    for(const sign of [-1,1]){
      const p=(x,y,z=0)=>pos.clone().addScaledVector(right,x*sign).addScaledVector(forward,z).add(V(0,y,0));
      // An arched mast, tension brace and reflective foot. Keep the
      // paired banks and heat sinks in the existing culled sector batches.
      beam(p(10.58,0),p(10.58,6.75),.193,.19,steel);
      beam(p(10.58,0),p(10.58,1.64),.446,.42,0x566574);
      beam(p(10.58,1.26),p(10.58,1.52),.472,.46,stripe);
      beam(p(10.58,5.71),p(8.04,8.96),.089,.091,0x8e9da8);
      beam(p(10.58,6.68),p(10.31,7.66),.21,.214,steel);
      beam(p(10.32,7.57),p(9.53,8.51),.197,.21,steel);
      beam(p(9.61,8.46),p(8.53,8.99),.19,.2,stripe);
      beam(p(8.63,8.96),p(5.35,8.96),.18,.177,steel);
      beam(p(8.08,8.96),p(8.77,8.96),.295,.3,0x839099);
      beam(p(5.35,8.86,-1.32),p(5.35,8.86,1.32),1.37,.245,steel);
      beam(p(5.35,8.716,-1.39),p(5.35,8.716,1.39),1.48,.088,0xb0bac3);
      // Three separate louvres rather than one featureless glowing box.
      for(const dx of [-.47,0,.47])
        beam(p(5.35+dx,8.574,-1.27),p(5.35+dx,8.574,1.27),.355,.195,wet?0xe4f1ff:0xdfecf5,wet);
      lamps.push(p(5.35,8.48));aim.push(p(2,0).sub(p(5.35,8.48)));
    }
  }
  if(wet)scene.add(lampBloom(lamps),mistBanks(lamps,aim,track.coating));
  // Close the front and both sides of the parabolic takeoff ramp.
  for(let i=0;i<ramp;i++)for(const side of [-1,1])
    box(side*9.88,lip(i)/2-.06,i+.5,.32,lip(i),1.005,steel);
  box(0,lip(0)*.5-.13,.027,width,lip(0)+.21,.072,steel);
  box(0,lip(0)-.22,-.022,width,.22,.1,cyan,true);
  for(let i=0;i<32;i++)for(let j=0;j<2;j++)
    box((i-15.5)*.625,.002,launch+(j-.5)*.625,.625,.004,.625,(i+j)%2?0x191d23:white);
  // Distant threshold piano keys and a PAPI-style pair of approach bars.
  landingZone(track.route,structure);
  box(0,-1,threshold-.09,20,1.95,.19,steel);
  for(const side of [-1,1]){
    for(let i=0;i<6;i++)box(side*(1.13+i*1.19),.004,threshold-8,.68,.008,13,white);
    box(side*5,-.16,threshold+.1,9.9,.23,.25,cyan,true);
    for(let i=0;i<4;i++){
      const x=side*(11+i*2),z=threshold-2;
      box(x,1.13,z,.19,3.28,.22,steel);
      box(x,.1,z,1.42,1.51,1.08,0x91a4ae);
      box(x,1.28,z,.21,.36,.24,stripe);
      box(x,2.9,z,1.54,.84,.86,0x1d2730);
      box(x,3.37,z+.22,1.63,.14,1.36,stripe);
      for(const lens of [-1,1])box(x+lens*.33,2.9,z+.45,.54,.46,.094,i<2?white:amber,true);
      for(const edge of [-1,1])beam(V(x,1.83,z),V(x+edge*.69,2.55,z),.12,.13,steel);
    }
    for(let i=0;i<11;i++){
      const z=12+i*13;
      const point=(x,dz)=>V(side*x,lip(z+dz)+.015,z+dz);
      beam(point(6.6,1.1),point(7.35,-.7),.37,.012,white);
      beam(point(7.35,-.7),point(8.1,1.1),.37,.012,white);
    }
  }
}

export function buildCircuit(scene,settings,shade){
  const route=flightCourse(settings.course),{length,curvature}=route;
  const track={route,length,curvature,sample:s=>localFrame(route,s),
    lampSpacing:length/round(length/37),lampOffset:18};
  ribbon(track,shade,settings);
  scene.add(track.road);
  const structure=steelwork(scene,settings.wet);
  if(route.id==='fjord')viaduct(structure,track);
  else bridge(structure,route.bridge);
  roadFurniture(scene,track,structure,settings.wet);
  signs(scene,structure,track);
  structure.finish();
  track.gates=flightGates(scene,settings.wet,route);
  return track;
}
