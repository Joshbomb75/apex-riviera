import * as T from 'three'
import {fittings} from './fittings.js'
import {tyreService,wingService} from './damage.js'

// Stations increase towards the pit exit. The wheel hubs and detached
// sets in car.js share this datum at the 20 m stop mark.
const halfWidth=.225, halfLength=.410
const station=24.66, span=1.06, depth=.55
const rows=[]
for(const [hub,offset] of [[18.145,1.261],[21.63,1.299]]){
  for(const flow of [-1,1])rows.push({s:hub+flow,offset,incoming:flow>0})
}

// Each pair of wells fits inside a single two-metre apron strip.
// Interpolate the original UVs at every cut, including in the rain.
export function apronStrip(apron,point,s){
  function panel(x,y,a,b){
    apron.quad(point(x,0,a),point(y,0,a),point(y,0,b),point(x,0,b),
      0xbfc7ce,1+(x-9)/18,a/18,1+(y-9)/18,b/18)
  }
  if(s===24){
    const a=station-depth,b=station+depth
    panel(9,16.55,s,a)
    panel(9,14.5-span,a,b)
    panel(14.5+span,16.55,a,b)
    panel(9,16.55,b,s+2)
    return
  }
  const row=rows.find(r=>r.s>s&&r.s<s+2)
  if(!row)return panel(9,16.55,s,s+2)
  const a=row.s-halfLength,b=row.s+halfLength
  const left=14.5-row.offset,right=14.5+row.offset
  panel(9,16.55,s,a)
  panel(9,left-halfWidth,a,b)
  panel(left+halfWidth,right-halfWidth,a,b)
  panel(right+halfWidth,16.55,a,b)
  panel(9,16.55,b,s+2)
}

function shaft(){
  const {box,finish}=fittings()
  const dark=0x121923
  box(0,-.828,0,.49,.016,.86,dark)
  for(const side of [-1,1]){
    box(side*.235,-.42,0,.02,.8,.82,dark)
    box(0,-.413,side*.42,.49,.82,.02,dark)
    box(side*.227,-.418,0,.009,.79,.074,0x61727f)
    // Recess the pocket rims below the overlapping apron.
    box(side*.34,-.025,0,.23,.01,.82,0x1c2731)
    box(side*.46,-.018,0,.01,.03,.82,dark)
    box(0,-.015,side*.428,.92,.024,.018,dark)
  }
  return finish()
}

function shutter(){
  const {box,finish}=fittings()
  box(0,-.0065,0,.225,.009,.82,0x23313e)
  for(let i=-2;i<=2;i++){
    box(.018,-.001,i*.164,.186,.002,.151,0x54687a)
    box(-.097,-.001,i*.164,.028,.002,.151,0x758492)
  }
  return finish()
}

function platform(){
  const {box,finish}=fittings()
  box(0,-.022,0,.44,.028,.808,0x24303e)
  for(let i=-4;i<=4;i++){
    box(0,-.004,i*.088,.438,.008,.081,0x8594a0)
  }
  return finish()
}

function wingWell(){
  const {box,finish}=fittings()
  const steel=0x151e26
  box(0,-1.09,0,2.16,.02,1.14,steel)
  for(const side of [-1,1]){
    box(side*(span+.01),-.55,0,.02,1.06,1.1,steel)
    box(0,-.55,side*(depth+.01),2.16,1.06,.02,steel)
    box(side*1.044,-.55,0,.025,1.06,.14,0x637685)
  }
  return finish()
}

// The two longitudinal pads meet the rigid centre of each front wing.
function cradle(){
  const {box,finish}=fittings()
  box(0,-.023,0,1.98,.046,1.036,0x182330)
  for(let i=-4;i<=4;i++)box(0,-.001,i*.11,1.95,.004,.085,0x455365)
  for(const side of [-1,1]){
    box(.31*side,.089,-.08,.048,.178,.04,0x9dacb3)
    box(.31*side,.18655,-.08,.032,.016,.015,0x182230,-.31)
    box(.983*side,-.008,0,.014,.018,1.02,0x9aa3b2)
  }
  return finish()
}

