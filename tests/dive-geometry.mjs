import test from 'node:test'
import assert from 'node:assert/strict'
import {
  width,launch,landing,split,merge,hairpin,returnTurn,waterIn,waterOut,length,
  gates,distance,sample,reference,curvature,locate
} from '../src/dive/course.js'

const {PI,abs,atan2,cos,hypot,max,sin}=Math
const near=(a,b,tol=1e-7)=>assert.ok(abs(a-b)<tol,a+' vs '+b)
const start=535,end=landing-105
function world(s,r){
  const f=sample(s),{x,y}=reference(s,r)
  return {x:f.x+x*cos(f.yaw),y,z:f.z-x*sin(f.yaw)}
}

test('Borealis measures horizontal metres around the bend and rejoins the original slipways',()=>{
  near(length,4466.44729603)
  near(width,19)
  near(split,665)
  near(landing-merge,235)
  near(hairpin-landing,175)
  // Both waterlines, lips and the first hairpin stay in world space.
  for(const [s,z] of [[launch,-430],[landing,-1510],[hairpin,-1685],
    [waterIn,-waterIn],[waterOut,waterIn-1940],[start,-535],[end,-1405]]){
    const f=sample(s)
    near(f.x,0)
    near(f.z,z)
    near(f.yaw,0)
  }
  const steps=Math.ceil(length*4),ds=length/steps
  let metres=0,a=sample(0)
  for(let i=1;i<=steps;i++){
    const s=i*ds,b=sample(s),mid=sample(s-ds/2)
    const dx=b.x-a.x,dz=b.z-a.z
    metres+=hypot(dx,dz)
    near(dx/ds,-sin(mid.yaw),.0005)
    near(dz/ds,-cos(mid.yaw),.0005)
    near(mid.curvature,curvature(s-ds/2))
    if(s>launch&&s<landing)near((a.yaw-b.yaw)/ds,mid.curvature,1e-6)
    a=b
  }
  near(metres,length,.001)
  for(const join of [start,end]){
    near(curvature(join-.001),0)
    near(curvature(join+.001),0)
  }
})

test('Borealis projects both sides of the driving corridor back onto the same timing plane',()=>{
  function check(s,x){
    const f=sample(s),p=locate(f.x+x*cos(f.yaw),f.z-x*sin(f.yaw))
    assert.ok(p.s>=0&&p.s<length)
    near(distance(p.s-s+length/2),length/2)
    near(p.x,x)
    assert.ok(1-f.curvature*x>.35)
  }
  // Include scenery anchors beyond both lines and the full return road.
  for(let s=0;s<length;s+=1.5){
    for(const x of [-45,-32,-8,0,8,32,45])check(s,x)
  }
  for(const s of [0,launch,start,split,gates[1].s,merge,end,landing,hairpin,hairpin+75*PI,returnTurn]){
    for(const d of [-1e-8,0,1e-8])for(let x=-40;x<=40;x+=.5)check(s+d,x)
  }
})

test('both guides meet the correct gate centres and carry smooth lateral and depth commands',()=>{
  assert.deepEqual(gates.map(g=>g.s),[split,(split+merge)/2,merge])
  assert.deepEqual(gates.map(g=>g.radius),[13,7,13])
  assert.equal(gates[1].radius2,14)
  assert.deepEqual([gates[1].y,gates[1].y2],[-18,-50])
  for(const r of [1,2]){
    for(const g of gates){
      const deep=r===2&&g===gates[1],q=world(g.s,r),p=locate(q.x,q.z)
      near(p.s,g.s)
      near(p.x,deep?g.x2:g.x)
      near(q.y,deep?g.y2:g.y)
    }
    for(const s of [launch,split,merge,landing]){
      const f=reference(s,r)
      near(f.x,0)
      near(f.dx,0)
    }
    const h=.001
    for(let s=launch;s<landing;s+=.5){
      const a=reference(s-h,r),b=reference(s,r),c=reference(s+h,r)
      near((c.x-a.x)/(2*h),b.dx,1e-6)
      near((c.y-a.y)/(2*h),b.dy,2e-6)
      near(sample(s,r).pitch,Math.atan(b.dy))
      // Measure the offset length scale, including the rotation of the
      // common frame, against actual world positions a metre apart.
      const lo=world(s-.5,r),hi=world(s+.5,r)
      near(hypot(hi.x-lo.x,hi.z-lo.z),hypot(1-curvature(s)*b.x,b.dx),.00001)
    }
  }
})

test('Ice Slot turns in early and Current Channel sweeps wider before rejoining',()=>{
  const stats=[1,2].map(r=>{
    let a=world(split,r),metres=0,early=0,late=0,turnIn=0
    const steps=Math.ceil((merge-split)*4)
    for(let i=1;i<=steps;i++){
      const s=split+(merge-split)*i/steps,b=world(s,r)
      const angle=atan2(b.x-a.x,a.z-b.z)
      if(angle<early){early=angle;turnIn=s}
      late=max(late,angle)
      metres+=hypot(b.x-a.x,b.y-a.y,b.z-a.z)
      a=b
    }
    return {metres,early,late,turnIn}
  })
  const [ice,deep]=stats
  assert.ok(ice.early<-.7&&ice.late>.65)
  assert.ok(deep.early<ice.early&&deep.late>ice.late+.1)
  assert.ok(ice.turnIn+30<deep.turnIn&&deep.turnIn<gates[1].s-150)
  near(ice.metres,702.10,.01)
  near(deep.metres,734.42,.01)
  assert.ok(gates[1].x-gates[1].x2>20)
})

test('Borealis gate centres have a clear geometric approach in both channels',()=>{
  // Project the ray to each centre through the intervening timing planes.
  // The narrowest section should accommodate the ray from 100 m back.
  for(const r of [1,2])for(const g of gates){
    const first=world(g.s-100,r),end=world(g.s,r)
    const dx=end.x-first.x,dz=end.z-first.z
    for(let s=g.s-99;s<g.s;s++){
      const a=world(s,r),{yaw}=sample(s)
      const t=((a.x-first.x)*sin(yaw)+(a.z-first.z)*cos(yaw))/(dx*sin(yaw)+dz*cos(yaw))
      assert.ok(t>0&&t<1)
      const side=hypot(first.x+t*dx-a.x,first.z+t*dz-a.z)
      const height=first.y+t*(end.y-first.y)-a.y
      assert.ok(hypot(side,height)<(r===1?7:14))
    }
  }
})
