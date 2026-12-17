import {speedUnit,speedValue,pitSpeed} from './speed.js'
import * as THREE from 'three'
import { rainSurface, drySurface, lampBloom, mistBanks, wetEnamel, signFinish } from './wetroad.js'

import {tyreTime,wingService} from './damage.js'
import {circuits, elevation} from './circuits.js'

const {sin, cos, abs, floor, ceil, PI, max, min} = Math
const V = THREE.Vector3
const mix = (a,b,t) => a + (b-a)*t
const clamp = (x,a=0,b=1) => max(a,min(b,x))
const smooth = x => (x = clamp(x), x*x*(3-2*x))
const wrap = (s,length) => s - length*floor(s/length)

export function createTrack(scene,id='azur') {
  const circuit=circuits.find(c=>c.id===id) ?? circuits[0]
  const {layout,name}=circuit
  id=circuit.id
  const height=(x,z)=>elevation(id,x,z)
  const bounds={minX:Infinity,minZ:Infinity,maxX:-Infinity,maxZ:-Infinity}
  const turns = layout.map(([x,z,r], i) => {
    const [ax,az] = layout[(i+layout.length-1)%layout.length]
    const [bx,bz] = layout[(i+1)%layout.length]
    const t = Math.atan2(z-az,x-ax)
    const delta = wrap(Math.atan2(bz-z,bx-x)-t+PI,2*PI)-PI
    const gap = r*Math.tan(abs(delta)*.5)
    return {x:x-gap*cos(t), z:z-gap*sin(t), dir:Math.sign(delta), t, r, delta}
  })
  let length = 0, lastX = 0, lastZ = 0
  for (const c of turns) {
    length += Math.hypot(c.x-lastX,c.z-lastZ)
    c.start = length
    length += c.r*abs(c.delta)
    c.end = length
    const r = c.r*c.dir
    lastX = c.x + r*(sin(c.t+c.delta)-sin(c.t))
    lastZ = c.z - r*(cos(c.t+c.delta)-cos(c.t))
  }
  length += Math.hypot(lastX,lastZ)
  // Blend the straight/circle joins over ~35 m, avoiding abrupt changes to
  // yaw rate at speed. The whole circuit is tabulated for cheap physics queries.
  const n = Math.round(length*2)
  const step = length/n
  const pts = Array.from({length:n}, (_, i) => {
    const s = i*step
    const c = turns.find(c => c.end>s)
    if (!c) return new V(0,4,length-s)
    const u = s-c.start, r = c.r*c.dir
    if (u<0) return new V(c.x+u*cos(c.t),4,c.z+u*sin(c.t))
    return new V(c.x+r*(sin(c.t+u/r)-sin(c.t)),4,c.z-r*(cos(c.t+u/r)-cos(c.t)))
  })
  const profile = pts.map((p,i) => {
    const pos = new V()
    let sum = 0
    for (let j=-60; j<=60; j++) {
      const w = Math.exp(-.5*(j*step/8)**2)
      pos.addScaledVector(pts[(i+j+n)%n], w)
      sum += w
    }
    pos.divideScalar(sum)
    pos.y = height(pos.x,pos.z)
    bounds.minX=min(bounds.minX,pos.x)
    bounds.maxX=max(bounds.maxX,pos.x)
    bounds.minZ=min(bounds.minZ,pos.z)
    bounds.maxZ=max(bounds.maxZ,pos.z)
    return {pos}
  })
  profile.forEach((a,i) => {
    a.forward = profile[(i+1)%n].pos.clone().sub(profile[(i+n-1)%n].pos).normalize()
  })
  profile.forEach((a,i) => {
    const d = profile[(i+1)%n].forward.clone().sub(profile[(i+n-1)%n].forward)
    a.right = new V(-a.forward.z,0,a.forward.x).normalize()
    a.k = a.right.dot(d)*.5/step
    a.right.applyAxisAngle(a.forward, a.k*circuit.bank)
    a.up = a.right.clone().cross(a.forward)
  })
  function curvature(s) {
    const f = wrap(s,length)/step, i = floor(f)
    return mix(profile[i%n].k, profile[(i+1)%n].k, f-i)
  }
  function sample(s) {
    const f = wrap(s,length)/step, i = floor(f)
    const a = profile[i%n], b = profile[(i+1)%n], t = f-i
    const pos = a.pos.clone().lerp(b.pos,t)
    const forward = a.forward.clone().lerp(b.forward,t).normalize()
    const right = a.right.clone().lerp(b.right,t).normalize()
    return {pos,forward,right,up:right.clone().cross(forward)}
  }
  // Keep the original bridge stations and first pole. Port Azur had
  // 153 banks, so spread 77 evenly to avoid a short gap at the lap seam.
  const originalBanks = id==='azur'?153:Math.round(length/19)
  const surveySpacing = length/originalBanks
  const lampOffset = surveySpacing*.19
  const lampSpacing = length/Math.round(originalBanks/2)
  const track = {id,name,circuit,elevation:height,bounds,length,width:14,paintEdge:7.14,curvature,sample,turns,lampSpacing,lampOffset}
  if (scene) buildCircuit(scene,track,surveySpacing)
  return track
}
function texture(w,h,paint,aniso=8) {
  const c = document.createElement('canvas')
  c.width=w
  c.height=h
  paint(c.getContext('2d'),w,h)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.anisotropy = aniso
  return t
}

// A single tile covers the full road width. Embed bits of loose rubber along
// both edges, longitudinal streaking and smaller flecks of bright aggregate.
function asphaltTexture(rand,detail) {
  return texture(2048,2048,(c,w,h) => {
    const f = c.createImageData(w,h)
    const d = f.data
    const field = n => {
      const noise = Float32Array.from({length:n*n},()=>rand()-.5)
      return (x,y) => {
        const u=x*n/w, v=y*n/h
        const i=floor(u), j=floor(v), k=(i+1)%n, l=(j+1)%n
        return mix(mix(noise[j*n+i],noise[j*n+k],u-i),mix(noise[l*n+i],noise[l*n+k],u-i),v-j)
      }
    }
    const base=field(8), mid=field(64), grain=field(512)
    const streak = Array.from({length:w},()=>rand()*3)
    for (let y=0;y<h;y++) {
      for (let x=0;x<w;x++) {
        const b = 82+base(x,y)*11+mid(x,y)*13+grain(x,y)*23+streak[x]+(rand()+rand()-1)*57
        const k=(y*w+x)*4
        d[k]=b
        d[k+1]=b+1
        d[k+2]=b+3
        d[k+3]=255
      }
    }
    c.putImageData(f,0,0)
    // Longitudinal joints between paving runs, with a dark seal and a worn
    // lip. Periodic offsets meet across the texture seam. Scrub and occasional
    // cracks are concentrated on the margins outside the racing groove.
    for(const x of [w*.337,w*.69]){
      for(const [width,color] of [[13,'#26232425'],[3,'#1918204f'],[.9,'#ccccbb40']]){
        c.strokeStyle=color
        c.lineWidth=width
        c.beginPath()
        for(let y=0;y<=h;y+=8){
          const a=y*2*PI/h
          const dx=2*sin(a*3)+.56*cos(a*17)+.14*sin(a*47)
          c.lineTo(x+dx+width*.14+(width<1?1.5:0),y)
        }
        c.stroke()
      }
    }
    for(let i=0;i<155;i++){
      const sign=detail()>.5?1:-1
      let x=w*(.5-sign*(.31+.084*detail())),y=detail()*h
      c.strokeStyle=i%3===0?'#bbbbbb31':'#10111254'
      c.lineWidth=.25+detail()*1.6
      c.beginPath()
      c.moveTo(x,y)
      for(let j=0;j<7;j++){
        x+=sign*detail()*4-2*sign
        y+=detail()*12-3
        c.lineTo(x,y)
      }
      c.stroke()
    }
    for (let i=0;i<4900;i++) {
      const x=(.075+.20*rand()**2.4)*w
      const y=rand()*h
      c.fillStyle=rand()<.91?'#14131291':'#fafafa83'
      c.fillRect(rand()<.5?x:w-x,y,.7+rand()*2,1+rand()*4)
    }
    // The graining torn off a tyre gathers in small clumps outside the
    // groove. Bake the irregular silhouette and raised lip into the mip
    // chain so the smallest fragments disappear gently at driving speed.
    for(let i=0;i<125;i++){
      const flank=detail()>.5?1:-1
      const cx=w*(.5+flank*(.235+.14*Math.sqrt(detail())))
      const cy=detail()*h
      for(let j=0;j<10;j++){
        const y=(cy+detail()*140)%h
        const x=cx+detail()*39-19
        const radius=.4+1.7*detail()**1.8
        c.save()
        c.translate(x,y)
        c.rotate(flank*(.18+1.3*detail()**3))
        c.scale(radius,radius)
        c.fillStyle='#100e0c49'
        c.fillRect(-.72,-1,2,3.34)
        c.fillStyle='#100f0ef0'
        c.beginPath()
        c.moveTo(-1,-.74)
        c.lineTo(-.27,-2.6)
        c.lineTo(.75,-1.32)
        c.lineTo(.54,.55)
        c.lineTo(-.7,2.05)
        c.closePath()
        c.fill()
        c.fillStyle='#cfc6b373'
        c.fillRect(-.7,-1.4,.4,1.84)
        c.restore()
      }
    }
  },16)
}

