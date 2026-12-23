import {speedUnit,speedValue,pitLimit} from './speed.js';
// Cockpit controls. All geometry under the steering column is specified in mm.
import * as THREE from 'three';
import {glovePanel,paddleAngle} from './glove.js';
import {getLivery} from './constructor.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const TAU = Math.PI * 2;
const ink = 0x10151e, rubber = 0x1d222a, turquoise = 0x05e5c6;
const silver = 0xb1b7bd, white = 0xeefffc;

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c.getContext('2d');
}

function map(ctx, dynamic = false) {
  const tex = new THREE.CanvasTexture(ctx.canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  if (dynamic) {
    tex.generateMipmaps = false;
    tex.minFilter = THREE.LinearFilter;
  } else {
    tex.anisotropy = 4;
  }
  return tex;
}

function pitSignal(car,settings) {
  if(car.pitPhase==='service')return 'STOP '+Math.max(0,car.serviceLeft??0).toFixed(1)+' s';
  if(car.pitPhase==='queue')return 'WAIT';
  if(car.pitPhase==='merge')return 'MERGE';
  if(car.pitting)return 'PIT '+pitLimit(settings).toUpperCase();
  return car.pitRequested?'BOX REQUEST':'';
}

// Show the most actionable message when the lower strip is shared.
// A flat spot can last the entire stint and must not conceal a locked tyre.
export function wheelAlert(c,pit=pitSignal(c)){
  if(pit)return pit;
  if(c.shiftDenied>0)return 'SHIFT DENIED';
  if(c.brakeFade>.075 && c.brake>.1)return 'BRAKE FADE';
  if(c.limiter)return 'LIMITER';
  if(c.absActive)return 'ABS';
  if(c.tcActive)return 'TC';
  if(c.lockup>.18)return 'LOCK UP';
  if(c.wheelspin>.34)return 'WHEELSPIN';
  if(c.oversteer>.59)return 'OVERSTEER';
  if(c.understeer>.64)return 'UNDERSTEER';
  if(c.brakeFade>.075)return 'BRAKE FADE';
  if(c.bent?.some(k=>k>.1))return 'ALIGNMENT';
  if(c.flat?.some(k=>k>.15))return 'FLAT SPOT';
  return c.wingDamage?'WING '+Math.round(100*c.wingDamage)+'%':'';
}

// Keep the readouts self-lit. A dim anti-glare coating on the same
// surface picks up the changing sky without adding a transparent layer.
function dashboard(rotor, customPage) {
  const ctx = canvas(512, 360);
  const texture = map(ctx, true);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(128, 90),
    new THREE.MeshPhysicalMaterial({
      color:0x030508,roughness:.34,metalness:0,specularIntensity:.065,
      emissive:0xffffff,emissiveMap:texture,envMapIntensity:.32,toneMapped:false
    }));
  mesh.name='Instrument glass';
  mesh.position.set(0, 30, 20.6);
  rotor.add(mesh);
  const glass = ctx.createLinearGradient(0, 0, 120, 360);
  glass.addColorStop(0, '#17232c');
  glass.addColorStop(0.65, '#060b12');
  glass.addColorStop(1, '#0f1c24');
  const label = (text, x, y, size, color, bold = 800, width = 512) => {
    ctx.fillStyle = color;
    ctx.font = bold + ' ' + size + 'px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(text, x, y, width);
  };
  const mint = '#1affce';
  const pale = '#d2e2ef';
  let prev = '', next = 0, stamp = 0, state = '', lastImpact = 0;
  // Replace the road readouts while the tyres are clear of the deck.
  // The same instruments stay visible with the HUD off and in replays.
  function flightPage(c,speed,lap,gateCount,unit){
    const orbital=c.canopy!=null,returning=c.gates>=gateCount;
    const target=returning?(orbital?'DOCK':'LAND'):'GATE';
    const caution=c.stall||c.reverse>.13||returning&&c.vertical<-7;
    const color=caution?'#ff9842':orbital?'#76ebff':mint;
    const vectoring=Math.abs(c.jetX)>.02||Math.abs(c.jetY)>.02;
    const mode=c.capture?'MAG LOCK':c.stall?'STALL':orbital?
      (c.reverse>.04?'BRAKE':c.thrust>.04?'THRUST':vectoring?'VECTOR':'COAST'):c.wake>.28?'WAKE':'FLIGHT';
    const drift=Math.round((orbital?c.drift:c.bank)*180/Math.PI);
    const climb=Math.round(c.vertical);
    const height=Math.max(0,Math.round(c.y));
    const key=['air',speed,unit,lap,c.gates,height,climb,drift,mode,caution].join('-');
    if(prev===key)return;
    prev=key;
    ctx.fillStyle=glass;
    ctx.fillRect(0,0,512,360);
    ctx.fillStyle=color;
    ctx.fillRect(12,9,488,6);
    label(mode,128,62,40,color);
    label(orbital?'ZERO G':'AERO',390,62,40,pale);
    ctx.fillStyle=color;
    ctx.fillRect(12,78,152,148);
    label(returning?'↓':c.gates+1,88,176,returning?72:110,'#02121b');
    label(target,88,214,33,'#02121b');
    label(speed,334,186,141,'#fff',900);
    label(unit,335,221,30,pale);
    ctx.fillStyle='#183448';
    ctx.fillRect(12,235,488,58);
    const signed=x=>(x>0?'+':'')+x;
    label('ALT '+height+' M',121,277,38,'#fff');
    label(signed(climb)+' M/S',384,277,39,caution?color:'#fff');
    label('LAP '+lap,96,341,37,pale);
    label((orbital?'DRIFT ':'BANK ')+signed(drift)+'°',345,341,37,color);
    texture.needsUpdate=true;
  }
  return (speed, gear, rpm, lap, c={}, t=0, wet=false, gateCount=0, settings, playback) => {
    // Throttle ordinary texture uploads. A new gear, warning, page or
    // replay seek must still be drawn immediately, even if paused there.
    const now = performance.now();
    const unit=speedUnit(settings).toUpperCase();
    const pit=pitSignal(c,settings);
    const alert=wheelAlert(c,pit);
    const urgent=[unit,gear,lap,c.air,c.gates,c.resets,c.capture,c.drs,c.eligible,c.deploying,alert].join('|');
    // Contact can cost several gears' worth of speed in one step.
    // Refresh the wheel on the same rise that drives audio and rumble.
    const impact=c.impact||0, hit=impact>lastImpact+.025;
    lastImpact=impact;
    if (!hit && !playback?.replayEnd && now<next && state===urgent && t>stamp && t-stamp<.05) return;
    stamp=t;
    state=urgent;
    next = now + 32;
    if(customPage?.(ctx,c,speed,lap,settings)){
      prev='';
      texture.needsUpdate=true;
      return;
    }
    if(c.air&&gateCount)return flightPage(c,speed,lap,gateCount,unit);
    wet=wet||c.compound==='Wet';
    const shift = (rpm >= 0.968 || c.limiter) && Math.floor(t * 5) % 2 === 1;
    const rev = playback?.dialStep ?? Math.round(rpm * 100);
    const warning=alert;
    const charge=Math.round(100*THREE.MathUtils.clamp(c.energy??1,0,1));
    const brake=Math.round((c.brake||0)*12),power=Math.round((c.throttle||0)*12);
    const tyre=[0,1,2,3].map(i=>Math.round(c.temps?.[i]??(wet?60:78)));
    const rubber=tyre.map((v,i)=>Math.round(66*(1-(c.wear?.[i]??0))));
    const key = [speed,unit,gear,rev,lap,shift,warning,brake,power,c.manual,wet,charge,c.deploying,c.drs,c.eligible,...tyre,...rubber].join('-');
    if (prev === key) return;
    prev = key;
    ctx.fillStyle = '#07090e';
    ctx.fillRect(0, 0, 512, 360);
    ctx.fillStyle = glass;
    ctx.fillRect(0, 66, 512, 294);

    // Shift lamps run from green to red to violet.
    for (let i = 0; i < 15; ++i) {
      const x = 25 + 33 * i;
      const on = shift || rev >= 44 + i * 3.8;
      const tint = shift ? '#65bbff' : i < 5 ? '#18ff81' : i < 10 ? '#ff2432' : '#697aff';
      ctx.fillStyle = '#282e3b';
      ctx.beginPath();
      ctx.arc(x, 29, 14, 0, TAU);
      ctx.fill();
      if (on) {
        ctx.shadowBlur = 20;
        ctx.shadowColor = tint;
      }
      ctx.fillStyle = on ? tint : '#121923';
      ctx.beginPath();
      ctx.arc(x, 29, 11, 0, TAU);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = on ? '#eeffff' : '#323847';
      ctx.beginPath();
      ctx.arc(x, on ? 29 : 24, on ? 6 : 3, 0, TAU);
      ctx.fill();
    }
    // The four cells below speed are FL, FR, RL, RR. Cool rubber is
    // blue, overheated rubber is red. Bars show usable rubber remaining.
    const edge = shift ? '#ff472a' : mint;
    // State of charge is independent of throttle. A bright boost segment
    // and the DRS annunciator remain visible with all screen overlays off.
    const ers=c.deploying?'#7bff45':charge<15?'#ff843e':'#77dfff';
    ctx.fillStyle='#263a4c';
    ctx.fillRect(12,59,488,9);
    ctx.fillStyle=ers;
    ctx.fillRect(12,59,Math.round(4.88*charge),9);
    ctx.fillStyle=edge;
    ctx.fillRect(12, 75, 138, 152);
    label(gear < 0 ? 'R' : gear || 'N', 82, 191, 137, '#031116', 900);
    label(c.manual?'MAN':'AUTO', 82, 220, 27, '#05202b');
    label(speed, 324, 187, 140, '#fff', 900);
    label(unit,214,220,27,pale);
    ctx.fillStyle=c.drs?mint:c.eligible?'#ffb23c':'#172431';
    ctx.fillRect(254,193,72,33);
    label('DRS',290,219,28,c.drs||c.eligible?'#00101b':'#a6bdd6');
    label((c.deploying?'PWR ': 'ERS ')+charge+'%',408,220,27,ers,800,153);
    ctx.fillStyle='#15232f';
    ctx.fillRect(12,233,488,56);
    for(let i=0;i<4;i++){
      const temp=tyre[i];
      const heat=temp<(wet?64:84)?'#63baff':temp>=(wet?87:112)?'#ff5537':
        temp>(wet?80:104)?'#ffb233':mint;
      const x=14+122*i;
      label(['FL','FR','RL','RR'][i],x+24,269,26,pale);
      label(temp+'°',x+82,270,36,heat,900,77);
      ctx.fillStyle='#405061';
      ctx.fillRect(x+47,277,66,6);
      ctx.fillStyle=rubber[i]<17?'#ff5537':heat;
      ctx.fillRect(x+47,277,rubber[i],6);
    }
    // A pair of slim level gauges remain visible when the HUD is hidden.
    for(let i=0;i<12;i++){
      ctx.fillStyle=i<brake?'#ff4944':'#293243';
      ctx.fillRect(164,217-i*12,9,8);
      ctx.fillStyle=i<power?mint:'#293243';
      ctx.fillRect(491,217-i*12,9,8);
    }
    ctx.fillStyle = '#36454e';
    ctx.fillRect(12, 293, 488, 3);
    // Delimit the four tyre cells and the lap from the warning strip.
    for(let i=1;i<4;i++)ctx.fillRect(10+122*i,239,3,44);
    ctx.fillRect(170,305,3,45);
    label('LAP', 55, 337, 32, pale);
    label(lap, 132, 338, 37, '#fff');
    if(warning){
      ctx.fillStyle=pit?'#6ed0ff':warning==='ABS'||warning==='TC'?'#ffa126':'#ff4423';
      ctx.fillRect(185,301,315,55);
      label(warning,342,342,warning.length<5?42:37,'#050801',900,298);
    }else{
      label('RPM', 298, 337, 32, pale);
      label((rev * 150).toLocaleString('en-US'), 432, 338, 37, '#fff');
    }
    texture.needsUpdate = true;
  };
}

