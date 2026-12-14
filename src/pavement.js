// One mip chain serves two physical scales. RG describe the bevel of each
// stone, B separates grit from binder. A is a much larger survey of repairs.
// Keeping the grain in track coordinates lets the specular response change
// with direction, even around a banked curve.
import * as T from 'three'

export function pavementMap(){
  const size=512, mask=size-1
  const data=new Uint8ClampedArray(size*size*4)
  let seed=82687
  const rand=()=>(seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296
  const at=(x,y)=>4*((x&mask)+size*(y&mask))
  // Periodic Voronoi chips with a random facet angle and stone colour.
  const span=4, cells=size/span, fields=Float32Array.from({length:cells*cells*4},rand)
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const u=x/span,v=y/span
    const a=Math.floor(u),b=Math.floor(v)
    let first=4,second=4,best=0,dx=0,dy=0
    for(let j=b-1;j<=b+1;j++)for(let i=a-1;i<=a+1;i++){
      const k=4*((i&(cells-1))+(j&(cells-1))*cells)
      const vx=u-i-fields[k],vy=v-j-fields[k+1]
      const d=vx*vx+vy*vy
      if(d<first){
        second=first;first=d
        best=k;dx=vx;dy=vy
      }else second=Math.min(second,d)
    }
    const p=at(x,y)
    const mineral=fields[best+2], angle=fields[best+3]*2*Math.PI
    const rim=Math.max(0,1-(Math.sqrt(second)-Math.sqrt(first))*3.8)
    data[p]=128+rim*136*dx+37*Math.cos(angle)
    data[p+1]=128+rim*136*dy+37*Math.sin(angle)
    data[p+2]=56+mineral*142+47*(rand()-.5)-rim*56
  }
  // The dark joints follow the outside of patch rectangles. Narrow, branching
  // faults are sealed with tar, with a thin irregular lip on either side.
  function stroke(x,y,r,value){
    for(let j=Math.floor(y-r);j<=y+r;j++)for(let i=Math.floor(x-r);i<=x+r;i++){
      const k=at(i,j)+3
      data[k]=Math.max(data[k],value*T.MathUtils.clamp(r-Math.hypot(x-i,y-j),0,1))
    }
  }
  function crack(x,y,heading,steps,r,branch){
    let turn=heading
    for(let k=0;k<steps;k++){
      stroke(x,y,r*(1-.38*k/steps),245)
      turn+=.12*(heading-turn)+.55*(rand()-.5)
      const a=turn+.83*(rand()-.5)
      if(branch&&rand()<.035)crack(x,y,a+Math.sign(rand()-.5),steps*.29,r*.76,false)
      x+=Math.cos(a)*.75;y+=Math.sin(a)*.75
    }
  }
  for(let i=0;i<12;i++){
    const x=rand()*size,y=rand()*size
    const w=8+Math.floor(rand()*38),h=14+Math.floor(rand()*69)
    const pigment=52+rand()*63,skew=(rand()-.5)*.17
    for(let b=0;b<=h;b++)for(let a=0;a<=w;a++){
      const k=at(x+a+b*skew,y+b)+3
      const joint=Math.min(a,b,w-a,h-b)<1
      data[k]=joint?145+rand()*79:pigment+24*rand()
    }
    crack(x+w,y+h,rand()*Math.PI,11+rand()*24,1.4,false)
  }
  for(let i=0;i<31;i++)crack(rand()*size,rand()*size,rand()*Math.PI,35+rand()*121,1.4+rand()*.64,true)
  const tex=new T.DataTexture(new Uint8Array(data.buffer),size,size)
  tex.name='Mineral facets and sealed repairs'
  tex.wrapS=tex.wrapT=T.RepeatWrapping
  tex.anisotropy=8
  tex.generateMipmaps=true
  tex.magFilter=T.LinearFilter
  tex.minFilter=T.LinearMipmapLinearFilter
  tex.needsUpdate=true
  return tex
}

// Re-sample the repair channel at a different scale. Break up repetition
// with a coarse mask from the independent hydrology map. Wet and dry must
// share the same patch positions, including during a weather transition.
export const stoneShader=`
  uniform sampler2D pavement;
  vec4 pavementSample(vec2 lane,float survey){
    vec4 chips=texture2D(pavement,lane*.52);
    float seal=texture2D(pavement,lane*vec2(.057,.046)).a;
    float old=texture2D(film,lane*vec2(.019,.027)).b;
    float mask=smoothstep(.36,.66,old+.58*(survey-.45));
    return vec4(chips.rg-.5,chips.b-.42,seal*mask);
  }
`