// The strips repeat along the road in two metre slabs. Different bands of
// the tile contain painted concrete, runoff, white paint and a drain grate.
function edgeAtlas(detail){
  return texture(1024,512,(c,w,h)=>{
    const pixels=c.createImageData(w,h), d=pixels.data
    for(let y=0;y<h;y++){
      const seam=y<3||y>h-3
      for(let x=0;x<w;x++){
        const wear=detail()+detail()-1
        const aggregate=x>=410&&x<800
        const value=aggregate?215+wear*79:236+wear*51
        const j=4*(y*w+x)
        const shade=seam&&x<405?.36:1
        d[j]=d[j+1]=d[j+2]=shade*value
        d[j+3]=255
      }
    }
    c.putImageData(pixels,0,0)
    for(let i=0;i<850;i++){
      c.fillStyle='rgba(31,28,28,'+(.015+.16*detail())+')'
      const x=detail()*910
      c.fillRect(x,detail()*h,detail()*2+.22,detail()*(x<400?102:22))
    }
    c.strokeStyle='#161b1e25'
    for(let i=0;i<28;i++){
      const x=detail()*270,y=detail()*h
      c.lineWidth=1+detail()*8
      c.beginPath()
      c.moveTo(x,y)
      c.bezierCurveTo(x+18,y+85,x+22,y+131,x+24,y+270)
      c.stroke()
    }
    for(let i=0;i<540;i++){
      const x=detail()*396
      c.fillStyle=detail()<.5?'#20202448':'#f3efe0aa'
      c.fillRect(x,detail()*h,detail()*3+.8,detail()*7+1)
    }
    // Sawn grooves across the flat face of the exit kerb. The shallow
    // trailing lip catches the light while dirt collects at the root.
    for(let y=16;y<h;y+=32){
      const channel=c.createLinearGradient(0,y-4,0,y+5)
      channel.addColorStop(0,'#0a151f00')
      channel.addColorStop(.43,'#15222d74')
      channel.addColorStop(.63,'#fff7df75')
      channel.addColorStop(1,'#fffff000')
      c.fillStyle=channel
      c.fillRect(78,y-4,263,9)
    }
    // Reflective beads near the painted edges and tyre-polished ridges.
    const polish=c.createLinearGradient(0,0,396,0)
    for(const [x,v] of [[0,'#141f3031'],[.18,'#0e172627'],[.25,'#fff3c84a'],
                        [.32,'#ffffff00'],[.82,'#fff4d318'],[1,'#1b161247']]){
      polish.addColorStop(x,v)
    }
    c.fillStyle=polish
    c.fillRect(0,0,396,h)
    // Slotted drain, two rows of pressed steel with fastener holes.
    c.fillStyle='#90989c'
    c.fillRect(910,0,114,h)
    c.fillStyle='#1a2023'
    for(let x=920;x<994;x+=46)for(let y=0;y<h;y+=16){
      c.fillRect(x,y+3,39,10)
      c.fillStyle='#c5cade'
      c.fillRect(x,y+2,39,1)
      c.fillStyle='#1a2023'
    }
    c.fillRect(910,0,114,4)
    for(const x of [916,1012])for(let y=22;y<h;y+=128){
      c.beginPath();c.arc(x,y,3,0,PI*2);c.fill()
    }
    // The raised kerb shoulders chip along their ridges. Scrubbing on the
    // painted strip exposes the darker stone under the white edge line.
    for(const x of [96,331,814,886]){
      const edge=x<400
      c.fillStyle=edge?'#251f1d39':'#302e301e'
      c.fillRect(x-3,0,3,h)
      c.fillStyle='#fff6e564'
      c.fillRect(x,0,2,h)
      for(let j=0;j<135;j++){
        const k=x+(detail()-.5)*(edge?21:10),y=detail()*h
        c.fillStyle=detail()<.68?'#19171577':'#8b776f69'
        c.fillRect(k,y,.7+detail()*2.7,1+detail()**2*12)
      }
    }
  })
}

// A tyre leaves a short fan of tapering marks at axle height, with small
// breaks where the vinyl is puckered. Keep each fan inside its atlas row.
function scrape(c,x,y,width,scale,detail){
  c.save()
  c.translate(x,y)
  c.scale(width,scale)
  c.rotate((detail()-.5)*.038)
  for(let i=0;i<32;i++){
    const a=.37*detail(), b=.45+.55*detail(), h=(detail()-.5)*.054
    c.fillStyle=i%5?'#110e0b40':'#eae2cc48'
    c.beginPath()
    c.moveTo(a,h)
    c.lineTo(a+.08,h-.002)
    c.lineTo(b,h+.008)
    c.lineTo(a+.12,h+.001+detail()*.004)
    c.fill()
  }
  c.restore()
}

function wallTexture(detail){
  return texture(512,512,(c,w,h)=>{
    c.fillStyle='#e5e4dc'; c.fillRect(0,0,w,h)
    for(let i=0;i<23000;i++){
      c.fillStyle=detail()<.6?'#32312c30':'#f7f4ed4d'
      c.fillRect(detail()*w,detail()*h,.2+detail()*2,.2+detail()*2)
    }
    for(let i=0;i<82;i++){
      const x=detail()*w
      c.fillStyle='#676a680f'
      c.fillRect(x,0,2+detail()*14,detail()*h)
    }
    for(const x of [48,464])for(const y of [49,463]){
      c.fillStyle='#9b9991';c.beginPath();c.arc(x,y,7,0,PI*2);c.fill()
      c.fillStyle='#dcdbd9';c.beginPath();c.arc(x+1,y-1,4,0,PI*2);c.fill()
    }
    const grime=c.createLinearGradient(0,0,0,h)
    grime.addColorStop(0,'#201e1c44')
    grime.addColorStop(.32,'#35292000')
    grime.addColorStop(.87,'#35292028')
    grime.addColorStop(1,'#191920c0')
    c.fillStyle=grime
    c.fillRect(0,0,w,h)
    c.fillStyle='#252723';c.fillRect(0,0,3,h)
    c.fillStyle='#686661';c.fillRect(3,0,3,h)
    c.fillStyle='#faf8ea';c.fillRect(w-3,0,2,h)
    // Small spalls collect near the joint and reveal the aggregate.
    for(let i=0;i<148;i++){
      const x=detail()**3*76, y=24+detail()*454, r=1+detail()**3*12
      c.fillStyle='#fff8dc88'
      c.fillRect(x,y,r,r*.7)
      c.fillStyle=i%4?'#60584e59':'#26282b5c'
      c.fillRect(x,y-1.5,r,r*.7)
    }
    scrape(c,102,284,270,368,detail)
    // Iron oxide washes down the casting below each fixing. Keep it in
    // the wall map so highlights and fouling survive the mirror pass.
    for(const x of [48,464]){
      const wash=c.createLinearGradient(0,50,0,308)
      wash.addColorStop(0,'#81421c69');wash.addColorStop(1,'#98522700')
      c.fillStyle=wash
      c.beginPath();c.moveTo(x-6,51);c.lineTo(x-3,217)
      c.lineTo(x+2,310);c.lineTo(x+8,51);c.fill()
      c.fillStyle='#1f22234f';c.fillRect(x-7,52,14,3)
    }
    c.fillStyle='#33291f33';c.fillRect(0,362,w,3)
    c.fillStyle='#ffffff55';c.fillRect(0,365,w,2)
  })
}

