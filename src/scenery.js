import * as THREE from 'three'

const {sin,cos,PI,abs,min,max,floor,pow,sqrt,hypot} = Math
const V=(...p)=>new THREE.Vector3(...p)
const clamp=t=>max(0,min(1,t))
const smooth=t=>(t=clamp(t),t*t*(3-2*t))
const tint=(hex,s=1)=>new THREE.Color(hex).multiplyScalar(s)

// Static sections share vertex streams. Split them geographically so the camera and
// the small moving shadow frustum don't have to draw the whole town at every turn.
class Batch {
  constructor() { this.p=[]; this.c=[]; this.uv=[]; this.i=[] }
  point(p,c,u,v) {
    this.p.push(p.x,p.y,p.z)
    if(typeof c==='number') c=tint(c)
    this.c.push(c.r,c.g,c.b); this.uv.push(u,v)
  }
  quad(a,b,c,d,col,u0=0,v0=0,u1=1,v1=1) {
    const k=this.p.length/3
    this.point(a,col,u0,v0);this.point(b,col,u1,v0);this.point(c,col,u1,v1);this.point(d,col,u0,v1)
    this.i.push(k,k+1,k+2,k,k+2,k+3)
  }
  box(x,y,z,w,h,d,color) {
    const l=x-w/2,r=x+w/2,b=y-h/2,t=y+h/2,f=z+d/2,n=z-d/2
    const A=V(l,b,f),B=V(r,b,f),C=V(r,t,f),D=V(l,t,f),E=V(l,b,n),F=V(r,b,n),G=V(r,t,n),H=V(l,t,n)
    this.quad(A,B,C,D,color); this.quad(F,E,H,G,color)
    this.quad(E,A,D,H,color); this.quad(B,F,G,C,color)
    this.quad(D,C,G,H,color); this.quad(E,F,B,A,color)
  }
  pole(a,b,r,color,sides=4,r2=r) {
    const f=b.clone().sub(a).normalize(),u=f.clone().cross(abs(f.y)>.8 ? V(1,0,0):V(0,1,0)).normalize(),v=f.clone().cross(u)
    let A=a.clone().addScaledVector(u,r),B=b.clone().addScaledVector(u,r2)
    for(let j=1;j<=sides;j++) {
      const angle=2*PI*j/sides
      const dir=u.clone().multiplyScalar(cos(angle)).addScaledVector(v,sin(angle))
      const C=a.clone().addScaledVector(dir,r),D=b.clone().addScaledVector(dir,r2)
      this.quad(A,C,D,B,color); A=C; B=D
    }
  }
  mesh(scene,mat,shadow) {
    if(!this.i.length)return
    const g = new THREE.BufferGeometry()
    for(const [name,arr,size] of [['position',this.p,3],['color',this.c,3],['uv',this.uv,2]]) g.setAttribute(name,new THREE.Float32BufferAttribute(arr,size))
    g.setIndex(this.i); g.computeVertexNormals()
    const mesh = new THREE.Mesh(g,mat)
    mesh.castShadow=shadow; mesh.receiveShadow=true
    scene.add(mesh)
    return mesh
  }
}

function canvasMap(w,h,draw) {
  const canvas=document.createElement('canvas')
  canvas.width=w;canvas.height=h
  draw(canvas.getContext('2d'))
  const tex=new THREE.CanvasTexture(canvas)
  tex.colorSpace=THREE.SRGBColorSpace
  tex.wrapS=tex.wrapT=THREE.RepeatWrapping;tex.anisotropy=4
  return tex
}

