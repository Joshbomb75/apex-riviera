// The transfer sleeve and fold joint live in AX-27 coordinates (metres).
// Both port and starboard use the same right-handed mechanism. Only the
// mounting group and the lettering are mirrored.
import * as T from 'three';

const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const ink=0x111722, graphite=0x303d4e, papaya=0xff5d0a, white=0xfff6da;
const metal=0xa0acb7, rod=0xdde7fa, bronze=0xc47426;
const sweep=.258, outerSweep=.375, fold=1.945, pin=.082;
const tipStart=1.792, span=fold+tipStart+.425;
// Sleeve length, root chord, end chord, thickness ratio, deployed station.
const sleeves=[
  [.715,1.38,1.293,.108,0],
  [.691,1.27,1.198,.091,.649],
  [.669,1.177,1.089,.077,1.276],
  [.658,1.055,.98,.096,0],
  [.632,.955,.828,.079,.607],
  [.613,.813,.593,.061,1.179],
  [.418,.557,.196,.059,tipStart],
];
// Retraction stop on each preceding sleeve, not the wing root.
const sleeveOffsets=[0,.025,.024,0,.026,.021,.157];
const {smoothstep,smootherstep,clamp,lerp}=T.MathUtils;
const lugs=[-.291,.243],boltOffset=.158;

// One atlas over the whole planform, with independent stencils for each
// side. Each sleeve carries its own piece of the artwork as it slides.
function paint({color,number,model,scale}){
  if(typeof document==='undefined')return null;
  const canvas=document.createElement('canvas');
  canvas.width=4096*scale;canvas.height=896*scale;
  const c=canvas.getContext('2d');
  c.scale(scale,scale);
  const night='#101823', orange=color, pearl='#fffbeb';
  function polygon(color,...p){
    c.fillStyle=color;c.beginPath();c.moveTo(p[0],p[1]);
    for(let i=2;i<p.length;i+=2)c.lineTo(p[i],p[i+1]);
    c.closePath();c.fill();
  }
  function rect(col,x,y,w,h){c.fillStyle=col;c.fillRect(x,y,w,h);}
  function text(str,x,y,size,color,side,skew=0){
    c.save();c.translate(x,y);c.scale(side,1);c.transform(1,0,-skew,1,0,0);
    c.font='900 '+size+'px Arial, sans-serif';c.textAlign='center';c.fillStyle=color;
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
      c.fillStyle=color;c.beginPath();c.arc(1530,314,radius,0,2*Math.PI);c.fill();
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
    text(upper?model+'   //   LIFT':'KEEP CLEAR',1015,94,43,pearl,1,.12);
    c.restore();
  }
  // Plain swatch for vertex-coloured hardware in the same draw.
  rect('#fff',0,0,32,32);
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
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
    color.setHex(tint);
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
  return {vertex,quad,bar,box,mesh};
}

// Closed trailing edge NACA thickness law, with a cambered mean line and
// slight nose-up incidence. The outermost sleeve carries a curved winglet.
function profile(i,r,f,face=0){
  const [length,root,tip,tc]=sleeves[i];
  const chord=lerp(root,tip,r);
  const half=5*tc*(.2969*Math.sqrt(f)-.126*f-.3516*f*f+.2843*f**3-.1036*f**4);
  const rise=.019*4*f*(1-f)-.033*(f-.30);
  const z=(i<3?sweep:outerSweep)*length*r+chord*(f-.5)+(i===6 ? .107*r*r : 0);
  return [length*r,chord*(rise+face*half),z];
}

function foil(b,i,side,flap=false){
  const f0=flap ? .77 : 0, f1=(i===4||i===5)&&!flap ? .759 : 1;
  const xs=(i<3?0:fold)+sleeves[i][4];
  const rows=i===6?8:3;
  const chord=[f0,...[.001,.005,.014,.029,.055,.106,.18,.27,.38,.52,.64,.72,.79,.92].filter(f=>f>f0&&f<f1),f1];
  const pivot=flap?profile(i,0,.765):[0,0,0];
  function point(r,f,face,tint,skin){
    const p=profile(i,r,f,face);
    const u=.5+side*(xs+p[0])/(2*span);
    const local=p.map((x,k)=>x-pivot[k]);
    return skin?b.vertex(local,tint,u,1-f*768/896):b.vertex(local,tint);
  }
  for(const face of [-1,1]){
    const size=chord.length;
    for(let row=0;row<=rows;row++)for(let a=0;a<size;a++){
      const id=point(row/rows,chord[a],face,face>0?0xffffff:0xcbc8c2,true);
      if(row&&a){
        if(face>0)b.quad(id-size-1,id-size,id,id-1);
        else b.quad(id-1,id,id-size,id-size-1);
      }
    }
  }
  for(const end of [0,1]){
    for(let j=1;j<chord.length;j++){
      const a=chord[j-1],z=chord[j];
      const color=j<4?metal:graphite;
      b.quad(point(end,a,1,color),point(end,z,1,color),
        point(end,z,-1,color),point(end,a,-1,color));
    }
  }
  if(f0>0||f1<1){
    const f=f0>0?f0:f1;
    b.quad(point(0,f,1,ink),point(0,f,-1,ink),point(1,f,-1,ink),point(1,f,1,ink));
  }
  return pivot;
}

