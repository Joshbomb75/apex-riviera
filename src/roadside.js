import * as T from 'three'

const {PI,abs,sin,cos,floor,sqrt,min,max}=Math
const V=(x,y,z)=>new T.Vector3(x,y,z)
const tint=(c,gain=1)=>new T.Color(c).multiplyScalar(gain)
const tau=2*PI

// Separate seeds keep the rest of the shoreline and its lamp placement
// stable when the atlas or the number of branches on a tree changes.
function random(seed){
  return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
}

// Mediterranean stone pine, cypress and two individual boughs. The same
// green tips are lit against darker inner branches throughout the atlas.
// Keep holes between clusters so sunlight can reach the ground.
export function roadsideNursery(ctx){
  const rnd=random(427716)
  const branch=(x,y,u,v,width)=>{
    ctx.lineWidth=width;ctx.strokeStyle='#50382b'
    ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(u,v);ctx.stroke()
    ctx.lineWidth=width*.28;ctx.strokeStyle='#987052'
    ctx.beginPath();ctx.moveTo(x-width*.2,y);ctx.lineTo(u,v);ctx.stroke()
  }
  for(let j=0;j<4;j++){
    const tall=j%2===1,whole=j<2
    ctx.save()
    ctx.translate(256+(j%2)*512,j<2?0:512)
    ctx.beginPath();ctx.rect(-247,9,494,503);ctx.clip()
    ctx.lineCap='round'
    const clusters=[]
    const height=tall?365:whole?178:312
    if(whole)branch(0,512,-11,86,tall?10:16)
    const count=tall?39:31
    for(let i=0;i<count;i++){
      const t=(i+rnd())/count
      const span=tall?(whole?47:102)*sqrt(t)*(1.15-.44*t):153*sin(.46+2.25*t)
      const x=span*cos(i*2.4)*(.68+rnd()*.55)-5
      const y=72+t*height+17*sin(i*.94)
      const y0=whole?(tall?y+56:316+t*52):490
      if(whole){
        branch(-5,y0,x*.34,y*.48+y0*.52,tall?4:8)
        branch(x*.34,y*.48+y0*.52,x,y,3)
      }else if(i%4===0)branch(0,455,x,y,4)
      clusters.push([x,y,whole&&tall?22:35+rnd()*29])
    }
    clusters.sort((a,b)=>b[1]-a[1])
    for(const [x,y,r] of clusters){
      const gain=.82+.46*rnd()
      for(let k=0;k<20;k++){
        const a=tau*rnd(),s=sqrt(rnd())
        const X=x+r*s*cos(a),Y=y+.78*r*s*sin(a)
        const lit=(.84-.36*s*sin(a)+.23*rnd())*gain*(1.14-.0012*y)
        const size=whole&&tall?13:23
        for(let n=0;n<12;n++){
          const phi=rnd()*tau,u=size*sqrt(rnd())
          const f=lit*(.73+rnd()*.63)*(1-.22*sin(phi))
          ctx.fillStyle='rgb('+floor((tall?66:92)*f)+','+floor((tall?110:129)*f)+','+floor((tall?72:58)*f)+')'
          ctx.beginPath()
          ctx.ellipse(X+cos(phi)*u,Y+sin(phi)*u,2+4*rnd(),4+6*rnd(),phi,0,tau);ctx.fill()
        }
      }
    }
    ctx.restore()
  }
}