export function buildScenery(scene,track) {
  let seed=13275
  const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
  const between=(lo,hi)=>lo+(hi-lo)*rnd()
  const pick=a=>a[floor(rnd()*a.length)]
  const lambert=(opts={})=>new THREE.MeshLambertMaterial({side:THREE.DoubleSide,vertexColors:true,...opts})
  const solid=lambert()
  // A separate random stream keeps the geometry identical when lights are added.
  let bulbSeed=663114
  const roll=()=>((bulbSeed=Math.imul(bulbSeed,1664525)+1013904223>>>0)/4294967296)
  const lights=new Batch(),sources=[],intensities=[],sizes=[],flashes=[]
  const amber=tint(0xffbd76,2.2),ice=tint(0xbddfff,2.9),mint=tint(0x29ffd9,1.8)
  const glow=(p,color,size,flash=false)=>{
    sources.push(p.x,p.y,p.z)
    intensities.push(color.r,color.g,color.b)
    sizes.push(size)
    flashes.push(flash?1+roll()*13:0)
  }
  const nocturnal={value:0}
  let rocks
  const groups=new Map()
  function batch(x,z,material=solid,size=230,cast=true) {
    const key=[floor(x/size),floor(z/size),material.id,+cast].join()
    if(!groups.has(key)) groups.set(key,{b:new Batch(),material,cast})
    return groups.get(key).b
  }
  const route=[]
  for(let s=0;s<track.length;s+=8)route.push(track.sample(s).pos)
  function distance(x,z) {
    let best=250000
    for(let i=0;i<route.length;i++){
      const p=route[i],dx=x-p.x,dz=z-p.z
      best=min(best,dx*dx+dz*dz)
    }
    return sqrt(best)
  }
  function noise(x,z) {
    const hash=(x,z)=>{
      let n=Math.imul(x,73856093)^Math.imul(z,19349663)
      n=Math.imul(n^(n>>>14),0x45d9f3b)
      return ((n^(n>>>15))>>>0)/2147483648-1
    }
    const i=floor(x),j=floor(z),tx=smooth(x-i),tz=smooth(z-j)
    return (1-tz)*(hash(i,j)*(1-tx)+hash(i+1,j)*tx)+tz*(hash(i,j+1)*(1-tx)+hash(i+1,j+1)*tx)
  }
  // Match the road's vertical profile, with a ledge outside each retaining wall.
  function ground(x,z,d=distance(x,z)) {
    const base=3.08+17*smooth((x-40)/580)+3*smooth(x/230)*cos(z/90)
    const ridge=max(0,x-670,abs(z)-412)+max(0,-x-80)*.25
    const layers=78*noise(x/285,z/190)+38*noise(x/110,z/95)+16*noise(x/58,z/42)+7*noise(x/24,z/22)
    const mountain=.226*min(745,ridge)+smooth(ridge/260)*layers
    const outcrop=11*noise(x/84,z/72)+5*noise(x/37,z/41)+1.7*noise(x/12,z/14)
    const land=base+smooth((d-20)/84)*max(0,10+outcrop+mountain)
    const shore=-16-370*smooth((abs(z)-245)/410)-225*smooth((abs(z)-410)/310)*sin(z*.012)
    return x<shore ? -18-min(65,shore-x) : base+(land-base)*(.16+.84*smooth((x-shore)/145))
  }
  function terrain() {
    const grid=(start,end,lo,hi)=>{
      const arr=[]
      for(let a=start;a<end;a+=(a<lo||a>hi ? 25:10))arr.push(a)
      return arr
    }
    const xs=grid(-1200,2100,-45,790),zs=grid(-1620,1650,-490,450)
    const b=new Batch(),n=xs.length
    for(let j=0;j<zs.length;j++)for(let i=0;i<n;i++){
      const x=xs[i],z=zs[j],y=ground(x,z), k=b.p.length/3
      const col=tint(0x727846).lerp(tint(0x4e6754),.6+.5*noise(x/60,z/60))
        .lerp(tint(0x678197),smooth((y-15)/60)).lerp(tint(0x96a6af),.5*noise(x/20,z/25)+.34)
      b.point(V(x,y,z),col.multiplyScalar(between(.77,1.1)),x/27,z/27)
      if(i&&j)b.i.push(k-n-1,k-1,k,k-n-1,k,k-n)
    }
    const tex=canvasMap(512,512,c=>{
      c.fillStyle='#ece9db';c.fillRect(0,0,512,512)
      for(let j=0;j<32000;j++) {
        const r=between(1,6)
        c.fillStyle=pick(['#fcf8ee44','#fff8f177','#9e927d33','#41323125'])
        c.fillRect(rnd()*512,rnd()*512,r,r*.65)
      }
    })
    rocks=lambert({map:tex})
    rocks.onBeforeCompile=shader=>{
      shader.uniforms.nocturnal=nocturnal
      const fog=THREE.ShaderChunk.fog_fragment.replace('fogColor,','mix(fogColor, vec3(.70,.77,.84), (1.-nocturnal)*smoothstep(240.,790.,vFogDepth)),')
      shader.fragmentShader='uniform float nocturnal;\n'+shader.fragmentShader.replace('#include <fog_fragment>',fog)
    }
    // Normals are shared across tile edges, but draw only those terrain
    // sectors intersecting the current view (including mirrors and puddles).
    const terrain=new THREE.BufferGeometry()
    for(const [key,arr,size] of [['position',b.p,3],['uv',b.uv,2],['color',b.c,3]])
      terrain.setAttribute(key,new THREE.Float32BufferAttribute(arr,size))
    terrain.setIndex(b.i)
    terrain.computeVertexNormals()
    const tiles=new Map()
    const point=new THREE.Vector3()
    for(let i=0;i<b.i.length;i+=3){
      const a=b.i[i],c=b.i[i+1],d=b.i[i+2]
      if(max(b.p[3*a+1],b.p[3*c+1],b.p[3*d+1])<-.1)continue
      const key=floor(b.p[3*a]/720)+floor(b.p[3*a+2]/720)*64
      if(!tiles.has(key))tiles.set(key,{indices:[],bounds:new THREE.Box3()})
      const {indices,bounds}=tiles.get(key)
      indices.push(a,c,d)
      bounds.expandByPoint(point.fromArray(b.p,3*a))
      bounds.expandByPoint(point.fromArray(b.p,3*c))
      bounds.expandByPoint(point.fromArray(b.p,3*d))
    }
    for(const {indices,bounds} of tiles.values()){
      const g=new THREE.BufferGeometry()
      g.attributes=terrain.attributes
      g.boundingBox=bounds
      g.boundingSphere=bounds.getBoundingSphere(new THREE.Sphere())
      g.setIndex(indices)
      const patch=new THREE.Mesh(g,rocks)
      patch.receiveShadow=true
      scene.add(patch)
    }
    const quay=batch(0,0)
    quay.box(-13,2,0,6,3.67,510,0xc2ad95)
    quay.box(-15.8,3.83,0,.75,.24,510,0xe7d9c1)
    quay.box(-10.65,3.32,0,2.2,.96,510,0xb29470)
  }
  terrain()
  const water=sea(scene,rnd,nocturnal)
  const service=interiorsMap(),bays=new Batch()
  const interior=(a,b,c,d,col,index)=>{
    const u=(index+.007)/8
    bays.quad(a,b,c,d,col,u,.128,u+.123,.497)
  }
  const white=0xfaf4da,steel=0x8d9695,blue=0x263f4e,red=0xe74727
  function marina(){
    // Stacked yacht decks, raked windshields, railings and signal masts.
    for(let i=0;i<11;i++) {
      const x=between(-50,-34),z=183-i*39,h=between(.81,1.23),b=batch(x,z)
      const point=(u,v,w)=>V(x+u*h,v*h,z+w*h)
      const box=(u,v,w,a,d,e,col)=>b.box(x+u*h,v*h,z+w*h,a*h,d*h,e*h,col)
      function hull(y0,y1,w0,w1,l0,l1,col) {
        for(const sign of [-1,1]) {
          b.quad(point(0,y0,l0+3),point(sign*w0,y0,l0-2),point(sign*w1,y1,l1-2),point(0,y1,l1+3),col)
          b.quad(point(sign*w0,y0,l0-2),point(sign*w0,y0,-l0),point(sign*w1,y1,-l1),point(sign*w1,y1,l1-2),col)
        }
        b.quad(point(w0,y0,-l0),point(-w0,y0,-l0),point(-w1,y1,-l1),point(w1,y1,-l1),col)
        b.quad(point(w1,y1,-l1),point(-w1,y1,-l1),point(-w1,y1,l1-2),point(w1,y1,l1-2),col)
        b.quad(point(-w1,y1,l1-2),point(w1,y1,l1-2),point(0,y1,l1+3),point(0,y1,l1+3),col)
      }
      hull(-1,2.5,2.4,3.4,9,11,i%3?white:blue)
      hull(2.5,2.9,3.4,3.5,11,11.1,white)
      for(let k=0;k<6;k++)box(3.11,1.56,-8+2.7*k,.31,.42,1.67,i%3?blue:steel)
      for(let k=0;k<10;k++)b.pole(point(3.33,2.85,-11+2.21*k),point(3.33,3.64,-11+2.21*k),.038,steel)
      b.pole(point(3.33,3.64,-11),point(3.33,3.64,8.9),.048,white)
      b.pole(point(3.33,3.64,8.9),point(0,3.64,14),.048,white)
      box(0,2.78,-9,6.9,.32,7.2,white)
      for(let j=0;j<2;j++){
        box(0,3.68+j*2.1,-j*1.1,5.6-j,1.55,14-j*5,blue)
        box(0,4.6+j*2.1,-j*1.1,6.5-j,.57,16-j*5,white)
        const z0=7-j*3.6,y0=2.92+j*2.1,r=2.8-.5*j
        b.quad(point(-r,y0,z0+1.8),point(r,y0,z0+1.8),point(r,y0+1.48,z0),point(-r,y0+1.48,z0),0x578299)
        for(const side of [-r,r]){
          b.pole(point(side,y0,z0+1.8),point(side,y0+1.48,z0),.12,white)
          b.quad(point(side,y0,z0),point(side,y0,z0+1.8),point(side,y0+1.48,z0),point(side,y0+1.48,z0),blue)
        }
        for(const side of [-1,1])for(let k=0;k<3;k++)box(side*(2.8-j*.5),3.68+j*2.1,-4+k*3, .22,1.56,.26,white)
      }
      b.pole(point(0,6,-3),point(0,10,-4),.24,white,5,.12)
      box(0,9,-3.8,2.7,.46,.4,white)
      b.pole(point(0,9.5,-4),point(0,12.65,-4),.06,steel)
      // Foredeck guard rails, navigation radar, bimini and mooring lines.
      const teak=0xad896a
      box(0,2.98,9.23,4.4,.12,2.59,teak)
      box(0,3.17,9.21,3.9,.29,2.03,0xe6e9e9)
      box(0,6.98,-1,3.7,.13,6.27,teak)
      box(0,7.45,-1.4,2.95,.98,.46,blue)
      for(const side of [-1,1]){
        b.pole(point(side*1.41,6.9,-3.23),point(side*1.41,8.18,-3.9),.07,steel)
        b.pole(point(side*1.08,8.79,-3.51),point(side*1.08,9.51,-3.51),.44,white,8,.34)
        b.pole(point(side*1.08,9.5,-3.51),point(side*1.08,9.7,-3.51),.34,white,8,.077)
        b.pole(point(side*3.3,2.83,9),point(side*1.15,1.16,14.72),.028,white)
        b.pole(point(side*3.28,2.9,-10.87),point(side*3.29,3.64,-10.87),.046,steel)
        b.pole(point(side*3.28,3.64,-10.87),point(0,3.64,-10.87),.04,steel)
        b.pole(point(side*3.23,3.59,8.83),point(side*1.76,3.64,11.03),.04,white)
        box(side*2.58,4.96,-6.3,.13,.38,3.48,white)
        for(let j=0;j<3;j++){
          const k=-4+j*4.2
          b.pole(point(side*3.53,1.64,k),point(side*3.61,2.93,k),.19,0xa0b5c3,6,.15)
          b.pole(point(side*3.61,2.93,k),point(side*3.34,3.6,k),.02,white)
        }
      }
      if(i%3)box(0,8.22,-3.53,3.88,.2,3.44,i%2?blue:white)
      const warmth=i%3?amber:ice
      const cabin=(u,y0,y1,z0,z1,col,window=false)=>{
        const a=point(u,y0,z0),c=point(u,y1,z1),b=point(u,y0,z1),d=point(u,y1,z0)
        if(window) interior(a,b,c,d,col,5+floor(roll()*3))
        else lights.quad(a,b,c,d,col)
      }
      const marker=point(0,12.68,-4)
      glow(marker,i%2?ice:tint(0xff371f,3),2.2)
      for(const sign of [-1,1]){
        for(let j=0;j<2;j++) {
          const u=sign*(2.84-j*.5),y=3.68+j*2.1
          for(let k=0;k<(j?4:6);k++) {
            const a=-6.38+j*1.25+2.14*k
            cabin(u,y-.48,y+.51,a,a+1.75,warmth.clone().multiplyScalar(.21+.9*roll()),true)
          }
          cabin(sign*(3.27-j*.5),4.36+j*2.1,4.45+j*2.1,-8+j*1.55,8-j*3.6,ice)
        }
        cabin(sign*3.54,2.49,2.64,-10.96,9,mint)
        glow(point(sign*3.34,4.46,7.9),warmth,3.4)
        glow(point(sign*2.68,6.64,-6.54),ice,2.65)
      }
    }
    // Mooring fingers and a second row of lower profile cabin cruisers keep
    // the marina legible during the dive from high over the water.
    for(let i=0;i<11;i++){
      const z=201-i*39,b=batch(-48,z),whitewash=0xd8e1e0
      b.box(-46,.31,z,61,.66,1.46,0x897059)
      b.box(-75,.41,z-19.5,1.1,.81,39,0x997c69)
      b.box(-16.8,1.95,z,1.85,3.72,1.66,0x736151)
      for(let k=0;k<12;k++){
        b.box(-15.67,4.31,z-3.25*k,.11,.98,.11,steel)
        if(k%2)b.box(-16.11,1.65,z-3.25*k,.23,2.91,.31,0x494853)
      }
      b.box(-15.67,4.8,z-19.5,.07,.06,39,white)
      b.box(-15.67,4.3,z-19.5,.04,.045,39,steel)
      for(let j=0;j<=5;j++){
        const x=-20-11*j
        b.box(x,1,z,.28,1.1,.28,blue)
        lights.box(x,1.58,z,.36,.26,.36,amber)
        glow(V(x,1.82,z),amber,2.98)
      }
      for(let j=0;j<2;j++){
        const x=-65.54+roll()*3.31,az=z-9-j*19,len=10.4+roll()*4
        b.box(x,.61,az,4.44,1.83,len,whitewash)
        b.box(x,1.55,az,4.58,.22,len+.18,0xb59068)
        b.box(x,2.44,az,3.86,1.7,len*.62,blue)
        b.box(x,3.37,az,4.19,.22,len*.68,whitewash)
        b.pole(V(x,3.4,az),V(x,6.82,az-.84),.15,steel,4,.09)
        for(const side of [-1,1]){
          for(let k=0;k<3;k++){
            const cabin=k*2.12-2.12+az
            lights.box(x+side*1.96,2.39,cabin,.06,1.12,1.74,(i+j)%2?amber:ice)
          }
          lights.box(x+side*2.13,3.37,az,.11,.12,len*.64,ice)
          glow(V(x+side*2.19,3.37,az+len*.32),ice,2.48)
        }
      }
    }
    for(let i=0;i<46;i++){
      const z=between(-320,400),x=between(-460,-85),s=between(.6,1.45),b=batch(x,z,solid,450,false)
      b.box(x,.5,z,3*s,1.65,13*s,white)
      b.pole(V(x,1,z),V(x,21*s,z),.115,steel)
      b.quad(V(x,1.8,z),V(x,2.3,z+8*s),V(x,7*s,z+6*s),V(x,20*s,z),white)
      b.quad(V(x,3,z-.7),V(x,17*s,z-.7),V(x,9*s,z-3*s),V(x,2,z-6*s),i%4?white:red)
      glow(V(x,21*s+.15,z),i%3?ice:amber,2.9)
      glow(V(x+1.6*s,1.1,z+.4),amber,3.3)
    }
    for(let j=0;j<28;j++){
      const z=243-18*j
      lights.box(-16.22,3.55,z,.12,.15,5.7,j%4?amber:ice)
      glow(V(-16.3,3.6,z),j%4?amber:ice,3.4)
    }
  }
  marina()

  // Separate people and steps give the grandstands parallax during a fly-by.
  const audience=spectators(),fans=lambert({map:audience,alphaTest:.3})
  const flags=lambert()
  const clock=water.uniforms.t
  fans.onBeforeCompile=shader=>{
    shader.uniforms.clock=clock
    shader.vertexShader='uniform float clock;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      float side=fract(uv.x*16.)-.5;
      float h=fract(uv.y*8.);
      float along=position.z-side*1.02;
      float angle=.88*clamp((cameraPosition.z-along)/max(8.,position.x-cameraPosition.x),-1.,1.);
      float phase=along*1.64+position.x*6.7;
      transformed.x+=side*sin(angle);
      transformed.z+=side*(cos(angle)-1.)+.039*h*sin(clock*1.9+phase);
      transformed.y+=.062*h*sin(clock*4.1+phase);
    `)
  }
  flags.onBeforeCompile=shader=>{
    shader.uniforms.clock=clock
    shader.vertexShader='uniform float clock;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      float wave=uv.x*7.-clock*5.2+position.z*.46+uv.y*.7;
      transformed.x+=.29*uv.x*sin(wave);
      transformed.y+=.14*uv.x*sin(wave*1.26);
      transformed.z-=.073*uv.x*cos(wave);
    `)
  }
  const branding=lambert({map:canvasMap(1024,128,c=>{
    c.fillStyle='#081c2b';c.fillRect(0,0,1024,128)
    c.fillStyle='#26fadd';c.fillRect(0,120,1024,8)
    c.font='italic 900 77px sans-serif';c.fillText('R I V I E R A',90,88)
    c.fillStyle='#fff';c.fillText('CIRCUIT',612,88)
    for(let i=0;i<3;i++){
      c.fillStyle=['#11756e','#12bba8','#26fadd'][i]
      c.beginPath(); c.moveTo(962+19*i,28);c.lineTo(976+19*i,28);c.lineTo(951+19*i,87);c.lineTo(937+19*i,87);c.fill()
    }
  })})
  function flag(b,x,y,z,i,w=1.76) {
    const top=y+(w<1.4?2.87:4)
    b.pole(V(x,y,z),V(x,top,z),.028,white)
    const cloth=batch(x,z,flags,230,false)
    const colors=[[0x1949af,white,0xe03330],[0x0caa6c,white,red],[0x061f29,0x11a99d,0x26fadd],[red,white,red]]
    for(let j=0;j<9;j++){
      const p=(t,u)=>V(x+.29*t*w,top-u*w*.64-.08*t+.093*sin(t*7),z+t*w)
      const a=j/9,h=(j+1)/9
      cloth.quad(p(a,0),p(h,0),p(h,1),p(a,1),tint(colors[i%4][floor(j/3)],.84+.14*cos(j*i+.2)),a,0,h,1)
    }
  }
  function pits(){
    const b=batch(16,2),shadow=0x152637
    b.box(22,5.15,0,18,4.65,224,0xb5b4ad)
    b.box(12.5,3.7,0,4,.54,224,0xacabb1)
    b.box(21,7.46,0,19,.47,225,white)
    for(let j=0;j<28;j++){
      const z=108-j*8
      b.box(12.92,5.41,z,.3,3.18,7.24,shadow)
      b.box(12.73,6.29,z,.1,.52,7.24,0x091728)
      const u0=(floor(j*.25)+.006)/8
      bays.quad(V(12.65,6.04,z-1.11),V(12.65,6.04,z+1.11),V(12.65,6.56,z+1.11),V(12.65,6.56,z-1.11),
        tint(white,1.28),u0,.004,u0+.123,.122)
      b.box(12.62,7.1,z,.22,.32,7.67,blue)
      const led=tint([0xff5715,0x38eac7,0xffce21,0x3878ff,white,0xa74ee2,0xff3b76][floor(j*.25)],1.42)
      for(const sign of [-1,1]){
        lights.box(12.638,6.28,z+sign*2.38,.06,.16,2.37,led)
        b.box(12.49,5.42,z+sign*3.6,.42,3.35,.14,steel)
      }
      lights.box(12.56,6.78,z,.18,.085,7.25,ice)
      glow(V(12.43,6.79,z-2),ice,2.33)
      const u=(j%4)*.25
      bays.quad(V(12.72,3.99,z-3.57),V(12.72,3.99,z+3.57),V(12.72,5.99,z+3.57),V(12.72,5.99,z-3.57),
        tint(0xffffff,.7+roll()*.65),u+.001,.503,u+.249,.999)
    }
    b.box(16.5,7.96,0,9,.87,224,blue)
    for(let j=0;j<8;j++) {
      const x=13+j*1.65,y=8.1+j*.82
      b.box(x+.42,y,0,1.8,.81,224,j%2?blue:0x145867)
      const people=batch(x,0,fans,230,false)
      for(let section=0;section<14;section++){
        const z0=-112+section*16
        b.box(x+.23,y+.42,z0+1,.98,.08,1.34,0xe0d7c7)
        b.box(x+.23,y+.48,z0+1,.063,.041,1.35,0xfac360)
        b.box(x+.36,y+.74,z0+8.98,.52,.74,14.55,j%3?0x132844:0x262635)
        for(let k=0;k<22;k++){
          if(roll()<.04)continue
          const z=z0+2.03+k*.65+roll()*.13
          const px=x-.11+roll()*.28
          const h=y+.34,top=h+1.89+.27*roll()
          const tile=floor(roll()*128),u=(tile%16+.02)/16,v=(floor(tile/16)+.016)/8
          const shade=(.57+.43*roll())*(1-.041*j)*(.84+.16*cos(z*.42))
          people.quad(V(px,h,z-.49),V(px,h,z+.49),V(px,top,z+.49),V(px,top,z-.49),
            tint(0xf4f8ff,shade),u,v,u+.96/16,v+.968/8)
          if(k===6&&j===2&&section%2===0)flag(b,px-.32,h,z,section/2,1.05)
        }
      }
    }
    for(let j=0;j<14;j++){
      const z=-111.8+j*16
      b.pole(V(12.43,9.43,z),V(23.93,15.2,z),.052,white)
      b.pole(V(12.43,8.48,z),V(12.43,9.43,z),.053,white)
      b.pole(V(17.1,10.7,z),V(17.1,11.76,z),.053,white)
      for(let k=0;k<5;k++){
        const at=z+k*3.2
        b.box(12.27,8.93,at,.053,1.03,.055,steel)
      }
    }
    b.box(12.27,9.41,0,.079,.079,224,steel)
    b.box(12.27,8.89,0,.051,.051,224,steel)
    b.box(26,8,0,4,12,224,0x90969b)
    b.box(22,18.34,0,23,.38,224,white)
    b.box(22,18.55,0,22.5,.08,223,0x4e5c69)
    for(let j=0;j<14;j++){
      const z=-104+j*16
      for(let k=0;k<3;k++){
        b.box(14.1+k*3.14,18.6,z,2.88,.12,15.6,0x31475d)
      }
      b.box(29.1,18.9,z,3.6,.8,5.2,steel)
      b.box(29.1,19.3,z,3.1,.11,4.8,0x566e7a)
      lights.box(33.25,18.6,z,.19,.21,15.4,mint)
      lights.box(11.32,18.64,z,.19,.21,15.4,ice)
    }
    b.box(26,15.66,0,4,3.24,224,blue)
    b.box(11,17.58,0,.75,1.62,224,blue)
    lights.box(11.08,16.69,0,.2,.12,224,ice)
    lights.box(12.1,8.12,0,.27,.085,224,mint)
    for(let i=0;i<300;i++){
      const row=roll()*7.6
      glow(V(11.68+row*1.65,9.56+row*.82,roll()*223-111.5),ice,1.4+roll()*1.5,true)
    }
    batch(11,0,branding).quad(V(10.6,16.78,-112),V(10.6,16.78,112),V(10.6,18.49,112),V(10.6,18.49,-112),0xffffff,0,0,14,1)
    for(let j=0;j<=14;j++){
      const z=-112+j*16
      b.pole(V(24,6,z),V(24,19.88,z),.19,white,6)
      b.pole(V(24,14,z),V(11,18,z),.14,white)
      b.pole(V(24,19.8,z),V(13,18.45,z),.055,steel)
      b.box(22,17.98,z,22,.42,.4,steel)
      b.pole(V(12.15,8.53,z),V(25.8,15.24,z),.083,white)
      for(let k=0;k<6;k++){
        const x=12+k*2
        b.pole(V(x,17.97,z),V(x+1.9,17.86-k*.65,z),.074,white)
        b.pole(V(x+1.9,17.86-k*.65,z),V(x+2.1,17.97,z),.074,white)
      }
      flag(b,11.4,18.5,z,j)
      for(let x=13;x<=22;x+=4){
        lights.box(x,17.71,z,1.8,.14,.55,ice)
        glow(V(x,17.54,z),ice,5.6)
      }
    }
    // Glazed control room above the paddock.
    for(let i=0;i<4;i++){
      b.box(25,5.35+i*3.66,-136,20,3.5,32,0x284759)
      b.box(25,7.1+i*3.66,-136,22,.51,34,white)
      for(let j=0;j<8;j++){
        const y=4.06+i*3.66,z=-151.1+j*3.8
        const col=(roll()<.4?amber:ice).clone().multiplyScalar(.08+roll()*.74)
        interior(V(14.96,y,z),V(14.96,y,z+3.55),V(14.96,y+2.6,z+3.55),V(14.96,y+2.6,z),col,floor(roll()*5))
      }
    }
    for(let i=-4;i<=4;i++)b.box(14.94,11,-136+3.8*i,.12,14,.18,steel)
    for(let i=0;i<4;i++){
      const y=4.06+i*3.66
      for(let k=0;k<5;k++){
        const x=15.45+k*3.82
        interior(V(x,y,-119.94),V(x+3.52,y,-119.94),V(x+3.52,y+2.6,-119.94),V(x,y+2.6,-119.94),
          (k%3?ice:amber).clone().multiplyScalar(.2+roll()*.22),(k+i)%5)
      }
      lights.box(14.23,y+2.82,-136,.06,.07,33.5,i===3?mint:ice)
      b.box(13.88,y+.23,-136,.078,.38,33.2,steel)
      b.box(13.88,y+.94,-136,.06,.064,33.2,white)
      for(let j=0;j<16;j++)b.box(13.88,y+.57,-151+j*2,.08,.69,.054,white)
    }
    batch(11,0,branding).quad(V(16,19,-119.77),V(34,19,-119.77),V(34,21,-119.77),V(16,21,-119.77),white)
    b.box(25,20,-120.6,18.75,2.23,1.56,blue)
    b.box(25,18.88,-136,16,1.95,28,blue)
    b.pole(V(21,19,-136),V(21,29,-136),.18,steel)
    b.pole(V(21,26,-136),V(21,33,-136),.065,red)
    glow(V(21,33.2,-136),tint(0xff3515,4),3.2)
  }
  pits()

  // Observation wheel across the end of the promenade.
  function wheel(){
    const x=-19,z=-363,b=batch(x,z),r=36,tilt=.36
    const at=(a,d,v)=>V(x+cos(a)*d*cos(tilt)+v*sin(tilt),43+sin(a)*d,z-cos(a)*d*sin(tilt)+v*cos(tilt))
    b.box(x,2,z,49,7,18,0xc1baac)
    for(let side of [-1,1]){
      const origin=at(0,0,side*4.3)
      for(let i=0;i<48;i++){
        const a=2*PI*i/48,d=2*PI*(i+1)/48
        const hue=new THREE.Color().setHSL(.565+.11*cos(a+.58),.88,.54).multiplyScalar(2.25)
        if(side===1){
          const arc=(rad,w,col)=>lights.quad(at(a,rad-w,3.28),at(d,rad-w,3.28),at(d,rad+w,3.28),at(a,rad+w,3.28),col)
          arc(r,.53,hue)
          arc(r-2,.22,ice)
          arc(3,.5,mint)
          glow(at(a,r,3.69),hue,12.6)
          if(i%2===0){
            lights.quad(at(a-.016,3.2,4.5),at(a-.004,r-2,3.42),at(a+.004,r-2,3.42),at(a+.016,3.2,4.5),hue)
            const seat=at(a,r,0)
            lights.box(seat.x,seat.y-.9,seat.z,3.34,1.18,4.5,amber)
            glow(at(a,r,2.35),amber,3.9)
          }
        }
        b.pole(at(a,r,3*side),at(d,r,3*side),.24,white)
        b.pole(at(a,r-2,3*side),at(d,r-2,3*side),.14,white)
        b.pole(at(a,r,3*side),at(d,r-2,3*side),.094,white)
        if(i%2===0){
          b.pole(origin,at(a,r,3*side),.084,steel)
          if(side===1){
            b.pole(at(a,r,3),at(a,r,-3),.17,white)
            const p=at(a,r,0)
            b.box(p.x,p.y-1.2,p.z,3.1,2.56,4.35,i%4===0?red:0x13b3aa)
            b.box(p.x,p.y-.94,p.z,3.23,1.5,4.41,blue)
          }
        }
      }
      for(const off of [-1,1])b.pole(origin,V(x+off*18,4,z+side*7),.78,white,6,1.28)
    }
    b.pole(at(0,0,-5),at(0,0,5),2.85,red,12)
  }
  wheel()

  const facade=lambert({map:canvasMap(512,512,c=>{
    for(let j=0;j<8;j++)for(let i=0;i<8;i++){
      const x=i*64,y=j*64
      c.fillStyle='#fff';c.fillRect(x,y,64,64)
      c.fillStyle='#868580';c.fillRect(x,y+4,64,35)
      c.fillStyle=pick(['#223745','#284d68','#50778d','#364969','#759fa8'])
      c.fillRect(x+4,y+9,55,43)
      c.fillStyle='#d3bf9d';c.fillRect(x+30,y+9,2,44)
      if(rnd()<.3){c.fillStyle='#e7d7bb';c.fillRect(x+4,y+9,between(12,49),43)}
      c.fillStyle='#f7f5e8';c.fillRect(x,y+50,64,3)
      c.fillStyle='#273c40';c.fillRect(x,y+56,64,7)
      c.fillStyle='#796954';c.fillRect(x,y+38,64,3)
      c.fillRect(x+7,y+39,2,12);c.fillRect(x+46,y+39,2,12)
    }
  })})
  // Double the atlas period relative to the day facade. Every opening gets
  // a different combination of blinds, room temperature and balcony shadow.
  facade.emissiveMap=canvasMap(1024,1024,c=>{
    c.fillStyle='#000';c.fillRect(0,0,1024,1024)
    const lights=['#ffd792','#ffb768','#ffdaa1','#ffe6c7','#b4dfff','#ffcf9e','#90b4e2','#fff6df']
    for(let y=0;y<1024;y+=64)for(let x=0;x<1024;x+=64) {
      if(roll()<.53)continue
      c.save();c.translate(x,y)
      const shade=roll(),warm=lights[floor(roll()*lights.length)]
      c.fillStyle=warm
      c.globalAlpha=.4+roll()*.6
      c.fillRect(5,9,54,40)
      const light=c.createLinearGradient(0,10,0,50)
      light.addColorStop(0,'#050f2024');light.addColorStop(.28,'#03040602');light.addColorStop(1,'#090611cf')
      c.globalAlpha=1;c.fillStyle=light;c.fillRect(5,9,54,40)
      if(shade<.5){
        c.fillStyle=shade<.2?'#080c19b8':'#100a0950'
        c.fillRect(5,9,12+roll()*26,41)
      } else if(shade<.73){
        c.fillStyle='#170c07bb';c.fillRect(5,9,54,6+roll()*18)
      }
      c.fillStyle='#040a10';c.fillRect(30,9,2,41);c.fillRect(0,38,64,3);c.fillRect(7,39,2,12);c.fillRect(46,39,2,12)
      c.globalAlpha=.255;c.fillStyle=warm;c.fillRect(4,50,55,3)
      c.restore()
    }
  })
  facade.emissiveMap.repeat.set(.5,.5)
  const occupied=[]
  function hotel(x,z,w,d,stories,modern=false){
    const y=ground(x,z),top=y+3.35*stories,b=batch(x,z),g=batch(x,z,facade)
    const color=modern?0xf2f7f9:pick([0xf3dbc5,white,0xf0cf9f,0xffd4ba,0xefedf0,0xe9eacd])
    const lo=y-23
    const A=V(x-w/2,lo,z+d/2),B=V(x+w/2,lo,z+d/2),C=V(x+w/2,lo,z-d/2),D=V(x-w/2,lo,z-d/2)
    for(let [a,c,l] of [[A,B,w],[B,C,d],[C,D,w],[D,A,d]]){
      const u=floor(roll()*16)/8,v=floor(roll()*16)/8
      g.quad(a,c,V(c.x,top,c.z),V(a.x,top,a.z),color,u,v,u+Math.round(l/3.5)/8,v+(stories+7)/8)
    }
    b.box(x,top,z,w+1.1,1.32,d+1.1,modern?white:0xd27753)
    b.box(x,top+1.15,z,w*.45,2.1,d*.6,color)
    if(modern) {
      b.box(x+w*.38,top-12,z,w*.21,34,d+1.4,white)
      for(let i=2;i<stories;i+=3)b.box(x,top-3.35*i,z,w+1,.7,d+1,white)
      const col=roll()<.28?ice:amber
      for(const side of [-1,1]){
        lights.box(x+side*(w*.5+.6),top+.55,z,.11,.18,d+1.09,col)
        lights.box(x,top+.55,z+side*(d*.5+.6),w+1.27,.18,.11,col)
      }
      if(stories>=12){
        glow(V(x,top+2.53,z),tint(0xff2d1b,3),4.45)
        glow(V(x-w*.5-.8,top+.55,z+d*.5+.8),col,4.8)
      }
    }
    occupied.push([x,z,hypot(w,d)/2])
  }
  function clear(x,z,r){
    if(x<37 && z>-160 && z<125)return false
    if(hypot(x+19,z+363)<r+32)return false
    for(const [a,b,rad] of occupied)if(abs(a-x)<rad+r && abs(b-z)<rad+r)return false
    return true
  }
  for(const [x,z,w,d,h] of [[79,-178,26,24,17],[110,-161,22,30,14],[52,-199,19,21,11],[53,169,29,38,13],[110,-404,37,25,14],[147,-414,22,26,19],[479,-102,32,23,17],[506,-102,22,20,11],[602,198,28,20,17]]){
    if(distance(x,z)>hypot(w,d)*.5+16)hotel(x,z,w,d,h,true)
  }
  for(let i=0;i<650;i++) {
    const x=between(-90,920),z=between(-610,560),w=between(12,30),d=between(11,24)
    const dist=distance(x,z),r=hypot(w,d)/2
    if(dist<r+19||!clear(x,z,r+4)||ground(x,z,dist)<2||x<20)continue
    if(dist>135 && rnd()<.55)continue
    const towers=(x<205||z>360||z<-380)&&rnd()<.41
    hotel(x,z,w,d,towers?floor(between(7,16)):floor(between(2,6)),towers)
  }
  // Bake small pools of light onto the hills and hotel drives. Terrain UVs
  // are world-aligned at 27 metres per repeat, so no extra mesh is needed.
  const streets=canvasMap(1024,1024,c=>{
    c.fillStyle='#000';c.fillRect(0,0,1024,1024)
    c.translate(120,512);c.scale(1,-1)
    function pool(x,z,size,warm){
      const lamp=c.createRadialGradient(x,z,0,x,z,size)
      lamp.addColorStop(0,warm?'#ffa764':'#9dc4eb')
      lamp.addColorStop(.4,warm?'#905c37':'#4e6686')
      lamp.addColorStop(1,'#00000000')
      c.fillStyle=lamp;c.fillRect(x-size,z-size,2*size,2*size)
    }
    for(const [x,z,r] of occupied){
      for(let i=0;i<4;i++){
        const a=i*PI*.5,px=x+r*cos(a),pz=z+r*sin(a),h=ground(px,pz)
        pool(px,pz,10+roll()*12,true)
        glow(V(px,h+1.8,pz),amber,3.9)
      }
    }
    for(let s=0;s<track.length;s+=26){
      const f=track.sample(s)
      for(const side of [-1,1]){
        const p=f.pos.clone().addScaledVector(f.right,side*10)
        pool(p.x,p.z,14,false)
      }
    }
    for(let i=0;i<1150;i++) {
      const x=-465+roll()*1720,z=(roll()<.5?-1:1)*(475+roll()*402)
      const h=ground(x,z)
      if(h<8||noise(x/120,z/96)<-.3)continue
      const tone=roll()<.26?ice:amber
      const y=h+3.4
      lights.quad(V(x,y,z),V(x+2.4,y,z),V(x+2.4,y+1.54,z),V(x,y+1.54,z),tone)
      glow(V(x+1.2,y+.72,z),tone,8.4)
    }
  })
  streets.wrapS=streets.wrapT=THREE.ClampToEdgeWrapping
  streets.repeat.setScalar(27/1024)
  streets.offset.set(120/1024,.5)
  rocks.emissiveMap=streets

  const fronds=lambert({map:canvasMap(512,256,c=>{
    c.strokeStyle='#c1c672';c.lineWidth=6;c.beginPath();c.moveTo(0,128);c.lineTo(503,128);c.stroke()
    for(let i=0;i<91;i++)for(let side of [-1,1]){
      const x=i*5.3,y=side*between(77,122)*pow(sin((i+2)*PI/94),.49)
      c.fillStyle=pick(['#829636','#86a348','#a0af50','#5d7635','#71923e','#637b39'])
      c.beginPath();c.moveTo(x,128);c.quadraticCurveTo(x+13,128+y*.67,min(511,x+between(30,65)),128+y)
      c.lineTo(x+8,128);c.fill()
    }
  }),alphaTest:.38})
  function palm(x,y,z,h){
    if(distance(x,z)<11.5)return
    const b=batch(x,z),f=batch(x,z,fronds)
    const dx=between(-.68,.68),dz=between(-.55,.55)
    b.pole(V(x,y-1,z),V(x+dx,y+h,z+dz),.34,0x907258,8,.19)
    b.pole(V(x+dx,y+h-1.1,z+dz),V(x+dx,y+h+.16,z+dz),.36,0x5a5425,7,.26)
    for(let j=0;j<16;j++){
      const angle=j*2.4,l=between(2.95,4.28),lift=(j/16)*5+.85
      function point(t,side){
        const r=l*t+.08,w=side*.86
        return V(x+dx+cos(angle)*r+sin(angle)*w,y+h+lift*t-3.62*t*t+side*cos(angle)*.31,z+dz+sin(angle)*r-cos(angle)*w)
      }
      const col=tint(j<4?0xc59c5f:0xe5e9d2,between(.81,1.24))
      for(let i=0;i<4;i++){
        let a=i/4,d=(i+1)/4
        f.quad(point(a,-1),point(d,-1),point(d,1),point(a,1),col,a,0,d,1)
      }
    }
  }
  for(let j=0;j<25;j++)palm(-13,3.93,230-j*20,between(8.7,13.2))
  for(let j=0;j<18;j++)palm(13,3.3,j<9?-161-j*9:122+(j-9)*12,between(6.8,10.8))
  for(let s=285;s<track.length-265;s+=44) {
    const {pos,right}=track.sample(s)
    const p=pos.addScaledVector(right,rnd()<.5?-14.2:14.2)
    if(clear(p.x,p.z,1)&&rnd()<.55)palm(p.x,p.y-1,p.z,between(7,11))
  }

  // Generate evergreen silhouettes once. Cross the cards at each trunk, vary
  // species, size and color to break up the cluster repetition on the ridges.
  const canopy=lambert({map:canvasMap(1024,512,c=>{
    function limb(x,y,X,Y,w) {
      c.strokeStyle='#584434';c.lineWidth=w;c.beginPath();c.moveTo(x,y);c.lineTo(X,Y);c.stroke()
    }
    for(let j=0;j<2;j++) {
      const x=256+j*512,h=j?350:232
      limb(x,512,x,91,j?16:24)
      const clumps=[]
      for(let i=0;i<103;i++){
        const t=rnd(),r=j?46*pow(t,.43):177*sqrt(1-(t*2-1)**2)
        const X=x+between(-r,r),Y=55+h*t
        limb(x,min(458,Y+115),X,Y,between(3,11))
        clumps.push([X,Y])
      }
      clumps.sort((a,b)=>b[1]-a[1])
      for(const [X,Y] of clumps)for(let i=0;i<105;i++){
        const phi=rnd()*PI*2,r=sqrt(rnd())
        const dx=cos(phi)*r*(j?21:56),dy=sin(phi)*r*38
        const k=between(.55,1.22)*(1.08-.004*Y*.3-.012*dy)
        c.fillStyle='rgb('+floor(81*k)+','+floor(109*k)+','+floor(56*k)+')'
        c.beginPath();c.ellipse(X+dx,Y+dy,between(1.2,10),between(2,8),phi,0,PI*2);c.fill()
      }
    }
  }),alphaTest:.41})
  function tree(x,z,y,h,kind){
    const b=batch(x,z,canopy,300),angle=rnd()*PI,w=h*(kind?.69:.48),col=tint(pick([0xe8edc7,0xd1deae,0xd6e9c3,0xffffff]),between(.75,1.3))
    for(let i=0;i<2;i++){
      const a=angle+i*PI/2,dx=cos(a)*w,dz=sin(a)*w
      b.quad(V(x-dx,y,z-dz),V(x+dx,y,z+dz),V(x+dx,y+h,z+dz),V(x-dx,y+h,z-dz),col,kind*.5,0,kind*.5+.5,1)
    }
  }
  for(let i=0;i<3900;i++){
    const x=between(-90,955),z=between(-680,660),d=distance(x,z)
    if(d<16||!clear(x,z,1))continue
    const y=ground(x,z,d)
    if(y<1)continue
    tree(x,z,y-1.55,between(6,19),rnd()<.66?0:1)
  }
  for(let s=260;s<track.length-240;s+=4.1) {
    const {pos,right}=track.sample(s)
    const p=pos.addScaledVector(right,(rnd()<.5?-1:1)*between(16,26))
    if(clear(p.x,p.z,1)&&distance(p.x,p.z)>15)tree(p.x,p.z,p.y-1.9,between(5,14),rnd()<.6?1:0)
  }
  for(const {b,material,cast} of groups.values())b.mesh(scene,material,cast)
  const luminous=lights.mesh(scene,new THREE.MeshBasicMaterial({side:THREE.DoubleSide,vertexColors:true}),false)
  const interiors=bays.mesh(scene,new THREE.MeshBasicMaterial({map:service,side:THREE.DoubleSide,vertexColors:true}),false)
  luminous.name='Marina practical lights'
  interiors.name='Service bay interiors'
  const bloom=lightHalos(scene,sources,intensities,sizes,flashes,water.uniforms.t)
  branding.emissiveMap=branding.map
  fans.emissiveMap=fans.map
  let last
  function update(t,wet=false){
    water.uniforms.t.value=t
    if(last===wet)return
    last=wet
    nocturnal.value=wet?1:0
    luminous.visible=bloom.visible=wet
    interiors.material.color.setScalar(wet?1:.26)
    solid.color.setScalar(wet?.46:1)
    rocks.color.setScalar(wet?.092:1)
    rocks.emissive.setScalar(wet?.15:0)
    canopy.color.setScalar(wet?.23:1)
    fronds.color.setScalar(wet?.49:1)
    facade.color.setScalar(wet?.155:1)
    facade.emissive.setScalar(wet?1.72:0)
    branding.emissive.setScalar(wet?.74:0)
    fans.emissive.setScalar(wet?.17:0)
    flags.emissive.setScalar(wet?.024:0)
  }
  update(0)
  return update
}