// Match the two-over-two pattern painted into faceTexture. The pitch is
// two millimetres on the plate. Mipmaps soften the weave away from the eye.
function carbonNormal(){
  const n=128,pixels=new Uint8Array(n*n*4);
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const u=x/8,v=(n-1-y)/8;
    const horizontal=((Math.floor(u)+Math.floor(v))&3)<2;
    const thread=t=>.28*Math.cos(t*TAU)+.06*Math.sin(t*3*TAU);
    const dx=thread(u)*(horizontal ? .16 : 1),dy=-thread(v)*(horizontal?1:.16);
    const q=127/Math.hypot(dx,dy,1);
    pixels.set([128+q*dx,128+q*dy,128+q,255],4*(x+n*y));
  }
  const normal=new THREE.DataTexture(pixels,n,n);
  normal.generateMipmaps=normal.needsUpdate=true;
  normal.magFilter=THREE.LinearFilter;
  normal.minFilter=THREE.LinearMipmapLinearFilter;
  normal.wrapS=normal.wrapT=THREE.RepeatWrapping;
  normal.repeat.set(1360/n,720/n);
  normal.anisotropy=4;
  return normal;
}

function faceTexture(controls, knobs) {
  const ctx = canvas(1360, 720);
  ctx.fillStyle = '#11151c';
  ctx.fillRect(0, 0, 1360, 720);
  for (let y = -1; y < 90; y++) {
    for (let x = -1; x < 171; x++) {
      const cross = ((x + y) & 3) < 2;
      ctx.fillStyle = cross ? '#202631' : '#161c24';
      ctx.fillRect(x * 8, y * 8, cross ? 8 : 7, cross ? 7 : 8);
      ctx.fillStyle = cross ? '#2d323f' : '#202632';
      ctx.fillRect(x * 8, y * 8 + 2, cross ? 8 : 2, cross ? 1 : 6);
    }
  }
  ctx.translate(680, 360);
  ctx.scale(4, -4);
  const lettering = (str, x, y, size, color = '#f5f9ff') => {
    ctx.save();
    ctx.scale(1, -1);
    ctx.textAlign = 'center';
    ctx.font = '900 ' + size + 'px Arial, sans-serif';
    ctx.fillStyle = color;
    ctx.fillText(str, x, -y);
    ctx.restore();
  };
  for (const [x, y, label] of controls) {
    // Matte, non-reflective plaques behind the legends.
    ctx.fillStyle='#04070b';
    ctx.fillRect(x-10.4,y+9.6,20.8,7.8);
    lettering(label, x, y + 11.5, 6.15);
    ctx.fillStyle = '#06090b';
    ctx.beginPath();
    ctx.arc(x, y, 10, 0, TAU);
    ctx.fill();
  }
  for (const [x, y, label, hue] of knobs) {
    lettering(label, x, y + 19, 5.8, hue);
    for (let i = 0; i < 12; i++) {
      const a = i * TAU / 12;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(-a);
      ctx.fillStyle = i < 4 ? hue : '#f5f5f5';
      ctx.fillRect(-0.7, 12.5, 1.4, 3);
      ctx.restore();
    }
  }
  // Raised ink around the selector detents and safety lockout.
  for(const side of [-1,1]){
    lettering(side<0?'–':'+',side*110,53,9,'#d2e3e9');
    for(const y of [31,0,-31]){
      ctx.fillStyle='#5c6374';
      ctx.fillRect(side*95-1,y+4,2,3);
    }
  }
  return map(ctx);
}

