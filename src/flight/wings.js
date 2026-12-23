// The transfer sleeve and fold joint live in AX-27 coordinates (metres).
// Both port and starboard use the same right-handed mechanism. Only the
// mounting group and the lettering are mirrored.
import * as T from 'three';
import {serviceLine} from '../service-lines.js';

const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const ink=0x111722, graphite=0x303d4e, papaya=0xff5d0a, white=0xfff6da;
const metal=0xa0acb7, rod=0xdde7fa, bronze=0xc47426;
// Dimensions of the actual slide cartridges, in metres. The open mouths
// and the common sweep of each stack let each smaller section nest inside
// its neighbour. The hinge and the lamp rail stop outside those mouths.
const sweep=.142,outerSweep=.236,fold=1.356,pin=.096;
const tipStart=1.326,span=fold+tipStart+.418;
// Sleeve length, root chord, end chord, half-thickness, deployed station.
const sleeves=[
  [.445,.992,.992,.072,0],
  [.460,.903,.903,.057,.423],
  [.495,.826,.826,.043,.861],
  [.458,.778,.778,.046,0],
  [.450,.696,.696,.033,.436],
  [.462,.608,.608,.023,.864],
  [.418,.291,.144,.013,tipStart],
];
const sleeveOffsets=[0,.017,.019,0,.041,.014,.052];
const {smoothstep,smootherstep,clamp,lerp}=T.MathUtils;
const lugs=[-.206,.174];
const home=.425,reach=1.643,rootZ=.365,rootY=.323;
const railZ=[-.172,.997],deck=.415,axle=.198;
const knuckleDrive=.488;
// One atlas over the whole planform, with independent stencils for each
// side. Each sleeve carries its own piece of the artwork as it slides.
function paint({color,number,model,scale},existing){
  if(typeof document==='undefined')return null;
  const canvas=existing?.image??document.createElement('canvas');
  canvas.width=4096*scale;canvas.height=896*scale;
  const c=canvas.getContext('2d');
  c.scale(scale,scale);
  // For Garage, reserve alpha for the painted sections. Blend the selected
  // pigment under the printed stencil without uploading a new 4K atlas.
  function ink(col){
    c.globalCompositeOperation=col===null?'destination-out':'source-over';
    c.fillStyle=col??'#fff';
  }
  const night='#101823', orange=color, pearl='#fffbeb';
  function polygon(color,...p){
    ink(color);c.beginPath();c.moveTo(p[0],p[1]);
    for(let i=2;i<p.length;i+=2)c.lineTo(p[i],p[i+1]);
    c.closePath();c.fill();
  }
  function rect(col,x,y,w,h){ink(col);c.fillRect(x,y,w,h);}
  function text(str,x,y,size,color,side,skew=0){
    c.save();c.translate(x,y);c.scale(side,1);c.transform(1,0,-skew,1,0,0);
    c.font='900 '+size+'px Arial, sans-serif';c.textAlign='center';ink(color);
    c.fillText(str,0,0);c.restore();
  }
  for(const side of [-1,1]){
    c.save();c.translate(2048,0);c.scale(side,1);
    rect(orange,0,0,2048,768);
    // The charcoal spear leaves an uninterrupted papaya leading edge.
    polygon(night,0,120,935,120,1382,558,1940,574,2048,768,0,768);
    polygon(pearl,0,96,941,96,1386,536,1940,562,1388,548,938,106,0,106);
    polygon('#802410',0,66,830,80,0,83);
    polygon('#ffc565',0,26,2048,26,2048,42,0,42);
    polygon(night,1125,0,1180,0,1660,595,1601,595);
    polygon(pearl,1218,0,1736,0,1985,595,1635,595);
    polygon(night,1700,0,2048,0,2048,768,1960,768);
    // High contrast checker flashes identify the folding outer panel.
    for(let i=0;i<3;i++)for(let j=0;j<6;j++)if((i+j)%2===0){
      const x=1751+i*44+19*j,y=92+j*47;
      polygon(i===2?orange:pearl,x,y,x+44,y,x+63,y+47,x+19,y+47);
    }
    for(let i=0;i<4;i++){
      const x=918+i*30;
      polygon(i===0?pearl:orange,x,440,x+14,440,x+83,537,x+69,537);
    }
    // The flap gap runs uninterrupted behind the registration.
    rect('#161e2b',0,578,2048,190);
    rect('#060c13',0,578,2048,16);
    rect('#74787b',0,598,2048,3);
    rect(orange,0,733,2048,26);
    rect(pearl,0,728,2048,4);
    for(let i=0;i<25;i++){
      const x=18+i*82;
      polygon('#303747',x,608,x+36,608,x-36,723,x-72,723);
    }
    // Narrow witness marks at the sliding joints and countersunk rivets.
    for(const x of [320,627,955,1249,1530,1840]){
      rect('#1a202b',x-3,10,6,748);
      rect('#a0a5aa',x+3,10,2,748);
      for(let j=0;j<10;j++){
        const y=58+j*72;
        rect('#070f16',x-16,y,7,10);rect('#d5dce7',x-15,y,5,5);
      }
    }
    text('APEX',512,447,263,pearl,side,.19);
    text('R I V I E R A',502,530,55,'#ffa347',side);
    // Keep the two digits on opposite sides of the moving seam.
    for(const [radius,color] of [[218,night],[205,pearl],[195,night]]){
      ink(color);c.beginPath();c.arc(1530,314,radius,0,2*Math.PI);c.fill();
    }
    text(number,1514,382,236,pearl,side,.14);
    text(model,1530,448,37,orange,side);
    for(const x of [137,793,1126,1375]){
      text('NO STEP',x,684,25,'#dadde0',side);
    }
    c.restore();
  }
  // Reserve a separate strip for each hatch face. A mipmapped twill is
  // only visible at close range and uses the same material as the wing.
  const tile=document.createElement('canvas');
  tile.width=tile.height=16;
  const weave=tile.getContext('2d');
  for(let i=0;i<4;i++)for(let j=0;j<4;j++){
    weave.fillStyle=['#17222c','#2b3844','#42505d','#212d38'][(i+j)%4];
    weave.fillRect(i*4,j*4,4,4);
  }
  for(const upper of [false,true]){
    c.save();c.translate(upper?2048:0,768);
    rect(c.createPattern(tile,'repeat'),0,0,2048,128);
    polygon(orange,0,0,2048,0,2048,29,710,29,593,76,0,76);
    polygon(pearl,0,80,594,80,711,33,2048,33,2048,38,712,38,595,85,0,85);
    for(let i=0;i<7;i++){
      const x=1400+42*i;
      polygon(i===0?pearl:orange,x,58,x+17,58,x+50,104,x+33,104);
    }
    // Flush quarter-turn fasteners leave the painted centre uninterrupted.
    // Follow the panel return with a fine pinstripe and a hinge index.
    rect(orange,0,116,2048,5);
    rect(night,0,121,2048,7);
    for(let i=0;i<12;i++)rect(pearl,1772+i*13,51,5,i%3?12:25);
    rect(pearl,1768,82,163,4);
    text(upper?model+'   //   LIFT':'KEEP CLEAR',1015,94,43,pearl,1,.12);
    c.restore();
  }
  // Plain swatch for vertex-coloured hardware in the same draw.
  rect('#fff',0,0,32,32);
  if(existing){existing.needsUpdate=true;return existing}
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  // Include stencil coverage once when filtering fine lettering and
  // stripes. Multiplying the filtered texel by alpha again darkens edges.
  map.premultiplyAlpha=color===null;
  map.anisotropy=8;
  return map;
}