// A single draw for tiny navigation lights, halos in the rain and flashes
// from spectators' cameras. Size uses the current pass, including the mirrors.
function lightHalos(scene,sources,intensities,sizes,flashes,t){
  const g=new THREE.BufferGeometry()
  for(const [name,arr,n] of [['position',sources,3],['tint',intensities,3],['diameter',sizes,1],['phase',flashes,1]]){
    g.setAttribute(name,new THREE.Float32BufferAttribute(arr,n))
  }
  const mat=new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
    uniforms:{t,viewportHeight:{value:720}},
    vertexShader:`
      attribute vec3 tint;
      attribute float diameter, phase;
      uniform float viewportHeight,t;
      varying vec3 hue;
      void main(){
        vec4 eye=modelViewMatrix*vec4(position,1.);
        float depth=max(.1,-eye.z);
        float r=.5*viewportHeight*projectionMatrix[1][1]*diameter/depth;
        float flash=phase>0.?1.-smoothstep(0.,.17,mod(t+phase,3.+.65*phase)):1.;
        hue=sqrt(tint)*min(1.,r*.23)*exp(-.0000049*depth*depth)*flash;
        gl_PointSize=clamp(r,3.,160.);
        gl_Position=projectionMatrix*eye;
        if(flash==0.) gl_Position.x=gl_Position.w*2.;
      }`,
    fragmentShader:`
      varying vec3 hue;
      void main(){
        vec2 p=gl_PointCoord*2.-1.;
        float d=dot(p,p);
        float glow=.61*exp(-340.*d)+.19*exp(-55.*d)+.057*exp(-4.*d);
        gl_FragColor=vec4(hue*glow,1.);
      }`
  })
  const points=new THREE.Points(g,mat),size=new THREE.Vector4()
  points.name='Navigation, rim and camera lights'
  points.onBeforeRender=renderer=>{mat.uniforms.viewportHeight.value=renderer.getCurrentViewport(size).w}
  scene.add(points)
  return points
}