function mount(parent,name){
  const node=new T.Group();
  node.name=name;
  parent.add(node);
  return node;
}

// The sidepod cassette travels on a short transverse rail. Two independent
// lids break the seam, slide aft along the bright longitudinal axles, then
// return around the lift rams. The folded wing clears the lips before lift.
function bay(root,skin,label,side,rest){
  const b=batch();
  b.box(-.043,0,0,.052,.348,1.593,ink);
  for(const sign of [-1,1]){
    const y=sign*.177;
    b.box(-.026,y,0,.064,.022,1.636,graphite);
    b.bar([.008,y,-.806],[.008,y,.898],.011,rod);
    b.box(-.027,0,sign*.812,.073,.352,.03,graphite);
    for(const z of [-.686,-.239,.237,.689]){
      b.bar([.008,y,z-.041],[.008,y,z+.041],.018,bronze);
      b.bar([.008,y,z-.015],[.008,y,z+.015],.019,graphite);
    }
  }
  const bay=b.mesh(root,skin,label+' sidepod well');
  function lid(dir){
    const panel=batch();
    // Local y points toward the split. The crown blends into bevels
    // on either edge, with a rolled metal lip and inset hex fasteners.
    for(const [i,[f,x]] of [[0,0],[.08,.015],[.54,.024],[.92,.019],[1,.008]].entries()){
      for(const end of [-1,1]){
        const v=dir>0?f:1-f;
        const u=dir>0?.75:.25;
        const z=end*(.8-.029*Math.abs(2*f-1)**4);
        const id=panel.vertex([x,-dir*.171*f,z],0xffffff,u-end*side*.247, (125-122*v)/896);
        if(i&&end===1){
          if(dir>0)panel.quad(id-3,id-1,id,id-2);
          else panel.quad(id-3,id-2,id,id-1);
        }
      }
    }
    panel.box(.005,-dir*.091,0,.01,.15,1.552,ink);
    panel.box(.011,-dir*.165,0,.014,.009,1.546,metal);
    for(const z of [-.731,-.34,.34,.731]){
      panel.bar([.001,-dir*.082,z],[.026,-dir*.082,z],.016,ink);
      panel.bar([.022,-dir*.082,z],[.028,-dir*.082,z],.01,rod,6);
    }
    for(const z of [-.564,.552]){
      panel.bar([0,0,z-.06],[0,0,z+.06],.021,graphite);
      panel.bar([0,0,z-.043],[0,0,z+.043],.022,metal);
    }
    return panel.mesh(bay,skin,label+(dir>0?' upper hatch':' lower hatch'));
  }
  const upper=lid(1),lower=lid(-1);
  return p=>{
    bay.position.set(lerp(rest,.888,smootherstep(p,0,.064)),.389,.379);
    const split=smootherstep(p,.032,.146)-smootherstep(p,.397,.545);
    const aft=smootherstep(p,.075,.2)-smootherstep(p,.377,.485);
    upper.position.set(.008,.177+.021*split,.096*aft);
    lower.position.set(.008,-.177-.014*split,.096*aft);
    upper.rotation.z=1.65*split;
    lower.rotation.z=-1.54*split;
  };
}

// Sliding bolts bridge the two halves of the knuckle only after the
// outboard panel has swung into line. Both bolts share one draw call.
function locks(station,skin,label){
  const b=batch(),x=sleeves[2][0];
  for(const offset of lugs){
    const z=x*sweep+offset+boltOffset;
    b.bar([x-.119,pin+.017,z],[x+.114,pin+.017,z],.013,rod);
    b.bar([x-.105,pin+.017,z],[x-.058,pin+.017,z],.024,bronze);
    b.bar([x-.119,pin+.017,z],[x-.109,pin+.017,z],.021,metal,6);
    b.bar([x-.073,pin+.017,z],[x-.059,pin+.017,z],.025,0x39f4cd);
  }
  return b.mesh(station,skin,label+' spar locks');
}