// UV coordinates go around the glove and along its length, allowing piping
// and panels to follow the hand from the knuckles back to the cuff.
function gloveMap(scheme,existing) {
  const primary='#'+new THREE.Color(scheme.primary).getHexString();
  const trim='#'+new THREE.Color(scheme.trim).getHexString();
  const lining='#'+new THREE.Color(scheme.secondary).getHexString();
  const ctx = existing?existing.image.getContext('2d'):canvas(1024, 768);
  if(existing)ctx.reset();
  ctx.fillStyle = '#131e2c';
  ctx.fillRect(0, 0, 1024, 768);
  function path(points, fill, stroke, width) {
    ctx.beginPath();
    points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = width;
      ctx.stroke();
    }
  }
  path([[0, 760], [0, 280], [205, 118], [455, 395], [550, 768]], '#233549', '#060e17', 9);
  path([[0, 464], [105, 380], [185, 412], [385, 294], [432, 372], [203, 544], [105, 499], [0, 564]], primary);
  path([[0, 586], [105, 529], [199, 575], [446, 388]], null, '#ffefcb', 10);
  path([[0, 680], [182, 690], [255, 723], [488, 673]], null, '#0e1822', 18);
  path([[0, 682], [182, 692], [255, 725], [488, 675]], null, '#3d5364', 5);
  path([[0, 260], [185, 110], [376, 265], [472, 228]], null, primary, 18);
  path([[440, 0], [385, 286], [490, 490], [660, 495], [815, 0]], '#131f2a', '#51727c', 8);
  for (let i = 0; i < 3; ++i) {
    path([[130 + 43 * i, 358], [199 + 43 * i, 222], [231 + 43 * i, 222], [163 + 43 * i, 358]], '#f3fcff');
  }
  ctx.setLineDash([12,8]);
  path([[0, 298], [186, 141], [376, 293], [472, 260]], null, '#a3afbf', 5);
  path([[0, 623], [105, 557], [199, 609], [472, 416]], null, '#a3afbf', 5);
  ctx.setLineDash([]);
  ctx.lineJoin='round';
  // Embroidered perimeter on the knuckle pads and twin lines of thread.
  for(let i=0;i<4;i++){
    const d=i*45;
    path([[40+d,448],[125+d,398],[154+d,413]],null,lining,6);
    path([[40+d,446],[125+d,396],[154+d,410]],null,trim,2);
  }
  ctx.setLineDash([8,5]);
  for(const offset of [0,11]){
    path([[10,692+offset],[182,704+offset],[255,737+offset],[488,687+offset]],null,'#afbccc',3.5);
    path([[28,485+offset],[106,425+offset],[201,475+offset],[386,344+offset]],null,trim,3.5);
  }
  ctx.setLineDash([]);
  // The reflective stitching follows the cuff and the knuckle channels.
  // Use a symmetric badge so the left glove doesn't reverse the number.
  ctx.setLineDash([8,4]);
  path([[26,334],[178,187],[331,334]],null,'#f7e5cb',3);
  path([[46,319],[180,201],[314,337]],null,'#7594ad',3);
  ctx.setLineDash([]);
  for(let i=0;i<4;i++){
    const h=543+i*20;
    path([[225,h],[300,h-60],[357,h-93],[390,h-93]],null,lining,13);
    path([[225,h-3],[300,h-63],[357,h-96],[390,h-96]],null,'#587081',5);
  }
  path([[45,207],[186,82],[265,131],[169,192],[45,268]],'#112232','#40556b',4);
  ctx.save();
  ctx.translate(152,178);
  ctx.rotate(-.65);
  for(const d of [-11,10])
    path([[-39,d+8],[0,d-12],[39,d+8]],null,d>0?primary:trim,9);
  ctx.restore();
  for(let j=0;j<6;j++)for(let i=0;i<8;i++){
    ctx.fillStyle='#0b182a';
    ctx.beginPath();
    ctx.arc(280+16*i,331-i*11+j*12,3,0,TAU);ctx.fill();
  }
  // Subtle knitted surface.
  ctx.fillStyle = 'rgba(225,248,255,.075)';
  for (let y = 0; y < 768; y += 5) {
    for (let x = (y & 1) * 3; x < 1024; x += 6) ctx.fillRect(x, y, 2, 3);
  }
  if(existing)existing.needsUpdate=true;
  else return map(ctx);
}