// Two bands of moving, filtered ripple normals. The glitter path follows the
// camera and the track's afternoon sun instead of being baked into the sea.
function sea(scene,rnd,nocturnal){
  const data=new Uint8Array(256*256*4)
  for(let i=0;i<data.length;i++)data[i]=rnd()*256
  const noise=new THREE.DataTexture(data,256,256)
  noise.wrapS=noise.wrapT=THREE.RepeatWrapping
  noise.magFilter=THREE.LinearFilter;noise.minFilter=THREE.LinearMipmapLinearFilter
  noise.generateMipmaps=true;noise.needsUpdate=true
  const mat=new THREE.ShaderMaterial({
    uniforms:{waves:{value:noise},t:{value:0},nocturnal},
    vertexShader:`
      varying vec3 world;
      void main(){
        world=(modelMatrix*vec4(position,1.)).xyz;
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader:`
      uniform sampler2D waves;
      uniform float t,nocturnal;
      varying vec3 world;
      // Find the nearest reflected pier lamp on each row. Perturbed normals
      // break up the hot specular stripe without an extra reflection render.
      float rowGlint(vec3 refl,float spacing,float center,vec2 row) {
        float projected=world.z+refl.z*abs(row.x-world.x)/max(.015,abs(refl.x));
        float z=clamp(center+spacing*floor(.5+(projected-center)/spacing),-210.,210.);
        vec3 ray=normalize(vec3(row,z)-world);
        float a=max(0.,dot(ray,refl));
        return (pow(a,95.)*.19+pow(a,390.)*2.39)/(1.+.00035*dot(world-vec3(row,z),world-vec3(row,z)));
      }
      void main(){
        vec2 p=world.xz;
        vec2 n=(texture2D(waves,p*vec2(.017,.039)+t*.0031).xy-.5)*.29
              +(texture2D(waves,p*vec2(.054,.121)-t*.008).zw-.5)*.22;
        vec3 eye=cameraPosition-world;
        float dist=length(eye);
        vec3 dir=normalize(eye);
        vec3 normal=normalize(vec3(n.x,1.,n.y));
        vec3 refl=reflect(-dir,normal);
        float fresnel=pow(1.-clamp(dot(dir,normal),0.,1.),5.);
        vec3 col;
        if(nocturnal>.5){
          float shine=pow(max(0.,dot(refl,normalize(vec3(-.4,.58,-.77)))),100.);
          col=vec3(.004,.014,.03)+fresnel*vec3(.013,.031,.057)+shine*vec3(.16,.25,.36);
          float fade=1.-smoothstep(40.,185.,abs(world.x+18.));
          col+=fade*(rowGlint(refl,39.,183.,vec2(-43.,5.9))*vec3(.62,.32,.14)
                    +rowGlint(refl,18.,243.,vec2(-16.,3.7))*vec3(.71,.47,.24)
                    +rowGlint(refl,25.,0.,vec2(-9.,14.))*vec3(.46,.69,1.));
          col=mix(col,vec3(.018,.031,.057),1.-exp(-.0000053*dist*dist));
        }else{
          float sun=pow(max(0.,dot(refl,normalize(vec3(-.52,.36,-.78)))),110.);
          vec3 sea=mix(vec3(.014,.297,.276),vec3(.014,.114,.171),smoothstep(10.,140.,dist));
          col=mix(sea,vec3(.4,.62,.74),fresnel*.72)+sun*vec3(3.2,2.4,1.4);
          col=mix(col,vec3(1.,.83,.68),1.-exp(-.00000132*dist*dist));
        }
        gl_FragColor=vec4(col,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  })
  const sea=new THREE.Mesh(new THREE.PlaneGeometry(5700,5700),mat)
  sea.rotation.x=-PI/2;scene.add(sea)
  return mat
}
// Each 64 × 128 tile stores a different pose, shirt, cap and gesture. Faces
// remain only a few pixels tall from the track, so exaggerate rim lighting,
// garment folds and the contrast against the seats.
function spectators(){
  let seed=8755
  const rand=()=>((seed=seed*16807%2147483647)/2147483647)
  const choose=a=>a[floor(rand()*a.length)]
  const shirts=['#efeff8','#d03726','#f05420','#cc241e','#ff8623','#dfedf2','#253456',
    '#19335e','#262b37','#2668af','#293750','#1fc3bb','#e5c74b','#ecefe9','#a4b8c4']
  const skinTones=['#d18c62','#ffcb98','#8b523b','#e2ac7c','#9a6344','#bc875e']
  return canvasMap(1024,1024,c=>{
    const path=(color,w,...pts)=>{
      c.lineWidth=w;c.strokeStyle=color;c.beginPath();c.moveTo(pts[0],pts[1])
      for(let i=2;i<pts.length;i+=2)c.lineTo(pts[i],pts[i+1])
      c.stroke()
    }
    const oval=(color,x,y,w,h)=>{
      c.fillStyle=color;c.beginPath();c.ellipse(x,y,w,h,0,0,2*PI);c.fill()
    }
    for(let k=0;k<128;k++){
      c.save()
      c.translate(32+k%16*64,128*floor(k/16))
      c.beginPath();c.rect(-31,1,62,126);c.clip()
      c.lineCap=c.lineJoin='round'
      c.translate(0,rand()*6)
      c.scale(rand()<.5?-1:1,1)
      const shirt=choose(shirts),skin=choose(skinTones),hair=choose(['#513923','#221c1d','#42302e','#97705a','#d6ad78'])
      const jeans=choose(['#293247','#434147','#86715e','#273041'])
      const stance=rand(),cap=rand()>.28
      const accent=rand()<.68?'#eef7ff':'#242e38'
      const gradient=c.createLinearGradient(-15,0,14,0)
      gradient.addColorStop(0,'#101421a0');gradient.addColorStop(.19,'#1b1d3544')
      gradient.addColorStop(.37,'#ffffff20');gradient.addColorStop(.72,'#19182c12');gradient.addColorStop(.93,'#12162483')
      gradient.addColorStop(1,'#f0fdff52')
      const slouch=rand()*6-3
      for(const side of [-1,1]){
        const ankle=side*(6+rand()*5)
        path(jeans,10,side*5,71,side*8,96,ankle,119)
        path('#171a265d',4,side*3,76,side*6,98,ankle-1,119)
        path('#d8dbda',5,ankle-2,121,ankle+2,121)
        path('#111421c0',3,ankle-3,124,ankle+2,124)
      }
      c.save();c.translate(0,68);c.rotate(slouch*.03);c.translate(0,-68)
      c.fillStyle=shirt;c.beginPath();c.moveTo(-12,34);c.lineTo(12,34);c.lineTo(10,57)
      c.lineTo(12,75);c.lineTo(-11,76);c.lineTo(-10,56);c.fill()
      c.fillStyle=gradient;c.fill()
      for(let i=0;i<4;i++)path('#181a313c',1.5,-10,53+5*i,7,55+5*i-rand()*5)
      if(rand()>.35){
        path(accent,2,-7,44,7,44)
        path(accent,1,-5,47,5,47)
        if(rand()<.5)path(accent,3,-11,68,10,68)
      }
      oval('#130e1888',0,34,6,4)
      path(skin,5,0,29,0,34)
      for(const side of [-1,1]){
        const up=stance>.8||side===1&&stance>.54
        const elbowX=side*(up?18+rand()*6:15),elbowY=up?22+rand()*5:52
        const handX=side*(up?12+rand()*14:stance>.27?6:16)
        const handY=up?6+rand()*7:stance>.27?45:68
        path(skin,4.7,elbowX,elbowY,handX,handY)
        path('#2e1e1b44',2,elbowX-1,elbowY,handX-1,handY)
        oval(skin,handX,handY,2.9,3.8)
        path(shirt,7,side*10,38,elbowX,elbowY)
        path('#f3fbff55',1.4,side*11,35,elbowX+2,elbowY-2)
        path('#0f1a2c55',2.5,side*10,41,elbowX-2,elbowY)
        if(up&&rand()<.16)path('#151824',5,handX,handY-4,handX+1,handY+2)
      }
      oval(hair,0,24,6.8,8)
      oval(skin,1,26,5.9,7)
      oval('#271d1c66',-3.2,27,1.9,4.7)
      path('#2c1e1b81',1,1,30,4,30)
      if(rand()>.46)path('#0f151e',3,-4,25,6,25)
      else path('#24171898',1,-2,25,5,25)
      if(cap){
        oval(shirt,0,20,7.2,4.4);path(shirt,2.6,-6,21,10,21)
        path('#11182b5f',2,-5,22,10,22);path(accent,1,0,19,4,19)
      }else path(hair,4,-4,20,3,20)
      c.restore()
      const shade=c.createLinearGradient(0,15,0,110)
      shade.addColorStop(0,'#ffffff21');shade.addColorStop(.24,'#07101d11');shade.addColorStop(1,'#01091de6')
      c.globalCompositeOperation='source-atop'
      c.fillStyle=shade;c.fillRect(-31,0,62,128)
      c.restore()
    }
  })
}
// A single packed atlas for the service garages, control room and cabins.
// Ceiling perspective, recessed mullions, workstations and silhouettes keep
// luminous windows from becoming solid white rectangles in the rain.
function interiorsMap(){
  let seed=18421
  const rand=()=>((seed=seed*16807%2147483647)/2147483647)
  const teams=['APEX','SORO','VICO','NIVAL','ORBIT','LUCIA','DALTO']
  const accents=['#f1611d','#37dbcb','#ffd153','#497bf9','#f6f8ff','#bf6afc','#f44883']
  return canvasMap(2048,512,c=>{
    function rect(col,x,y,w,h){c.fillStyle=col;c.fillRect(x,y,w,h)}
    function line(col,w,...pts){
      c.lineWidth=w;c.strokeStyle=col;c.beginPath();c.moveTo(pts[0],pts[1])
      for(let i=2;i<pts.length;i+=2)c.lineTo(pts[i],pts[i+1])
      c.stroke()
    }
    function ellipse(col,x,y,w,h){c.fillStyle=col;c.beginPath();c.ellipse(x,y,w,h,0,0,PI*2);c.fill()}
    function gradient(y,end,...colors){
      const g=c.createLinearGradient(0,y,0,end)
      colors.forEach((col,i)=>g.addColorStop(i/(colors.length-1),col))
      return g
    }
    function monitor(x,y,w,h){
      rect('#0c1722',x,y,w,h)
      rect('#79c7f9',x+w*.04,y+2,w*.92,1.3)
      for(let j=0;j<7;j++){
        rect('#a9b9d5',x+w*.04,y+5+j*h*.11,rand()*w*.35,1)
        rect(j%3?'#fe985b':'#09ecc1',x+w*.47,y+5+j*h*.11,rand()*w*.44,1.3)
      }
    }
    function person(x,y,w,col,detail){
      c.save();c.translate(x,y);c.scale(w,w)
      ellipse('#0108163c',0,0,23,4)
      for(const side of [-1,1]){
        line('#101723',9,side*4,-35,side*7,-18,side*(7+rand()*4),0)
        line(col,7,side*9,-65,side*14,-45,side*(9+rand()*7),-35)
      }
      rect(col,-10,-70,20,37)
      rect('#0e182c74',3,-70,7,37)
      rect('#1f2530',-5,-77,9,10)
      ellipse('#1c2029',0,-78,7,10)
      ellipse('#121e28',0,-69,10,3)
      if(detail){
        const shade=rand()>.5?'#48dec7':'#fd6112'
        ellipse('#b78c6e',2,-78,5.8,8.5)
        ellipse('#1a2334',1,-83,7,4)
        rect(shade,-5,-83,14,2)
        ellipse(shade,-4,-78,2.4,4)
        rect(shade,-10,-67,21,2)
        rect('#dededc',-7,-61,13,3)
        rect('#e6c86c',-6,-55,6,1.5)
        rect('#dee2ed',0,-55,5,1.5)
        rect(shade,-10,-42,20,2)
      }
      c.restore()
    }
    for(let i=0;i<4;i++){
      c.save();c.translate(i*512,0)
      c.beginPath();c.rect(0,0,512,256);c.clip()
      rect(gradient(0,256,'#213448','#cedfea','#45627c','#111b28','#697789'),0,0,512,256)
      for(let j=0;j<6;j++){
        const x=19+82*j
        line('#293e52',3,x,0,x+(.5-j*.2)*65,57)
        rect('#122232',x,57,75,116)
        rect('#597081',x,57,75,4)
        monitor(x+5,66,65,42)
        rect('#f0f6fc',x,11,64,5)
        rect('#c3e2ff',x+8,32,56,3)
      }
      for(let j=0;j<3;j++){
        const x=18+j*144+rand()*51
        rect('#111e2a',x,127,93,74)
        rect('#68869a',x,127,93,5)
        for(let k=0;k<6;k++)rect('#3b4b5d',x+1,k*10+136,91,2)
        rect('#141622',x+7,201,8,9);rect('#141622',x+78,201,8,9)
      }
      for(let j=0;j<7;j++)person(45+j*67+rand()*29,204+rand()*37,1.27+rand()*.68,'#23344a',true)
      rect(gradient(0,28,'#030616b0','#10142000'),0,0,512,28)
      rect('#081320',0,0,13,256);rect('#081320',496,0,16,256)
      c.restore()
    }
    for(let i=0;i<8;i++){
      c.save();c.translate(i*256,256)
      c.beginPath();c.rect(0,0,256,192);c.clip()
      rect(gradient(0,192,'#8498b8','#b8c7cc','#eeeeed','#9da7b6','#24364b'),0,0,256,192)
      for(let j=0;j<4;j++){
        const x=26+j*57
        line('#edfaff',3.8,x,7,x+(.5-j/3)*39,45)
        rect('#3d4e60',x+7,51,2,89)
      }
      rect('#21334755',0,52,256,1)
      rect('#101526',0,142,256,50)
      if(i<5){
        for(let j=0;j<4;j++){
          const x=j*64
          monitor(x,109,51,31)
          rect('#1b2631',x+22,140,5,8)
        }
        if(i===0||i===2) person(42+rand()*44,200,1.33,'#1f2b37',false)
        if(i===1||i===3) person(109+rand()*74,209,1.02,'#1f2b37',false)
        if(i===2||i===3) person(196+rand()*34,193,1.25,'#1f2b37',false)
        if(i===4) rect('#364660a0',2,0,71,158)
      }else{
        for(let j=0;j<6;j++)rect('#38435e38',0,j*4+3,256,3)
        rect('#49505a',24,104,142,39)
        rect('#181e33',28,118,124,28)
        rect('#343950',14,130,166,21)
        rect('#29324b',207,100,4,42)
        rect('#fff8df',191,76,36,24)
      }
      rect('#19223440',0,0,12,192)
      rect('#1c2d4280',0,0,256,6)
      rect('#111a28',0,0,4,192)
      rect('#1d3044',250,0,6,192)
      rect('#182031',0,181,256,11)
      rect('#36435b',126,0,4,192)
      const gleam=c.createLinearGradient(0,0,235,86)
      gleam.addColorStop(0,'#bed8ff22');gleam.addColorStop(.38,'#cfe6ff05')
      gleam.addColorStop(.39,'#c9edff3a');gleam.addColorStop(1,'#bed8ff00')
      rect(gleam,0,0,256,192)
      c.restore()
      if(i>=7)continue
      c.save();c.translate(i*256,448)
      rect('#111827',0,0,256,64)
      rect(accents[i],0,0,256,5);rect(accents[i],0,57,256,7)
      rect(accents[i],8,11,26,40);rect(accents[i],39,11,5,40)
      c.fillStyle='#edf2ff';c.font='italic 900 43px sans-serif'
      c.fillText(teams[i].split('').join(' '),55,48,189)
      c.restore()
    }
  })
}