// Every part is placed from the recorded clock. Fully enclosing the
// openings avoids showing sky or terrain below a dropped wheel in replay.
export function serviceDeck(road,material){
  const pose=new T.Object3D()
  function pool(geometry,name,n){
    const mesh=new T.InstancedMesh(geometry,material,n)
    mesh.name=name
    mesh.receiveShadow=true
    mesh.boundingSphere=new T.Sphere(new T.Vector3(14.5,3.59,-20),3.8)
    road.add(mesh)
    return mesh
  }
  const wells=pool(shaft(),'Tyre wells',8)
  const leaves=pool(shutter(),'Bay shutters',18)
  const trays=pool(platform(),'Wheel trays',8)
  const piston=fittings()
  piston.pipe([0,0,0],[0,1,0],.083,0x728492)
  const posts=pool(piston.finish(),'Lift rams',9)
  const throat=pool(wingWell(),'Wing well',1)
  const rack=pool(cradle(),'Wing cradle',1)
  for(const mesh of [leaves,posts,throat,rack]){
    mesh.boundingSphere=new T.Sphere(new T.Vector3(14.5,3.82,-21.3),5.2)
  }
  const moving=[leaves,trays,posts,rack]
  for(const m of moving)m.instanceMatrix.setUsage(T.DynamicDrawUsage)
  function put(m,i,x,h,s,yaw=0,height=1,width=1,length=1){
    pose.position.set(x,4+h,-s)
    pose.rotation.y=yaw
    pose.scale.set(width,height,length)
    pose.updateMatrix()
    m.setMatrixAt(i,pose.matrix)
  }
  const spent=new T.Color(0xffa957),fresh=new T.Color(0x7dffdf)
  function cassette(wing){
    const gap=wing?.door??0
    const top=-.79+(wing?.tray??0)
    const lower=-.006*Math.min(1,gap*10)
    const slide=(depth+.004)*Math.max(0,(gap-.1)/.9)
    for(const side of [-1,1]){
      put(leaves,side<0?16:17,14.5,lower,station+side*(depth/2+slide),
        side*Math.PI/2,1,depth/.225,span/.41)
    }
    throat.visible=rack.visible=gap>0
    put(rack,0,14.5,top,station)
    rack.setColorAt(0,wing?.fresh?fresh:spent)
    rack.instanceColor.needsUpdate=true
    put(posts,8,14.5,-1.08,station,0,1.034+top)
  }
  let last,lastWing
  return cars=>{
    const car=cars.find(c=>c.pitPhase==='service')
    const job=tyreService(car?.serviceLeft)
    const wing=car?.wingChange?wingService(car.serviceLeft):null
    if(!job&&!wing&&last===null&&lastWing===null)return
    if(lastWing===undefined)put(throat,0,14.5,0,station)
    if(wing||lastWing!==null)cassette(wing)
    lastWing=wing
    let i=0
    for(const {s,offset,incoming} of rows){
      const gap=job?(incoming?job.freshDoor:job.usedDoor):0
      const top=-.75*(1-(job?(incoming?job.freshTray:job.usedTray):0))
      const lower=-.006*Math.min(1,gap*10)
      const slide=.228*Math.max(0,(gap-.1)/.9)
      for(const side of [-1,1]){
        const x=14.5+side*offset
        if(last===undefined)put(wells,i,x,0,s)
        put(trays,i,x,top,s)
        put(posts,i,x,-.82,s,0,.784+top)
        put(leaves,i*2,x+.1125+slide,lower,s)
        put(leaves,i*2+1,x-.1125-slide,lower,s,Math.PI)
        i++
      }
    }
    for(const mesh of moving)mesh.instanceMatrix.needsUpdate=true
    last=job
  }
}