// Procedural knitted fabric. The same thread normal field deforms the cuff,
// knuckles and sleeves while the embroidered markings stay in their own UVs.
function fabric(){
  const n=128;
  const data=new Uint8Array(4*n*n);
  const cloth=canvas(n,n);
  const lightness=cloth.createImageData(n,n);
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const i=y*n+x;
    const u=TAU*x/8,v=TAU*y/8;
    const warp=Math.sin(u+Math.sin(v)*.92);
    const weft=Math.cos(v+.22*Math.cos(u));
    const normalX=.22*warp,normalY=.22*weft;
    const k=127/Math.hypot(normalX,normalY,1);
    data[i*4]=128+k*normalX;
    data[i*4+1]=128+k*normalY;
    data[i*4+2]=128+k;
    data[i*4+3]=255;
    const value=220+15*warp+12*weft;
    lightness.data.set([value,value,value,255],i*4);
  }
  cloth.putImageData(lightness,0,0);
  const normalMap=new THREE.DataTexture(data,n,n);
  normalMap.generateMipmaps=normalMap.needsUpdate=true;
  normalMap.magFilter=THREE.LinearFilter;
  normalMap.minFilter=THREE.LinearMipmapLinearFilter;
  const albedo=map(cloth);
  for(const material of [normalMap,albedo]){
    material.repeat.set(4.7,4.7);
    material.wrapS=material.wrapT=THREE.RepeatWrapping;
    material.anisotropy=4;
  }
  return {normalMap,albedo};
}

function digits(rotor,side,tailoring,cloth){
  const group={}
  for(const [name,{origin,geometry}] of Object.entries(tailoring)){
    const mesh=new THREE.Mesh(geometry,cloth)
    mesh.name=(side<0?'Left ':'Right ')+name
    mesh.position.set(side*origin[0],origin[1],origin[2])
    mesh.scale.x=side
    rotor.add(mesh)
    group[name]=mesh
  }
  return group
}

// One pair of mirrored meshes per pattern. A single relative shape key
// curls each finger independently, without rewriting positions every frame.
function tailor({primary,trim}){
  const palette=[0x2a4055,primary,trim,0x101a25,0x172331,0x243b51,0x1f3047].map(x=>new THREE.Color(x))
  const parts={}
  for(const name of ['thumb','index','middle','ring','little']){
    const {origin,position,normal,uv,flex,index,fabric}=glovePanel(name)
    const color=new Float32Array(fabric.length*3)
    fabric.forEach((panel,i)=>palette[panel].toArray(color,3*i))
    const geometry=new THREE.BufferGeometry()
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(position,3))
    geometry.setAttribute('normal',new THREE.Float32BufferAttribute(normal,3))
    geometry.setAttribute('color',new THREE.BufferAttribute(color,3))
    geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2))
    geometry.setIndex(index)
    geometry.morphAttributes.position=[new THREE.Float32BufferAttribute(flex,3)]
    geometry.morphTargetsRelative=true
    parts[name]={origin,geometry}
  }
  return parts
}

