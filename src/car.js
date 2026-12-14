// AX-27. Local +Y is up and -Z is forward. All dimensions are in metres.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const TAU = 2 * Math.PI;
const dark = 0x131820, black = 0x080b11, slate = 0x303740, silver = 0xaeb7c1;
const sides = [-1,1];
const V = arr => new THREE.Vector3(...arr);
const signedPow = (v,p) => Math.sign(v) * Math.pow(Math.abs(v),p);
let shared;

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
  const label = texture(512,512,c=>{
    c.translate(256,256);
    c.strokeStyle='#ffcc35';
    c.lineWidth=4;
    c.beginPath();c.arc(0,0,235,0,TAU);c.stroke();
    c.lineWidth=3;
    c.beginPath();c.arc(0,0,181,0,TAU);c.stroke();
    c.fillStyle='#ffe05a';
    c.font='900 italic 41px sans-serif';c.textAlign='center';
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
  const brand = texture(1024,128,c=>{
    c.fillStyle='#11151c';c.fillRect(0,0,1024,128);
    c.font='italic 1000 126px sans-serif';c.fillStyle='#fff';
    c.textAlign='center';c.fillText('A P E X',512,107);
    for (let i=0;i<4;i++) {
      c.fillStyle='rgba(255,255,255,'+(.15+.2*i)+')';
      c.setTransform(1,0,-.45,1,0,0);
      for(const x of [80+40*i,970-40*i]) c.fillRect(x,0,24,128);
    }
  });
  const number = texture(256,256,c=>{
    c.fillStyle='#11151c';c.fillRect(0,0,256,256);
    c.font='italic 1000 152px sans-serif';c.fillStyle='#fff';
    c.textAlign='center';c.fillText('27',128,164);
    c.font='bold 32px sans-serif';c.fillText('A P E X',128,211);
    c.fillRect(32,31,192,6);
  });
  const standard = opts => new THREE.MeshStandardMaterial({ vertexColors:true, ...opts });
  return {
    paint:standard({roughness:.22,metalness:.43}),
    metal:standard({roughness:.33,metalness:.68}),
    matte:standard({roughness:.68,metalness:.12}),
    twill:standard({map:carbon,roughness:.32,metalness:.42}),
    rubber:standard({map:rubber,roughness:.73}),
    sidewall:standard({map:label,alphaTest:.32,roughness:.58}),
    brand:standard({map:brand,roughness:.34,metalness:.14}),
    number:standard({map:number,roughness:.42,metalness:.21}),
    led:new THREE.MeshBasicMaterial({color:0xff2826,toneMapped:false}),
    shadow:new THREE.MeshBasicMaterial({map:shadow,depthWrite:false,transparent:true,opacity:.8}),
  };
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

function makeWheel(side,front,player) {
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
  add(surface(profile,seg,([x,r],f)=>[x,r*Math.cos(TAU*f),r*Math.sin(TAU*f),2*f,.5+x/(2*half)]),player?m.rubber:m.matte,player?0xffffff:0x222328);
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
  return wheel.finish();
}

export function createCar(color,isPlayer=false){
  shared??=materials();
  const m=shared;
  const body=assembly(), add=body.add, car=body.group;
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
  // Nose stripe follows the rising deck.
  add(surface([[-2.58,.253],[-2.44,.279],[-2.1,.406],[-1.66,.546],[-1.12,.736],[-.72,.814],[-.524,.832],[-.446,.82]],1,
    ([z,y],u)=>[(u-.5)*(.153+z*.043),y,z,u,z*8],true),carbon,weave);
  if(isPlayer){
    add(new THREE.PlaneGeometry(.192,.192).rotateZ(Math.PI).rotateX(-1.909).translate(0,.673,-1.31),m.number);
  }

  // High downforce front wing with staggered flaps and endplates.
  for(let i=0;i<4;i++){
    add(block([0,.108+i*.053,-2.603+i*.107],[1.946,.031,.176],isPlayer?.012:0,-.26),i===2?m.paint:m.metal,i===2?color:dark);
  }
  for(const s of sides){
    add(block([s*.967,.181,-2.398],[.026,.213,.592],0,-.13),m.metal,dark);
    add(block([s*.967,.284,-2.395],[.029,.02,.585],0,-.13),m.paint,color);
    add(block([s*.707,.179,-2.468],[.018,.087,.447],0,-.422),m.metal,dark);
    if(isPlayer){
      add(new THREE.PlaneGeometry(.398,.069).rotateY(s*Math.PI/2).translate(s*.981,.168,-2.398),m.brand);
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
        add(block([s*.569,.591-.02*i,.342+i*.091],[.196,.027,.032],0,.174,-s*.22),m.metal,black);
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
  add(shell([[.485,.001,1.152,1.153],[.5,.161,.924,1.29],[.641,.197,.747,1.287],[.972,.226,.498,1.236],[1.584,.209,.27,.966],[2.033,.131,.234,.698],[2.246,.041,.237,.587],[2.256,.001,.431,.433]],shellRes,.8),m.paint,color);
  add(shell([[.482,.001,1.17,1.172],[.49,.12,1.079,1.248],[.553,.118,1.071,1.249],[.66,.001,1.12,1.124]],16,.69),m.matte,black);
  add(block([0,1.271,.722],[.049,.067,.048]),m.metal,dark);
  add(block([0,1.309,.722],[.204,.044,.063],.014),m.metal,dark);
  if(!isPlayer){
    add(new THREE.SphereGeometry(.166,18,12).scale(.93,1,1.1).translate(0,1.015,.316),m.paint,0xf1e9d9);
    add(new THREE.SphereGeometry(.166,18,10).scale(.969,.422,1.1).translate(0,1.035,.297),m.metal,0x405662);
  }
  // Rear wing, beam wing and underbody diffuser.
  add(block([0,.875,2.436],[1.107,.061,.39],isPlayer?.027:0,-.36),m.metal,dark);
  add(block([0,1.006,2.624],[1.148,.15,.063]),m.metal,dark);
  add(new THREE.PlaneGeometry(1.116,.137).translate(0,1.005,2.657),m.brand);
  add(block([0,1.082,2.627],[1.144,.014,.064]),m.paint,color);
  add(block([0,.519,2.32],[1.122,.04,.278],0,-.32),m.metal,dark);
  add(block([0,.261,2.238],[1.184,.039,.446],0,-.226),m.metal,dark);
  for(let i=-4;i<=4;i++) add(block([i*.143,.177,2.24],[.013,.182,.408],0,-.213),m.metal,dark);
  for(const s of sides){
    add(block([s*.566,.868,2.499],[.037,.427,.426],0,-.081),m.paint,color);
    if(isPlayer){
      add(new THREE.PlaneGeometry(.244,.244).rotateY(s*Math.PI/2).translate(s*.586,.888,2.511),m.number);
    }
    add(block([s*.113,.622,2.272],[.028,.71,.118],0,.27),m.metal,dark);
    add(block([s*.575,.891,2.712],[.021,.221,.014]),m.led);
  }
  add(rod([0,.604,2.05],[0,.623,2.361],.09,.079,20),m.metal,silver);
  add(rod([0,.604,2.24],[0,.623,2.364],.06,.069,20),m.matte,black);
  add(block([0,.352,2.427],[.14,.224,.15]),m.metal,dark);
  for(let i=0;i<5;i++) add(block([0,.301+i*.031,2.504],[.094,.021,.009]),m.led);

  car.userData.mirrors=mirrors;
  car.userData.haloPost=haloPost;
  car.userData.update=(steerRadians,wheelSpinRadians)=>{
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
  const m=shared, {add,finish}=assembly(), aqua=0x05e5c6;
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
  band([[-.114,.144,.202,.139],[-.098,.15,.206,.153]],m.paint,aqua);
  band([[-.042,.157,.185],[.021,.16,.179],[.074,.151,.153]],m.metal,black,1.63);
  const glass=new THREE.MeshStandardMaterial({roughness:.11,metalness:.64,color:0x0a5566});
  band([[-.032,.159,.187],[.018,.163,.181],[.05,.159,.168]],glass,0xffffff,1.37);
  band([[.05,.159,.169],[.065,.155,.161]],m.paint,aqua,1.52);
  band([[.076,.145,.149,.173],[.121,.117,.104,.139],[.15,.078,.064,.093],[.166,.001,.001]],m.paint,dark);
  band([[.079,.147,.149,.174],[.099,.134,.132,.158]],m.paint,aqua);
  for(const s of sides){
    add(rod([s*.156,.013,-.019],[s*.164,.013,-.019],.027,.027,20),m.metal,dark);
    add(rod([s*.162,.013,-.019],[s*.166,.013,-.019],.012,.012,8),m.metal,silver);
    for(let i=0;i<4;i++){
      add(block([s*(.029+.014*i),-.074,-.194+i*.006],[.006,.026,.005],0,.224,-s*.25,-s*.15),m.metal,dark);
    }
  }
  add(block([0,.056,.159],[.218,.021,.065],.009,-.156),m.paint,aqua);
  const helmet=finish();
  helmet.position.set(0,1.025,.289);
  return helmet;
}
