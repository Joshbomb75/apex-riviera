// AX-27. Local +Y is up and -Z is forward. All dimensions are in metres.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const TAU = 2 * Math.PI;
const dark = 0x131820, black = 0x080b11, slate = 0x303740, silver = 0xaeb7c1;
const sides = [-1,1];
const V = arr => new THREE.Vector3(...arr);
const signedPow = (v,p) => Math.sign(v) * Math.pow(Math.abs(v),p);
let shared;

// Pair each colour with its own entry number and team, including the six
// AI drivers. The emblems are drawn into the paint layer once at startup.
const teams = ['APEX','SORO','VICO','NIVAL','ORBIT','LUCIA','DALTO'];
const numbers = ['27','91','04','38','72','16','53'];
function livery(paint,id) {
  const trim = '#' + new THREE.Color(paint).getHexString();
  const brand = texture(1024,128,c=>{
    const ink=c.createLinearGradient(0,0,0,128);
    ink.addColorStop(0,'#283444');
    ink.addColorStop(.36,'#121925');
    ink.addColorStop(1,'#070b10');
    c.fillStyle=ink;c.fillRect(0,0,1024,128);
    c.save();c.transform(1,0,-.48,1,0,0);
    for(const d of sides){
      const x=d===1?0:1090;
      c.fillStyle=trim;c.fillRect(x,0,d*166,128);
      for(let i=0;i<4;i++){
        c.fillStyle=i===3?'#f0f5fb':trim;
        c.fillRect(x+d*(179+i*21),0,d*(12-2*i),128);
      }
    }
    c.restore();
    c.fillStyle='#ffffff';
    if(id===0){
      // Match the garage lettering at both ends of the car.
      c.translate(284,21);c.scale(1.11,1.11);
      c.fill(new Path2D('M0 77L65 1H97L106 77H79L74 24L31 77Z M44 77L69 47L72 77Z'));
      c.translate(132,1);c.transform(1,0,-.306,1,0,0);
      c.fill(new Path2D('M0 0H72Q94 0 94 19V33Q94 54 72 54H27V76H0ZM27 18V36H62Q67 36 67 31V23Q67 18 62 18Z M101 0H184V18H128V29H177V45H128V58H184V76H101Z M188 0H222L278 76H244Z'),'evenodd');
      c.fillStyle=trim;c.fill(new Path2D('M189 76L246 0H277L220 76Z'));
    }else{
      c.font='italic 900 121px barlow,sans-serif';c.textAlign='center';
      c.fillText(teams[id].split('').join(' '),512,106,445);
    }
  });
  const number = texture(256,256,c=>{
    c.fillStyle='#101722';c.fillRect(0,0,256,256);
    c.fillStyle=trim;
    c.fillRect(0,0,256,16);c.fillRect(0,244,256,12);
    c.fill(new Path2D('M0 8H57L0 128ZM256 248H199L256 128Z'));
    c.font='italic 900 158px barlow,sans-serif';c.fillStyle='#fff';
    c.textAlign='center';c.fillText(numbers[id],128,165,187);
    c.font='bold 32px barlow,sans-serif';c.fillText(teams[id].split('').join(' '),128,215,160);
  });
  const coated=map=>new THREE.MeshStandardMaterial({map,emissiveMap:map,emissive:0x41414b,roughness:.31,metalness:.1});
  return {brand:coated(brand),number:coated(number)};
}