// Bake the fasteners, airfoil, supports and end caps into a single
// indexed mesh per rigid part. Positions are local to that part's pivot.
function batch(){
  const pos=[],uv=[],col=[],index=[];
  const color=new T.Color();
  function vertex(p,tint,u=.003,v=.986){
    pos.push(...p);uv.push(u,v);
    color.set(tint);
    col.push(color.r,color.g,color.b);
    return pos.length/3-1;
  }
  function quad(a,b,c,d){
    index.push(a,b,c,a,c,d);
  }
  function solid(geometry,tint){
    const base=pos.length/3;
    const xyz=geometry.attributes.position;
    for(let i=0;i<xyz.count;i++)vertex([xyz.getX(i),xyz.getY(i),xyz.getZ(i)],tint);
    for(const i of geometry.index.array)index.push(i+base);
    geometry.dispose();
  }
  function bar(a,b,r,tint,edges=10){
    const start=V(...a),end=V(...b),axis=end.clone().sub(start);
    const geo=new T.CylinderGeometry(r,r,axis.length(),edges);
    geo.applyQuaternion(new T.Quaternion().setFromUnitVectors(V(0,1),axis.normalize()));
    solid(geo.translate(...start.lerp(end,.5).toArray()),tint);
  }
  // Closed annulus, leaving a true bore for the pin through a bearing.
  function bush(a,b,inner,outer,tint){
    const start=V(...a),end=V(...b),axis=end.clone().sub(start),d=axis.length()*.5;
    const profile=[[inner,-d],[outer,-d],[outer,d],[inner,d],[inner,-d]];
    const geo=new T.LatheGeometry(profile.map(([x,y])=>new T.Vector2(x,y)),12);
    geo.applyQuaternion(new T.Quaternion().setFromUnitVectors(V(0,1),axis.normalize()));
    solid(geo.translate(...start.lerp(end,.5).toArray()),tint);
  }
  function box(x,y,z,w,h,d,tint,angle=0){
    solid(new T.BoxGeometry(w,h,d).rotateZ(angle).translate(x,y,z),tint);
  }
  function mesh(parent,material,name){
    const g=new T.BufferGeometry();
    for(const [key,array,size] of [['position',pos,3],['uv',uv,2],['color',col,3]]){
      g.setAttribute(key,new T.Float32BufferAttribute(array,size));
    }
    g.setIndex(index);g.computeVertexNormals();
    const part=new T.Mesh(g,material);
    part.name=name;
    part.castShadow=part.receiveShadow=true;
    parent.add(part);
    return part;
  }
  return {vertex,quad,bar,bush,box,mesh,get count(){return pos.length/3}};
}

