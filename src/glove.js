// Steering wheel coordinates, in mm. Sweep the tailored panels on the
// right hand once and mirror them for the left. The tuft, seam and rubber
// palm all share a surface, even on an articulated fingertip.
const thumb=[
  // x, y, z, half width, half depth
  [155, -5, 36, 13.8, 11.3], [145, 1, 36, 13.4, 11.8],
  [136, 10, 34, 11.6, 10.6], [129, 18, 31, 10.9, 9.8],
  [124, 24, 26, 10.4, 9.5], [122.5, 27, 20, 9.9, 9],
  [122.5, 28, 15, 9.6, 8.9],
]
const index=[
  [165, 36, -5, 10.9, 10.5], [167, 37, -21, 10.6, 10],
  [161, 38, -37, 10.3, 10.1], [150, 40, -46, 10, 9.6],
  [137, 41, -48, 9.8, 9.5], [126, 42, -47.7, 9.6, 9.2],
  [114, 42, -47.2, 9.3, 9.1],
]
function wrapped(y,offset,r){
  return [[165,y+1,-6,r,r],[165,y,-16,r,r-.25],
    [157-offset*.6,y,-24,r-.1,r-.2],[146-offset,y-1,-26,r-.3,r-.4],
    [133-offset,y-2,-21,r-.5,r-.7],[127-offset,y-3,-12,r-.7,r-1],
    [126-offset,y-3,-6,r-1,r-1.3]]
}
const patterns={thumb,index,middle:wrapped(14,0,10.7),ring:wrapped(-8,1,10.3),little:wrapped(-29,5,9.55)}

const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]]
const unit=(a)=>{const length=Math.hypot(...a);return a.map(x=>x/length)}
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a]
const ease=x=>x<=0?0:x>=1?1:x*x*(3-2*x)

// Smooth flexion across the joint. The fingertip lies on the rear face
// of the blade and follows the same 51 mm pivot as the actual paddle.
export const paddleAngle=.137
function motion(kind,u,[x,y,z]){
  if(kind==='index'){
    const weight=ease((u-.12)/.50)
    const a=-paddleAngle*weight,c=Math.cos(a)-1,s=Math.sin(a)
    return [(x-51)*c+(z+37)*s,0,(z+37)*c-(x-51)*s]
  }
  if(kind==='thumb'){
    const weight=ease((u-.19)/.76)
    return [1.6*weight,-.7*weight,-.75*weight]
  }
  const weight=ease(u)*1.55
  const a=(u-.62)*Math.PI
  return [weight*Math.sin(a),-.28*weight,weight*Math.cos(a)]
}

function sample(path,f){
  const i=Math.min(path.length-2,Math.floor(f)),t=f-i
  const b=path[i],c=path[i+1],a=path[i-1]??b,d=path[i+2]??c
  return b.map((x,k)=>x+.5*t*((c[k]-a[k])+t*(2*a[k]-5*x+4*c[k]-d[k]+
    t*(-a[k]+3*x-3*c[k]+d[k]))))
}

// A complete rounded fingertip replaces the open tube and oversized
// ball pad. Axis and length remain continuous at the last knuckle.
export function glovePanel(kind){
  const path=patterns[kind],isThumb=kind==='thumb'
  const origin=path[0].slice(0,3)
  const side=isThumb?[-.74,-.67,0]:[0,1,0]
  const steps=24,cap=5,sides=32,stride=sides+1
  const position=[],normal=[],uv=[],index=[],flex=[],fabric=[]
  for(let i=0;i<=steps+cap;i++){
    const u=Math.min(1,i/steps),f=u*(path.length-1)
    const center=sample(path,f)
    // Average the direction across a bend so the padded inside of a
    // tightly curled finger does not fold through the adjacent section.
    const axis=unit(sub(sample(path,Math.min(f+.72,path.length-1)),sample(path,Math.max(0,f-.72))))
    const depth=unit(cross(axis,side)),width=cross(depth,axis)
    const arc=Math.max(0,i-steps)*Math.PI/(2*cap)
    const domed=Math.cos(arc),end=Math.sin(arc)
    // Recess the folding gussets, then raise the twin sewn edges on the
    // outer panel. Tint accents are indexed into the player's livery.
    const fold=i===10||i===17
    for(let j=0;j<=sides;j++){
      const a=j*2*Math.PI/sides,across=Math.cos(a),along=Math.sin(a)
      const accent=(j===4||j===12)&&i>4&&i<steps-1
      const stitch=j===6&&i%3===1&&i>5&&i<steps-2
      const trim=i===19&&along>.4&&isThumb
      const lift=((accent ? .42 : stitch ? .23 : 0)-(fold ? .62 : 0))*domed
      const w=(center[3]+lift)*across*domed,d=(center[4]+lift)*along*domed
      const p=[0,1,2].map(k=>center[k]+w*width[k]+d*depth[k]+axis[k]*end*center[4])
      const n=unit([0,1,2].map(k=>width[k]*across*domed*center[4]/center[3]+
        depth[k]*along*domed+axis[k]*end))
      position.push(...sub(p,origin))
      normal.push(...n)
      flex.push(...motion(kind,u,p))
      uv.push(j/sides*.62,i/(steps+cap)*.78)
      fabric.push(accent?1:stitch||trim?2:fold?3:along<0?4:i>18?5:i<8?6:0)
      if(i&&j){
        const k=i*stride+j
        index.push(k-stride-1,k-stride,k)
        if(i!==steps+cap)index.push(k-stride-1,k,k-1)
      }
    }
  }
  return {origin,position,normal,flex,uv,fabric,index}
}