// A modelling pass for trees that can be seen up close. Every limb and
// crown is part of the existing sector batches. No per-frame LOD swaps.
export function roadsideTree(wood,leaves,x,y,z,h,kind,angle,col,near){
  const rnd=random((x*74459|0)^(z*68719|0))
  const broad=kind===0
  const cluster=(p,r,height,heading,index,color,faces)=>{
    const u=index%2*.5,v=index<2?.5:0
    for(let k=0;k<faces;k++){
      const a=heading+k*PI/faces,dx=r*cos(a),dz=r*sin(a)
      const span=height*(.96+.08*rnd())
      const offset=r*(rnd()-.5)*.27,ox=offset*sin(a),oz=-offset*cos(a)
      const side=k===1?.496:.004
      leaves.quad(V(p.x-dx,p.y,p.z-dz),V(p.x+dx,p.y,p.z+dz),
        V(p.x+dx+ox,p.y+span,p.z+dz+oz),V(p.x-dx+ox,p.y+span,p.z-dz+oz),
        color,u+side,v+.002,u+.5-side,v+.496)
    }
  }
  if(!near){
    cluster(V(x,y,z),h*.5,h,angle,kind,col,2)
    return
  }
  // A forked trunk supports irregular, overlapping crowns. Offset the
  // apex towards the coast and vary sun exposure around the perimeter.
  const tip=V(x+.065*h*sin(angle),y+h*(broad?.53:.66),z+.065*h*cos(angle))
  const elbow=V(x,y+h*.31,z)
  wood.pole(V(x,y-.7,z),elbow,.024*h,0x6a4d39,6,.016*h)
  wood.pole(elbow,tip,.016*h,0x73513a,5,.008*h)
  if(!broad){
    cluster(V(x,y,z),h*.41,h,angle,1,col,3)
    return
  }
  for(let j=0;j<7;j++){
    const theta=j*2.39996+angle
    const offset=min(3.82,h*(.165+.106*rnd()))
    const base=elbow.clone().lerp(tip,j/8)
    const branch=V(x+offset*cos(theta),y+h*(.53+.17*j/7+.08*rnd()),z+offset*sin(theta))
    const knee=base.clone().lerp(branch,.58)
    knee.y-=.054*h
    wood.pole(base,knee,h*.012,0x624735,4,h*.009)
    wood.pole(knee,branch,h*.009,0x846044,4,h*.003)
    const tint=col.clone().multiplyScalar(.76+.45*rnd())
    const anchor=branch.clone()
    anchor.y-=.14*h
    cluster(anchor,h*(.19+.073*rnd()),h*(.32+.13*rnd()),theta,2,tint,2)
  }
  const top=tip.clone()
  top.y=y+.55*h
  cluster(top,.28*h,.5*h,angle,2,col,3)
}

// The accepted alpha already contains the variation in leaf coverage.
// Give foliage an upward-biased normal, and transmit warm low sunlight
// through thin tips viewed from the shaded side of the tree.
export function foliageLight(shader,solar,night,clock){
  // Both nurseries have two atlas rows. Pin the bottoms of the crown
  // cards to the timber and bend their tips under the passing gust.
  if(shader.vertexShader){
    shader.uniforms.branchClock=clock??{value:0}
    shader.vertexShader='uniform float branchClock;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
    #include <begin_vertex>
    float bendAmount=smoothstep(.08,.88,fract(2.*uv.y));
    float leafGust=sin(.74*branchClock+.033*position.x+.026*position.z);
    float leafWave=sin(1.79*branchClock+.14*position.x-.12*position.z);
    transformed.xz-=vec2(.12,.052)*bendAmount*(leafGust+.31*leafWave);
    `)
  }
  shader.uniforms.leafSun=solar.sun
  shader.uniforms.leafDusk=night
  shader.fragmentShader='uniform vec3 leafSun; uniform float leafDusk;\n'+shader.fragmentShader
    .replace('#include <normal_fragment_begin>',`
      #include <normal_fragment_begin>
      normal=normalize(normal*.43+viewMatrix[1].xyz);
    `)
    .replace('#include <emissivemap_fragment>',`
      #include <emissivemap_fragment>
      vec3 leafEye=inverseTransformDirection(normalize(vViewPosition),viewMatrix);
      float transmission=pow(max(0.,-dot(leafEye,leafSun)),4.);
      totalEmissiveRadiance+=diffuseColor.rgb*(1.-leafDusk)*(.091+transmission*vec3(.97,.78,.27));
    `)
}

// Dry fronds sit below the live crown. Thin tapering segments use the
// same solid geometry as the leaf scars, staying visible from underneath.
export function palmSkirt(batch,p,angle){
  for(let j=0;j<17;j++){
    const a=angle+j*2.39996,x=cos(a),z=sin(a)
    const at=(r,h,offset)=>V(p.x+r*x+offset*z,p.y+h,p.z+r*z-offset*x)
    const drop=1.25+.39*sin(j*1.74)
    const col=tint(j%2?0x886039:0xbc8846,.79+.29*cos(j*.76))
    const u=at(.19,-.11,-.08),v=at(.19,-.11,.08)
    const s=at(.61,-.44,-.17),t=at(.61,-.44,.17)
    batch.quad(u,v,t,s,col)
    batch.tri(s,t,at(.81+.21*sin(j*2.91),-drop,.14),col)
  }
}