// Slight grime at the skirt and horizontal scrapes along the barrier. Keep
// the gradients and fasteners in the source atlas to avoid decal draw calls.
function billboardFinish(c,w,detail){
  const shade=c.createLinearGradient(0,0,0,256)
  shade.addColorStop(0,'#fffff52d')
  shade.addColorStop(.28,'#fffffe00')
  shade.addColorStop(.78,'#23202211')
  shade.addColorStop(.97,'#17212562')
  shade.addColorStop(1,'#182125cc')
  c.fillStyle=shade
  c.fillRect(0,0,w,256)
  // Shallow corrugations in rigid vinyl sheets, with a darker overlap
  // and a sunken washer at each of the two retaining bolts.
  const sheet=c.createLinearGradient(0,0,512,0)
  for(const [t,v] of [[0,'#07192972'],[.02,'#f7f2d12a'],[.065,'#00000000'],
                      [.57,'#bdd9ff0b'],[.935,'#18222e0f'],[.99,'#1727374a'],[1,'#fffff558']]){
    sheet.addColorStop(t,v)
  }
  for(let x=0;x<w;x+=512){
    c.save()
    c.translate(x,0)
    c.fillStyle=sheet
    c.fillRect(0,0,512,256)
    c.restore()
    c.fillStyle='#040c1285';c.fillRect(x,0,2,256)
    for(const y of [15,241]){
      c.fillStyle='#00000080';c.beginPath();c.arc(x+12,y,4,0,PI*2);c.fill()
      c.fillStyle='#e3e5e0ab';c.beginPath();c.arc(x+12,y-1,2.8,0,PI*2);c.fill()
    }
  }
  for(let i=0;i<105;i++){
    c.fillStyle=detail()<.69?'#0b151d15':'#c2cbcf19'
    c.fillRect(detail()*w,106+detail()*144,detail()**4*482+3,detail()*1.9+.3)
  }
  const x=60+detail()*890
  scrape(c,x,175+detail()*33,430+detail()*440,265,detail)
  scrape(c,x+129,195+detail()*32,375,214,detail)
  for(let u=0;u<w;u+=512){
    // Sun-bleached edges on upper folds and rubber pickup at wheel height.
    c.fillStyle='#ffffff59';c.fillRect(u,2,510,2)
    c.fillStyle='#14233157';c.fillRect(u,5,510,2)
    c.fillStyle='#071e387a';c.fillRect(u,244,512,5)
    for(let j=0;j<30;j++){
      const v=(j*7+u/16)%83
      c.fillStyle=j%3?'#27242228':'#ffe5b951'
      c.fillRect(u+(j*59+u/32)%476,147+v,12+j%11*6,.57+j%5*.46)
    }
  }
}

// At a distance the sub-array LEDs merge into one emitter. The narrower
// dark channels between modules and the frame remain visible at close range.
function panelTexture(){
  return texture(192,288,(c,w,h)=>{
    c.fillStyle='#151719'
    c.fillRect(0,0,w,h)
    for(let x=4;x<w;x+=12)for(let y=4;y<h;y+=12){
      c.fillStyle='#d2e1f2'
      c.fillRect(x,y,9,9)
      c.fillStyle='#ffffff'
      c.fillRect(x+1,y+1,7,7)
    }
    c.fillStyle='#020406'
    c.fillRect(0,94,w,6)
    c.fillRect(0,190,w,6)
    c.fillRect(94,0,5,h)
  },4)
}

function wireMesh() {
  return texture(512,512,(c,w,h)=>{
    c.strokeStyle='#454852'
    c.lineWidth=2.6
    c.beginPath()
    for(let x=-w;x<=w*2;x+=64){
      c.moveTo(x,0); c.lineTo(x+w,h)
      c.moveTo(x,0); c.lineTo(x-w,h)
    }
    c.stroke()
  },4)
}

// Each row in this atlas is a seamless 8:1 billboard. Texture coordinates
// run against traffic on the right wall to keep lettering readable.
function billboardAtlas(detail,circuit) {
  return texture(2048,2048,(c,w,h)=>{
    for(let i=0;i<8;i++) {
      c.save()
      c.translate(0,i*256)
      c.fillStyle=['#081e2c','#f52e23','#e7eff0',circuit.ink,'#113691','#f5a600','#082333','#081c2b'][i]
      c.fillRect(0,0,w,256)
      function poly(hex,...p){
        c.fillStyle=hex
        c.beginPath()
        for(let j=0;j<p.length;j+=2) c.lineTo(p[j],p[j+1])
        c.closePath(); c.fill()
      }
      function title(str,x,y,size,color,width,italic=true) {
        c.save()
        c.textAlign='center'
        c.fillStyle=color
        c.font='900 '+size+'px Arial, sans-serif'
        c.translate(x,y)
        const m=c.measureText(str)
        c.transform(width/m.width,0,italic?-.22:0,1,0,m.actualBoundingBoxAscent/2)
        c.fillText(str,0,0)
        c.restore()
      }
      function apexMark(cx,cy,k) {
        c.save()
        c.translate(cx,cy)
        c.scale(k,k)
        poly('#36f6db',-140,82,15,-82,69,-82,-80,82)
        poly('#35f6d7',-50,82,77,-56,138,82,80,82,60,22,12,82)
        c.restore()
      }
      if(i===0){
        for(const x of [512,1536]) {
          apexMark(x-290,126,.93)
          title('APEX',x+140,126,202,'#eafaf8',546)
        }
      } else if(i===1){
        for(const x of [512,1536]) {
          for(let j=0;j<3;j++) {
            const u=x-421+j*69
            poly('#ffeae4',u,195,u+64,61,u+123,61,u+59,195)
          }
          title('VEKTOR',x+133,126,170,'#fff5ef',549)
        }
      } else if(i===2){
        for(const x of [512,1536]) {
          c.strokeStyle='#102746'
          c.lineWidth=26
          c.beginPath(); c.arc(x-301,128,72,0,PI*2); c.stroke()
          poly('#ed4339',x-411,176,x-251,80,x-182,80,x-341,176)
          title('O R B I T',x+108,128,159,'#172439',546,false)
        }
      } else if(i===3){
        title(circuit.title,668,128,186,'#e3ffff',1130)
        title(circuit.subtitle,1630,128,155,circuit.accent,548)
      } else if(i===4){
        for(const x of [512,1536]) {
          title('LUMINA',x,128,179,'#f0fbff',720)
          c.fillStyle='#66b9ff'
          c.fillRect(x-410,202,768,9)
        }
      } else if(i===5) {
        for(const x of [512,1536]) {
          title('Z E N I T H',x,128,154,'#221b19',802)
        }
      } else if(i===6){
        for(let x=0;x<w;x+=256){
          poly('#23e7cc',x,0,x+119,0,x+228,128,x+119,256,x,256,x+109,128)
        }
      } else {
        for(const x of [0,2048]){
          const d=x? -1:1
          for(let j=0;j<5;j++) {
            let u=x+74*d*j
            poly(j<3?circuit.ink:circuit.accent,u,0,u+64*d,0,u+139*d,256,u+75*d,256)
          }
        }
        title(circuit.title,1024,107,178,'#f5ffff',980)
        title('G R A N D   P R I X',1024,213,53,circuit.accent,581,false)
      }
      billboardFinish(c,w,detail)
      c.restore()
    }
  })
}

function location(f,x,y=0,z=0) {
  return f.pos.clone().addScaledVector(f.right,x).addScaledVector(f.up,y).addScaledVector(f.forward,z)
}

