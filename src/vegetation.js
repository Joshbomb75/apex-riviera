import {cutoutMips} from './coverage.js'
import {foliageLight,palmSkirt} from './roadside.js'
import * as T from 'three'
import {alpineClouds} from './highlands.js'

const {PI, abs, cos, floor, max, min, pow, sin, sqrt} = Math
const tau = PI*2
const V = (x,y,z) => new T.Vector3(x,y,z)
const tint = (color,gain=1) => new T.Color(color).multiplyScalar(gain)

// Eight cutouts share a mip chain. Keep a border around each silhouette so
// the atlas still works when entire stands occupy a handful of pixels.
function nursery(canvasMap, alpine, rand) {
  return canvasMap(2048,2048,c=>{
    c.lineCap='round'
    const line=(x,y,X,Y,w,col)=>{
      c.strokeStyle=col;c.lineWidth=w
      c.beginPath();c.moveTo(x,y);c.lineTo(X,Y);c.stroke()
    }
    // Short, overlapping sprays on one side of a branch. The light tips
    // sit over a darker interior, with gaps between successive whorls.
    const spray=(x,y,dx,dy,size,color)=>{
      c.fillStyle=color;c.beginPath();c.moveTo(x,y)
      for(let k=0;k<6;k++){
        const u=(k+.5)/6
        c.lineTo(x+u*dx,y+u*dy-size*(.3+rand()))
        c.lineTo(x+(u-.06)*dx,y+u*dy-size*.16)
      }
      c.lineTo(x+dx,y+dy)
      for(let k=5;k>=0;k--){
        const u=k/6
        c.lineTo(x+(u+.14)*dx,y+u*dy+size*(.5+.9*rand()))
        c.lineTo(x+u*dx,y+u*dy+size*.2)
      }
      c.closePath();c.fill()
    }
    function fir(j){
      const tone=[
        ['#172e28','#29463b','#3c5c49','#527656','#729067','#a4b47c'],
        ['#1c332f','#254439','#3f5c50','#507266','#75927b','#9eaf8a'],
        ['#223524','#32482c','#485d35','#637740','#84904f','#b9ad6e']
      ][j%3]
      const crown=[815,690,777,855,632,736][j]
      const bend=rand()*24-12
      const trunk=y=>bend*(1-y/1024)+4*sin(y*.009+j)
      for(let k=0;k<65;k++){
        const y=1020-k*15.5
        line(trunk(y),y,trunk(y-16),y-16,3+y*.018,'#503d30')
        line(trunk(y)-y*.006,y,trunk(y-16)-y*.006,y-16,1+y*.004,rand()<.7?'#9a7f62':'#756052')
      }
      for(let k=0;k<13;k++){
        const y=crown+rand()*(951-crown),dx=(rand()-.5)*118
        const x=trunk(y),dy=12-rand()*42
        line(x,y,x+dx*.63,y+dy*.45,3+rand()*3,'#58412e')
        line(x+dx*.63,y+dy*.45,x+dx,y+dy,2,'#67523d')
        if(k%3===0)line(x+dx*.48,y+dy*.36,x+dx*.61,y+dy*.36-15,2,'#58412e')
      }
      // Older side boughs droop and turn back up toward their outer tips.
      // Each species has a different crown width, missing limbs and leader.
      for(let y=crown;y>24;y-=10+rand()*16){
        const t=y/crown
        const reach=9+177*pow(t,.72)*(1+.20*sin(PI*t))
        for(const side of [-1,1]){
          if(rand()<.088&&t>.25)continue
          const length=side*reach*(.56+rand()*.56)
          const startY=y+rand()*13
          const sag=(.15+rand()*.42)*abs(length)
          const tilt=(rand()*.24-.19)*abs(length)-12
          const height=u=>startY+tilt*u+sag*sin(u*1.94)
          const x=trunk(startY)
          const thick=(7+11*rand()+4*t)*min(1,.12+y*.006)
          const shade=floor(rand()*1.65+(1-t)*.89)
          for(let k=0;k<14;k++){
            const u=k/14,px=x+length*u,py=height(u)
            const size=thick*(1-.39*u)*(.66+rand()*.64)
            const dx=side*(10+size*1.01)*(.67+rand()*.65)
            line(px,py,x+length*(u+1/14),height(u+1/14),5,tone[0])
            spray(px,py,dx,size*(.5+rand()*1.6),size,tone[shade])
            const lit=min(4,shade+1+floor(1.4*u+rand()))
            spray(px,py,dx*1.4,-size*(.4+rand()),size*.81,tone[lit])
            if(rand()<.65)spray(px+dx*.48,py-size*.36,dx*.82,-size*(.6+rand()),size*.42,tone[lit+1])
          }
        }
      }
    }
    function scrub(j){
      // Acacia branches fork into small umbrella crowns. Lower, rounder
      // forms serve as sagebrush and the broadleaf alpine understory.
      const shade=alpine?['#334226','#53622b','#798333','#98a04c','#c2b85b']:
        j<4?['#443924','#5e5127','#7c702e','#978944','#b6a857']:
          ['#574932','#746938','#93844e','#aea169','#c4b579']
      const low=j>=4
      const bark=alpine?'#493b28':'#745234'
      const fork=low?910:685+j*35
      const base=rand()*69-32
      const elbow=base*.36+rand()*43-20
      line(0,1023,elbow,889,low?13:27,bark)
      line(-5,1023,elbow-5,889,6,'#ae8b5c')
      line(elbow,889,base,fork,low?11:22,bark)
      const forks=[]
      for(let i=0;i<6;i++){
        const x=(i-2.5)*49+rand()*28-14
        const y=fork-(low?115:163)-rand()*129
        const px=base+x*.52,py=(y+fork)*.5+rand()*92-46
        line(base,fork,px,py,low?8:12,bark)
        line(px,py,x,y,7,bark)
        forks.push([x,y])
      }
      for(let n=0;n<38;n++){
        const [bx,by]=forks[n%forks.length]
        const x=bx+rand()*81-40
        const y=low?186+rand()*436+x*x*.007:142+rand()*169+x*x*.0034
        const px=bx+(x-bx)*.54+rand()*49-24,py=y+(by-y)*.57
        line(bx,by,px,py,3+rand()*5,bark)
        line(px,py,x,y,3+rand()*2,bark)
        for(let k=0;k<76;k++){
          const angle=tau*rand(),r=sqrt(rand())
          const xx=x+cos(angle)*r*64,dy=sin(angle)*r*(low?130:108)
          const bright=min(4,max(0,floor(1.5+rand()*2-dy*.017)))
          spray(xx,y+dy,(rand()-.5)*38,-13-rand()*25,7+rand()*14,shade[bright])
        }
      }
    }
    function blades(){
      const stalk=alpine?['#434e26','#65813f','#82984b','#a4a944','#d3be78']:
        ['#70532f','#908043','#b79856','#c7b271','#e4cb89']
      for(let i=0;i<185;i++){
        const dir=rand()*2-1,x=dir*212
        const y=81+dir*dir*374+rand()*427
        const color=stalk[floor(rand()*5)]
        c.fillStyle=color;c.beginPath();c.moveTo(x*.28-6,1024)
        c.quadraticCurveTo(x*.7,y+74,x,y)
        c.quadraticCurveTo(x*.7,y+163,x*.28+8,1024);c.fill()
        if(i%8===0)line(x,y,x+dir*14,y-44,6,'#d6bd79')
      }
    }
    for(let j=0;j<8;j++){
      c.save();c.translate(256+(j%4)*512,floor(j/4)*1024)
      c.beginPath();c.rect(-249,6,498,1014);c.clip()
      if(j===7)blades()
      else if(alpine&&j<6)fir(j)
      else scrub(j)
      c.restore()
    }
  })
}