// The shells share an incidence line so a narrower section cannot
// puncture the taper of a larger one at any point in its travel.
function profile(i,r,f,face=0){
  const [length,root,tip,thick]=sleeves[i];
  const chord=lerp(root,tip,r),along=chord*(f-.5);
  const half=thick*(1-.73*f)*Math.sqrt(4*f*(1-f));
  const rise=-.021*along;
  const z=(i<3?sweep:outerSweep)*length*r+along+(i===6?.062*r*r:0);
  return [length*r,rise+face*half,z];
}

function foil(b,i,side,flap=false){
  const f0=flap?.782:0,f1=(i===4||i===5)&&!flap?.747:1;
  const xs=(i<3?0:fold)+sleeves[i][4];
  const rows=i===6?8:3;
  const chord=[f0,...[.001,.005,.014,.029,.055,.106,.18,.27,.38,.52,.64,.72,.79,.92].filter(f=>f>f0&&f<f1),f1];
  const pivot=flap?profile(i,0,.765):[0,0,0];
  function point(r,f,face,tint,skin){
    const left=i===3?.012:0,right=i===2?.988:1;
    const p=profile(i,lerp(left,right,r),f,face);
    const u=.5+side*(xs+p[0])/(2*span);
    const local=p.map((x,k)=>x-pivot[k]);
    return skin?b.vertex(local,tint,u,1-f*768/896):b.vertex(local,tint);
  }
  for(const face of [-1,1]){
    const size=chord.length;
    for(let row=0;row<=rows;row++)for(let a=0;a<size;a++){
      const r=flap?lerp(.09,.958,row/rows):row/rows;
      const id=point(r,chord[a],face,face>0?0xffffff:0xcbc8c2,true);
      if(row&&a){
        if(face>0)b.quad(id-size-1,id-size,id,id-1);
        else b.quad(id-1,id,id-size,id-size-1);
      }
    }
  }
  // Never cap the exit of a telescoping tube. Only its inboard heel
  // and the outer tips are solid. Raised seams on the painted atlas
  // describe the lip without introducing geometry in the sliding path.
  for(const end of flap?[.09]:i===2||i===6?[0,1]:[0]){
    for(let j=1;j<chord.length;j++){
      const a=chord[j-1],z=chord[j];
      const color=j<4?metal:graphite;
      b.quad(point(end,a,1,color),point(end,z,1,color),
        point(end,z,-1,color),point(end,a,-1,color));
    }
  }

  return pivot;
}

function mount(parent,name){
  const node=new T.Group();
  node.name=name;
  parent.add(node);
  return node;
}

// Four slotted locks share the hatch draw. Rotate only the captive heads
// within their sockets, always from the rest pose for reversible playback.
function latchHeads(lid,heads){
  const {position,normal}=lid.geometry.attributes;
  const saved=heads.map(({first,last,y,z})=>({
    first,y,z,p:position.array.slice(first*3,last*3),n:normal.array.slice(first*3,last*3)
  }));
  let previous=0;
  return travel=>{
    if(previous===travel)return;
    previous=travel;
    const a=travel*Math.PI*.5,c=Math.cos(a),s=Math.sin(a);
    for(const {first,y,z,p,n} of saved)for(let j=0;j<p.length;j+=3){
      const i=first+j/3,h=p[j+1]-y,d=p[j+2]-z;
      position.setXYZ(i,p[j]-.001*Math.abs(travel),y+h*c-d*s,z+d*c+h*s);
      normal.setXYZ(i,n[j],n[j+1]*c-n[j+2]*s,n[j+2]*c+n[j+1]*s);
    }
    position.needsUpdate=normal.needsUpdate=true;
  };
}