// Fixed geometry is batched by material, including signs, fencing and all
// the road paint. Avoid one draw call per metre of striping or trackside ad.
function batch(scene,material,name,shadow=false) {
  const vertices=[], uvs=[], colors=[], indices=[]
  const palette = new Map()
  const color = hex => {
    if(hex.isColor) return hex
    if(!palette.has(hex)) palette.set(hex,new THREE.Color(hex))
    return palette.get(hex)
  }
  function quad(a,b,c,d,col=0xffffff,u=0,v=0,u2=1,v2=1) {
    const i=vertices.length/3
    vertices.push(a.x,a.y,a.z,b.x,b.y,b.z,c.x,c.y,c.z,d.x,d.y,d.z)
    uvs.push(u,v,u2,v,u2,v2,u,v2)
    if(Array.isArray(col)) {
      for(let j=0;j<4;j++) {
        const m=color(col[j])
        colors.push(m.r,m.g,m.b)
      }
    } else {
      const m=color(col)
      for(let j=0;j<4;j++) colors.push(m.r,m.g,m.b)
    }
    indices.push(i,i+1,i+2,i,i+2,i+3)
  }
  function finish(instances=0){
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3))
    geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2))
    geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3))
    geometry.setIndex(indices)
    geometry.computeVertexNormals()
    const m = instances ? new THREE.InstancedMesh(geometry,material,instances) : new THREE.Mesh(geometry,material)
    m.name=name
    m.receiveShadow=true
    m.castShadow=shadow
    scene.add(m)
    return m
  }
  return {quad,finish}
}

// The ordinary wall limit still applies across both pit openings. Let
// drivers see that edge, including in a mirror or when backing up. Only
// pit control takes cars across it. The centre panels sink into the road.
const pitGaps=[[-105,-51],[69,127]]
const roadSegments=length=>ceil(length/16)*8
export function pitDividers(scene,track,material){
  const unit=track.length/roadSegments(track.length)
  const posts=batch(scene,material,'Retractable pit dividers',true)
  const h=unit*.5-.012, dark=0x19242b, amber=0xffb315
  const p=(x,y,z)=>new V(x,y,z)
  // A narrow rub rail and two reflective slashes on both faces.
  for(const x of [0,.32]){
    const face=(a,b,y0,y1,colour,lean=0)=>posts.quad(
      p(x,y0,a),p(x,y0,b),p(x,y1,b===h?h:b+lean),p(x,y1,a===-h?-h:a+lean),colour)
    face(-h,h,-.04,.09,0x343b40)
    let edge=-h
    for(const a of [-.81,.15]){
      face(edge,a,.09,.54,dark,.22)
      face(a,a+.36,.09,.54,amber,.22)
      edge=a+.36
    }
    face(edge,h,.09,.54,dark,.22)
    face(-h,h,.54,.62,0xe2e5df)
  }
  for(const z of [-h,h])posts.quad(p(0,0,z),p(.32,0,z),p(.32,.62,z),p(0,.62,z),amber)
  posts.quad(p(0,.62,-h),p(.32,.62,-h),p(.32,.62,h),p(0,.62,h),0xaeb7b7)
  const stations=[]
  for(const [a,b] of pitGaps){
    for(let i=Math.round(a/unit);i<Math.round(b/unit);i++)stations.push((i+.5)*unit)
  }
  const mesh=posts.finish(stations.length)
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  const matrix=new THREE.Matrix4()
  // The pit path crosses the divider near -84 and +95 m. Use only
  // recorded coordinates, so a seek, lap wrap or two simultaneous stops
  // produce the same openings as the live race.
  // A car plus the end of a panel occupies at most 4.2 m either way.
  // Lower the panels just ahead of that envelope and raise them behind
  // it. A rival visiting the pits must not hide the entire road limit.
  const depth=new Float64Array(stations.length)
  let closed=false
  return cars=>{
    let active=false
    depth.fill(0)
    for(const car of cars){
      if(!car.pitting)continue
      const s=wrap(car.s+165,track.length)-165
      if(s>-52&&s<62)continue
      active=true
      for(let i=0;i<stations.length;i++){
        const z=stations[i]
        if(z<0 ? z< -99||z> -65 : z<78||z>109)continue
        const d=z-s
        const travel=d>0?12:8
        depth[i]=max(depth[i],smooth(1-(abs(d)-4.25)/travel))
      }
    }
    if(!active&&closed)return
    closed=!active
    for(let i=0;i<stations.length;i++){
      mesh.setMatrixAt(i,matrix.makeTranslation(9,4-.68*depth[i],-stations[i]))
    }
    mesh.instanceMatrix.needsUpdate=true
  }
}