function mechanism(parent,skin,side,body){
  const label=side===1?'Starboard':'Port';
  const root=mount(parent,label+' rack');
  root.scale.x=side;
  // On a complete car the flush lids stay in view when the hidden
  // flight kit stops updating. A standalone rack packs them inboard.
  const fairing=body?mount(body,label+' fairing'):root;
  fairing.scale.x=side;
  const openBay=bay(fairing,skin,label,side,body?.874:.692);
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
      // Carbon socket, sliding rail and two lift ram clevises.
      b.box(-.069,-.051,0,.196,.152,1.025,graphite);
      b.box(-.083,-.023,0,.196,.132,.94,papaya);
      b.box(-.066,.037,0,.097,.025,.926,ink);
      b.box(-.066,.048,0,.031,.009,.882,white);
      b.box(.049,.009,0,.092,.152,1.03,graphite);
      b.box(.046,.086,0,.087,.012,1.011,papaya);
      for(const z of [-.427,.471]){
        b.box(.18,-.045,z,.205,.066,.088,ink);
        b.bar([.215,-.071,z-.06],[.215,-.071,z+.06],.026,metal);
        for(let j=0;j<3;j++){
          const x=.024+j*.026;
          b.bar([x,.091,z],[x,.096,z],.009,metal,6);
        }
      }
    }
    if(i===2||i===3){
      // Stand the actuator just behind the trailing edge so it clears
      // the skin even at full fold. Its lugs ride the very same pin.
      const lug=i===2?l-.40:.138;
      const aft=(i===2?l*sweep:0)+.619;
      b.box(lug,.004,aft-.121,.045,.038,.249,graphite);
      b.box(lug,.018,aft-.102,.026,.021,.206,papaya);
      b.bar([lug,.029,aft-.037],[lug,.029,aft+.037],.037,graphite);
      b.bar([lug,.029,aft-.041],[lug,.029,aft+.041],.019,rod,6);
      // Two interlocking pin pairs sit above the skins. In the stowed
      // pose the ends of both sleeves sit on opposite sides of the pin.
      const x=i===2?l:0,dir=i===2?-1:1,z0=i===2?l*sweep:0;
      for(const z of lugs){
        const k=z0+z;
        b.box(x+dir*.083,.047,k,.147,.038,.097,graphite,-dir*.34);
        b.box(x+dir*.064,.069,k,.114,.016,.071,metal,-dir*.34);
        // Socket and keeper for the cross-bolt, on the two moving leaves.
        const at=x+dir*.086;
        const seat=k+boltOffset;
        b.box(at,.061,k+.099,.045,.031,.16,graphite);
        b.bar([at-.025,pin+.017,seat],[at+.025,pin+.017,seat],.031,graphite);
        b.bar([at-.012,pin+.017,seat],[at+.012,pin+.017,seat],.032,metal);
        if(i===2){
          b.bar([x,pin,k-.111],[x,pin,k+.111],.021,metal);
          for(const d of [-1,1]){
            b.bar([x,pin,k+d*.058],[x,pin,k+d*.097],.046,graphite,14);
            b.bar([x,pin,k+d*.097],[x,pin,k+d*.104],.038,papaya);
            b.bar([x,pin,k+d*.107],[x,pin,k+d*.117],.018,rod,6);
          }
        }else{
          b.bar([x,pin,k-.051],[x,pin,k+.051],.044,bronze,14);
          b.bar([x,pin,k-.012],[x,pin,k+.012],.045,ink,14);
        }
      }
    }
    if(i===5){
      for(const z of [-.132,.125]){
        b.bar([l,.015,l*outerSweep+z-.046],[l,.015,l*outerSweep+z+.046],.024,graphite);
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
  bulb.bar([.411,.004,.178],[.411,.004,.366],.014,nav);
  bulb.bar([.407,0,.181],[.419,0,.181],.022,0xfffced);
  bulb.bar([.407,0,.362],[.418,0,.362],.022,0xfffced);
  const lights=bulb.mesh(tip,new T.MeshBasicMaterial({vertexColors:true,toneMapped:false}),label+' position lights');
  lights.castShadow=lights.receiveShadow=false;
  const beacon=new T.Sprite(new T.SpriteMaterial({
    map:parent.userData.glow,color:nav,transparent:true,depthWrite:false,
    blending:T.AdditiveBlending,toneMapped:false
  }));
  beacon.position.set(.42,.005,.282);
  tip.add(beacon);
  return {root,carrier,knuckle,elbow,stations,flaps,beacon,side,openBay,bolts:locks(stations[2],skin,label)};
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
      for(const z of [-.427,.471]){
        a.set(side*.54,.242,.39+z);
        axis.set(side*(x+.215*co+.071*si),y+.215*si-.071*co,carrier.position.z+z).sub(a);
        jack(.287,1);
      }
      const {x:h,z:offset}=knuckle.position;
      const axle=angle+knuckle.rotation.z;
      a.set(side*(x+(h-.40)*co-.029*si),y+(h-.40)*si+.029*co,carrier.position.z+offset+.619);
      axis.set(side*(x+h*co-pin*si+.138*Math.cos(axle)+(pin-.029)*Math.sin(axle)),
        y+h*si+pin*co+.138*Math.sin(axle)-(pin-.029)*Math.cos(axle),a.z).sub(a);
      jack(.252,.68);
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
export function createWings(car,{color='#ff6108',number='27',model='AX-27',scale=1,body=null}={}){
  const group=mount(car,'AX-27 flight kit');
  group.userData.glow=glow();
  const skin=new T.MeshStandardMaterial({map:paint({color,number,model,scale}),vertexColors:true,
    roughness:.31,metalness:.27,side:T.DoubleSide});
  const wings=[mechanism(group,skin,-1,body),mechanism(group,skin,1,body)];
  const drive=hydraulics(group);
  // Pack one half of the symmetric mechanism for the velocity pass.
  // Each frame has three xy origins and unit axes, their z origins, the
  // sleeve travels and the two span limits (six vec4 uniforms in total).
  // All values come from the live hinges, including flex during flight.
  const motion=new Float32Array(24);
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
    const slide=smoothstep(p,.084,.305),lift=smoothstep(p,.25,.417);
    // A short overtravel keeps the socket outboard until it has lifted
    // past the top hatch. Reverse exactly this path on touchdown.
    const reach=.413*(slide-smootherstep(p,.368,.546));
    const lock=smootherstep(p,.704,.785);
    const unfold=smoothstep(p,.238,.704),rake=smoothstep(p,.728,.974);
    const flex=.041*clamp(state?.flex??0,-.6,3.1);
    const camber=state?.air?clamp(.92*(state.alpha??0)+.18*(state.brake??0),-.04,.32):0;
    const strain=Math.abs(clamp(bank,-1.5,1.5));
    for(const {carrier,knuckle,elbow,stations,flaps,beacon,side,openBay,bolts} of wings){
      openBay(p);
      bolts.position.x=-.135*(1-lock);
      carrier.position.set(lerp(-.085,.785,slide)+reach,.323+.347*lift,.367-.119*slide);
      carrier.rotation.z=lift*(.224-.158*unfold+rake*(.014*strain+.32*flex));
      const extend=(i,from,to)=>lerp(sleeveOffsets[i],sleeves[i][4]-sleeves[i-1][4],smoothstep(p,from,to));
      const pos1=extend(1,.232,.465),pos2=pos1+extend(2,.309,.577);
      stations[1].position.set(pos1,0,pos1*sweep);
      stations[2].position.set(pos2,0,pos2*sweep);
      const joint=pos2+sleeves[2][0];
      knuckle.position.set(joint,pin,joint*sweep);
      knuckle.rotation.z=lerp(Math.PI,.062+rake*(.028*strain+flex),unfold);
      const pos4=extend(4,.466,.769),pos5=pos4+extend(5,.563,.869);
      stations[4].position.set(pos4,0,pos4*outerSweep);
      stations[5].position.set(pos5,0,pos5*outerSweep);
      const end=pos5+extend(6,.698,.919);
      elbow.position.set(end,.015,end*outerSweep);
      elbow.rotation.z=1.182*smoothstep(p,.849,1);
      stations[6].position.y=-.015;
      const correction=side*(.14*clamp(bank,-1.2,1.2)+.31*(state?.aileron??0));
      // Inboard flap carries more lift, outboard flap more roll authority.
      // Keep each flush until its leading sleeve has uncovered its pivot.
      for(const [i,{flap,axis}] of flaps.entries()){
        const check=.24*smoothstep(p,.732+.068*i,.875+.04*i);
        const response=camber*(i?.76:1)+correction*(i?1:.72);
        const angle=check+smootherstep(p,.87,1)*(response-.205);
        flap.quaternion.setFromAxisAngle(axis,clamp(angle,-.49,.55));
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