// This empty-sided radiator housing replaces the road car's solid pod.
// Local origin is on the door seam. Rail slots at either end stay open
// when both leaves return flush over the extended drawer.
function bay(root,skin,label,side,color){
  const b=batch();
  b.box(.374,0,0,.025,.387,1.427,ink);
  for(const sign of [-1,1]){
    const y=sign*axle;
    b.box(.679,y,0,.599,.022,1.418,graphite);
    b.box(.684,y+sign*.014,0,.548,.01,1.401,color);
    b.box(.67,0,sign*.711,.593,.415,.024,graphite);
    b.box(.659,0,sign*.726,.495,.308,.012,ink);
    for(let j=0;j<8;j++)b.box(.452+j*.058,0,sign*.736,.012,.305,.018,graphite,-.12);
    b.box(.964,0,sign*.715,.047,.413,.047,color);
    // The hinge shaft is continuous. The moving knuckles ride its
    // centreline and never pass over the fixed bearing collars.
    b.bar([.989,y,-.722],[.989,y,.722],.009,rod);
    for(const z of [-.675,-.229,.238,.673]){
      b.bar([.989,y,z-.026],[.989,y,z+.026],.016,bronze);
      b.bar([.989,y,z-.015],[.989,y,z+.015],.017,graphite);
    }
    for(let i=0;i<4;i++)b.box(.384,0,sign*(.18+.156*i),.011,.35,.026,graphite);
  }
  // Recessed seal, chassis rail and mirror support boss.
  b.box(.617,.22,-.57,.084,.018,.088,graphite);
  b.box(.684,.22,-.011,.491,.006,.911,ink);
  for(let i=0;i<6;i++){
    const z=-.274+i*.099;
    b.box(.699,.224,z,.335,.007,.023,graphite);
    b.box(.699,.228,z+.01,.335,.004,.004,metal);
  }
  // Swept, rounded cheeks transition from the shoulders to the intake.
  for(const sign of [-1,1]){
    const path=[];
    for(let i=0;i<=16;i++){
      const a=i*Math.PI/32;
      path.push([.435+.211*Math.cos(a),sign*(.699+.127*Math.sin(a))]);
    }
    for(const [x0,x1,tint] of [[.397,.431,ink],[.431,.814,color],[.814,.831,white],[.831,.947,graphite],[.947,.966,color]]){
      for(const [y,z] of path){
        const left=b.vertex([x0,y-deck,z],tint),right=b.vertex([x1,y-deck,z],tint);
        if(z!==path[0][1])b.quad(left-2,right-2,right,left);
      }
    }
    for(const x of [.398,.962]){
      const cap=b.vertex([x,.011,sign*.7],graphite);
      for(const [y,z] of path){
        const id=b.vertex([x,y-deck,z],color);
        if(id>cap+1)b.quad(cap,id-1,id,cap);
      }
    }
  }
  b.box(.675,-.265,0,.399,.092,1.342,ink);
  b.box(.849,-.239,.024,.045,.042,1.383,color);
  for(const z of [-.376,.318]){
    b.box(1.03,.246,z-.013,.019,.044,.068,graphite);
    b.box(.994,.236,z-.013,.089,.017,.067,graphite);
    b.box(.959,.221,z-.013,.019,.034,.066,graphite);
    b.bush([1.03,.282,z-.051],[1.03,.282,z+.025],.011,.021,metal);
  }
  // Split bearing shoes line the relief slots, leaving the slide channels
  // unobstructed inboard and outboard of the lid.
  for(const sign of [-1,1]){
    const z=sign*.608;
    b.box(.958,.043,z,.046,.013,.133,metal);
    b.box(.958,-.043,z+sign*.049,.046,.013,.036,metal);
    b.box(.958,0,z+sign*.078,.044,.086,.012,graphite);
  }
  const well=b.mesh(root,skin,label+' sidepod well');
  well.position.set(0,deck,.438);
  function lid(dir){
    const panel=batch();
    // Each leaf has two relief cuts for the stationary drawer guides.
    // Preserve UVs through the cutouts and give the visible edge a return.
    const rows=[[0,0],[.075,.012],[.5,.019],[.718,.017],[.922,.013],[1,.005]];
    for(const [lo,hi] of [[-.673,-.518],[-.518,.518],[.518,.673]]){
      const n=Math.abs(lo)>.52||hi>.52?4:rows.length;
      for(let i=0;i<n;i++){
        const [f,x]=rows[i];
        for(const z of [lo,hi]){
          const v=dir>0?f:1-f;
          const id=panel.vertex([x,-dir*.192*f,z],0xffffff,
            (dir>0?.75:.25)-side*.361*z,(125-122*v)/896);
          if(i){
            const k=id-(z===hi?1:0);
            if(z===hi){
              if(dir>0)panel.quad(k-2,k-1,k+1,k);
              else panel.quad(k-2,k,k+1,k-1);
            }
          }
        }
      }
      const h=rows[n-1][0]*.192;
      panel.box(.003,-dir*(h*.5+.003),(hi+lo)*.5,.008,h-.014,hi-lo,ink);
      panel.box(.009,-dir*(h-.006),(hi+lo)*.5,.011,.009,hi-lo,metal);
    }
    const heads=[];
    for(const z of [-.628,-.401,.401,.628]){
      const y=-dir*.093;
      panel.bar([.001,y,z],[.021,y,z],.014,ink);
      panel.bush([.021,y,z],[.022,y,z],.010,.013,bronze);
      const first=panel.count;
      panel.bar([.019,y,z],[.0235,y,z],.009,rod,8);
      panel.box(.02375,y,z,.0005,.004,.014,ink);
      heads.push({first,last:panel.count,y,z});
    }
    for(const z of [-.51,.49]){
      panel.bar([0,0,z-.047],[0,0,z+.047],.017,graphite);
      panel.bar([0,0,z-.034],[0,0,z+.034],.018,metal);
    }
    const part=panel.mesh(well,skin,label+(dir>0?' upper hatch':' lower hatch'));
    return [part,latchHeads(part,heads)];
  }
  const [upper,topLocks]=lid(1),[lower,bottomLocks]=lid(-1);
  const cover=shoulder(root,skin,label,color);
  return p=>{
    const release=smootherstep(p,0,.023)-smootherstep(p,.542,.579);
    topLocks(release);
    bottomLocks(-release);
    cover.rotation.z=-Math.PI*smootherstep(p,.366,.699);
    const split=smootherstep(p,.012,.116)-smootherstep(p,.401,.542);
    const aft=.021*(smootherstep(p,.051,.147)-smootherstep(p,.369,.485));
    upper.position.set(.989,axle,aft);
    lower.position.set(.989,-axle,aft);
    upper.rotation.z=1.63*split;
    lower.rotation.z=-1.59*split;
    return cover.rotation.z;
  };
}