function buildCircuit(scene,track,surveySpacing) {
  let seed=371983
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
  const opts={side:THREE.DoubleSide,vertexColors:true}
  const plain = new THREE.MeshLambertMaterial(opts)
  let noiseSeed=103
  const detail=()=>((noiseSeed=Math.imul(noiseSeed,16807)>>>0)/4294967296)
  const asphalt = asphaltTexture(rand,detail)
  const wetMat=rainSurface(track,asphalt)
  const roadMat=drySurface(asphalt,wetMat)
  track.road = new THREE.Group()
  track.road.name = 'Road surface and paint'
  scene.add(track.road)
  const pavement=[]
  const {circuit}=track
  const atlas=billboardAtlas(detail,circuit)
  const edges=wetEnamel(new THREE.MeshLambertMaterial({...opts,map:edgeAtlas(detail)}),wetMat)
  const concreteMat=new THREE.MeshLambertMaterial({...opts,map:wallTexture(detail)})
  const signMat = signFinish(new THREE.MeshLambertMaterial({
    ...opts,map:atlas,emissiveMap:atlas,emissiveIntensity:0,emissive:0xffffff
  }),wetMat)
  const wireMat = new THREE.MeshLambertMaterial({...opts,map:wireMesh(),transparent:true,opacity:.68,depthWrite:false,forceSinglePass:true})
  const {length,sample,curvature,turns}=track
  const paintMat=wetEnamel(new THREE.MeshLambertMaterial({
    ...opts,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1
  }),wetMat)
  const paint=batch(track.road,paintMat,'Grid markings')
  const beams=batch(scene,plain,'Trusses & timing gates',true)
  const signs=batch(scene,signMat,'Circuit signage',true)
  const white=0xe3e5dd
  const steel=0x5d6469

  // The starting grid and checkers sit on the flat part of the main straight.
  function rect(x,s,w,d,col=white){
    const f=sample(s), p=(dx,ds)=>location(f,x+dx,.004,ds)
    paint.quad(p(-w/2,-d/2),p(w/2,-d/2),p(w/2,d/2),p(-w/2,d/2),col)
  }
  for(let i=-13;i<=6;i++) {
    const x=i%2?-2.5:2.5, s=i*8
    rect(x,s+3.05,2.86,.13)
    rect(x-1.37,s+2.1,.12,1.78)
    rect(x+1.37,s+2.1,.12,1.78)
    rect(x,s+1.72,.48,.082,0xfeb333)
    rect(x+Math.sign(x)*1.8,s+1.72,.54,.082,0xfeb333)
  }
  for(let i=0;i<40;i++){
    rect((i-19.5)*.34,85+(i%2?-.17:.17),.34,.34,0xefebe0)
    rect((i-19.5)*.34,85+(i%2?.17:-.17),.34,.34,0x191e21)
  }
  rect(0,85.38,13.8,.08)
  rect(0,84.62,13.8,.08)
  // A separate wettable apron meets the two open ends of the pit wall.
  // It is planar so the pit stall, jack and car share the grid's datum.
  const apron=batch(track.road,roadMat,'Pit lane')
  const pitWall=batch(scene,concreteMat,'Pit retaining wall',true)
  const yellow=0xffcc26
  const pitP=(x,h,s)=>new V(x,4+h,-s)
  for(let s=-106;s<128;s+=2) {
    apron.quad(pitP(9,0,s),pitP(16.55,0,s),pitP(16.55,0,s+2),pitP(9,0,s+2),
      0xbfc7ce,1,s/18,1+7.55/18,(s+2)/18)
    pitWall.quad(pitP(16.5,-.8,s),pitP(16.5,-.8,s+2),pitP(16.5,.46,s+2),pitP(16.5,.46,s),0xd9dadc)
    pitWall.quad(pitP(16.5,.46,s),pitP(16.5,.46,s+2),pitP(16.85,.46,s+2),pitP(16.85,.46,s),0x999c9e)
    if(s%4===0 && (s<12 || s>25)) rect(12.45,s,.11,2.3)
  }
  const pitRoad=apron.finish()
  const laneRight=new Float32Array(pitRoad.geometry.attributes.position.count*3)
  for(let i=0;i<laneRight.length;i+=3)laneRight[i]=1
  pitRoad.geometry.setAttribute('laneRight',new THREE.Float32BufferAttribute(laneRight,3))
  pavement.push(pitRoad)
  for(const s of [-106,128]){
    pitWall.quad(pitP(9,-.75,s),pitP(16.85,-.75,s),pitP(16.85,.55,s),pitP(9,.55,s),0xd9dadc)
  }
  for (const s of [-51,69]){
    pitWall.quad(pitP(9,0,s),pitP(9.45,0,s),pitP(9.45,1.21,s),pitP(9,1.21,s),yellow)
  }
  pitWall.finish()
  for (const x of [9.68,16.34]) rect(x,9,.13,121)
  rect(12.95,-52,6.78,.23,yellow)
  rect(12.95,70,6.78,.23,yellow)
  for(const side of [-1,1]){
    rect(14.5+side*1.75,20,.14,6,yellow)
    rect(14.5,20+side*3,3.64,.14,yellow)
    rect(14.5,20+side*3.27,.48,.34)
    for(const axle of [21.63,18.145]){
      rect(14.5+side*.82,axle,.42,.94,0x282a2e)
      rect(14.5+side*1.35,axle,.61,.12)
    }
  }
  // The painted edge remains visible to traffic on the straight while
  // another car crosses a lowered section under pit control.
  for(const [a,b] of pitGaps){
    paint.quad(pitP(8.94,.012,a),pitP(9.32,.012,a),pitP(9.32,.012,b),pitP(8.94,.012,b),0x222b32)
    for(let s=a;s<b;s+=2){
      paint.quad(pitP(8.94,.016,s),pitP(9.32,.016,s+.3),
        pitP(9.32,.016,s+1.3),pitP(8.94,.016,s+1),yellow)
    }
  }
  // Lane boundary and arrows guide the approach and merge.
  for (const [a,b,c,d] of [[6.3,-106,9.68,-51],[9.68,69,6.3,128]]){
    paint.quad(pitP(a,.008,b),pitP(a+.12,.008,b),pitP(c+.12,.008,d),pitP(c,.008,d),yellow)
  }
  for (const s of [-69,-36,-9,46,84]){
    rect(11,s,.2,2.8)
    for(const side of [-1,1])paint.quad(pitP(11,.005,s+1.7),pitP(11+side*.62,.005,s+.24),
       pitP(11+side*.40,.005,s+.24),pitP(11,.005,s+1.17),white)
  }
  paint.finish()

  // Paired trails into braking zones, occasional lockups and shorter launch
  // marks. A multiply pass preserves the stone grain and light on the asphalt.
  const marks=batch(track.road,new THREE.MeshBasicMaterial({
    ...opts,depthWrite:false,transparent:true,forceSinglePass:true,
    blending:THREE.MultiplyBlending,premultipliedAlpha:true,toneMapped:false,fog:false,
    polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1
  }),'Tyre marks')
  function streak(start,span,trajectory,width,strength) {
    const count=ceil(span/1.65)
    let prev,prevTint
    for(let i=0;i<=count;i++) {
      const t=i/count
      const p=sample(start+span*t)
      const x=trajectory(t)
      const tint=1-strength*smooth(t/.15)*smooth((1-t)/.27)*(.73+.27*rand())
      const color=new THREE.Color(tint,tint,tint)
      const line=[location(p,x-width/2,.005),location(p,x+width/2,.005)]
      if(prev) marks.quad(prev[0],prev[1],line[1],line[0],[prevTint,prevTint,color,color])
      prev=line
      prevTint=color
    }
  }
  for(let i=-13;i<=6;i++){
    const x=i%2?-2.5:2.5
    const span=3+rand()*9
    for(const side of [-.83,.83]) streak(i*8-1.91,span,t=>x+side+.1*t*t,.31,.46)
  }
  for(const turn of turns) {
    for(let i=0;i<4;i++){
      const offset=rand()*2.3-1.15, start=turn.start-36-rand()*29
      const span=38+rand()*51
      for(const side of [-.83,.83]){
        const width=.12+rand()*.22
        streak(start,span,t=>offset+side+turn.dir*(6.1*smooth((start+t*span-turn.start+19)/67)-2.6),width,.22+rand()*.34)
      }
    }
  }
  for(const side of [-1,1])streak(-36,66,t=>11.35+3.15*smooth((t-.27)/.42)+side*.82,.32,.46)
  marks.finish()

  // Approximate the "rubbered in" line on approach, apex and corner exit.
  function tireWear(s,x) {
    const lane = 4.5*Math.tanh(120*curvature(s+1))-2.35*Math.tanh(114*curvature(s+42))
    const d=abs(x-lane)
    const wear=.14*Math.exp(-.19*d*d)+.22*Math.exp(-1.42*(d-.94)**2)
    const side=clamp((abs(x)-5)/2)
    const b = (1-wear-.15*side)*(.951+.034*cos(x*26+s*.04)+.04*rand())
    return new THREE.Color(b,b,b)
  }
  const n=roadSegments(length),unit=length/n
  const slices=[]
  for(let i=0;i<=n;i++) {
    const s=i*unit, frame=sample(s)
    const row=[]
    for(let x=-7;x<=7;x++) row.push(tireWear(s,x))
    slices.push({frame,row})
  }
  const ads=[0,3,2,1,0,4,5,2,3,1,4,0]
  // Split by sector for shadow and frustum culling.
  const chunk=176
  for(let from=0;from<n;from+=chunk) {
    const road=batch(track.road,roadMat,'Asphalt')
    const trim=batch(track.road,edges,'Edge lines & kerbs')
    const edgeProfile=[]
    const walls=batch(scene,concreteMat,'Retaining walls & fence posts',true)
    const decals=batch(scene,signMat,'Trackside sponsors')
    const wires=batch(scene,wireMat,'Catch fencing')
    for(let i=from;i<min(n,from+chunk);i++) {
      const s=(i+.5)*unit
      const a=slices[i],b=slices[i+1]
      const p=(x,h)=>location(a.frame,x,h), q=(x,h)=>location(b.frame,x,h)
      const v=i*unit/18
      for(let j=0;j<14;j++) {
        const x=j-7
        road.quad(p(x),p(x+1),q(x+1),q(x),
          [a.row[j],a.row[j+1],b.row[j+1],b.row[j]],(x+9)/18,v,(x+10)/18,v+unit/18)
      }
      for(const side of [-1,1]) {
        const coast=track.id==='azur' ? side===-1 && (s<194 || s>length-122) : side*curvature(s)>.002
        const pit=side===1 && pitGaps.some(([a,b])=>s>wrap(a,length)&&s<wrap(b,length))
        const straight = s<200 || s>length-122
        const kerb = abs(curvature(s))>.001 || abs(curvature(s+8))>.002 || abs(curvature(s-6))>.002
        const strip=(mesh,x,y,x2,y2,col,u=0,u2=1,drift=0) => {
          mesh.quad(p(x*side,y),p(x2*side,y2),q(x2*side,y2),q(x*side,y),col,u,0,u2,1)
          if(mesh===trim){
            const s0=i*unit, s1=s0+unit
            // Dust, station and clearance to the retaining wall. Keep the
            // pit merges out of the contact darkening under the toe.
            const d0=pit?1:9-x, d1=pit?1:9-x2
            edgeProfile.push(0,s0,d0, drift,s0,d1, drift,s1,d1, 0,s1,d0)
          }
        }
        // Wind-blown sand reaches further in from the toe of open sections.
        // Keep the racing surface, drains and pit entries entirely clear.
        const drift=track.id==='dune'&&!pit
          ? smooth((min(s,length-s)-148)/84)*(.77+.24*cos(.046*s+side)+.14*sin(.17*s))
          : 0
        strip(trim,track.width/2,0,track.paintEdge,.002,white,.79,.874)
        if(kerb){
          const c=i%2===0?circuit.kerb:0xfbf8ee
          strip(trim,track.paintEdge,.002,7.39,.044,c,.004,.094)
          strip(trim,7.39,.044,7.96,.041,c,.094,.326)
          strip(trim,7.96,.041,8.06,.01,c,.326,.38)
          strip(trim,8.06,.01,8.72,0,[circuit.verge,circuit.edge,circuit.edge,circuit.verge],.41,.76,drift)
        } else {
          strip(trim,track.paintEdge,.002,8.72,0,[0x686c70,0x444b50,0x444b50,0x686c70],.41,.76,drift)
        }
        if(pit){
          strip(trim,8.72,0,9,0,0x57595e,.41,.76)
          continue
        }
        // Grated storm channels and concrete toe at the foot of the wall.
        if(i%3===0 || straight)strip(trim,8.72,0,8.93,0,0xacaeb0,.892,.995)
        else strip(trim,8.72,0,8.93,0,0x434447,.46,.69)
        strip(trim,8.93,0,9,.04,0x777675,.46,.54)
        const top=coast?.76:1.21
        // Glaze, dust and hand-painted repairs vary by exposed panel.
        const age=.5+.25*sin(i*.463+side)+.25*sin(i*.742+4*side)
        const concrete=new THREE.Color(circuit.id==='dune'?0xd0b99b:circuit.id==='summit'?0xacb6c2:0xc3c4bf)
          .multiplyScalar(.79+.28*age)
        walls.quad(p(side*9,-.2),q(side*9,-.2),q(side*9,top),p(side*9,top),
          [0x858688,0x858688,concrete,concrete])
        strip(walls,9,top,9.4,top,0xc6c9c6)
        strip(walls,9.4,top,9.4,-2,0x918c87)
        const sponsor=straight?(side===1?0:3):ads[(floor(i/36)+(side===1?3:0))%ads.length]
        const hasAd=straight || i%36<28
        if(hasAd){
          const u=-side*i*.25
          const row = sponsor
          decals.quad(p(side*8.983,.115),q(side*8.983,.115),q(side*8.983,top-.06),p(side*8.983,top-.06),
            [0xd3d1ce,0xd3d1ce,0xffffff,0xffffff],u,1-(row+.983)/8,u-side*.25,1-(row+.017)/8)
        }else if(i%2===0){
          const paint=new THREE.Color(circuit.id==='azur'?0xd83831:circuit.kerb).multiplyScalar(.78+.33*age)
          // Preserve the casting orientation on the painted portions too.
          walls.quad(p(side*8.98,.02),q(side*8.98,.02),q(side*8.98,top-.025),p(side*8.98,top-.025),paint)
        }
        // Recessed base channel and replaceable aluminium coping. The
        // undersides sit in shade even when the sun leaves the shadow map.
        const trimTone=i%4===0?0x787d7c:0xb2b5ae
        strip(walls,8.969,top-.062,8.977,top+.005,[0x414448,trimTone,trimTone,0x414448],.34,.41)
        strip(walls,8.969,.046,8.978,.113,[0x252728,0x52505a,0x52505a,0x252728],.34,.41)
        // Lip and reflector at the foot of every fourth fence post. The
        // end cap is angled towards the approaching car. All three faces
        // reuse the existing sector mesh, so they cull with its barrier.
        if(!coast&&i%8===0){
          const anchor=(x,h,z)=>location(a.frame,x*side,h,z)
          const outer=anchor(8.914,.112,0),inner=anchor(8.987,.112,-.088)
          walls.quad(inner,outer,anchor(8.914,.225,0),anchor(8.987,.225,-.088),
            side===-1?0xffebaa:0xff6233)
          walls.quad(outer,anchor(8.987,.112,.056),anchor(8.987,.225,.056),
            anchor(8.914,.225,0),0x293745)
          walls.quad(anchor(8.987,.225,-.088),anchor(8.914,.225,0),
            anchor(8.984,.225,.056),anchor(8.987,.225,.056),0xc3ccd5)
        }
        if(!coast) {
          const heightAt=t=>3.26+.64*max(1-smooth((min(t,length-t)-193)/17),smooth((-curvature(t)*side-.001)/.005))
          const h=heightAt(i*unit), h2=heightAt((i+1)*unit)
          wires.quad(p(9.18*side,1.2),q(9.18*side,1.2),q(9.18*side,h2),p(9.18*side,h),0xffffff,0,0,1.95,2.53)
          walls.quad(p(9.18*side,h),q(9.18*side,h2),q(9.18*side,h2+.035),p(9.18*side,h+.035),steel)
          walls.quad(p(9.155*side,1.58),q(9.155*side,1.58),q(9.155*side,1.6),p(9.155*side,1.6),steel)
          if(i%2===0) {
            const f=(dx,y,dz)=>location(a.frame,dx*side,y,dz)
            walls.quad(f(9.103,1.22,-.086),f(9.103,1.22,.086),f(9.103,1.47,.086),f(9.103,1.47,-.086),0xadb0ad)
            walls.quad(f(9.12,1.2,-.045),f(9.12,1.2,.045),f(9.12,h,.045),f(9.12,h,-.045),0x5a6065)
            // Painted collars, mounting shoes and the rolled-over mesh at
            // the top of the fence share the original sector draws.
            if(i%8===0){
              const collar=(y,col)=>walls.quad(f(9.10,y,-.067),f(9.10,y,.067),f(9.10,y+.102,.067),f(9.10,y+.102,-.067),col)
              collar(h-.32,circuit.kerb);collar(h-.202,white)
            }
            walls.quad(f(9.12,1.2,-.045),f(9.23,1.2,-.045),f(9.23,h,-.045),f(9.12,h,-.045),steel)
            walls.quad(f(9.12,h,-.045),f(9.23,h,-.045),f(8.79,h+.43,-.045),f(8.68,h+.43,-.045),steel)
          }
          wires.quad(p(9.18*side,h),q(9.18*side,h2),q(8.75*side,h2+.43),p(8.75*side,h+.43),0xffffff,0,0,1.95,.644)
          walls.quad(p(8.75*side,h+.43),q(8.75*side,h2+.43),q(8.75*side,h2+.45),p(8.75*side,h+.45),0x53585b)
        }
      }
    }
    const section=road.finish()
    // Road vertices are independent quads. Pass each pair's local tangent
    // so the reflected lamp spacing follows the banking around bends.
    const rights=[],normals=[]
    for(let i=from;i<min(n,from+chunk);i++){
      const a=slices[i].frame.right.toArray(), b=slices[i+1].frame.right.toArray()
      const c=slices[i].frame.up.toArray(),d=slices[i+1].frame.up.toArray()
      for(let j=0;j<14;j++){
        rights.push(...a,...a,...b,...b)
        normals.push(...c,...c,...d,...d)
      }
    }
    // Smooth normals across the two-metre slabs, including bank transitions.
    section.geometry.attributes.normal.array.set(normals)
    section.geometry.setAttribute('laneRight',new THREE.Float32BufferAttribute(rights,3))
    pavement.push(section)
    trim.finish().geometry.setAttribute('edgeProfile',new THREE.Float32BufferAttribute(edgeProfile,3))
    walls.finish()
    decals.finish()
    wires.finish()
  }

  function arm(f,a,b,r,col=steel,target=beams) {
    const start=location(f,...a), end=location(f,...b)
    const axis=end.clone().sub(start).normalize()
    const u=axis.clone().cross(abs(axis.dot(f.up))>.9?f.forward:f.up).normalize().multiplyScalar(r)
    const v=axis.clone().cross(u)
    const corners=[u.clone().add(v),v.clone().sub(u),u.clone().add(v).negate(),u.clone().sub(v)]
    for(let i=0;i<4;i++){
      const x=corners[i],y=corners[(i+1)%4]
      target.quad(start.clone().add(x),end.clone().add(x),end.clone().add(y),start.clone().add(y),col)
    }
  }
  // Secondary bridges sit halfway between the original poles.
  const bridge=t=>track.lampOffset+(Math.floor((length*t-track.lampOffset)/surveySpacing)+.5)*surveySpacing
  const gates=track.id==='azur'?[[85,7],[632,0],[1335,1],[2064,3]]:
    [[85,7],[bridge(.24),0],[bridge(.49),3],[bridge(.72),1],[bridge(.90),3]]
  for(const [s,brand] of gates) {
    const f=sample(s)
    const p=(...xyz)=>location(f,...xyz)
    const dark=0x202932
    for(const side of [-1,1]){
      const x=s===85 && side===1 ? 17.15 : side*9.88
      for(const z of [-.75,.75]){
        arm(f,[x,-2,z],[x,8.34,z],.195,dark)
        arm(f,[x,5.9,z],[x-2.3*side,8.15,z],.095,dark)
      }
      for(let i=0;i<8;i++) arm(f,[x,i,i%2?-.75:.75],[x,i+1,i%2?.75:-.75],.055)
    }
    for(const z of [-.76,.76]){
      const end=s===85?17.3:10.1
      for(const y of [6.72,8.54]) arm(f,[-10.1,y,z],[end,y,z],.13,dark)
      for(let x=-10;x<end-.25;x+=2) arm(f,[x,6.72,z],[min(end,x+2),8.54,z],.05)
    }
    beams.quad(p(-10.22,6.6,-.94),p(10.22,6.6,-.94),p(10.22,6.6,.94),p(-10.22,6.6,.94),dark)
    signs.quad(p(-10.22,6.57,-.97),p(10.22,6.57,-.97),p(10.22,9.09,-.97),p(-10.22,9.09,-.97),
        0xffffff,0,1-(brand+.996)/8,1,1-(brand+.004)/8)
    signs.quad(p(10.22,6.57,.97),p(-10.22,6.57,.97),p(-10.22,9.09,.97),p(10.22,9.09,.97),
        0xffffff,0,1-(brand+.996)/8,1,1-(brand+.004)/8)
  }
  function paintLimit(c,w,h,settings){
    c.fillStyle='#0f202d'; c.fillRect(0,0,w,h)
    c.fillStyle='#fff';c.beginPath();c.arc(128,131,114,0,2*PI);c.fill()
    c.lineWidth=19;c.strokeStyle='#ef1b25';c.stroke()
    c.textAlign='center';c.fillStyle='#151a24'
    c.font='bold 118px Arial';c.fillText(speedValue(pitSpeed,settings),128,151)
    c.font='bold 34px Arial';c.fillText(speedUnit(settings).toUpperCase(),128,197)
    c.fillStyle='#fff';c.font='bold 48px Arial';c.fillText('PIT LANE',128,325)
  }
  const sign=texture(256,384,paintLimit)
  let units=speedUnit()
  track.updateLimit=settings=>{
    if(units===speedUnit(settings))return
    units=speedUnit(settings)
    paintLimit(sign.image.getContext('2d'),256,384,settings)
    sign.needsUpdate=true
  }
  const limitSign=batch(scene,new THREE.MeshLambertMaterial({...opts,map:sign}),'Pit lane speed limit')
  for (const s of [-52,70]){
    arm(sample(s),[9.35,.18,0],[9.35,2.95,0],.046)
    limitSign.quad(pitP(9,1.36,s-.07),pitP(10,1.36,s-.07),pitP(10,2.86,s-.07),pitP(9,2.86,s-.07))
  }
  signFinish(limitSign.finish().material,wetMat)
  const dividers=pitDividers(scene,track,plain)
  const crew=buildCrew(scene)
  track.updatePit=cars=>{
    dividers(cars)
    crew(cars)
  }
  track.updatePit([])
  // Front-facing braking distance boards sit on the outside of each bend.
  const board=batch(scene,new THREE.MeshLambertMaterial({...opts,map:texture(512,1024,c=>{
    for(const [i,label] of ['150','100','50','›'].entries()){
      c.save()
      c.translate(0,i*256)
      const turn=i===3
      // Dark pressure-formed edge, retroreflective face, shallow lip and
      // dished fasteners. Keep the numbers large enough for the far mips.
      c.fillStyle='#152433'
      c.fillRect(0,0,512,256)
      const face=c.createLinearGradient(0,9,0,246)
      face.addColorStop(0,turn?'#14202b':'#bac4bd')
      face.addColorStop(.1,turn?'#25333c':'#fffef2')
      face.addColorStop(.88,turn?'#0e1b24':'#f1f2e6')
      face.addColorStop(1,turn?'#0d151e':'#c2c7bb')
      c.fillStyle=face
      c.fillRect(10,9,492,238)
      c.fillStyle=turn?'#ffe133':'#0a1721'
      if(turn){
        c.beginPath()
        for(const [x,y] of [[46,10],[275,10],[467,128],[275,246],[46,246],[238,128]]) c.lineTo(x,y)
        c.fill()
      }else{
        c.font='900 206px Arial, sans-serif'
        c.textAlign='center'
        c.fillText(label,256,201,421)
        // Three coloured bars at 150 m, two at 100 m, one at turn-in.
        c.fillStyle='#e34324'
        for(let bar=0;bar<3-i;bar++) c.fillRect(31+bar*34,216,27,15)
      }
      for(const x of [22,490])for(const y of [21,235]){
        c.beginPath()
        c.arc(x,y,5,0,2*PI)
        c.fillStyle='#55636b'
        c.fill()
        c.fillStyle='#d2d7d4'
        c.fillRect(x-2,y-3,5,3)
      }
      c.restore()
    }
  })}),'Distance & turn boards',true)
  // Folded returns shade the face edge when seen obliquely. The back
  // hides reversed numerals in mirrors. Reuse the truss draw throughout.
  const casing=(point,half,low,high)=>{
    const corners=[[-half,low],[half,low],[half,high],[-half,high]]
    const front=corners.map(([x,y])=>point(x,y,0))
    const back=corners.map(([x,y])=>point(x,y,.087))
    beams.quad(...back,0x49585f)
    for(let j=0;j<4;j++){
      const k=(j+1)%4
      beams.quad(front[j],front[k],back[k],back[j],j===2?0xbcc7cd:steel)
    }
  }
  for(const [i,t] of turns.entries()){
    const side=-t.dir
    const straight=i? t.start-turns[i-1].end:300
    for(const [j,d] of [150,100,50].entries()){
      if(d>straight+6) continue
      const f=sample(t.start-d), p=(x,y,z=0)=>location(f,x*side,y,z)
      const h=2.1
      arm(f,[side*9.36,.68,.12],[side*9.36,h+.5,.12],.045)
      arm(f,[side*9.36,h+.38,.12],[side*7.12,h+.38,.12],.065)
      arm(f,[side*9.36,h-.42,.14],[side*8.46,h+.34,.14],.043)
      casing((x,y,z)=>p(8.08+x,y,z),1,h,h+1)
      board.quad(p(8.08-side,h),p(8.08+side,h),p(8.08+side,h+1),p(8.08-side,h+1),0xffffff,0,1-(j+.99)/4,1,1-(j+.01)/4)
    }
    for(let j=0;j<4;j++){
      const f=sample(t.start+10+j*12)
      const p=(d,y,z=0)=>location(f,side*(8.62-.35*d+.94*z),y,.94*d+.35*z)
      casing(p,1.28,1.22,2.5)
      // The return edge attaches to the outside wall via two standoffs.
      for(const h of [1.46,2.23])
        arm(f,[side*8.72,h,.09],[side*9.27,h,.07],.049)
      arm(f,[side*9.26,1.14,.07],[side*9.26,2.32,.07],.059)
      board.quad(p(-1.28,1.22),p(1.28,1.22),p(1.28,2.5),p(-1.28,2.5),0xffffff,0,.002,1,.248)
    }
  }
  const boardMat=signFinish(board.finish().material,wetMat)
  boardMat.emissiveMap=boardMat.map
  boardMat.emissive.set(0xffffff)
  boardMat.emissiveIntensity=0
  const at=sample(85)
  const panel=(x,y)=>location(at,x,y,-.75)
  beams.quad(panel(-2.03,5.02),panel(2.03,5.02),panel(2.03,6.64),panel(-2.03,6.64),0x14181a)
  const dark=0x202733
  const lamp=new THREE.MeshBasicMaterial({color:dark,toneMapped:false})
  const disk=new THREE.CircleGeometry(.303,20)
  for(let i=0;i<5;i++){
    for(const y of [5.43,6.14]){
      const light=new THREE.Mesh(disk,lamp)
      light.name='Grid lamp'
      light.position.copy(location(at,(i-2)*.77,y,-.79))
      scene.add(light)
    }
  }
  track.setLights=beat=>lamp.color.set(beat==='GO'?0x2bff72:beat==='1'?0xffd629:beat==='2'||beat==='3'?0xff1717:dark)
  beams.finish()
  signs.finish()

  // Cantilevered light banks above the road. Four draws for all brackets,
  // LED panels, halos, and the suspended rain illuminated below them.
  const floodlights = new THREE.Group()
  floodlights.name='Floodlights'
  scene.add(floodlights)
  const poles=batch(floodlights,plain,'Floodlight brackets')
  const panelMat=new THREE.MeshBasicMaterial({map:panelTexture(),
    color:new THREE.Color(15,16.9,18.4),side:THREE.DoubleSide})
  const emitters=batch(floodlights,panelMat,'Floodlight panels')
  const centres=[],aim=[]
  for(let s=track.lampOffset;s<length;s+=track.lampSpacing){
    const f=sample(s)
    for(const side of [-1,1]){
      const metal=0x637587
      const pole=(a,b,r)=>arm(f,a,b,r,metal,poles)
      const post=side===1 && (s<133 || s>length-111)?16.96:side*9.6
      pole([post,-1,0],[post,8.98,0],.092)
      pole([post,8.9,0],[side*5.35,8.9,0],.078)
      pole([post,6.85,0],[side*7.58,8.9,0],.042)
      pole([side*5.35,8.9,0],[side*5.35,8.64,0],.085)
      // The inboard edge sits slightly higher and the front slope shows the
      // panel face to approaching cars. Thin gaps divide the three LED arrays.
      const point=(x,z,y=0)=>location(f,(5.35+x)*side,8.6-.21*x-.47*z+y,z)
      poles.quad(point(-1.32,-.66,.035),point(1.32,-.66,.035),
        point(1.32,.66,.035),point(-1.32,.66,.035),0x142035)
      // An embossed lip gives each bank a silhouette from below and behind.
      for(const z of [-.66,.66])poles.quad(point(-1.32,z,.035),point(1.32,z,.035),
        point(1.32,z,.19),point(-1.32,z,.19),metal)
      for(const x of [-.84,0,.84])emitters.quad(point(x-.375,-.593),point(x+.375,-.593),
        point(x+.375,.593),point(x-.375,.593))
      centres.push(point(0,0))
      aim.push(f.up.clone().multiplyScalar(-8.55).addScaledVector(f.right,-side*2.56).addScaledVector(f.forward,-1.52))
    }
  }
  poles.finish()
  emitters.finish()
  floodlights.add(lampBloom(centres),mistBanks(centres,aim,wetMat))
  track.setWet=wet=>{
    floodlights.visible=wet
    wetMat.userData.road.wetLighting.value=wet
    for(const mesh of pavement)mesh.material=wet?wetMat:roadMat
    signMat.emissiveIntensity=wet?.46:0
    boardMat.emissiveIntensity=wet?.81:0
    if(!wet) track.setReflection(null)
  }
  track.setWet(false)
}

