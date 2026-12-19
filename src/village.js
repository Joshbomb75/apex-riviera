// Col du Vent • The lower road is hidden by a wooded shoulder. Carry a
// silhouette over it, then bring the same silhouette close on the descent.
import * as T from 'three'

const {abs,cos,sin,PI}=Math
const V=(...v)=>new T.Vector3(...v)
const tone=(hex,gain=1)=>new T.Color(hex).multiplyScalar(gain)
const cream=0xffedca, slate=0x344052, gold=0xffc564, clay=0xc03e22, shade=0x682524
const lamp=tone(0xffbd62,2.4), windowBlue=0x243d56
const siteX=474,siteZ=630

// Two narrow pasture cuts in the otherwise continuous spruce cover.
// Preserve smaller growth in the clearings and the pines framing the edges.
function clearing(x,z,h,r){
  if(x<414||x>670||z<370||z>688)return false
  if(abs(x-siteX)<26+r&&abs(z-siteZ)<17+r)return true
  if(h<5)return false
  const d=siteZ-z
  const upper=d>0&&abs(x-siteX-.77*d)<24+.05*d+r
  const lower=x>siteX&&d>-33&&d<14-(x-siteX)*.11
  return upper||lower
}

function chateau(w,stone){
  const x=siteX,z=siteZ
  if(!w.free(x,z,26))return
  w.clearCrown=clearing
  const b=w.batch(x,z),masonry=w.batch(x,z,stone)
  const lampGlass=w.luminous
  // Fit the footing below the low corner of the slope. The main wall
  // appears between the pepperpots when viewed across the valley.
  const base=w.surface(x,z)+8
  const p=(u,h,v)=>V(x+u,base+h,z+v)
  const box=(a,h,d,l,height,width,col)=>b.box(x+a,base+h,z+d,l,height,width,col)
  const corners=[[-24,-15],[24,-15],[24,15],[-24,15]]
  for(let i=0;i<4;i++){
    const [a,c]=corners[i],[d,f]=corners[(i+1)%4]
    masonry.quad(p(a,-20,c),p(d,-20,f),p(d,0,f),p(a,0,c),0xe9d3ad,0,0,i%2?3:5,4)
  }
  box(0,.02,0,49,.72,31,cream)
  box(0,11,0,38,22,18,0xf4d3a0)
  for(const h of [1,7,14,21.6])box(0,h,0,38.66,.5,18.6,h===1?slate:cream)
  // A broad hipped roof with a contrasting eave and a raised copper ridge.
  box(0,22,0,40,.43,20,shade)
  for(const side of [-1,1]){
    b.quad(p(-20,22,10*side),p(20,22,10*side),p(13,32,0),p(-13,32,0),clay)
    b.tri(p(20*side,22,10),p(20*side,22,-10),p(13*side,32,0),0xa82b19)
    // Dormers, deep window reveals and a line of lights below the ridge.
    for(let i=-2;i<=2;i++){
      const u=i*5.4
      box(u,24,side*7.6,3,4,2,cream)
      b.tri(p(u-1.5,26,side*8.6),p(u+1.5,26,side*8.6),p(u,28,side*8.6),cream)
      for(const dx of [-1,1])b.quad(p(u+dx*1.91,25.7,side*9),p(u,28.2,side*9),
        p(u,28.2,side*3),p(u+dx*1.91,25.7,side*3),slate)
      box(u,24.49,side*8.62,1.45,2.25,.15,windowBlue)
      for(let j=0;j<3;j++){
        const h=4.42+6.55*j
        box(u,h,side*9.08,2.58,4.02,.34,cream)
        box(u,h,side*9.27,1.84,3.36,.12,windowBlue)
        box(u,h-1.89,side*9.37,2.92,.29,.78,slate)
        if((i+j)%3)lampGlass.box(x+u,base+h,z+side*9.37,1.7,3.18,.04,lamp)
        box(u,h,side*9.42,.18,3.37,.13,cream)
      }
    }
    for(let j=0;j<3;j++)for(const v of [-3.5,0,3.5]){
      const h=4.42+6.55*j
      box(side*19.07,h,v,.22,3.92,2.22,cream)
      box(side*19.23,h,v,.16,3.33,1.67,windowBlue)
      if(v||j)lampGlass.box(x+side*19.35,base+h,z+v,.05,3.14,1.52,lamp)
    }
  }
  box(0,32,0,26.6,.52,.54,gold)
  function turret(u,v,r,h,peak,main=false){
    const at=(y,d=0,a=0)=>p(u+d*cos(a),y,v+d*sin(a))
    const n=16
    b.pole(at(.12),at(h),r,cream,n)
    for(const y of [1.6,h-8,h-1.5,h-.72]){
      b.pole(at(y-.5),at(y),r*1.13,slate,n)
      b.pole(at(y),at(y+.36),r*1.16,gold,n)
    }
    // Flared eaves, individual gores and a contrasting upper course.
    for(let i=0;i<n;i++){
      const a=i*2*PI/n,d=(i+1)*2*PI/n
      const pane=(y,k,depth)=>at(y,r*depth,(a+d)*.5+k)
      const slit=(target,spread,col,depth)=>target.quad(pane(h-6.74,-spread,depth),pane(h-6.74,spread,depth),
        pane(h-3,spread,depth),pane(h-3,-spread,depth),col)
      slit(b,.129,windowBlue,1.012)
      if(i%3)slit(lampGlass,.102,lamp,1.03)
      // Recessed lancets read between the courses at road level.
      if(!main&&i%2===0)for(const y of [4.3,9.8]){
        const jamb=(k,h)=>pane(y+h,k,1.016)
        b.quad(jamb(-.128,-1.53),jamb(.128,-1.53),jamb(.128,1.36),jamb(-.128,1.36),windowBlue)
        b.tri(jamb(-.128,1.36),jamb(.128,1.36),jamb(0,2.1),windowBlue)
        b.quad(jamb(-.17,-1.53),jamb(.17,-1.53),jamb(.17,-1.85),jamb(-.17,-1.85),slate)
      }
      const brim=t=>at(h,r*1.34,t),hip=t=>at(h+2,r,t)
      b.quad(at(h-.8,r,a),at(h-.8,r,d),brim(d),brim(a),shade)
      b.quad(brim(a),brim(d),hip(d),hip(a),clay)
      b.tri(hip(a),hip(d),at(peak),i%2?0xb23218:0xd74d1d)
    }
    b.pole(at(peak-.72),at(peak+.48),.5,gold,8,.12)
    if(main){
      b.pole(at(peak),at(peak+5.6),.12,slate,6)
      // A swallowtail weather vane, cut out against the ridge.
      b.quad(at(peak+2),p(u+8,peak+2.5,v+1),p(u+8,peak+4.7,v+1),at(peak+5.13),0xca1618)
      b.tri(p(u+8,peak+2.5,v+1),p(u+8,peak+3.5,v+1),p(u+11,peak+2,v+1.4),gold)
      b.tri(p(u+8,peak+3.5,v+1),p(u+8,peak+4.7,v+1),p(u+11,peak+5,v+1.4),gold)
      w.glow(at(peak+.11),lamp,4.1)
    }
  }
  for(const side of [-1,1]){
    turret(18*side,-9,4.45,26,40)
    turret(18*side,9,4,21,33)
  }
  turret(-3,0,6.1,40,56,true)
}