function gloveGeometry() {
  const sections = [
    // rearward distance, lateral position, height, width radius, height radius
    [-30, 164, 2, .15, .35], [-23, 165, 3, 18, 40], [-13, 167, 4, 24, 46],
    [3, 168, 5, 26, 47], [15, 166, 5, 28, 46], [27, 164, 4, 29, 44],
    [38, 163, 1, 31, 40], [49, 164, -4, 30, 37], [61, 166, -12, 30, 32],
    [70, 167, -17, 31, 30], [74, 169, -19, 33, 32], [80, 170, -22, 33, 33],
    [86, 171, -23, 30, 30], [92, 171, -24, 18, 18], [96, 171, -24, .1, .1],
  ];
  const data = [], uv = [], index = [], n = 64;
  sections.forEach(([z, x, y, rx, ry], i) => {
    for (let j = 0; j <= n; j++) {
      const a = j * TAU / n;
      const t = Math.sin(a), u = Math.cos(a);
      // Four dorsal pads running back from the roots of the fingers.
      const h=y+ry*t;
      const nearest=Math.min(Math.abs(h-36),Math.abs(h-14),Math.abs(h+8),Math.abs(h+29));
      const ridge=3.4*Math.exp(-nearest*nearest/76)*Math.max(0,1-Math.abs(z-3)/42);
      const palm=Math.max(0,-u)*Math.max(0,1-Math.abs(z)/45);
      const edge=Math.min(1,ry/10);
      data.push(x + u*(rx+Math.max(u,0)*ridge) - t*4*edge + 6*palm*edge, h, z + 9*t*edge);
      uv.push(j / n, Math.min(1,i/11));
      if (i && j) {
        const k = i * (n + 1) + j;
        index.push(k - n - 2, k - n - 1, k, k - n - 2, k, k - 1);
      }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(data, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

function sleeveGeometry({primary,trim}) {
  // The ribbed glove cuff gives way to loose fabric as the sleeve approaches
  // the elbow. Vary the fold height around the arm to break up circular seams.
  const rings = [
    [-10,22,ink], [-5,30,ink], [0,32,ink], [12,36,ink], [14,37,rubber], [17,37,rubber],
    [18,37,primary], [23,37,primary], [24,37,ink], [30,38,ink], [31,39,0x213246],
    [43,41,0x1d3544], [44,42,ink], [49,43,ink], [51,41,0x101624],
    [52,42,trim], [56,43,trim], [57,43,0x0b1320], [61,43,0x0e1d2c],
    [62,42,0x122636], [72,39,0x0e1d2c], [75,40,primary], [83,45,primary], [89,46,0x213548],
    [98,44,0x102536], [103,42,0x0e1d29], [112,46,0x1f3444], [117,46,0x122435],
    [126,44,0x142537], [144,47,0x132336], [154,48,0x1b2b3c], [168,45,0x16283b],
    [190,50,0x132336], [240,52,0x132336], [280,54,0x132336],
  ];
  const positions = [], index = [], colors = [], uv = [], sides = 32;
  rings.forEach(([z, radius, color], i) => {
    const c = new THREE.Color(color);
    for (let j = 0; j <= sides; j++) {
      const a = j * TAU / sides;
      const u = Math.cos(a), v = Math.sin(a);
      const fold = THREE.MathUtils.smoothstep(z, 54, 103);
      const r = radius + fold * Math.sin(5*a + z * .047) * 1.5;
      positions.push(u * r, v * r, z + fold * (u * 13 + v * 6 + Math.cos(2*a + z * .021) * 3));
      colors.push(c.r, c.g, c.b);
      uv.push(j/sides,z/183);
      if (i&&j) {
        const k = i*(sides+1)+j;
        index.push(k-sides-2,k-sides-1,k,k-sides-2,k,k-1);
      }
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

export function createWheel(liveryIndex=0, customPage, palette, mechanism) {
  const scheme=palette??getLivery(liveryIndex);
  const {primary,trim}=scheme;
  const column = new THREE.Group();
  const rotor = new THREE.Group();
  const assembly = new THREE.Group();
  column.add(assembly);
  assembly.add(rotor);
  assembly.position.set(0, 0.816, -0.126);
  assembly.scale.setScalar(0.001);
  assembly.rotation.x = -0.25;
  const rig=mechanism?.(rotor,scheme);
  const fascia=rig?.fascia??rotor;
  const controls = [
    [-85, 46, 'DRS', 0x16f8ca], [-86, 15, 'N', 0xffcd22], [-83, -16, 'RAD', 0x387dff],
    [85, 46, 'PIT', 0xfd3730], [86, 15, 'OV', 0xeaee26], [83, -16, 'OK', 0x24e796],
  ];
  const knobs = [
    [-49, -46, 'BRAKE', '#ffad35', 0xff9011],
    [0, -46, 'STRAT', '#00f9e9', turquoise],
    [49, -46, 'DIFF', '#9bb9ff', 0x5497ff],
  ];
  const gl = gloveMap(getLivery(liveryIndex));
  if(palette)column.userData.repaint=next=>gloveMap(next,gl);
  const {normalMap,albedo}=fabric();
  const skin = new THREE.MeshStandardMaterial({ map:gl, normalMap, roughness: .76 });
  const cloth = new THREE.MeshStandardMaterial({ map:albedo,normalMap,vertexColors:true, roughness:.77 });
  const casing = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.36, roughness: 0.44 });
  const alloy = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.74, roughness: 0.28 });
  const buttons = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.12, roughness: 0.32 });
  const batches = new Map();
  const vec = p => new THREE.Vector3(...p);

  function part(geo, color, mat = casing) {
    const geom = geo.index ? geo.toNonIndexed() : geo;
    const count = geom.getAttribute('position').count;
    const c = new THREE.Color(color);
    const buffer = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) c.toArray(buffer, i * 3);
    geom.setAttribute('color', new THREE.BufferAttribute(buffer, 3));
    if (!batches.has(mat)) batches.set(mat, []);
    batches.get(mat).push(geom);
  }
  function disk(x, y, z, r, depth, color, mat = casing, segments = 24) {
    part(new THREE.CylinderGeometry(r, r, depth, segments).rotateX(Math.PI / 2).translate(x, y, z), color, mat);
  }
  function tube(pts, r, color, mat = casing, n = 18) {
    const path = new THREE.CatmullRomCurve3(pts.map(vec));
    part(new THREE.TubeGeometry(path, n, r, 10, false), color, mat);
  }
  function pad(pos, radii, color, mat = cloth, angle = 0) {
    part(new THREE.SphereGeometry(1, 20, 14).scale(...radii).rotateZ(angle).translate(...pos), color, mat);
  }
  const outline = [
    [0, 80], [66, 80], [73, 74], [98, 74], [118, 59], [114, 51], [103, 44],
    [99, 19], [104, -21], [115, -40], [113, -51], [79, -60], [65, -70], [0, -70],
  ];
  const shape = new THREE.Shape([
    ...outline, ...outline.slice(1, -1).reverse().map(([x,y]) => [-x,y])
  ].map(p => new THREE.Vector2(...p)));
  const body = new THREE.ExtrudeGeometry(shape, {
    depth: 28, bevelThickness: 4, bevelSize: 4, bevelSegments: 4,
  });
  part(body.translate(0, 0, -14), ink);
  const plate = new THREE.ShapeGeometry(shape);
  const pos = plate.attributes.position;
  for (let i = 0; i < pos.count; i++)
    plate.attributes.uv.setXY(i, pos.getX(i) / 340 + 0.5, pos.getY(i) / 180 + 0.5);
  const face = faceTexture(controls, knobs);
  const panel = new THREE.Mesh(plate, new THREE.MeshStandardMaterial({
    map: face, normalMap:carbonNormal(), metalness:.28, roughness:.41, emissive:0xa2afbd, emissiveMap:face,
  }));
  panel.position.z = 18.2;
  fascia.add(panel);
  part(new THREE.BoxGeometry(134, 96, 2).translate(0, 30, 19.2), 0x040506);
  for (const s of [-1,1]) {
    part(new THREE.BoxGeometry(132, .75, 1).translate(0, 30+s*47, 20), 0x536579, alloy);
    part(new THREE.BoxGeometry(.75, 94, 1).translate(s*66, 30, 20), 0x536579, alloy);
    // Fine grooves on the thumb wheels beneath the driver's hands.
    disk(s*92,-37,21,8,5,ink);
    disk(s*92,-37,24,7,3,0x485265,alloy);
    for (let i=0;i<12;i++) {
      const a=i*TAU/12;
      part(new THREE.BoxGeometry(1.3,4,1).rotateZ(a).translate(s*92-4*Math.sin(a),-37+4*Math.cos(a),26), i===1 ? trim : ink);
    }
  }
  disk(0, 0, -35, 54, 46, ink);
  disk(0, 0, -58, 46, 22, silver, alloy);
  if(rig)rig.stowedColumn(ink,casing);
  else disk(0, 0, -132, 26, 148, ink);

  for(const s of [-1,1]){
    // Anodised contact guards just inside the high button pods.
    tube([[69*s,69,21],[72*s,66,22],[73*s,44,22],[72*s,23,22],
      [72*s,1,22],[70*s,-19,22]],1.23,0x596374,alloy,9);
    for(let i=0;i<3;i++) {
      part(new THREE.BoxGeometry(4,1.4,2).translate(s*(78+i*7),-30,20),
        i===1?trim:primary,buttons);
    }
  }
  for (const [x,y,,color] of controls) {
    disk(x, y, 20, 9.8, 3, 0x7e8792, alloy);
    part(new THREE.TorusGeometry(9.22,.46,6,32).translate(x,y,21.42),silver,alloy);
    disk(x, y, 22, 8.8, 4, 0x11141a);
    disk(x, y, 24.5, 6.9, 5, color, buttons);
    pad([x, y, 27], [6.8, 6.8, 1.7], color, buttons);
  }
  // Light pipes around DRS, pit and overtake keys. One dynamic batch,
  // independent of exposure. An eligible flap is amber until it opens.
  const lamps=new THREE.InstancedMesh(new THREE.RingGeometry(7.2,8.8,32),
    new THREE.MeshBasicMaterial({toneMapped:false}),3);
  lamps.name='Control light pipes';
  for(const [i,button] of [0,3,4].entries()){
    const [x,y]=controls[button];
    lamps.setMatrixAt(i,new THREE.Matrix4().makeTranslation(x,y,24.22));
  }
  // Two short banks outside the LCD. Left shows braking slip, right
  // shows driven-wheel slip. Visibility follows the steering column, so
  // they are still available without the HUD or when scrubbing a replay.
  const slipLights=new THREE.InstancedMesh(new THREE.BoxGeometry(8,2.9,.8),
    new THREE.MeshBasicMaterial({toneMapped:false}),8);
  slipLights.name='Brake and traction lamps';
  const lampHousing=rig?.lampHousing??part;
  for(const side of [-1,1]){
    for(let i=0;i<4;i++){
      const x=side*(23+10*i);
      lampHousing(new THREE.BoxGeometry(9.8,4.4,3).translate(x,80.5,17.9),0x121821,casing);
      slipLights.setMatrixAt((side<0?0:4)+i,new THREE.Matrix4().makeTranslation(x,80.5,19.6));
    }
  }
  lampHousing(new THREE.BoxGeometry(5.6,4.6,3.5).translate(0,80.6,17.9),trim,buttons);
  (rig?.display??rotor).add(slipLights);
  const hue=new THREE.Color();
  let previousLights=-1;
  function illuminate(c={}){
    const drs=c.drs?2:c.eligible?1:0;
    const box=c.pitting?2:c.pitRequested?1:0;
    const slip=(active,amount,threshold)=>Math.max(active?3:0,
      THREE.MathUtils.clamp(Math.ceil(4*(amount||0)/threshold)-1,0,4));
    const front=slip(c.absActive,c.lockup,.18),rear=slip(c.tcActive,c.wheelspin,.34);
    const key=drs+4*box+(c.deploying?16:0)+32*front+160*rear;
    if(key===previousLights)return;
    previousLights=key;
    lamps.setColorAt(0,hue.setHex([0x213336,0xffb223,0x21ffce][drs]));
    lamps.setColorAt(1,hue.setHex([0x412524,0xff4532,0x70deff][box]));
    lamps.setColorAt(2,hue.setHex(c.deploying?0xdcff62:0x363723));
    lamps.instanceColor.needsUpdate=true;
    for(let i=0;i<8;i++){
      const on=i%4<(i<4?front:rear);
      slipLights.setColorAt(i,hue.setHex(on?(i%4<3?0xffa92a:0xff3821):0x1c2430));
    }
    slipLights.instanceColor.needsUpdate=true;
  }
  fascia.add(lamps);
  for (const [x, y,,,color] of knobs) {
    disk(x, y, 20, 12, 4, color, buttons);
    disk(x, y, 25, 10.6, 8, rubber, casing, 12);
    disk(x, y, 29, 8.5, 2, ink);
    part(new THREE.TorusGeometry(8.6,.5,6,36).translate(x,y,29.5),0x858d9c,alloy);
    const theta = x / 55 + 0.25;
    part(new THREE.BoxGeometry(2.5, 8, 1.5).translate(0, 6, 0).rotateZ(theta).translate(x,y,30), white);
    for (let i = 0; i < 12; i++) {
      const a = i * TAU / 12;
      disk(x + 10 * Math.cos(a), y + 10 * Math.sin(a), 25, 1, 7.6, 0x323844, alloy, 6);
    }
  }

  // Each lever rotates about a machined bearing on the rear of the wheel.
  // The upper index finger and its padded knuckle flex with the paddle.
  const levers=[];
  const tailoring=tailor(scheme);
  const leverMaterial=new THREE.MeshStandardMaterial({color:0x606877,metalness:.73,roughness:.28});
  const forearms = [];
  const glove = gloveGeometry(), sleeveGeo = sleeveGeometry(scheme);
  for (const side of [-1, 1]) {
    for (const [x,y] of [[70,70], [103,55], [71,-38], [28,-62]]) {
      disk(x * side, y, 19, 3.2, 1.5, 0x98a0a8, alloy);
      disk(x * side, y, 20, 1.9, 1, ink, casing, 6);
    }
    const carrier=rig?.carrier(side)??rotor;
    // Split the rim and livery stripe along existing vertex rows.
    const handle=(pts,r,color,mat,n,first,last)=>{
      if(!rig)return tube(pts,r,color,mat,n);
      const curve=new THREE.CatmullRomCurve3(pts.map(vec));
      rig.splitGrip(new THREE.TubeGeometry(curve,n,r,10,false),first,last,color,mat,side);
    };
    const handPath = arr => arr.map(([x,y,z]) => [x * side,y,z]);
    handle(handPath([[97,60,0], [133,64,0], [149,52,0], [153,0,2], [147,-40,0], [130,-55,0], [88,-46,0]]),
      16, rubber, casing, 36, 5, 30);
    handle(handPath([[97,66,14], [131,69,14], [149,53,14], [151,26,14]]), 2.4, primary, buttons, 18, 7, 18);
    const lever = new THREE.Group();
    lever.position.set(side*51,39,-37);
    carrier.add(lever);
    const blade=new THREE.Shape([
      [0,-9],[48,-13],[67,-28],[78,-26],[81,31],[90,46],[88,57],
      [78,61],[64,55],[54,25],[40,12],[0,8]
    ].map(([x,y])=>new THREE.Vector2(x*side,y)));
    // Lightening holes stay above and below the index-finger contact pad.
    for(const [x,y] of [[69,-13],[68,15],[72,27]]){
      const bore=new THREE.Path();
      bore.absarc(side*x,y,3.9,0,TAU,true);
      blade.holes.push(bore);
    }
    const plate=new THREE.ExtrudeGeometry(blade,{depth:3,curveSegments:8,bevelSegments:2,bevelSize:1.4,bevelThickness:1});
    const bar=new THREE.Mesh(plate,leverMaterial);
    lever.add(bar);
    disk(side*51,39,-38,12,14,0x202837,alloy);
    disk(side*51,39,-30,7,3,silver,alloy);
    const mark=canvas(80,64);
    mark.fillStyle='#0e1521';
    mark.fillRect(0,0,80,64);
    mark.fillStyle='#ffb11b';
    mark.fillRect(0,0,80,7);
    mark.fillStyle='#f4fafb';
    mark.fillRect(16,28,48,8);
    if(side===1)mark.fillRect(36,12,8,40);
    const decal=new THREE.Mesh(new THREE.PlaneGeometry(19,15),new THREE.MeshBasicMaterial({map:map(mark)}));
    decal.position.set(side*76,48,4.2);
    lever.add(decal);
    rig?.trigger(side,lever,bar,decal);

    const hand = new THREE.Mesh(glove, skin);
    hand.name=(side<0?'Left':'Right')+' glove';
    hand.scale.x = side;
    carrier.add(hand);
    lever.name=(side<0?'Left':'Right')+' paddle';
    const fingers=digits(carrier,side,tailoring,cloth);
    levers.push({lever,hand,side,fingers});

    const sleeve = new THREE.Mesh(sleeveGeo, cloth);
    assembly.add(sleeve);
    forearms.push({ side, hand, sleeve, wrist: new THREE.Vector3(side*169,-21,73),
      elbow: new THREE.Vector3(side*213,-146,294) });
  }
  for (const [mat, geo] of batches) fascia.add(new THREE.Mesh(mergeGeometries(geo), mat));

  rig?.complete();
  const draw = dashboard(rig?.display??rotor, customPage);
  column.userData.update = (steer, mps, gear, rpm, lap, currentCar, t=0, wet=false,gateCount=0,motion=1,settings,playback,sampleTime=playback?.sampleTime??t) => {
    // Submillimetre rack kick and shift pulses share the driver's motion
    // preference. Tie them to simulation time so seeking is repeatable.
    illuminate(currentCar);
    const g=THREE.MathUtils.clamp(currentCar?.latG??0,-5,5);
    const load=THREE.MathUtils.clamp(-(currentCar?.longG??0),-2,5);
    // Preserve the original rack response independently of the display.
    const thump=currentCar?.thump?Math.max(...currentCar.thump)*Math.min(1,Math.round(mps*3.6)/36):0;
    const kick=motion*((currentCar?.shock??0)*.9+thump+.17*rpm);
    // A one-sided kerb nudges the rack toward the unloaded tyre. Leave
    // the steering command alone and keep a paused replay perfectly still.
    const hub=currentCar?.travel;
    const crossload=!currentCar?.air&&hub?.length===4
      ? motion*Math.tanh((hub[0]-hub[1])*24):0;
    assembly.position.x=.00046*crossload;
    assembly.position.y=.816+.0012*kick*Math.sin(123*t);
    assembly.rotation.z=.002*kick*Math.sin(95*t)-.0042*crossload;
    rotor.rotation.z = -1.15 * Math.tanh(7.8 * steer);
    rig?.pose(currentCar,sampleTime,motion);
    // Phase follows the drivetrain timer. Replaying, pausing, or rendering
    // at a low frame rate never advances it independently of the car.
    const phase=THREE.MathUtils.clamp((currentCar?.shiftTime??0)/.14,0,1);
    const pulse=THREE.MathUtils.smoothstep(phase,0,.69)*(1-THREE.MathUtils.smoothstep(phase,.85,1));
    for(const {lever,hand,side,fingers} of levers){
      const {thumb,index,middle,ring,little}=fingers;
      const pull=currentCar?.shiftDirection===side?pulse:0;
      lever.rotation.y=-side*paddleAngle*pull;
      index.morphTargetInfluences[0]=pull;
      const brace=motion*(load*.21-g*side*.11);
      const twist=rotor.rotation.z*side;
      // Roll each hand into its own forearm. The outside thumb presses
      // into the inner rim under braking while the index reaches the lever.
      const squeeze=THREE.MathUtils.clamp(brace+.43*pull-.16*twist,-.47,1);
      thumb.rotation.x=-.048*squeeze;
      thumb.rotation.z=-side*(.026*squeeze+.024*pull);
      // Bracing is strongest in the lower two fingers. Steering shifts
      // the load toward the middle finger on the inside of the corner.
      const force=THREE.MathUtils.clamp(.23+.65*squeeze,0,1);
      thumb.morphTargetInfluences[0]=force;
      middle.morphTargetInfluences[0]=THREE.MathUtils.clamp(force+.09*twist+.16*pull,0,1);
      ring.morphTargetInfluences[0]=THREE.MathUtils.clamp(1.11*force+.05*pull,0,1);
      little.morphTargetInfluences[0]=THREE.MathUtils.clamp(1.16*force-.12*twist,0,1);
      hand.rotation.x=.067*pull+.012*brace+.038*twist;
      hand.rotation.y=side*(-.016*brace+.025*twist);
      hand.position.set(-side*(1.56*pull+.44*brace),1.1*pull,
        2.4*pull-1.25*brace+side*164*hand.rotation.y);
    }
    for (const { side, hand, sleeve, wrist, elbow } of forearms) {
      // Keep the fingertips planted, let the shoulder tuck the outside
      // elbow and follow the raised wrist, then aim the cuff back at it.
      sleeve.position.copy(wrist).applyQuaternion(hand.quaternion)
        .add(hand.position);
      if(rig)sleeve.position.applyQuaternion(hand.parent.quaternion).add(hand.parent.position);
      sleeve.position.applyQuaternion(rotor.quaternion);
      const lift=sleeve.position.y-wrist.y;
      elbow.set(side*(213+Math.abs(lift)*.13)-g*motion*3,
        -146+.45*lift+motion*load*1.6,294-.09*lift-motion*load*3);
      if(rig){
        const tuck=THREE.MathUtils.smoothstep(hand.parent.position.z,0,35);
        elbow.x+=tuck*(side*162-elbow.x);
        elbow.y+=tuck*(-208-.45*Math.max(0,lift)-elbow.y);
      }
      sleeve.quaternion.setFromUnitVectors(forward,direction.subVectors(elbow,sleeve.position).normalize());
    }
    draw(speedValue(mps,settings),gear,rpm,lap,currentCar,t,wet,gateCount,settings,playback);
  };
  const forward = new THREE.Vector3(0,0,1), direction = new THREE.Vector3();
  column.userData.update(0, 0, 1, 0.18, 1);
  return column;
}