// An inverted root panel doubles as a fairing above the cooling duct.
// Roll it over its high axle only once the lift carriage is outboard.
function shoulder(root,skin,label,color){
  const b=batch();
  const zones=[[0,.068,graphite],[.068,.091,white],[.091,.14,color],[.14,.54,ink],
    [.54,.564,white],[.564,.831,color],[.831,.86,graphite],[.86,1,color]];
  for(const sign of [-1,1])for(const [lo,hi,tint] of zones){
    for(let i=0;i<=7;i++){
      const f=lerp(lo,hi,i/7),z=1.011*f-.502;
      const y=sign*.046*Math.sqrt(4*f*(1-f))*(1-.58*f);
      const start=b.vertex([-.595,y,z],tint),end=b.vertex([-.034,y,z],tint);
      if(i)b.quad(start-2,end-2,end,start);
    }
  }
  for(const x of [-.595,-.034]){
    const centre=b.vertex([x,0,0],graphite);
    for(let i=0;i<=64;i++){
      const a=i*Math.PI/32,f=.5+.5*Math.cos(a);
      const j=b.vertex([x,.046*Math.sin(a)*(1-.58*f),1.011*f-.502],metal);
      if(i)b.quad(centre,j-1,j,centre);
    }
  }
  for(const z of [-.376,.318]){
    b.bar([0,0,z-.101],[0,0,z+.101],.009,rod);
    for(const sign of [-1,1]){
      b.bar([0,0,z+.047*sign],[0,0,z+.087*sign],.018,bronze);
      b.box(-.026,0,z+.069*sign,.043,.027,.032,graphite);
    }
  }
  for(let i=0;i<6;i++){
    const z=-.267+.049*i;
    b.box(-.31,.039,z,.356,.007,.022,graphite);
    b.box(-.31,.043,z+.007,.356,.003,.006,metal);
  }
  const fairing=b.mesh(root,skin,label+' root panel');
  fairing.position.set(1.03,.697,.425);
  return fairing;
}

// Side-by-side drawer runners carry the wing through the open pocket.
// The slides overlap even at full travel. A short crosshead joins them
// to the vertical rams without leaving rail ends projecting outboard.
function drawer(root,skin,label){
  const stages=[],lines=[];
  for(let i=0;i<4;i++){
    const b=batch();
    for(const z of railZ){
      const sign=z<0?-1:1;
      const lane=z+sign*[.073,.050,.027,0][i];
      const paint=[graphite,metal,ink,graphite][i];
      const width=i===3?.104:.488;
      if(i===2){
        b.box(.5*width,deck-.002,lane,width,.044,.022,paint);
        for(const d of [-1,1]){
          b.box(.5*width,deck+.025,lane+d*.00975,width-.020,.01,.0025,metal);
        }
        b.box(.017,deck+.025,lane,.024,.01,.017,bronze);
        b.box(width-.036,deck+.025,lane,.014,.01,.017,bronze);
      }else{
        b.box(.5*width,deck,lane,width,.048,.022,paint);
        b.box(.5*width,deck+.026,lane,width-.020,.008,.017,i%2?bronze:rod);
      }
      b.box(.5*width,deck-.027,lane,width-.007,.007,.02,metal);
      b.box(width-.015,deck,lane,.027,.061,.022,i%2?papaya:graphite);
      if(i===3){
        b.box(.015,deck-.046,z,.056,.043,.047,graphite);
        b.bar([0,.275,z],[0,.343,z],.026,bronze);
      }
    }
    stages.push(b.mesh(root,skin,label+(i===3?' crosshead':' transfer ram '+i)));
    if(i===2)for(const z of railZ){
      const lane=z+Math.sign(z)*.027;
      lines.push(serviceLine(stages[i],.029,.445,deck+.025,lane,.0044,papaya));
    }
  }
  return q=>{
    for(let i=0;i<lines.length;i++)lines[i](q*2.5+i*Math.PI);
    for(let i=0;i<stages.length;i++)stages[i].position.x=home+(reach-home)*i*q/3;
  };
}

// Lock bolts travel along tracks beyond the chord. The unlatched heads
// clear the sweep of the outboard keepers through the entire fold.
function locks(station,skin,label){
  const b=batch(),x=sleeves[2][0];
  for(const sign of [-1,1]){
    const z=x*sweep+sign*.423;
    b.bar([x-.093,.077,z],[x+.055,.077,z],.007,rod);
    b.bar([x-.092,.077,z],[x-.054,.077,z],.013,bronze);
    b.bar([x-.108,.077,z],[x-.095,.077,z],.011,metal,6);
    b.bar([x-.067,.077,z],[x-.051,.077,z],.014,0x39f4cd);
  }
  return b.mesh(station,skin,label+' spar locks');
}

