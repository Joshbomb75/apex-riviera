import * as THREE from 'three'
import {tyreService,wingService} from './damage.js'
import {crewKit} from './pit-kit.js'

const V=THREE.Vector3
const {max}=Math

// Four pairs at the wheels, two jacks and two wing fitters.
// Keep the rig stateless across replays and service queue changes.
export function buildCrew(scene) {
  const black=0x11202e,rubber=0x151719,metal=0x99aabb
  const tools=new THREE.MeshStandardMaterial({roughness:.52,metalness:.23})
  const cloth=new THREE.MeshStandardMaterial({roughness:.72,vertexColors:true})
  const shell=new THREE.MeshStandardMaterial({roughness:.29,metalness:.18,vertexColors:true})
  function pool(geometry,material,name,count){
    const mesh=new THREE.InstancedMesh(geometry,material,count)
    mesh.name=name
    mesh.castShadow=mesh.receiveShadow=true
    mesh.position.set(14.5,4.01,-20)
    mesh.boundingSphere=new THREE.Sphere(new V(0,1,0),7)
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    scene.add(mesh)
    return mesh
  }
  const gear=crewKit()
  const heads=pool(gear.helmet,shell,'Pit crew',12)
  const suits=pool(gear.jacket,cloth,'Crew jackets',12)
  const shoes=pool(gear.boot,cloth,'Crew boots',24)
  const hands=pool(gear.glove,cloth,'Crew gloves',24)
  const upper=pool(gear.arm,cloth,'Crew sleeves',24)
  const lower=pool(gear.cuff,cloth,'Crew cuffs',24)
  const knees=pool(gear.thigh,cloth,'Crew knees',24)
  const shins=pool(gear.shin,cloth,'Crew shins',24)
  const rods=pool(new THREE.CylinderGeometry(1,1,1,12),tools,'Crew equipment',32)
  const carts=pool(gear.trolley,shell,'Pit trolleys',2)
  const supports=pool(new THREE.BoxGeometry(),tools,'Jack supports',6)
  const kit=[heads,suits,shoes,hands,upper,lower,knees,shins,rods,carts,supports]
  const matrix=new THREE.Matrix4(),q=new THREE.Quaternion(),aim=new THREE.Euler()
  const pos=new V(),dir=new V(),size=new V(),up=new V(0,1,0)
  const tint=new THREE.Color()
  function put(mesh,position){
    matrix.compose(position,q,size)
    mesh.setMatrixAt(mesh.count++,matrix)
  }
  function piece(mesh,position,yaw,pitch=0,height=1){
    q.setFromEuler(aim.set(0,yaw,pitch,'YZX'))
    size.set(1,height,1)
    put(mesh,position)
  }
  function link(mesh,a,b){
    dir.subVectors(b,a)
    size.set(1,dir.length(),1)
    q.setFromUnitVectors(up,dir.normalize())
    put(mesh,a)
  }
  function rod(a,b,r,c){
    dir.subVectors(b,a)
    size.set(r,dir.length(),r)
    q.setFromUnitVectors(up,dir.normalize())
    pos.lerpVectors(a,b,.5)
    rods.setColorAt(rods.count,tint.setHex(c))
    put(rods,pos)
  }
  const across=new V(1,0,0)
  function steel(at,width,height,depth,color){
    size.set(width,height,depth)
    supports.setColorAt(supports.count,tint.setHex(color))
    put(supports,at)
  }
  function trolley(at,dz,grip,reach,model){
    // Centre behind the wheel wells, slide in low, then raise the saddle.
    // Running this backwards drops it clear before it passes the wing.
    const {smoothstep}=THREE.MathUtils
    const offset=1.48*dz*smoothstep(reach,0,.62)
    const fork=.69+.63*smoothstep(reach,.35,.76)
    const base=at(fork,.064,offset),pin=at(fork-.041,.123,offset)
    piece(carts,at(fork,0,offset),dz>0?0:Math.PI)
    rod(grip,pin,.028,metal)
    rod(pin,pin.clone().lerp(grip,.35),.045,0xea611d)
    rod(at(fork,.064,offset-.12),at(fork,.064,offset+.12),.028,black)

    const slide=smoothstep(reach,.62,.83),lift=smoothstep(reach,.83,.97)
    const tip=at(fork+.166,.025,offset)
    let slope=0
    if(slide){
      const nose=model.userData.nosePickup
      slope=dz>0?nose.slope:0
      // Front monocoque and flat rear lamp housing, in current model space.
      const seat=new V(0,dz>0?nose.height:.239,dz>0?-2:2.487)
        .applyQuaternion(model.quaternion).add(model.position).sub(carts.position)
      tip.x+=(seat.x-tip.x)*slide
      tip.z+=(seat.z-tip.z)*slide
      tip.y+=(seat.y-.001-tip.y)*lift
    }
    const run=tip.z-base.z,dx=tip.x-base.x
    q.setFromAxisAngle(up,Math.atan2(dx,run))
    steel(new V((tip.x+base.x)/2,.005,(tip.z+base.z)/2),.104,.016,Math.hypot(dx,run)+.024,metal)
    const stem=tip.y-.017
    steel(new V(tip.x,.013+stem/2,tip.z),.052,stem,.012,0xf39a2d)
    q.identity()
    if(lift){
      q.setFromAxisAngle(across,-Math.atan(slope)).premultiply(model.quaternion)
      q.slerp(new THREE.Quaternion(),1-lift)
    }
    steel(tip.add(new V(0,-.004,0).applyQuaternion(q)),.07,.008,.018,rubber)
  }
  // Local coordinates are depth toward the vehicle, height and shoulder
  // offset. The wheel crews kneel while the jack operators lean forward.
  function mechanic(x,z,dx,dz,crouch,reach,jack,wing,hub,helper,job,seat=0,tyre=null){
    const at=(d,h,w=0)=>new V(x+d*dx-w*dz,h,z+d*dz+w*dx)
    const hip=.88-.42*crouch, shoulder=hip+.47-.09*crouch
    const lean=.06+.18*crouch-.028*(job?.guide??0)+.074*seat*(1-(job?.guide??0))
    const yaw=-Math.atan2(dz,dx)
    const angle=-Math.atan2(lean,shoulder-hip)
    piece(suits,at(0,hip),yaw,angle,Math.hypot(lean,shoulder-hip)/.44)
    const watching=job?.guide??0
    const turn=hub==null?(jack?-.34*dz*reach:0):-dx*(helper?.63:.36)*watching*((job?.roll??0)-.25)
    const pitch=jack?.18+.34*reach:wing?.35+.28*reach:.16+.27*crouch+.10*reach
    piece(heads,at(lean+.023,shoulder+.183),yaw+turn,-pitch)
    // The handle must pass above the adjacent mechanic’s forearm.
    const park=hub!=null&&!helper?(1-reach)*(job?.kneel??0):0
    const lift=jack?.70-.26*reach:.85-.50*reach+.35*park
    const push=jack?.51+.07*reach:.36+.225*reach
    const holster=jack?dz*.21*reach:wing||helper?0:-dx*.30*(1-reach**3)
    // A short pickup handle bridges the two gloves to the rigid flap.
    // Keep it in the fitters' hands when the lift takes the load.
    let handle
    if(wing){
      handle=at(.26,1.054)
      if(reach){
        const contact=wing.tip.clone()
        contact.y+=.17+wing.drop
        contact.z-=.14
        handle.lerp(contact,reach)
      }
      const joint=handle.clone()
      joint.z+=.14
      const bottom=joint.clone()
      bottom.y-=.17
      rod(handle.clone().addScaledVector(across,-.15),handle.clone().addScaledVector(across,.15),.023,black)
      rod(handle,joint,.018,metal)
      rod(joint,bottom,.014,0xfa8f26)
    }
    for(const side of [-1,1]){
      const leg=.124*side
      const foot=leg+(hub==null?0:(hub+(helper?-.65:.21)-z)*dx)
      const knee=at(.115+((jack||wing)?.205:.061)*crouch,.466-.34*crouch,foot)
      const ankle=at(-.10,.099,foot)
      if(wing){
        // Walk the assembly back to the well in five alternating steps.
        // Both feet start and end together. Use distance, so scrubbing
        // through the repair in either direction needs no gait state.
        const step=THREE.MathUtils.clamp(-wing.z/2.34,0,1)*5
        const lead=side>0?1:0
        const from=2*Math.floor((step-lead)/2)+lead
        const a=max(0,from),b=Math.min(5,from+2)
        const walk=a===b?0:THREE.MathUtils.smoothstep(step,a+(a ? .42 : 0),b-(b<5 ? .42 : 0))
        const offset=(step-a-(b-a)*walk)*2.34/5
        const height=.074*4*walk*(1-walk)
        ankle.z+=offset
        ankle.y+=height
        const socket=at(0,hip,leg)
        const legAxis=ankle.clone().sub(socket)
        const d2=legAxis.lengthSq()
        const bend=new V(-side*(.045+.41*Math.min(1,2*crouch)),0,1)
        bend.addScaledVector(legAxis,-legAxis.dot(bend)/d2).normalize()
        knee.lerpVectors(socket,ankle,.5).addScaledVector(bend,Math.sqrt(max(0,.4**2-d2/4)))
      }
      link(knees,at(0,hip,leg),knee)
      link(shins,knee,ankle)
      piece(shoes,ankle,yaw)
      const clavicle=at(lean,shoulder-.01,.178*side)
      const elbow=at(lean+.034,.5*(shoulder+lift),.228*side)
      // Guide each rolling wheel at the shoulder. Keep the wrench raised
      // on the other side of the gunner until the fresh wheel is seated.
      // Bring the free hand forward beside the visor. Raising both
      // hands with the wrench would fold the elbow through the helmet.
      const brace=side*dx>0?park:0
      const hand=wing?handle.clone().addScaledVector(across,-.09*side):
        at(push+.124*brace,lift-.30*brace,.09*side+holster+.30*dx*brace)
      // Keep the leading hand on the upper shoulder during the push.
      const press=helper&&side*dx>0?seat:0
      const guiding=max(press,job?.guide??0)
      if(guiding&&(helper||side*dx>0)){
        const slide=press?1-job.install:0
        const contact=helper?.04+side*dx*.105-.28*slide:.065-.15*job.roll
        const shoulderZ=contact-(helper?1:0)
        // Follow the tread curvature under the glove's 52 mm palm.
        const rim=max(0,Math.abs(contact)-.026)
        const grip=.409+Math.sqrt(.36**2-rim**2)
        const goal=new V(-dx*1.37,grip,hub+job.roll+shoulderZ)
        if(press){
          // Follow the fresh set in world space. Project up onto the
          // wheel plane to keep camber and suspension, ignoring spin.
          const offset=(hub<0?.071:.109)+.04*slide
          tyre.localToWorld(goal.set(-dx*offset,0,0)).sub(hands.position)
          const axis=new V(-dx,0,0).transformDirection(tyre.matrixWorld)
          const top=up.clone().addScaledVector(axis,-axis.y).normalize()
          // Settle the palm into the facets on the lower-detail rival.
          goal.addScaledVector(top,grip-.35-.001*slide).addScaledVector(axis.cross(top),-dx*contact)
        }
        hand.lerp(goal,guiding)
        // Lift away from the tread before drawing the arm back.
        hand.y+=.12*guiding*(1-guiding)
      }
      if(wing){
        // Two equal links fold outwards, independent of seek direction.
        const arm=hand.clone().sub(clavicle),d2=arm.lengthSq()
        const bend=new V(-side,-.4,-.25)
        bend.addScaledVector(arm,-arm.dot(bend)/d2).normalize()
        elbow.lerpVectors(clavicle,hand,.5).addScaledVector(bend,Math.sqrt(max(0,.34**2-d2/4)))
      }else if(hub!=null){
        // Fold the elbow away from the roller lane. Both links keep
        // their length as the hand moves from the gun to the tread.
        const arm=hand.clone().sub(clavicle)
        // A displaced chassis must never pull the arm beyond its reach.
        if(press&&arm.lengthSq()>.64**2)hand.copy(clavicle).add(arm.setLength(.64))
        const d2=arm.lengthSq()
        const folding=side*dx>0?job?.guide??0:0
        const bend=new V(-.35*dx,helper?.18:-.55+1.29*folding,1.2*side*dx)
        bend.addScaledVector(arm,-arm.dot(bend)/d2).normalize()
        elbow.lerpVectors(clavicle,hand,.5).addScaledVector(bend,Math.sqrt(max(0,.32**2-d2/4)))
      }
      link(upper,clavicle,elbow)
      link(lower,elbow,hand)
      piece(hands,hand,yaw+(side<0?Math.PI:0),-side*.26)
    }
    if(wing||helper)return
    if(jack){
      rod(at(push,lift,holster-.2),at(push,lift,holster+.2),.026,black)
      trolley(at,dz,at(push,lift,holster),reach,jack.model)
    }else{
      rod(at(push-.1,lift,holster),at(push+.13,lift,holster),.083,rubber)
      rod(at(push+.13,lift,holster),at(push+.205,lift,holster),.041,metal)
      rod(at(push,lift,holster),at(push-.05,lift-.136,holster),.036,black)
    }
  }
  function aligned(model){
    if(!model?.visible||!model.userData.nosePickup)return false
    const {x,y,z}=pos.subVectors(model.position,carts.position)
    const r=model.quaternion
    // Compression and damage can lower a centred car by 20 mm. Check
    // horizontal alignment separately and leave room for the folded
    // saddle beneath the leading edge even when the nose pitches down.
    const front=y+dir.set(0,0,-2.76).applyQuaternion(r).y
    return x*x+z*z<.01**2&&Math.abs(y)<.022&&front>-.03&&
      Math.abs(r.w)>.99998&&Math.abs(r.lengthSq()-1)<1e-6
  }
  // A seek uses the same service clock as the wheels. Holding a rounded
  // display frame here can leave the hands behind during a slow replay.
  let idle=false
  return (cars,models)=>{
    const index=cars.findIndex(c=>c.pitPhase==='service')
    const car=cars[index],model=models?.[index]
    if(idle&&!car)return
    // Identical service clocks can belong to different cars or poses.
    idle=!car
    for(const mesh of kit)mesh.count=0
    const wing=car?.wingChange?wingService(car.serviceLeft):null
    const job=car?tyreService(car.serviceLeft):null
    const stance=job?.kneel??0, reach=job?.tool??0
    const parked=job&&car.speed===0&&aligned(model)
    const jack=parked?job.jack:0
    // Keep both bodies together while the fitter seats the tyre.
    // Clear the hub before the gun returns. Always use the seek clock.
    const fitting=job?.roll===1&&car.speed===0&&model?.visible&&typeof model.userData?.serviceWheel==='function'&&
      model.position.distanceToSquared(hands.position)<.03**2&&Math.abs(model.quaternion.w)>.9999
    const seat=fitting?THREE.MathUtils.smoothstep(car.serviceLeft,.34,.53):0
    const leanBack=fitting?THREE.MathUtils.smoothstep(car.serviceLeft,.33,.62):0
    const step=.42*(job?.roll??0)*max(job?.guide??0,leanBack)
    for(const side of [-1,1]){
      for(const axle of [-1.63,1.855]){
        mechanic(side*1.8,axle+step,-side,0,.86+.14*stance,reach,false,null,axle,false,job)
        const tyre=seat?model.userData.serviceWheel(axle<0,side):null
        mechanic(side*1.8,axle-.86+step,-side,0,.55+.27*stance,0,false,null,axle,true,job,seat,tyre)
      }
      mechanic(1.48,side*4.38,0,-side,jack*.76,jack,{model})
    }
    // Keep the wing crew off the jack line during the wheel exchange.
    // Append after the other stations so their indices never change.
    {
      const duty=wing??{reach:0,z:0,lift:0,drop:0}
      const handsOn=duty.reach
      for(const side of [-1,1]){
        const toward=handsOn*(1-.44*duty.lift)
        const lane=.415+(1-handsOn)*(duty.lift ? .12 : .90)
        const tip=new V(.39*side,.1248+.27*duty.lift-duty.drop,-2.60+duty.z)
        if(handsOn&&model?.userData?.wingPickup&&model.position.distanceToSquared(hands.position)<.03**2){
          model.userData.wingPickup(side,tip).sub(hands.position)
        }
        mechanic(side*lane,-3.22+duty.z-.04*(1-handsOn),0,1,toward,handsOn,false,{tip,drop:duty.drop,z:duty.z})
      }
    }
    for(const mesh of kit)mesh.instanceMatrix.needsUpdate=true
    rods.instanceColor.needsUpdate=true
    supports.instanceColor.needsUpdate=true
  }
}