function texture(w,h,draw) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d'));
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
function materials() {
  const carbon = texture(128,128,c => {
    c.fillStyle = '#131620';
    c.fillRect(0,0,128,128);
    for(let x=0;x<8;x++) for(let y=0;y<8;y++){
      c.save();
      c.translate(16*x+8,16*y+8);
      const horizontal = (x+y)%4<2;
      if(horizontal) c.rotate(Math.PI/2);
      for(let i=-8;i<8;i++){
        const v = (horizontal?30:17) + Math.round(8*Math.cos(i/5)) + 3*(i%3);
        c.fillStyle = 'rgb('+v+','+(v+4)+','+(v+9)+')';
        c.fillRect(i,-8,1,16);
      }
      c.restore();
    }
  });
  let seed = 7826;
  function random() {seed=seed*16807%2147483647;return seed/2147483647}
  const rubber = texture(512,256,c=>{
    c.fillStyle='#24252a';c.fillRect(0,0,512,256);
    for(let j=0;j<256;j++) {
      let v = Math.round(21+random()*6+10*Math.sin(Math.PI*j/256));
      c.fillStyle='rgb('+v+','+(v+1)+','+(v+3)+')';
      c.fillRect(0,j,512,1);
    }
    for(let i=0;i<10000;i++){
      c.fillStyle=random()<.35?'rgba(172,162,155,.04)':'rgba(0,0,0,.13)';
      c.fillRect(512*random(),256*random(),24*random(),random()*1.8);
    }
  });
  // Water grooves in the wet compound follow the tyre circumference. Reuse
  // the same UV layout so the material can swap without shader recompilation.
  const wetRubber=texture(512,256,c=>{
    c.drawImage(rubber.image,0,0);
    for(const d of sides){
      c.save();c.translate(0,128);c.scale(1,d);
      c.lineJoin='round';
      for(let x=-64;x<=576;x+=32){
        c.beginPath();c.moveTo(x,3);c.lineTo(x+16,22);
        c.lineTo(x+20,45);c.lineTo(x+41,76);c.lineTo(x+44,103);
        c.strokeStyle='#393d44';c.lineWidth=5;c.stroke();
        c.strokeStyle='#0c0f15';c.lineWidth=3;c.stroke();
      }
      for(const y of [1,42,77]){
        c.fillStyle='#42444d';c.fillRect(0,y,512,5);
        c.fillStyle='#101218';c.fillRect(0,y,512,3);
      }
      c.restore();
    }
  });
  const label = texture(512,512,c=>{
    c.translate(256,256);
    c.strokeStyle='#ffffff';
    c.lineWidth=4;
    c.beginPath();c.arc(0,0,235,0,TAU);c.stroke();
    c.lineWidth=3;
    c.beginPath();c.arc(0,0,181,0,TAU);c.stroke();
    c.fillStyle='#ffffff';
    c.font='italic 900 41px barlow,sans-serif';c.textAlign='center';
    for(let n=0;n<2;n++){
      const word='V E C T O R';
      for(let i=0;i<word.length;i++){
        c.save();c.rotate((i-(word.length-1)/2)*.115+n*Math.PI);
        c.fillText(word[i],0,-192);c.restore();
      }
      c.rotate(Math.PI/2+n*Math.PI);
      for(let j=0;j<6;j++){
        c.fillRect(-24,-207,48,9);c.rotate(.069);
      }
      c.rotate(-Math.PI/2-.414-n*Math.PI);
    }
  });
  const shadow = texture(128,128,c=>{
    const g=c.createRadialGradient(64,64,0,64,64,64);
    g.addColorStop(0,'rgba(0,0,0,.95)');
    g.addColorStop(.5,'rgba(0,0,0,.72)');
    g.addColorStop(1,'rgba(0,0,0,0)');
    c.fillStyle=g;c.fillRect(0,0,128,128);
  });
  // A single glowing cell tiles across both the rear grid and the end strips.
  const cell=texture(64,64,c=>{
    const g=c.createRadialGradient(32,32,0,32,32,40);
    for(const [stop,rgb] of [[0,'#fff9db'],[.22,'#ffcab3'],[.39,'#ff6556'],[.56,'#fc2418'],[.7,'#8d0c07'],[1,'#280508']])g.addColorStop(stop,rgb);
    c.fillStyle=g;c.fillRect(0,0,64,64);
  });
  const flare=texture(128,128,c=>{
    const g=c.createRadialGradient(64,64,0,64,64,64);
    for(const [stop,a] of [[0,1],[.16,.73],[.34,.29],[.64,.07],[1,0]])g.addColorStop(stop,'rgba(255,28,4,'+a+')');
    c.fillStyle=g;c.fillRect(0,0,128,128);
  });
  const standard = opts => new THREE.MeshStandardMaterial({ vertexColors:true, ...opts });
  const mats={
    paint:standard({roughness:.22,metalness:.27}),
    metal:standard({roughness:.33,metalness:.68}),
    matte:standard({roughness:.68,metalness:.12}),
    twill:standard({map:carbon,roughness:.32,metalness:.42}),
    rubber:standard({map:rubber,roughness:.73}),
    sidewall:standard({map:label,color:0xffdd56,alphaTest:.32,roughness:.58}),
    led:new THREE.MeshBasicMaterial({map:cell,toneMapped:false}),
    flare,
    shadow:new THREE.MeshBasicMaterial({map:shadow,depthWrite:false,transparent:true,opacity:.8}),
  };
  // All cars in a session share the same tyre compound and wet clear finish.
  mats.setWet=wet=>{
    mats.paint.roughness=wet?.145:.22;
    mats.paint.envMapIntensity=wet?1.32:1;
    mats.twill.roughness=wet?.245:.32;
    mats.rubber.roughness=wet?.39:.73;
    mats.rubber.map=wet?wetRubber:rubber;
    mats.sidewall.color.setHex(wet?0x5dbdff:0xffdd56);
    mats.led.color.setScalar(wet?2.3:.7);
  };
  return mats;
}