function mechanism(parent,skin,side,body,color){
  const label=side===1?'Starboard':'Port';
  const root=mount(parent,label+' rack');
  root.scale.x=side;
  // On a complete car the flush lids stay in view when the hidden
  // flight kit stops updating. The bare test rig carries its own housing.
  const fairing=body?mount(body,label+' fairing'):root;
  fairing.scale.x=side;
  const openBay=bay(fairing,skin,label,side,color);
  const slideRack=drawer(root,skin,label);
  const carrier=mount(root,label+' carrier');
  const knuckle=mount(carrier,label+' fold hinge');
  const outer=mount(knuckle,label+' outer spar');
  outer.position.y=-pin;
  const elbow=mount(outer,label+' winglet hinge');
  const stations=[],flaps=[];
  for(const [i,[l]] of sleeves.entries()){
    const movable=i===6?elbow:i<3?carrier:outer;
    const b=batch();
    foil(b,i,side);
    if(i===0){
      // A continuous heel rib sits inboard of all nested foils.
      b.box(.003,-.002,0,.012,.083,1.019,graphite);
      b.box(.004,.061,0,.013,.012,.922,papaya);
      for(const z of railZ){
        const k=z-rootZ,sign=Math.sign(k);
        b.box(.003,.009,k*.5,.014,.077,Math.abs(k),graphite);
        b.box(.003,.05,k*.5,.014,.013,Math.abs(k),metal);
        b.bar([0,.012,k],[0,.048,k],.014,graphite);
        b.bar([0,.029,k],[0,.04,k],.014,bronze);
        b.bar([0,.027,k],[0,.027,k-sign*.057],.013,metal);
      }
    }
    if(i===2||i===3){
      const x=i===2?l:0,dir=i===2?-1:1,z0=x*sweep;
      const lug=i===2?l-.060:.103,aft=z0+knuckleDrive;
      b.box(lug,.022,aft-.06,.018,.018,.142,graphite);
      b.box(lug,.035,aft-.063,.016,.007,.126,papaya);
      b.bar([lug,.024,aft-.024],[lug,.024,aft+.024],.022,graphite);
      b.bar([lug,.024,aft-.028],[lug,.024,aft+.028],.011,rod,6);
      for(const sign of [-1,1]){
        const z=z0+sign*.423,keeper=x+dir*.034;
        b.box(keeper,.034,z-sign*.032,.021,.056,.077,graphite);
        b.bush([keeper-.014,.077,z],[keeper+.014,.077,z],.010,.013,metal);
        b.bush([keeper-.006,.077,z],[keeper+.006,.077,z],.011,.015,graphite);
      }
      for(const z of lugs){
        const k=z0+z;
        // Fork and tongue occupy separate longitudinal lanes; their
        // bearings share only the polished through-pin.
        for(const j of i===2?[-1,1]:[0]){
          const h=k+j*.044;
          b.box(x+dir*.023,.057,h,.012,.081,.029,graphite,dir*.091);
          b.box(x+dir*.023,pin-.006,h,.015,.022,.031,metal);
          b.bush([x,pin,h-.017],[x,pin,h+.017],.011,.024,j?graphite:bronze);
        }
        if(i===2){
          b.bar([x,pin,k-.068],[x,pin,k+.068],.009,rod);
          for(const d of [-1,1]){
            b.bar([x,pin,k+d*.061],[x,pin,k+d*.065],.021,papaya);
            b.bar([x,pin,k+d*.065],[x,pin,k+d*.071],.013,rod,6);
          }
        }
      }
    }
    if(i===5){
      for(const z of [-.106,.088]){
        b.bar([l,.024,l*outerSweep+z-.029],[l,.024,l*outerSweep+z+.029],.011,graphite);
      }
    }
    const station=b.mesh(movable,skin,label+' sleeve '+(i+1));
    stations.push(station);
    if(i===4||i===5){
      const a=batch(),pivot=foil(a,i,side,true);
      const flap=a.mesh(station,skin,label+' flaperon '+(i-3));
      flap.position.fromArray(pivot);
      const axis=V(...profile(i,1,.765)).sub(flap.position).normalize();
      flaps.push({flap,axis});
    }
  }
  const tip=stations[6];
  // Protective navigation lamp rail, one lens facing each chase angle.
  const bulb=batch();
  const nav=side===1?0x20ffad:0xff2738;
  bulb.bar([.423,.004,.086],[.423,.004,.231],.008,nav);
  bulb.bar([.416,0,.089],[.43,0,.089],.009,0xfffced);
  bulb.bar([.416,0,.229],[.43,0,.229],.009,0xfffced);
  const lights=bulb.mesh(tip,new T.MeshBasicMaterial({vertexColors:true,toneMapped:false}),label+' position lights');
  lights.castShadow=lights.receiveShadow=false;
  const beacon=new T.Sprite(new T.SpriteMaterial({
    map:parent.userData.glow,color:nav,transparent:true,depthWrite:false,
    blending:T.AdditiveBlending,toneMapped:false
  }));
  beacon.position.set(.42,.005,.161);
  tip.add(beacon);
  return {root,carrier,knuckle,elbow,stations,flaps,beacon,side,openBay,slideRack,bolts:locks(stations[2],skin,label)};
}