// Shadow footprints are painted once into terrain space. Sampling this mask
// on the terrain itself keeps every contact attached on steep ridges, even
// outside the camera's moving shadow frustum. White leaves the rock untouched.
function shadeMap(w) {
  const stamp=document.createElement('canvas')
  stamp.width=stamp.height=64
  const brush=stamp.getContext('2d')
  const gradient=brush.createRadialGradient(32,32,0,32,32,32)
  gradient.addColorStop(0,'#000')
  gradient.addColorStop(.47,'rgba(0,0,0,.67)')
  gradient.addColorStop(1,'rgba(0,0,0,0)')
  brush.fillStyle=gradient;brush.fillRect(0,0,64,64)
  let c
  const map=w.canvasMap(2048,2048,ctx=>{
    c=ctx;c.fillStyle='white';c.fillRect(0,0,2048,2048)
  })
  map.colorSpace=T.NoColorSpace
  map.wrapS=map.wrapT=T.ClampToEdgeWrapping
  map.anisotropy=1
  w.vegetationAO=map
  return (x,z,r,h)=>{
    const k=2048/2448,X=x+448,Y=(1224-z)*k
    c.globalAlpha=.79
    c.setTransform(r/32,0,0,k*r/32,X,Y)
    c.drawImage(stamp,-32,-32)
    if(h<=r)return
    // Broader penumbra in the direction away from the low afternoon sun.
    const length=.64*h
    c.globalAlpha=.48
    c.setTransform(.56*length/32,-.83*length*k/32,.83*r/32,.56*r*k/32,X+.42*length,Y-.63*length*k)
    c.drawImage(stamp,-32,-32)
  }
}