// Bake body parts into one indexed mesh per material. The four spinning assemblies stay independent.
function assembly() {
  const group = new THREE.Group();
  const batches = new Map();
  function add(g,m,tint=0xffffff){
    let batch=batches.get(m);
    if(!batch) { batch={position:[],normal:[],uv:[],color:[],indices:[]}; batches.set(m,batch) }
    const {position,normal,uv} = g.attributes;
    const offset=batch.position.length/3;
    const col=new THREE.Color(tint);
    for(let i=0;i<position.count;i++){
      batch.position.push(position.getX(i),position.getY(i),position.getZ(i));
      batch.normal.push(normal.getX(i),normal.getY(i),normal.getZ(i));
      batch.uv.push(uv?.getX(i)??0,uv?.getY(i)??0);
      batch.color.push(col.r,col.g,col.b);
    }
    for(let i=0;i<(g.index?g.index.count:position.count);i++) batch.indices.push(offset+(g.index?g.index.getX(i):i));
  }
  function finish(){
    for(const [m,b] of batches){
      const g=new THREE.BufferGeometry();
      for(const key of ['position','normal','uv','color']) g.setAttribute(key,new THREE.Float32BufferAttribute(b[key],key==='uv'?2:3));
      g.setIndex(b.indices);
      const mesh=new THREE.Mesh(g,m);
      mesh.castShadow=mesh.receiveShadow=!m.transparent && !m.isMeshBasicMaterial;
      if(m.transparent) mesh.renderOrder=m===shared.shadow?-1:1;
      group.add(mesh);
    }
    batches.clear();
    return group;
  }
  return {group,add,finish};
}

function surface(sections,n,point,reverse=false){
  const positions=[],uv=[],indices=[];
  sections.forEach((row,j)=>{
    for(let i=0;i<=n;i++){
      const [x,y,z,u,v] = point(row,i/n,j);
      positions.push(x,y,z);
      uv.push(u,v);
      if(i && j){
        const d=j*(n+1)+i, b=d-n-1;
        if(reverse) indices.push(b-1,d,b,b-1,d-1,d);
        else indices.push(b-1,b,d,b-1,d,d-1);
      }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  g.setIndex(indices);g.computeVertexNormals();
  return g;
}

// Each station specifies z, half width, floor, roof and optional lateral offset.
function shell(rows,n=24,exponent=.66){
  return surface(rows,n,([z,w,lo,hi,x=0],f)=>{
    const a=f*TAU-Math.PI/2;
    return [x+w*signedPow(Math.cos(a),exponent),(lo+hi+(hi-lo)*signedPow(Math.sin(a),exponent))*.5,z, f*12,z*11];
  });
}
function rod(a,b,r,rb=r,sides=10){
  const axis=V(b).sub(V(a));
  const g=new THREE.CylinderGeometry(rb,r,axis.length(),sides);
  const center=V(a).lerp(V(b),.5);
  return g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),axis.normalize())).translate(...center.toArray());
}
function tube(path,r,quality=true) {
  const curve=new THREE.CatmullRomCurve3(path.map(V));
  const g=new THREE.TubeGeometry(curve,quality?48:22,r,quality?12:6);
  const uv=g.attributes.uv;
  for(let i=0;i<uv.count;i++) uv.setXY(i,uv.getX(i)*curve.getLength()*13,uv.getY(i)*r*TAU*13);
  return g;
}
function block(p,size,r=0,rx=0,ry=0,rz=0){
  const geom=r?new RoundedBoxGeometry(...size,2,r):new THREE.BoxGeometry(...size);
  return geom.rotateX(rx).rotateY(ry).rotateZ(rz).translate(...p);
}

// Rival wheels have identical geometry. Each gets its own steering and spin
// transforms, but the meshes share one set of GPU buffers per corner.
const rivalWheels=new Map();
function makeWheel(side,front,player) {
  const key=side*(front?1:2);
  if(!player&&rivalWheels.has(key))return rivalWheels.get(key).clone();
  const wheel=assembly(), add=wheel.add;
  const m=shared;
  const half=front?.154:.196;
  const seg=player?72:32;
  const profile=[
    [-half+.041,.227],[-half+.011,.236],[-half,.285],[-half+.001,.328],
    [-half+.009,.350],[-half+.022,.358],[-half+.043,.36],
    [half-.043,.36],[half-.022,.358],[half-.009,.350],[half-.001,.328],
    [half,.285],[half-.011,.236],[half-.041,.227]
  ];
  add(surface(profile,seg,([x,r],f)=>[x,r*Math.cos(TAU*f),r*Math.sin(TAU*f),2*f,.5+x/(2*half)]),m.rubber);
  const axial=(x1,x2,r,col,mat=m.metal)=>add(rod([x1,0,0],[x2,0,0],r,r,seg),mat,col);
  axial(-half+.023,half-.023,.239,slate);
  for(const s of sides){
    const at = half*s;
    if(!player && side!==s) continue;
    add(new THREE.PlaneGeometry(.706,.706).rotateY(s*Math.PI/2).translate(at+.001*s,0,0),m.sidewall);
    axial(at-.023*s,at-.012*s,.225,dark);
    axial(at-.012*s,at-.008*s,.075,slate);
    axial(at-.009*s,at+.002*s,.042,s===1?0x3aa2d6:0xdf2934);
    if(player){
      for(const [radius,thickness,col] of [[.224,.004,silver],[.079,.003,silver],[.048,.006,slate]]){
        add(new THREE.TorusGeometry(radius,thickness,5,56).rotateY(Math.PI/2).translate(at-s*.009,0,0),m.metal,col);
      }
      axial(at+.002*s,at+.003*s,.027,black);
      for(let n=0;n<14;n++){
        const a=n*TAU/14;
        add(block([at-s*.011,.143*Math.cos(a),.143*Math.sin(a)],[.009,.127,.013],0,a+.176),m.metal,slate);
      }
    }
  }
  const mesh=wheel.finish();
  if(!player)rivalWheels.set(key,mesh);
  return mesh;
}