// The regatta drifts above the two passes. Each envelope follows a pear
// profile with a narrow throat, a wicker basket and scalloped fabric panels.
function regatta(w){
  const silk=w.lit({emissive:0x261515})
  const placements=[
    [675,112,-718,13,0xb32525],[782,140,-747,16,0x1b6eaa],
    [1185,159,175,15,0xca222b],[1140,174,238,14,0x116691],[1250,191,269,16,0xef6925]
  ]
  const balloons=placements.map(([x,y,z,r,dye],index)=>{
    const b=new w.Batch()
    const rings=[[-1.42,.17],[-1.27,.27],[-.76,.69],[-.51,.85],[-.28,.95],
      [0,1],[.29,.964],[.54,.85],[.79,.63],[.94,.34],[.99,0]]
    const point=(i,j)=>{
      const [h,width]=rings[i],a=j*PI/16
      const span=r*width*(j%2?1:.964)
      return V(span*cos(a),r*h,span*sin(a))
    }
    for(let i=0;i<rings.length-1;i++)for(let j=0;j<32;j++){
      const band=i===3||i===6
      // Checks at the first pass, longer fluted stripes on the second.
      const panel=j%8<4
      const reverse=index<2&&i>3&&i<6
      const col=band?gold:i===0?slate:panel!==reverse?dye:cream
      const tint=tone(col,j%2?.96:1)
      if(i===rings.length-2)b.tri(point(i,j),point(i,j+1),point(i+1,j),tint)
      else b.quad(point(i,j),point(i,j+1),point(i+1,j+1),point(i+1,j),tint)
    }
    for(let j=0;j<4;j++){
      const a=j*PI*.5
      b.pole(point(0,j*8),V(1.23*cos(a),-r*1.68,1.23*sin(a)),.055,slate)
    }
    b.box(0,-r*1.71,0,2.65,1.49,2.65,0x864720)
    b.box(0,-r*1.71+.73,0,2.81,.2,2.81,0xeeb273)
    const mesh=b.mesh(w.scene,silk,false)
    mesh.name='Col du Vent balloon '+(index+1)
    mesh.userData.moving=true
    return {mesh,x,y,z}
  })
  w.update.push((t,wet)=>{
    for(let i=0;i<balloons.length;i++){
      const {mesh,x,y,z}=balloons[i]
      mesh.visible=!wet
      const phase=t*.048+i*2.38
      mesh.position.set(x+7*sin(phase),y+2*cos(phase),z+4*cos(.74*phase))
      mesh.rotation.y=.27*sin(phase*.65)
    }
  })
}