// Two instanced draws cover four wheel-gun operators and two jack operators.
// The pose depends only on the recorded pit state, including in slow motion.
function buildCrew(scene) {
  const suit=0xe95713, seam=0xf3ede0, black=0x11202e,
    rubber=0x151719, visor=0x243958, metal=0x99aabb
  const material=new THREE.MeshStandardMaterial({roughness:.56,metalness:.13})
  function pool(geometry,name){
    const mesh=new THREE.InstancedMesh(geometry,material,144)
    mesh.name=name
    mesh.castShadow=mesh.receiveShadow=true
    mesh.position.set(14.5,4.01,-20)
    mesh.boundingSphere=new THREE.Sphere(new V(0,1,0),7)
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    scene.add(mesh)
    return mesh
  }
  const shapes=pool(new THREE.SphereGeometry(1,12,8),'Pit crew')
  const rods=pool(new THREE.CylinderGeometry(1,1,1,12),'Crew equipment')
  const matrix=new THREE.Matrix4(), q=new THREE.Quaternion()
  const pos=new V(),dir=new V(),size=new V(),up=new V(0,1,0)
  const tint=new THREE.Color()
  function put(mesh,c){
    matrix.compose(pos,q,size)
    mesh.setMatrixAt(mesh.count,matrix)
    mesh.setColorAt(mesh.count++,tint.setHex(c))
  }
  function oval(p,rx,ry,rz,c){
    pos.copy(p); q.identity()
    size.set(rx,ry,rz)
    put(shapes,c)
  }
  function rod(a,b,r,c){
    dir.subVectors(b,a)
    size.set(r,dir.length(),r)
    q.setFromUnitVectors(up,dir.normalize())
    pos.lerpVectors(a,b,.5)
    put(rods,c)
  }
  // Local coordinates are depth toward the vehicle, height and shoulder
  // offset. The wheel crews kneel while the jack operators lean forward.
  function mechanic(x,z,dx,dz,crouch,reach,jack,wing){
    const at=(d,h,w=0)=>new V(x+d*dx-w*dz,h,z+d*dz+w*dx)
    const hip=.88-.42*crouch, shoulder=hip+.47-.09*crouch
    const lean=.06+.18*crouch
    rod(at(0,hip),at(lean,shoulder),.164,black)
    rod(at(lean*.67,hip+.27),at(lean,shoulder),.171,suit)
    rod(at(lean*.5,hip+.22),at(lean*.53,hip+.26),.17,seam)
    const head=shoulder+.20
    oval(at(lean+.045,head),.157,.166,.157,black)
    oval(at(lean+.045,head+.045),.161,.136,.161,suit)
    oval(at(lean+.111,head-.005),.128,.068,.128,visor)
    oval(at(lean+.123,head+.049),.118,.013,.118,seam)
    const lift=wing?.78-.51*reach+.27*wing.lift:jack?.70-.26*reach:.77-.395*crouch
    const push=jack?.51+.07*reach:.44+.21*crouch+.08*reach
    for(const side of [-1,1]){
      const leg=.124*side
      const knee=at(.115+.205*crouch,.466-.34*crouch,leg)
      rod(at(0,hip,leg),knee,.094,black)
      rod(knee,at(-.10,.099,leg),.08,black)
      oval(at(-.03,.068,leg),.126,.067,.12,rubber)
      const clavicle=at(lean,shoulder-.01,.178*side)
      const elbow=at(lean+.034,.5*(shoulder+lift),.228*side)
      const hand=at(push,lift,.09*side)
      oval(clavicle,.095,.09,.09,suit)
      rod(clavicle,elbow,.076,suit)
      rod(elbow,hand,.065,black)
      oval(hand,.079,.078,.079,seam)
    }
    if(wing)return
    if(jack){
      rod(at(push,lift,-.2),at(push,lift,.2),.026,black)
      rod(at(push,lift),at(.8,.06),.033,metal)
      rod(at(.76,.061),at(1.04,.062),.057,black)
      rod(at(.77,.067,-.19),at(.77,.067,.19),.059,rubber)
    }else{
      rod(at(push-.1,lift),at(push+.13,lift),.083,rubber)
      rod(at(push+.13,lift),at(push+.205,lift),.041,metal)
      rod(at(push,lift),at(push-.05,lift-.136),.036,black)
    }
  }
  let last
  return cars=>{
    const car=cars.find(c=>c.pitPhase==='service')
    const frame=car?Math.round(car.serviceLeft*60)+(car.wingChange?500:0): -1
    if(frame===last)return
    last=frame
    shapes.count=rods.count=0
    const wing=car?.wingChange?wingService(car.serviceLeft):null
    const elapsed=car?tyreTime-car.serviceLeft:0
    const reach=smooth(elapsed/.33)*smooth((2.6-elapsed)/.35)
    const pull=smooth((elapsed-.6)/.48)*smooth((2.08-elapsed)/.55)
    const bend=reach*(1-.22*pull)
    for(const side of [-1,1]){
      for(const axle of [-1.63,1.855]){
        const x=side*(1.51-.24*reach+.19*pull)
        mechanic(x,axle,-side,0,bend,reach,false)
      }
      if(wing) {
        const crouch=wing.reach*(1-.47*wing.lift)
        mechanic(side*(1.02-.34*wing.reach),-3.22+wing.z,0,1,crouch,wing.reach,false,wing)
      }
      // Jack operators clear the release path before service ends.
      mechanic(1.48*(1-reach),side*3.43,0,-side,reach*.76,reach,true)
    }
    for(const mesh of [rods,shapes]){
      mesh.instanceMatrix.needsUpdate=true
      mesh.instanceColor.needsUpdate=true
    }
  }
}