export function createCar(color,isPlayer=false,id=0){
  shared??=materials();
  const m={...shared,...livery(color,id)};
  const body=assembly(), add=body.add, car=body.group;
  const flare=new THREE.MeshBasicMaterial({
    map:m.flare,transparent:true,blending:THREE.AdditiveBlending,
    toneMapped:false,depthWrite:false,opacity:.23
  });
  let rain=false;
  car.userData.setWet=wet=>{
    rain=wet;
    m.setWet(wet);
    flare.opacity=wet?.9:.23;
  };
  const carbon=isPlayer?m.twill:m.metal;
  const weave=isPlayer?0xffffff:dark;
  const mirrors=[], wheels=[];
  const shellRes=isPlayer?32:16;
  const haloPost = isPlayer?new THREE.MeshStandardMaterial({color:dark,transparent:true,depthWrite:false,opacity:.18,roughness:.53}):m.metal;
  const shade=(x,z,w,d)=>add(new THREE.PlaneGeometry(w,d).rotateX(-Math.PI/2).translate(x,.018,z),m.shadow);
  shade(0,.15,2.87,5.97);
  shade(0,-1.65,2.45,1.86);
  shade(0,1.81,2.55,1.85);

  // Monocoque, nose and floor.
  add(shell([[-2.67,.001,.216,.217],[-2.62,.107,.12,.24],[-2.44,.133,.111,.277],
    [-2.1,.147,.155,.404],[-1.66,.17,.216,.544],[-1.12,.24,.265,.734],
    [-.72,.298,.216,.812],[-.524,.327,.102,.83],[-.439,.338,.071,.817],[-.43,.001,.48,.49]],shellRes,.56),m.paint,color);
  add(shell([[-.55,.32,.079,.649],[-.4,.346,.061,.618],[.64,.347,.062,.618],[1.13,.3,.071,.662],[1.86,.13,.096,.45],[2.01,.001,.201,.203]],shellRes,.4),m.matte,dark);
  add(shell([[-.63,.37,.06,.075],[-.51,.831,.054,.083],[-.245,.901,.045,.089],[1.36,.907,.043,.074],[1.69,.61,.063,.093],[2.17,.54,.208,.245]],16,.16),m.metal,dark);
  // Nose stripe and twin pinstripes follow the rising deck.
  const deck=[[-2.58,.253],[-2.44,.279],[-2.1,.406],[-1.66,.546],[-1.12,.736],[-.72,.814],[-.524,.832],[-.446,.82]];
  add(surface(deck,1,([z,y],u)=>[(u-.5)*(.153+z*.043),y,z,u,z*8],true),carbon,weave);
  for(const s of sides){
    add(surface(deck,1,([z,y],u)=>[s*(.087+z*.0215+u*.008),y-.001,z,u,z],s===1),m.paint,0xfaf5db);
  }
  add(new THREE.PlaneGeometry(.19,.19).rotateZ(Math.PI).rotateX(-1.909).translate(0,.674,-1.31),m.number);

  // High downforce front wing with staggered flaps and endplates.
  for(let i=0;i<4;i++){
    add(block([0,.108+i*.053,-2.603+i*.107],[1.946,.031,.176],isPlayer?.012:0,-.26),i===2?m.paint:m.metal,i===2?color:dark);
  }
  for(const s of sides){
    add(block([s*.967,.181,-2.398],[.026,.213,.592],0,-.13),m.metal,dark);
    add(block([s*.967,.284,-2.395],[.029,.02,.585],0,-.13),m.paint,color);
    add(block([s*.707,.179,-2.468],[.018,.087,.447],0,-.422),m.metal,dark);
    if(isPlayer){
      add(new THREE.PlaneGeometry(.432,.068).rotateY(s*Math.PI/2).rotateX(-.13).translate(s*.981,.184,-2.398),m.brand);
      for(let i=0;i<4;i++){
        add(block([s*(.844-i*.014),.121+i*.053,-2.598+i*.107],[.02,.008,.172],0,-.26,-s*.12),m.paint,0xfaf5db);
        add(block([s*(.891-i*.014),.121+i*.053,-2.598+i*.107],[.063,.01,.172],0,-.26,-s*.12),m.paint,i===2?dark:color);
      }
      for(let i=0;i<3;i++){
        add(block([s*(.41+.013*i),.115+i*.055,-2.55+i*.107],[.012,.031,.092],0,-.85),m.metal,slate);
      }
    }

    // Cockpit surrounds and bolsters.
    const side = (rows,mat,tint,exp=.53)=>add(shell(rows.map(([z,w,a,b,x])=>[z,w,a,b,s*x]),shellRes,exp),mat,tint);
    side([[-.56,.013,.42,.661,.292],[-.436,.072,.166,.791,.279],[-.275,.062,.12,.787,.309],[.18,.065,.124,.771,.328],[.555,.097,.084,.753,.316],[.8,.083,.071,.644,.309]],m.paint,color);
    side([[-.512,.005,.769,.776,.228],[-.45,.078,.717,.821,.261],[-.355,.068,.658,.832,.293],[-.167,.06,.634,.829,.315],[.22,.077,.619,.803,.33],[.537,.109,.607,.83,.306],[.692,.09,.63,.811,.288]],carbon,weave);
    side([[-.499,.001,.794,.795,.216],[-.418,.008,.813,.823,.302],[-.342,.011,.821,.836,.321],[-.172,.009,.818,.834,.343],[.06,.01,.805,.82,.368],[.33,.009,.795,.811,.367]],m.paint,color);
    add(block([s*.254,.562,.053],[.039,.335,.881]),m.matte,black);
    // Radiator side pods and recessed intakes.
    side([[-.246,.001,.5,.502,.558],[-.222,.194,.438,.565,.558],[-.17,.238,.387,.61,.574],[.12,.247,.245,.632,.617],[.47,.27,.147,.586,.589],[.88,.259,.126,.488,.533],[1.33,.214,.118,.344,.426],[1.67,.114,.126,.233,.31],[1.82,.001,.167,.17,.21]],m.paint,color);
    side([[-.233,.001,.421,.44,.47],[-.17,.105,.352,.543,.428],[.12,.219,.098,.579,.539],[.47,.24,.081,.535,.555],[.88,.227,.077,.433,.48],[1.33,.201,.078,.297,.407],[1.69,.098,.079,.182,.29],[1.77,.001,.125,.126,.204]],m.metal,dark);
    side([[-.258,.001,.498,.5,.57],[-.248,.182,.451,.551,.57],[-.191,.209,.413,.569,.57],[-.012,.002,.504,.506,.57]],m.matte,black);
    add(surface([[-.112,.826,.488],[.12,.868,.446],[.47,.863,.391],[.88,.796,.318]],4,
      ([z,x,y],v)=>[s*(x-.006*(2*v-1)**2),y+(v-.5)*.124,z,s<0?z+.112:.88-z,v],s<0),m.brand);
    if(isPlayer){
      for(let i=0;i<6;i++){
        const y=i<2?.61-.011*i:.599-.024*(i-1);
        add(block([s*(.58-.01*i),y,.313+i*.093],[.193,.012,.04],0,.176,-s*.23),m.metal,dark);
        add(block([s*(.58-.01*i),y+.006,.326+i*.093],[.193,.006,.007],0,.176,-s*.23),m.metal,slate);
      }
    }
    add(block([s*.847,.117,.474],[.024,.063,1.52]),m.paint,color);
    add(block([s*.87,.138,.474],[.016,.105,1.533]),m.metal,dark);
    // Wing mirrors, mounting arms and thin retaining rim.
    add(rod([s*.318,.689,-.413],[s*.624,.805,-.52],.017,.012),m.metal,dark);
    add(rod([s*.617,.604,-.132],[s*.637,.799,-.509],.014,.009),m.metal,dark);
    add(block([s*.642,.83,-.522],[.218,.089,.11],.026),m.paint,color);
    add(block([s*.642,.83,-.465],[.198,.077,.018],.008),m.metal,dark);
    if(isPlayer){
      add(block([s*.652,.875,-.52],[.025,.002,.069],0,0,-s*.26),m.paint,0xfff9d6);
      add(block([s*.624,.875,-.52],[.013,.002,.069],0,0,-s*.26),m.paint,dark);
      const mirror=new THREE.MeshBasicMaterial({toneMapped:false});
      mirrors.push(mirror);
      add(new THREE.PlaneGeometry(.176,.061).translate(s*.642,.83,-.454),mirror);
      for(const x of [.552,.732]) add(rod([s*x,.83,-.456],[s*x,.83,-.453],.0025),m.metal,silver);
    }

    for(const front of [true,false]){
      const z=front?-1.63:1.855;
      const pivot=new THREE.Group();
      pivot.position.set(s*(front?.839:.801),.36,z);
      const tire=makeWheel(s,front,isPlayer);
      pivot.add(tire);car.add(pivot);wheels.push({pivot,tire,front});
      shade(pivot.position.x,z,front?.633:.751,.87);
      // Double wishbones, steering arm and pull rod.
      const x=front?.704:.61;
      const arm=(a,b,r)=>add(rod([a[0]*s,a[1],z+a[2]],[b[0]*s,b[1],z+b[2]],r,r*.79,8),m.metal,dark);
      for(const i of [-1,1]){
        arm([.13,.26,i*.413],[x,.226,.012],.021);
        arm([.13,.529,i*.284+.16],[x,.46,-.014],.023);
      }
      arm([.19,.563,.429],[x,.19,.035],.019);
      arm([.185,.408,.321],[x,.364,.126],.015);
      add(rod([s*(x-.054),.36,z],[s*(x+.011),.36,z],.127,.194,16),m.matte,black);
      if(isPlayer&&front){
        for(const y of [.46,.22]){
          add(rod([s*.62,y,z],[s*.675,y,z],.023,.027),m.metal,silver);
        }
      }
    }

    // Halo mounting lugs and fasteners.
    if(isPlayer) {
      for(let i=0;i<5;i++) {
        const x=s*(.29+.008*i), y=.835-.004*i, z=-.328+.092*i;
        add(rod([x,y-.022,z],[x,y,z],.007,.007,10),m.metal,silver);
        add(rod([x,y-.001,z],[x,y+.001,z],.004,.004,6),m.matte,dark);
      }
    }
  }
  // Halo, continuous woven hoop with a thin team-colour inlay.
  const halfHoop=[[0,1.326,-.477],[.177,1.325,-.428],[.305,1.314,-.275],[.367,1.276,-.044],[.36,1.206,.237],[.313,1.063,.476],[.293,.789,.587]];
  const hoop=halfHoop.slice(1).reverse().map(([x,y,z])=>[-x,y,z]).concat(halfHoop);
  add(tube(hoop,.034,isPlayer),carbon,weave);
  add(tube(hoop.map(([x,y,z])=>[x,y-.033,z]),.005,isPlayer),m.paint,color);
  add(rod([0,.812,-.47],[0,1.311,-.477],.016,.019),haloPost,dark);
  add(rod([0,.815,-.474],[0,.854,-.472],.053,.016),carbon,weave);
  add(rod([0,1.281,-.477],[0,1.318,-.477],.018,.058),carbon,weave);
  add(shell([[-.52,.309,.4,.811],[-.444,.323,.431,.829],[-.39,.281,.448,.82],[-.373,.057,.588,.59]],shellRes,.41),carbon,weave);
  add(block([0,.728,.61],[.593,.27,.15],.06),m.matte,dark);
  add(block([0,.581,.08],[.546,.166,.926]),m.matte,black);
  add(block([0,.707,.304],[.415,.299,.312],.129),m.matte,dark);
  add(rod([0,.789,.309],[0,.907,.299],.13,.101),m.matte,black);

  // Roll hoop, driver and tapered engine cover.
  const cover=[[.485,.001,1.152,1.153],[.5,.161,.924,1.29],[.641,.197,.747,1.287],[.972,.226,.498,1.236],[1.584,.209,.27,.966],[2.033,.131,.234,.698],[2.246,.041,.237,.587],[2.256,.001,.431,.433]];
  add(shell(cover,shellRes,.8),m.paint,color);
  const tail=cover.slice(1,-1);
  // Follow the contour of the engine cowling with a tapered carbon sash
  // and a painted centre spine beneath the camera mount.
  for(const s of sides){
    const sweep=(low,high,tint)=>add(surface(tail,5,([z,w,a,b],u)=>{
      const t=low+(high-low)*u;
      return [s*((w+.004)*(1-Math.abs(2*t-1)**2.5)**.4),a+t*(b-a),z,u,z];
    },s<0),m.paint,tint);
    sweep(.38,.68,dark);
    sweep(.698,.717,0xfaf5db);
    if(isPlayer){
      // Slotted cooling ducts in the broadest part of the fairing.
      for(let j=0;j<8;j++){
        const z=1.028+.069*j,y=.906-.029*j,x=s*(.228-.0018*j);
        add(block([x,y,z],[.006,.139-.005*j,.033],0,.34,-s*.029),m.matte,black);
        add(block([x+s*.004,y+.004,z-.016],[.004,.136-.005*j,.004],0,.34,-s*.029),m.metal,0x939aa0);
      }
    }
    add(block([s*.216,.854,.292],[.091,.066,.421],isPlayer?.026:0),m.matte,dark);
  }
  add(surface(tail,1,([z,w,,y],u)=>[(u-.5)*w*.44,y+.002,z,u,z*8],true),carbon,weave);
  add(shell([[.482,.001,1.17,1.172],[.49,.12,1.079,1.248],[.553,.118,1.071,1.249],[.66,.001,1.12,1.124]],16,.69),m.matte,black);
  add(block([0,1.271,.722],[.049,.067,.048]),m.metal,dark);
  add(block([0,1.309,.722],[.204,.044,.063],.014),m.metal,dark);
  if(!isPlayer){
    add(new THREE.SphereGeometry(.166,18,12).scale(.93,1,1.1).translate(0,1.015,.316),m.paint,0xf1e9d9);
    add(new THREE.SphereGeometry(.166,18,10).scale(.969,.422,1.1).translate(0,1.035,.297),m.metal,0x405662);
  }
  // A swept, shallow U wing. Loft the upper element and the main plane on
  // matching curves so the slot gap stays open to the endplate.
  function vane(rows,mat,tint,span=.608,bow=.053){
    add(surface(rows,isPlayer?32:12,([y,z],u,j)=>{
      const w=2*u-1;
      return [w*span,y+bow*w**4,z-.038*w*w,u,j/(rows.length-1)];
    }),mat,tint);
  }
  vane([[.899,2.569],[.919,2.589],[.927,2.568],[1.056,2.64],[1.079,2.688],[1.07,2.69],[.899,2.569]],m.paint,color);
  vane([[.912,2.586],[1.056,2.684]],m.brand,0xffffff,.603);
  vane([[1.057,2.682],[1.063,2.689]],m.metal,silver);
  vane([[.899,2.559],[.872,2.524],[.827,2.384],[.825,2.261],[.811,2.229],[.794,2.236],[.792,2.326],[.832,2.469],[.88,2.557],[.899,2.559]],m.metal,slate);
  vane([[.882,2.559],[.899,2.56]],m.paint,color);
  vane([[.464,2.364],[.49,2.432],[.493,2.388],[.455,2.227],[.429,2.149],[.416,2.144],[.464,2.364]],m.metal,slate,.586,.075);
  vane([[.492,2.433],[.5,2.433]],m.paint,color,.584,.075);
  // Carbon diffuser. Fine metal wear strips and longitudinal fences outline
  // the channels below the rain light.
  vane([[.264,2.467],[.282,2.467],[.19,2.141],[.119,1.868],[.102,1.868],[.264,2.467]],m.metal,dark,.604,.028);
  for(let i=-4;i<=4;i++){
    const x=i*.147,bow=.028*(x/.604)**4;
    const fin=[[1.923,.064,.122+bow],[2.141,.054,.18+bow],[2.464,.053,.271+bow]];
    for(const s of sides){
      add(surface(fin,1,([z,low,high],u)=>[x+s*.005,low+u*(high-low),z,u,z],s<0),m.metal,slate);
    }
    const h=.218+bow;
    add(block([x,.053+h*.5,2.464],[.01,h,.003]),m.metal,0x73777f);
  }
  function lamp(x,y,z,w,h,nx,ny,tilt=0){
    const plane=new THREE.PlaneGeometry(w,h);
    const uv=plane.attributes.uv;
    for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)*nx,uv.getY(i)*ny);
    add(plane.rotateX(tilt).translate(x,y,z),m.led);
    const radius=nx===1?.24:.69;
    add(new THREE.PlaneGeometry(radius,.61).rotateX(tilt).translate(x,y,z+.009),flare);
  }
  for(const s of sides){
    // Endplates taper in front of the rear tyre. Circular fasteners tie the
    // upper flap and its hinge into each endplate.
    const shape=new THREE.Shape();
    shape.moveTo(-2.203,.843);
    shape.lineTo(-2.23,.956);
    shape.bezierCurveTo(-2.25,1.049,-2.47,1.12,-2.633,1.136);
    shape.quadraticCurveTo(-2.666,1.14,-2.666,1.11);
    shape.lineTo(-2.618,.675);
    shape.quadraticCurveTo(-2.615,.627,-2.566,.623);
    shape.lineTo(-2.462,.624);
    shape.lineTo(-2.239,.798);
    shape.closePath();
    const plate=new THREE.ExtrudeGeometry(shape,{depth:.02,bevelThickness:.005,bevelSize:.005,bevelSegments:2,curveSegments:isPlayer?8:4});
    add(plate.rotateY(Math.PI/2).translate(s*.61-.01,0,0),m.paint,color);
    add(new THREE.PlaneGeometry(.234,.234).rotateY(s*Math.PI/2).translate(s*.627,.893,2.455),m.number);
    for(const [y,z] of [[1.064,2.623],[.93,2.328],[.681,2.56]]){
      add(rod([s*.625,y,z],[s*.628,y,z],.012,.012,10),m.metal,slate);
      add(rod([s*.627,y,z],[s*.629,y,z],.007,.007,6),m.metal,silver);
    }
    add(block([s*.61,.834,2.647],[.035,.274,.025],0,.111),m.metal,dark);
    lamp(s*.61,.834,2.662,.024,.238,1,10,.111);
    // Twin swan-neck wing mounts and gearbox bracing.
    const mount=[[.127,.323,2.324],[.114,.611,2.255],[.115,.764,2.197],[.123,.842,2.245],[.142,.843,2.372]];
    add(tube(mount.map(([x,y,z])=>[s*x,y,z]),.023,false),m.metal,slate);
    add(rod([s*.11,.358,2.335],[s*.552,.48,2.231],.011,.009,8),m.metal,silver);
    add(rod([s*.119,.569,2.257],[s*.499,.479,2.251],.012,.009,8),m.metal,slate);
    add(rod([s*.121,.355,2.332],[s*.118,.444,2.311],.024,.024,8),m.metal,0x81878d);
  }
  // Engine tail and hollow exhaust with a heat-darkened titanium lip.
  add(shell([[1.48,.172,.175,.674],[1.93,.183,.188,.642],[2.193,.136,.229,.587],[2.334,.08,.253,.51],[2.36,.001,.321,.324]],16,.48),m.metal,dark);
  add(rod([0,.594,2.021],[0,.632,2.428],.093,.082,24),m.metal,0x9f8d89);
  add(rod([0,.633,2.402],[0,.633,2.44],.087,.083,24),m.metal,silver);
  add(rod([0,.633,2.44],[0,.633,2.442],.073,.073,24),m.matte,0x020305);
  add(block([0,.346,2.382],[.155,.214,.271],isPlayer?.018:0),m.metal,slate);
  add(block([0,.346,2.515],[.136,.197,.023]),m.metal,black);
  lamp(0,.346,2.528,.111,.166,4,6);
  if(isPlayer)for(const s of sides)for(const y of [.258,.434]){
    add(rod([s*.058,y,2.525],[s*.058,y,2.53],.005,.005,6),m.metal,silver);
  }

  car.userData.mirrors=mirrors;
  car.userData.haloPost=haloPost;
  car.userData.update=(steerRadians,wheelSpinRadians,time=0)=>{
    // A soft, out-of-phase variation keeps the red lamps readable in spray.
    if(rain)flare.opacity=.85+.15*Math.sin(7*time+id*2.3);
    for(const {pivot,tire,front} of wheels) {
      if(front) pivot.rotation.y=-steerRadians;
      tire.rotation.x=-wheelSpinRadians;
    }
  };
  return body.finish();
}