export function village(w,stone){
  chateau(w,stone)
  regatta(w)
}

// A cream peak against red cloth. Shape the emblem over the same pleats
// as the backing and stop well above the line of the trackside signs.
export function mountainStandard(b,at){
  b.pole(at(-1.94,0,-.4),at(1.94,0,-.4),.077,gold,6)
  for(const side of [-1,1])b.pole(at(side*1.75,0,-.4),at(side*1.75,0,-2.05),.09,slate)
  for(let i=0;i<8;i++){
    const u=(i-4)*.4,v=u+.4
    const cloth=(x,h)=>at(x,h,.06*sin(x*4)-.4+h*.022)
    const row=(lower,upper,c)=>b.quad(cloth(u,lower(u)),cloth(v,lower(v)),cloth(v,upper(v)),cloth(u,upper(u)),c)
    const edge=x=>-8.83+.81*abs(x),crest=x=>-2.13-abs(x)*1.49
    row(edge,x=>edge(x)+.45,gold)
    row(x=>edge(x)+.45,x=>crest(x)-.92,0xc42226)
    row(x=>crest(x)-.92,crest,cream)
    row(crest,()=>-.28,0xc42226)
    row(()=>-.28,()=>0,gold)
  }
}

// Baskets on the terrace coping. The leaves, flowers and supporting
// brackets sit in the wall's own sector, with no extra render passes.
export function flowerBox(b,at){
  const edge=(d,y,e,h,color)=>b.quad(at(-2,d,y),at(2,d,y),at(2,e,h),at(-2,e,h),color)
  edge(0,0,.73,0,0x462821)
  edge(.73,0,.88,.59,0x9a5734)
  edge(.88,.59,0,.59,0x31442a)
  edge(.84,.4,.89,.55,0xe3b97e)
  for(const side of [-1,1]){
    const x=2*side
    b.quad(at(x,0,0),at(x,.73,0),at(x,.88,.59),at(x,0,.59),0x673327)
    b.pole(at(side*1.53,-.36,-.7),at(side*1.53,.67,0),.066,slate)
  }
  for(let i=0;i<15;i++){
    const x=(i-7)*.264,d=.78+.18*sin(i*4.8),h=.77+.13*cos(i*1.7)
    const bloom=(dx,dy)=>at(x+dx,d+.09-dy*.3,h+dy)
    b.tri(at(x-.35,.31,.63),at(x+.32,.31,.63),at(x,d+.12,h+.14),i%2?0x6f8628:0x4b661b)
    b.tri(at(x-.32,.68,.66),at(x+.21,.67,.62),at(x,d+.23,.37+.16*sin(i)),0x49852b)
    const color=[0xe52847,0xb71c5e,0xffc937,0xf34870,cream][i%5]
    b.quad(bloom(-.18,0),bloom(-.044,.19),bloom(.19,.02),bloom(.02,-.16),color)
  }
}