function palmMaterial(w,rand){
  const map=w.canvasMap(512,256,c=>{
    for(let j=0;j<68;j++){
      const x=6+j*6.85,h=pow(sin(PI*(j+1)/70),.68)
      for(const side of [-1,1]){
        if(rand()<.07)continue
        const length=side*h*(72+rand()*46)
        c.fillStyle=['#71883d','#96a247','#757832','#566c35','#b2b257'][floor(rand()*5)]
        c.beginPath();c.moveTo(x,128)
        c.quadraticCurveTo(x+18,128+length*.67,x+36+rand()*26,128+length)
        c.quadraticCurveTo(x+25,128+length*.47,x+8,128);c.fill()
      }
    }
    c.fillStyle='#b0a05a';c.fillRect(0,125,482,6)
  })
  const mat=w.lit({map,alphaTest:.28,emissiveMap:map})
  mat.onBeforeCompile=shader=>{
    shader.uniforms.clock=w.clock
    shader.vertexShader='uniform float clock;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      float sway=sin(1.2*clock+.12*position.x+.18*position.z);
      transformed.xz+=vec2(.17,-.09)*uv.x*uv.x*sway;
    `)
  }
  return mat
}

// This pass runs after the roads, structures and rock outcrops reserve their
// footprints. Every tree and every individual detail still checks clearance.
export function plantLandscape(w,random,noise){
  const {alpine,track,batch,free,clearance,lit,luminous,glow} = w
  const ground=w.surface || w.ground
  const rand=random(alpine?29183:19824)
  const map=nursery(w.canvasMap,alpine,random(573485))
  const foliage=lit({map,emissiveMap:map,alphaTest:.31})
  const fronds=alpine?null:palmMaterial(w,random(4531))
  cutoutMips(foliage,4,2)
  if(fronds)cutoutMips(fronds)
  const shade=shadeMap(w)
  // Use a soft crown normal so adjacent branch cards do not alternate
  // between black and brightly lit as the camera passes the trunk.
  foliage.onBeforeCompile=shader=>{
    alpineClouds(shader,w)
    foliageLight(shader,w.scene.userData.solar,w.night,w.clock)
  }
  function crown(x,z,h,width,species,near=true,lean=0,shelfY){
    const distant=shelfY!==undefined
    const b=batch(x,z,foliage,distant?592:292,near)
    const y=(shelfY??ground(x,z))-.08*h-.08
    const angle=rand()*PI
    const dx=lean*cos(angle),dz=lean*sin(angle)
    const light=.76+rand()*.55
    const color=tint(alpine?[0xe0eff7,0xe2e6ee,0xfff4d0,0xf2ffe9][floor(rand()*4)]:
      [0xf9eecc,0xf1ffd4,0xe8f8ef][floor(rand()*3)],light)
    // A denser, cooler understory anchors the lower half of the stand.
    const base=alpine?color.clone().multiply(tint(0x98acaa)):color
    const planes=near&&h>5?3:2
    // Skip the entire plant including the trunk and baked shadow, but take
    // the same draws so that every tree beyond the clearing stays put.
    if(w.clearCrown?.(x,z,h,width*.5+abs(lean))){
      for(let j=0;j<planes;j++)rand()
      return
    }
    const u=(species%4)*.25+.002,v=species>3?.004:.504
    for(let j=0;j<planes;j++){
      const a=angle+j*PI/planes
      const rx=cos(a)*width*.5,rz=sin(a)*width*.5
      const H=y+h*(.975+.05*rand())
      const U=j===1?u+.246:u
      const endU=2*u+.246-U,k=b.p.length/3
      if(near&&alpine&&h>6){
        // Fold the nearer crowns at the trunk, separating overlapping
        // branches when viewed along the road. Keep UVs continuous.
        const bend=.19*width*(j%2?1:-1)
        const shade=color.clone().multiplyScalar(.73)
        for(let n=-1;n<=1;n++){
          const X=x+rx*n-sin(a)*bend*abs(n),Z=z+rz*n+cos(a)*bend*abs(n)
          const tex=U+(endU-U)*(n+1)*.5
          b.point(V(X,y,Z),base,tex,v)
          b.point(V(X+dx,H,Z+dz),n===0?shade:color,tex,v+.492)
          if(n>-1){
            const m=k+n*2
            b.i.push(m,m+2,m+3,m,m+3,m+1)
          }
        }
      }else{
        b.point(V(x-rx,y,z-rz),base,U,v)
        b.point(V(x+rx,y,z+rz),base,endU,v)
        b.point(V(x+rx+dx,H,z+rz+dz),color,endU,v+.492)
        b.point(V(x-rx+dx,H,z-rz+dz),color,U,v+.492)
        b.i.push(k,k+1,k+2,k,k+2,k+3)
      }
    }
    if(near&&alpine&&h>6&&clearance(x,z)<39){
      const wood=batch(x,z)
      const trunk=t=>V(x+dx*t,y+t*h,z+dz*t)
      wood.pole(trunk(0),trunk(.52),.014*h,0x624635,6,.008*h)
      for(let i=0;i<6;i++){
        const a=angle+i*2.4,top=trunk(.23+i*.053)
        const reach=width*(.11+.09*sin(a))
        wood.pole(top,V(top.x+reach*cos(a),top.y+.033*h,top.z+reach*sin(a)),.003*h,0x493828,3,.001*h)
      }
    }
    if(!distant)shade(x,z,width*.56,h)
  }
  // Keep trunk spacing independent of the large groves' irregular outlines.
  const planted=new Map()
  const cell=(x,z)=>floor(x/5)+1024*floor(z/5)
  function tree(x,z,h,near=false){
    const species=floor(rand()*(alpine?6:4))
    const width=h*(alpine?.39+.25*rand():1.06+.78*rand())
    const lean=h*(rand()-.5)*(alpine?.15:.25)
    if(!free(x,z,width*.5+abs(lean)))return
    const key=cell(x,z)
    for(let row=key-1024; row<=key+1024; row+=1024){
      for(let k=row-1;k<=row+1;k++){
        const p=planted.get(k)
        if(p&&(k===key||(p[0]-x)**2+(p[1]-z)**2<12))return
      }
    }
    planted.set(key,[x,z])
    crown(x,z,h,width,species,near||clearance(x,z)<61,lean)
  }

  function palm(x,z,h){
    if(!free(x,z,5.9))return
    const b=batch(x,z),leaves=batch(x,z,fronds,292)
    const y=ground(x,z)
    const lean=rand()*tau,angle0=rand()*tau
    const stem=t=>V(x+cos(lean)*t*t*1.32,y-.48+t*h,z+sin(lean)*t*t*1.32)
    const p=stem(1)
    for(let i=0;i<9;i++){
      const t=i/9
      b.pole(stem(t),stem((i+1)/9),.27-.068*t+(i===0?.11:0),
        tint(i<7?0x986548:0x71532d,.72+.52*rand()),7,.226-.064*t)
    }
    b.pole(stem(.89),p.clone().add(V(0,.27,0)),.22,0x76602f,7,.45)
    palmSkirt(b,p,angle0)
    // Leaflets sag away from the rachis. The oldest, lower fronds hang
    // close to the trunk while the bright central spears reach upwards.
    for(let j=0;j<22;j++){
      const a=angle0+j*2.39996,u=j/21
      const span=1.02+2.97*sin(PI*u)+.6*rand()
      const rise=u*4.91-1.29
      const droop=2.52*(1-u)+.79
      const spread=.46+.39*rand(),twist=rand()*.8-.4
      function at(t,side){
        const r=span*t,wx=spread*side*(1+.13*sin(a*8.43))
        return V(p.x+r*cos(a)+wx*sin(a),p.y+rise*t-droop*t*t
          +twist*wx*t-.38*abs(wx)*sin(t*PI),p.z+r*sin(a)-wx*cos(a))
      }
      const color=tint(j<4?0xd69a50:j<11?0xc9d798:0xeef5b7,.69+.63*rand())
      const segments=6
      for(let k=0;k<segments;k++){
        const a=k/segments,b=(k+1)/segments
        for(const side of [-1,1])leaves.quad(at(a,0),at(b,0),at(b,side),at(a,side),color,a,.5,b,.5+.5*side)
      }
    }
    shade(x,z,3.1,h)
    if(abs(x)<31){
      const warm=tint(0xffc277,2.37)
      for(let i=0;i<4;i++){
        const t=(i*.45+2.7)/h
        luminous.pole(stem(t),stem(t+.08/h),.284,warm,7)
      }
      glow(stem(3.16/h),warm,4.2)
    }
  }

  function stone(x,z,r){
    if(!free(x,z,r*1.3))return
    const b=batch(x,z,alpine?w.rock:w.block,alpine?480:297),y=ground(x,z)
    const h=r*(.53+.82*rand()),squeeze=.61+.46*rand()
    const col=tint(alpine?0xfff5e1:0xb3754e,.68+.55*rand())
    const cap=V(x-.18*r,y+h,z+.15*r),ring=[]
    const n=5+floor(rand()*3)
    for(let j=0;j<n;j++){
      const a=(j+rand()*.48)*tau/n,R=r*(.73+.42*rand())
      const dx=R*cos(a),dz=R*sin(a)*squeeze
      ring.push([V(x+dx,y-r*.62,z+dz),V(x+dx*.78,y+h*(.39+.41*rand()),z+dz*.73)])
    }
    for(let j=0;j<n;j++){
      const [A,B]=ring[j],[C,D]=ring[(j+1)%n]
      b.quad(A,B,D,C,col.clone().multiplyScalar(.47+.37*rand()))
      b.tri(B,cap,D,col.clone().multiplyScalar(.88+.45*rand()))
    }
    shade(x,z,r*1.64,h)
  }
  function groundcover(x,z,h,grass){
    const width=h*(grass?1.08+rand():1.38+rand()*.71)
    if(free(x,z,width*.5))crown(x,z,h,width,grass?7:alpine?6:4+floor(rand()*3),false)
  }

  // Small windbreaks merge into irregular patches over the mountain
  // shoulders, broken up by open pasture and a thinning treeline.
  const groves=alpine?1450:546
  for(let i=0;i<groves;i++){
    const x=rand()*1680-310,z=rand()*2010-1108
    const cover=noise(x*.0058,z*.0054)+.35*noise(x*.014,z*.012)
    if(cover<-.16)continue
    const count=alpine?12+floor(rand()*25):3+floor(rand()*9)
    const length=25+rand()*48,a=rand()*tau
    const mature=alpine?13+rand()*11:3+rand()*3.4
    for(let k=0;k<count;k++){
      const u=length*(rand()+rand()-1),v=length*(rand()+rand()-1)*.62
      const X=x+cos(a)*u-sin(a)*v,Z=z+cos(a)*v+sin(a)*u
      const height=ground(X,Z)
      if(alpine&&height>123+rand()*67)continue
      if(!alpine&&rand()<.49)groundcover(X,Z,1.3+rand()*2,false)
      else tree(X,Z,mature*(.48+rand()*.66))
    }
  }
  // Scatter low growth in groups, leaving occasional uninterrupted views
  // towards the valley or dunes. Avoid regular rows along the fence line.
  for(let s=162;s<track.length-152;s+=4.8+rand()*4.4){
    const {pos,right}=track.sample(s)
    for(const side of [-1,1]){
      const dist=18.8+rand()*17.4
      const x=pos.x+side*right.x*dist,z=pos.z+side*right.z*dist
      const open=noise(x*.016,z*.018)
      if(alpine){
        if(open>-.48)tree(x,z,10+rand()*13,true)
        if(open>.07)tree(x+rand()*12-6,z+rand()*14-7,5+rand()*9,true)
      }else if((abs(x)<31||rand()<.19)&&rand()<.58){
        palm(x,z,8.8+rand()*5.9)
      }else if(open>.16&&rand()<.28)tree(x,z,2.6+rand()*3.2,true)
      if(rand()<.43){
        const scale=.49+rand()*(alpine?2.37:1.68)
        stone(x,z,scale)
        for(let k=0;k<3;k++)stone(x+rand()*6-3,z+rand()*6-3,scale*(.11+.32*rand()))
      }
      if(open<-.37)continue
      const cluster=1+floor(rand()*4)
      for(let k=0;k<cluster;k++){
        const X=x+rand()*12-6,Z=z+rand()*12-6
        groundcover(X,Z,(alpine?1.23:.78)+rand()*(alpine?1.89:1.09),false)
        if(k%2===0)groundcover(X+1,Z+1,.42+rand()*.53,true)
      }
    }
  }
  // Talus at the feet of the banks connects the low verge to the
  // larger slopes. Scatter plants on the sheltered side of the rocks.
  for(let s=154;s<track.length-170;s+=10+rand()*20){
    const {pos,right}=track.sample(s)
    for(const side of [-1,1]){
      const dist=39+rand()*40
      const x=pos.x+side*right.x*dist,z=pos.z+side*right.z*dist
      const y=ground(x,z)
      if(y<=pos.y-.5||!free(x,z,4))continue
      if(abs(ground(x+2,z)-ground(x-2,z))+abs(ground(x,z+2)-ground(x,z-2))>4.7)continue
      const size=.82+2.24*rand()
      stone(x,z,size)
      for(let i=0;i<4;i++){
        const a=rand()*tau
        stone(x+cos(a)*size*1.24,z+sin(a)*size*1.24,size*(.18+rand()*.46))
        groundcover(x+cos(a)*size*2.5,z+sin(a)*size*2.5,.79+rand()*1.23,false)
      }
    }
  }
  if(alpine){
    // Follow the true triangles of the near shelf. Thin the stands on
    // steep scree, keep the high passes open, and cluster in the gullies.
    const {vertices,indices,cols,rows}=w.shelf
    const a=V(),b=V(),c=V(),p=V(),slope=V()
    for(let col=0;col<cols;col++){
      for(let row=3;row<19;row++){
        for(let face=0;face<2;face++){
          const i=6*(col*rows+row)+face*3
          a.fromArray(vertices,3*indices[i])
          b.fromArray(vertices,3*indices[i+1]).sub(a)
          c.fromArray(vertices,3*indices[i+2]).sub(a)
          if(slope.crossVectors(b,c).normalize().y<.69||a.y>280)continue
          const cover=noise(a.x*.006,a.z*.0051)+.37*noise(a.z*.019,a.x*.016)
          if(cover<-.23)continue
          for(let n=0;n<2+3*cover;n++){
            const u=sqrt(rand()),v=rand()*u
            p.copy(a).addScaledVector(b,u-v).addScaledVector(c,v)
            if(p.y>187+rand()*66||p.y<ground(p.x,p.z)||clearance(p.x,p.z)<100)continue
            const h=(10+rand()*13)*(1.-.38*T.MathUtils.smoothstep(p.y,119,211))
            crown(p.x,p.z,h,h*(.42+.17*rand()),floor(rand()*6),false,0,p.y)
          }
        }
      }
    }
  }
  w.update.push((t,wet)=>{
    foliage.color.setScalar(wet?.44:1)
    foliage.emissive.setScalar(wet?.21:.07)
    if(fronds){
      fronds.color.setScalar(wet?.62:1)
      fronds.emissive.setScalar(wet?.26:.08)
    }
  })
}