// All lifting jacks share one cylinder mesh. The piston slides into the
// fixed-length sleeve, with a brass gland at the open end of each barrel.
function hydraulics(parent){
  const mesh=new T.InstancedMesh(new T.CylinderGeometry(1,1,1,10),
    new T.MeshStandardMaterial({metalness:.59,roughness:.28}),6*5);
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.name='Lift hydraulics';
  mesh.frustumCulled=false;
  mesh.castShadow=mesh.receiveShadow=true;
  parent.add(mesh);
  const a=V(),axis=V(),up=V(0,1),mid=V(),scale=V();
  const q=new T.Quaternion(),matrix=new T.Matrix4(),color=new T.Color();
  for(let j=0;j<mesh.count;j++)mesh.setColorAt(j,color.setHex([graphite,rod,bronze,ink,metal][j%5]));
  let at=0;
  function cylinder(lo,hi,r){
    mid.copy(a).addScaledVector(axis,(lo+hi)*.5);
    scale.set(r,hi-lo,r);
    mesh.setMatrixAt(at++,matrix.compose(mid,q,scale));
  }
  function jack(limit,size){
    const length=axis.length(),barrel=Math.min(limit,.82*length);
    axis.normalize();
    q.setFromUnitVectors(up,axis);
    cylinder(0,barrel,.043*size);
    cylinder(barrel,length,.020*size);
    cylinder(.90*barrel,barrel,.05*size);
    cylinder(barrel*.61,barrel*.80,.044*size);
    cylinder(.10*barrel,.19*barrel,.046*size);
  }
  return wings=>{
    at=0;
    for(const {carrier,side,knuckle} of wings){
      const angle=carrier.rotation.z,x=carrier.position.x,y=carrier.position.y;
      const co=Math.cos(angle),si=Math.sin(angle);
      // Each vertical tower rides the outboard drawer. Four equal-length
      // plungers overlap at full travel. Their collars never pass through
      // the lid because the towers rise only outside its swept volume.
      for(const z of railZ){
        a.set(side*x,.243,z);
        axis.set(0,1,0);
        q.identity();
        const stroke=(y-rootY)/3;
        for(let i=0;i<4;i++)cylinder(i*stroke,i*stroke+.13,.023-.004*i);
        cylinder(3*stroke+.109,3*stroke+.126,.018);
      }
      const {x:h,z:offset}=knuckle.position;
      const axle=angle+knuckle.rotation.z;
      a.set(side*(x+(h-.060)*co-.024*si),y+(h-.060)*si+.024*co,carrier.position.z+offset+knuckleDrive);
      axis.set(side*(x+h*co-pin*si+.103*Math.cos(axle)+(pin-.024)*Math.sin(axle)),
        y+h*si+pin*co+.103*Math.sin(axle)-(pin-.024)*Math.cos(axle),a.z).sub(a);
      jack(.157,.47);
    }
    mesh.instanceMatrix.needsUpdate=true;
  };
}

function glow(){
  const n=64,data=new Uint8Array(n*n*4);
  for(let i=0;i<n*n;i++){
    const d=Math.hypot(i%n-31.5,(i/n|0)-31.5)/32;
    data.set([255,255,255,Math.round(255*Math.max(0,1-d)**3)],4*i);
  }
  const tex=new T.DataTexture(data,n,n);
  tex.magFilter=T.LinearFilter;
  tex.needsUpdate=true;
  return tex;
}

/**
 * Attach the flight kit without rebuilding the garage car. Supply linear
 * travel (0..1 over 2.6 s), roll in radians, and elapsed seconds. Every
 * transform is evaluated from absolute inputs so playback can seek freely.
 */
