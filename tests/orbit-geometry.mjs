import test from 'node:test'
import assert from 'node:assert/strict'
import {
  bank,curvature,dock,flightBends,gates,launch,length,locate,radius,reference,
  ring,sample,spinRate,stationBends,touchdown,turnIn,turnOut
} from '../src/orbit/course.js'

const {PI,abs,cos,hypot,sin}=Math
const near=(a,b,e=1e-7)=>assert.ok(abs(a-b)<e,a+' vs '+b)

// Straight length, signed radius and turn in degrees, measured from
// release. Test both sides of every tangent, including the split at G2.
const bends=[
  [439,340,18],[82,-337,-74],[391,338.82062967507653,228],
  [72,-335,-60],[88,338,68]
]

test('Earthrise closes at the grid with unit tangents and signed bend radii',()=>{
  // Measure the actual world ribbon. A gap, fold or hidden overlap at a join
  // can otherwise leave the nominal lap length and gate order unchanged.
  let metres=0,a=sample(0)
  const steps=Math.ceil(length*4)
  for(let i=1;i<=steps;i++){
    const s=i*length/steps,b=sample(s),ds=length/steps
    const dx=b.x-a.x,dz=b.z-a.z
    metres+=hypot(dx,dz)
    near(dx/ds,-sin(a.yaw),.001)
    near(dz/ds,-cos(a.yaw),.001)
    near(b.curvature,curvature(s))
    if(a.curvature===b.curvature)near(sin(a.yaw-b.yaw)/ds,a.curvature,1e-8)
    a=b
  }
  near(metres,length,.001)
  near(length,6792.14648205)
  for(const {start,end,radius:r} of stationBends){
    for(let s=start+.01;s<end;s++)near(curvature(s),1/r)
  }
})

test('the complete flight envelope projects onto its own metre and lane',()=>{
  function check(s,x){
    const f=sample(s)
    const q=locate(f.x+x*cos(f.yaw),f.z-x*sin(f.yaw))
    near(q.s,s)
    near(q.x,x)
  }
  // Straddle the normals where floating point error used to reject
  // both adjoining parts and project the car onto the opposite straight.
  const joins=[gates[1].s]
  let p=launch
  for(const [gap,r,degrees] of bends){
    p+=gap
    joins.push(p)
    p+=r*(degrees*PI/180)
    joins.push(p)
  }
  for(const join of joins){
    for(const ds of [-1e-9,0,1e-9]){
      for(let x=-105;x<=105;x+=.25)check(join+ds,x)
    }
  }
  for(let s=launch-10;s<dock+135;s+=.75){
    for(const x of [-106,-105,-40,-8,0,8,40,105,106])check(s,x)
  }
  // The inertial frame and the docking forecast use these world axes.
  for(let s=turnOut;s<ring;s++){
    const f=sample(s)
    near(f.x,2*radius)
    near(f.z,s-dock)
    near(f.yaw,-PI)
    near(f.curvature,0)
  }
})

test('the rising arc and three offset gates lead onto a straight final',()=>{
  assert.equal(flightBends.length,bends.length)
  let p=launch
  for(const [i,[gap,r,degrees]] of bends.entries()){
    for(let d=.5;d<gap;d++)near(curvature(p+d),0)
    p+=gap
    const span=r*(degrees*PI/180)
    near(flightBends[i].start,p)
    near(flightBends[i].end,p+span)
    near(flightBends[i].radius,r)
    for(let d=.5;d<span;d++)near(curvature(p+d),1/r)
    p+=span
  }
  near(flightBends[2].start,turnIn)
  near(p,turnOut)
  near(curvature(gates[0].s),-1/337)
  near((gates[1].s-turnIn)*curvature(turnIn),114*PI/180)
  assert.ok(dock-turnOut>750&&turnOut-turnIn>1000)
  assert.ok(gates[0].s<turnIn&&gates[1].s>turnIn&&gates[1].s<turnOut)
  assert.ok(gates[2].s>turnOut&&gates[2].s<dock-450)
  assert.ok(gates[1].y>100&&gates[1].y>2*gates[0].y&&gates[1].y>2*gates[2].y)
  for(const [i,g] of gates.entries()){
    assert.equal(g.radius,25)
    assert.ok((i===1?g.x:-g.x)>5)
    const f=sample(g.s),q=locate(f.x+g.x*cos(f.yaw),f.z-g.x*sin(f.yaw))
    near(q.s,g.s)
    near(q.x,reference(g.s).x)
    near(g.y,reference(g.s).y)
  }
  for(let s=launch;s<=touchdown;s++){
    const a=reference(s-1),b=reference(s),d=reference(s+1)
    // Estimate demand for the bend and climb at racing speed against
    // the jet limits, including frame rotation and the offset lane.
    const v=105,k=curvature(s),ds=v/(1-k*b.x)
    const lateral=(k*ds+2*spinRate)*v+ds**2*(a.x-2*b.x+d.x)
    assert.ok(abs(lateral)<1.2*(v*v/radius+2*spinRate*v))
    assert.ok(abs(ds**2*(a.y-2*b.y+d.y))<15)
    assert.ok(b.y>=0&&b.y<145)
  }
})

test('station banks into every turn and unwinds before the whole grid',()=>{
  assert.deepEqual(stationBends.map(b=>Math.sign(b.radius)),[-1,1,1])
  assert.equal(ring,stationBends[0].start)
  assert.ok(stationBends[2].start-stationBends[1].end>340)
  for(const [i,{start,end,radius:r}] of stationBends.entries()){
    assert.ok(start>(i?stationBends[i-1].end:dock+420))
    const centre=(start+end)/2
    for(let s=centre-4;s<=centre+4;s++)near(bank(s),Math.sign(r)*PI/18)
  }
  for(let s=dock;s<length;s+=.25){
    assert.ok(abs(bank(s+.25)-bank(s))/.25<.0044)
    assert.ok(abs(bank(s))<=PI/18+1e-8)
  }
  // Include wheelbases, rear overhangs and deck mesh before the stripe.
  for(let s=-80;s<=launch;s+=.5){
    const f=sample(s)
    near(f.x,0)
    near(f.z,launch-s)
    near(f.curvature,0)
    near(bank(s),0)
  }
})