// Driver helmet for the external cameras. The visor wraps around towards the hinges.
export function createHelmet(){
  shared??=materials();
  const m=shared, {add,finish}=assembly(), orange=0xff5d0a;
  function band(rows,mat,color,angle=Math.PI) {
    add(surface(rows,48,([y,xRadius,front,back=front],t,j)=>{
      const a=(.5-t)*2*angle;
      return [Math.sin(a)*xRadius,y,-Math.cos(a)*(Math.abs(a)>Math.PI/2?back:front),t,j/(rows.length-1)];
    }),mat,color);
  }
  band([[-.154,.001,.001],[-.143,.12,.175,.081],[-.119,.138,.197,.128],
    [-.092,.146,.199,.151],[-.041,.152,.178,.177],[.027,.153,.168,.18],
    [.081,.141,.141,.166],[.123,.112,.099,.131],[.153,.069,.058,.082],[.165,.001,.001]],m.paint,0xf6f7f6);
  band([[-.14,.127,.181,.096],[-.127,.138,.197,.129],[-.115,.144,.201,.138]],m.metal,dark);
  band([[-.114,.144,.202,.139],[-.098,.15,.206,.153]],m.paint,orange);
  band([[-.098,.15,.206,.153],[-.094,.15,.204,.154]],m.paint,dark);
  band([[-.042,.157,.185],[.021,.16,.179],[.074,.151,.153]],m.metal,black,1.63);
  const glass=new THREE.MeshStandardMaterial({roughness:.09,metalness:.65,color:0x257699,envMapIntensity:1.55});
  band([[-.032,.159,.187],[-.003,.164,.188],[.018,.163,.181],[.05,.159,.168]],glass,0xffffff,1.37);
  band([[.05,.159,.169],[.065,.155,.161]],m.paint,orange,1.52);
  band([[.065,.155,.161],[.069,.154,.158]],m.paint,0xfaf5db,1.52);
  band([[.076,.145,.149,.173],[.121,.117,.104,.139],[.15,.078,.064,.093],[.166,.001,.001]],m.paint,dark);
  band([[.079,.147,.149,.174],[.099,.134,.132,.158]],m.paint,orange);
  band([[.102,.132,.13,.155],[.107,.129,.125,.152]],m.paint,0xfaf5db);
  band([[.122,.117,.106,.14],[.15,.08,.066,.095],[.167,.001,.001]],m.paint,orange);
  for(const s of sides){
    add(rod([s*.156,.013,-.019],[s*.164,.013,-.019],.027,.027,20),m.metal,dark);
    add(rod([s*.162,.013,-.019],[s*.166,.013,-.019],.012,.012,8),m.metal,silver);
    for(let i=0;i<4;i++){
      add(block([s*(.029+.014*i),-.074,-.194+i*.006],[.006,.026,.005],0,.224,-s*.25,-s*.15),m.metal,dark);
    }
  }
  add(block([0,.056,.159],[.218,.021,.065],.009,-.156),m.paint,orange);
  const helmet=finish();
  helmet.position.set(0,1.025,.289);
  return helmet;
}