// Rivals may fly a different chassis from the player. Take the markings
// from the car that owns this wing. Garage paint can still supply its own.
export function createWings(car,{
  color='#ff6108',number=car.userData.registration?.number??'27',
  model=car.userData.registration?.model??'AX-27',scale=1,body=null,palette
}={}){
  const group=mount(car,'AX-27 flight kit');
  group.userData.glow=glow();
  const atlas={color:palette?null:color,number,model,scale};
  const skin=new T.MeshStandardMaterial({map:paint(atlas),vertexColors:true,
    roughness:.31,metalness:.27,side:T.DoubleSide});
  if(palette){
    const pigment={value:new T.Color(color)};
    skin.onBeforeCompile=shader=>{
      shader.uniforms.pigment=pigment;
      shader.fragmentShader='uniform vec3 pigment;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
        vec4 stencil=texture2D(map,vMapUv);
        diffuseColor.rgb*=stencil.rgb+pigment*(1.-stencil.a);
      `);
    };
    car.userData.wingPaint=(next,code)=>{
      pigment.value.setHex(next.primary);
      if(code===atlas.model)return;
      atlas.model=code;
      paint(atlas,skin.map);
    };
  }
  const paintColor=palette?.primary??new T.Color(color).getHex();
  const wings=[mechanism(group,skin,-1,body,paintColor),mechanism(group,skin,1,body,paintColor)];
  const drive=hydraulics(group);
  // Pack one half of the symmetric mechanism for the velocity pass.
  // Each frame has three xy origins and unit axes, their z origins, the
  // sleeve travels and the two span limits (six vec4 uniforms in total).
  // All values come from the live hinges, including flex during flight.
  const motion=new Float32Array(24);
  // Unlike the mirrored spars, each flaperon responds independently to
  // steering and bank. Keep the actual, limited angles in port-first order.
  const flapAngles=car.userData.flapAngles=new Float32Array(4);
  function axis(i,x,y,a){
    motion[i]=x;motion[i+1]=y;motion[i+2]=Math.cos(a);motion[i+3]=Math.sin(a);
  }
  function wingTransform({carrier,knuckle,elbow,stations}){
    const {x,y,z}=carrier.position;
    const a=carrier.rotation.z,b=a+knuckle.rotation.z;
    const joint=knuckle.position.x,end=elbow.position.x;
    axis(0,x,y,a);
    axis(4,x+joint*motion[2]-pin*motion[3]+pin*Math.sin(b),
      y+joint*motion[3]+pin*motion[2]-pin*Math.cos(b),b);
    axis(8,motion[4]+end*motion[6]-elbow.position.y*motion[7],
      motion[5]+end*motion[7]+elbow.position.y*motion[6],b+elbow.rotation.z);
    motion[12]=z;
    motion[13]=z+knuckle.position.z;
    motion[14]=motion[13]+elbow.position.z;
    motion[15]=elbow.position.y;
    motion[16]=stations[1].position.x;
    motion[17]=stations[2].position.x;
    motion[18]=stations[4].position.x;
    motion[19]=stations[5].position.x;
    motion[20]=joint;
    motion[21]=end;
    motion[22]=sweep;
    motion[23]=outerSweep;
  }
  function pose(progress,bank=0,t=0,state){
    const p=clamp(progress,0,1);
    group.visible=p>0;
    // Rail translation, lift and knuckle rotation are independent axes.
    // The drawer does not move until the hinges clear the opening. The
    // same geometric interlocks run backwards when the aircraft lands.
    const slide=smoothstep(p,.099,.353),lift=smoothstep(p,.284,.454);
    const lock=smootherstep(p,.704,.785);
    const unfold=smoothstep(p,.305,.633),rake=smoothstep(p,.728,.974);
    const flex=.041*clamp(state?.flex??0,-.6,3.1);
    const camber=state?.air?clamp(.92*(state.alpha??0)+.18*(state.brake??0),-.04,.32):0;
    const strain=Math.abs(clamp(bank,-1.5,1.5));
    for(const {carrier,knuckle,elbow,stations,flaps,beacon,side,openBay,slideRack,bolts} of wings){
      car.userData.rootPanelAngle=openBay(p);
      bolts.position.x=-.135*(1-lock);
      slideRack(slide);
      carrier.position.set(lerp(home,reach,slide),rootY+.374*lift,rootZ);
      carrier.rotation.z=lift*(.096+rake*(.026*strain+.84*flex));
      const extend=(i,from,to)=>lerp(sleeveOffsets[i],sleeves[i][4]-sleeves[i-1][4],smoothstep(p,from,to));
      const pos1=extend(1,.326,.541),pos2=pos1+extend(2,.39,.632);
      stations[1].position.set(pos1,0,pos1*sweep);
      stations[2].position.set(pos2,0,pos2*sweep);
      const joint=pos2+sleeves[2][0];
      knuckle.position.set(joint,pin,joint*sweep);
      knuckle.rotation.z=lerp(Math.PI,.034,unfold);
      const pos4=extend(4,.538,.741),pos5=pos4+extend(5,.63,.83);
      stations[4].position.set(pos4,0,pos4*outerSweep);
      stations[5].position.set(pos5,0,pos5*outerSweep);
      const end=pos5+extend(6,.726,.899);
      elbow.position.set(end,.024,end*outerSweep);
      elbow.rotation.z=.917*smootherstep(p,.901,1);
      stations[6].position.y=-.024;
      const correction=side*(.14*clamp(bank,-1.2,1.2)+.31*(state?.aileron??0));
      // Inboard flap carries more lift, outboard flap more roll authority.
      // Keep each flush until its leading sleeve has uncovered its pivot.
      for(const [i,{flap,axis}] of flaps.entries()){
        const check=.19*smoothstep(p,.835+.023*i,.945+.019*i);
        const response=camber*(i?.76:1)+correction*(i?1:.72);
        const buffet=state?.air ? .003*strain*Math.sin(t*(73+i*16)+side+i):0;
        const angle=clamp(check+smootherstep(p,.94,1)*(response-.155+buffet),-.49,.55);
        flap.quaternion.setFromAxisAngle(axis,angle);
        flapAngles[(side<0?0:2)+i]=angle;
      }
      // A paired white-hot strobe over the steady red and green lamps.
      const phase=t-Math.floor(t/1.65)*1.65;
      const flash=Math.exp(-900*(phase-.084)**2)+Math.exp(-900*(phase-.226)**2);
      beacon.scale.setScalar(.34+.41*flash);
      beacon.material.opacity=smoothstep(p,.785,.919)*(.62+.38*flash);
      beacon.visible=p>.785;
    }
    if(group.visible)wingTransform(wings[1]);
    car.userData.wingMotion=group.visible?motion:null;
    drive(wings);
  }
  pose(0);
  return pose;
}
