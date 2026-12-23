// A two-piece wheel. The grips stay in the gloves as the button panel
// folds under the dash. Wheel-local coordinates are in millimetres.
import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'

const {smoothstep:ease,clamp}=T.MathUtils
const steel=0x8795a4, black=0x090e14, graphite=0x192432, rubber=0x101823, brass=0xde9d47
const pearl=0xe6f4f5, aqua=0x39cecb
// Follow the nearly horizontal guide against the steep column rake.
const travel=105,rise=20
const tipColor={flight:brass,orbit:pearl,dive:aqua}
const gripNames={flight:['Throttle quadrant','Side stick'],orbit:['Thrust lever','Vector stick'],
  dive:['Port helm','Starboard helm']}
const V=(...values)=>new T.Vector3(...values)
function group(parent,name) {
  const node=new T.Group()
  node.name=name
  parent.add(node)
  return node
}

function colorize(geometry,tint) {
  const color=new T.Color(tint)
  const values=new Float32Array(3*geometry.attributes.position.count)
  for(let i=0;i<values.length;i+=3)color.toArray(values,i)
  geometry.setAttribute('color',new T.BufferAttribute(values,3))
  return geometry
}

// One batch per rigid part. Reuse the wheel's shader and light setup.
function solid(parent,name,metal,build) {
  const parts=[]
  const add=(geo,tint)=>parts.push(colorize(geo.index?geo.toNonIndexed():geo,tint))
  function plate(x,y,z,w,h,d,r,tint) {
    const u=w/2,v=h/2
    const cut=new T.Shape([[-u+r,-v],[u-r,-v],[u,-v+r],[u,v-r],
      [u-r,v],[-u+r,v],[-u,v-r],[-u,-v+r]].map(p=>new T.Vector2(...p)))
    const body=new T.ExtrudeGeometry(cut,{depth:d-.8,bevelThickness:.4,bevelSize:.4,bevelSegments:1})
    add(body.translate(x,y,z-d/2+.4),tint)
  }
  function button(x,y,z,r,d,tint,n=18) {
    add(new T.CylinderGeometry(r,r,d,n).rotateX(Math.PI/2).translate(x,y,z),tint)
  }
  function ring(x,y,z,r,h,tint,r2=r) {
    add(new T.CylinderGeometry(r,r2,h,20).translate(x,y,z),tint)
  }
  function bar(x,y,z,width,height,depth,tint,roll=0) {
    add(new T.BoxGeometry(width,height,depth).rotateZ(roll).translate(x,y,z),tint)
  }
  build({plate,button,ring,bar,add})
  const mesh=new T.Mesh(mergeGeometries(parts),metal)
  mesh.name=name
  parent.add(mesh)
  return mesh
}

function instruments(parent,metal,scheme) {
  // The existing glass, emissive texture and independent slip lamps are
  // untouched. The plate used to be their only backing.
  solid(parent,'Instrument binnacle',metal,({plate,button,bar})=>{
    plate(0,29,10,136,107,16,5,graphite)
    plate(0,-20,5,88,20,10,8,black)
    bar(0,-26,10,55,1,1,steel)
    plate(0,30,18.4,134,96,2.4,2,black)
    for(const s of [-1,1]){
      bar(66*s,30,19.7,.8,94,.7,steel)
      bar(0,30+s*47,19.7,132,.8,.7,steel)
      button(s*59,-21,18,2,1,steel,8)
      bar(s*29,-21,18,34,2,1,scheme.primary)
    }
    bar(0,-21,18.2,14,3.7,1,brass)
  })
}

// Sliding doors meet behind the glass, then cover the two rows of
// road switches. Both keep a small overlap with the instrument support.
function shutter(parent,metal,scheme,mode,side) {
  return solid(parent,side<0?'Left shutter':'Right shutter',metal,({plate,button,bar})=>{
    plate(28*side,10,0,56,110,4,12,black)
    plate(38*side,12,2,33,89,3,8,graphite)
    plate(37*side,13,4,25,80,2,6,rubber)
    bar(48*side,14,5,1,61,1,steel)
    bar(25*side,14,4,2,58,1,scheme.primary)
    // Three raked vents and a single bright line instead of six buttons.
    for(let i=-1;i<=1;i++){
      bar(36*side,13+14*i,5.3,17,7,1.5,black,.24*side)
      bar(36*side,15+14*i,6.2,17,2,1,steel,.24*side)
    }
    for(const y of [-19,45]){
      button(37*side,y,5.6,2.4,1.2,steel,8)
      button(37*side,y,6.4,1.4,1,black,6)
    }
    bar(27*side,-35,3,34,3,1,scheme.primary)
    bar(22*side,-35,4,13,2,1,tipColor[mode])
  })
}

// A ribbed power lever and a brass hat for flight, twin ceramic collars
// for orbit and a pair of sealed toggles on the diving yoke.
function head(parent,metal,scheme,mode,side) {
  const x=139*side
  return solid(parent,gripNames[mode][Number(side>0)]+' crown',metal,({plate,button,bar})=>{
    const color=tipColor[mode]
    plate(x,63,7,37,30,24,8,graphite)
    plate(x,63,19,37,28,8,7,scheme.primary)
    plate(x,63,23,35,26,5,6,black)
    // A hinge around the paddle tip keeps its contact plate with the grip.
    bar(133*side,54,-17,10,9,33,graphite)
    button(133*side,54,-31,6,4,steel,10)
    if(mode==='flight'&&side<0){
      plate(x,63,26,33,19,4,5,steel)
      plate(x,63,29,30,16,5,4,rubber)
      for(let i=-2;i<=2;i++)bar(x+5*i,63,32,2.6,14,2,i===0?brass:steel,.08)
    }else if(mode==='dive'){
      plate(x,63,26,32,20,4,6,steel)
      plate(x,63,28,29,17,3,5,black)
      bar(x,63,30,23,11,2,aqua)
      for(const d of [-1,1])bar(x+4*d,63,31.6,10,2.6,2,black,-d*side*.46)
    }else if(mode==='orbit'&&side<0){
      // A bidirectional throttle. The moving index follows forward and
      // retro thrust. The unpowered detent lines up with both silver ticks.
      plate(x,62,26,31,24,3,5,pearl)
      plate(x,62,28,27,22,3,4,rubber)
      bar(x,62,30,3,20,1,steel)
      for(const d of [-1,1]){
        bar(x+8*d,69,30,6,3,1,aqua)
        bar(x+9*d,62,30,5,2,1,steel)
        bar(x+8*d,55,30,6,3,1,brass)
      }
    }else{
      const dial=mode==='orbit'?x:133
      button(dial,63,26,mode==='orbit'?13:10.8,4,color,12)
      button(dial,63,28,mode==='orbit'?10.8:9.4,4,rubber,12)
      button(dial,63,30.4,7,2,color,8)
      if(mode==='flight'){
        for(const d of [-1,1])bar(dial+d*2.8,63,31.6,7.2,1.7,1,black,-d*.46)
        for(const d of [-1,1])bar(151,63+d*8,26,8,1,1,steel)
        button(151,63,27,5,3,graphite)
        button(151,63,29,4.1,2,scheme.trim,8)
      }else{
        bar(x,63,31.6,10,2,1,black)
        bar(x,63,31.6,2,10,1,black)
        for(const d of [-1,1])bar(x+15*d,63,26,2,14,2,aqua)
      }
    }
  })
}

// A telescoping arm brings a crown out from behind the instrument glass.
// The arm runs sideways before advancing, so the readouts stay clear.
// It backs into the dashboard once the crown is seated in the hand.
function transfer(parent,metal,scheme,mode,side,grip) {
  const crown=head(grip,metal,scheme,mode,side)
  const index=mode==='orbit'&&side<0?
    solid(crown,'Thrust index',metal,({bar})=>bar(-139,62,32,14,4,3,pearl)):null
  const arm=solid(parent,'Crown slide',metal,({bar,ring})=>{
    ring(0,.48,0,6,1,steel)
    ring(0,.15,0,9,.3,graphite)
    ring(0,.29,0,9,.05,brass)
    bar(0,.62,4.7,12,.49,3,graphite)
    bar(0,.62,6.4,3,.49,1,scheme.primary)
  })
  const target=V(),socket=V(40*side,44,-23),end=V(),up=V(0,1,0)
  const inverse=new T.Quaternion()
  return (u,power)=>{
    const across=ease(u,.38,.70),out=ease(u,.53,.79),home=ease(u,.79,1)
    target.set(139*side,66,0).applyQuaternion(grip.quaternion).add(grip.position)
    end.lerpVectors(socket,target,out)
    end.x=socket.x+(target.x-socket.x)*across
    // Travel above the index knuckle, then settle on the rubber collar.
    end.y=socket.y+(target.y-socket.y)*across+16*across*(1-out)
    crown.visible=across>0
    if(index)index.position.y=power*8
    crown.position.subVectors(end,target).applyQuaternion(inverse.copy(grip.quaternion).invert())
    crown.position.y+=4
    arm.position.copy(socket)
    end.sub(socket)
    arm.visible=across>0&&home<1
    arm.scale.y=Math.max(1,end.length()*(1-home))
    arm.quaternion.setFromUnitVectors(up,end.normalize())
  }
}

// The bottom bar of the diving yoke extends from a central drum.
// Guide its two distal joints to the live grips, including during return.
function yoke(parent,metal,scheme){
  const drum=solid(parent,'Helm drum',metal,({button,bar})=>{
    button(0,0,0,15,22,black)
    button(0,0,10,13,5,steel)
    button(0,0,14,11,4,graphite,12)
    for(const d of [-1,1])bar(6*d,0,16,7,2.5,1,aqua)
    bar(0,0,16,2,9,1,pearl)
  })
  const joints=[-1,1].map(side=>solid(parent,'Helm spar',metal,({bar,ring})=>{
    bar(0,.5,0,15,1,10,graphite)
    bar(0,.5,5.4,10,1,1.8,black)
    bar(0,.57,6.4,2,.68,1,aqua)
    ring(0,.19,0,10,.24,graphite)
    ring(0,.30,0,11,.025,steel)
    ring(0,.34,0,10,.032,scheme.primary)
    ring(0,.92,0,9,.15,steel)
  }))
  const stem=solid(parent,'Helm column',metal,({ring})=>{
    ring(0,.5,0,10,1,steel)
    ring(0,.3,0,13,.54,black)
  })
  const start=V(0,-34,-35),origin=V(0,-13,-20),up=V(0,1,0),a=V(),b=V(),axis=V()
  function link(arm,from,to){
    axis.subVectors(to,from)
    arm.position.copy(from)
    arm.scale.y=axis.length()
    arm.quaternion.setFromUnitVectors(up,axis.normalize())
  }
  return (u,tenons)=>{
    const extension=ease(u,.56,.92)
    parent.visible=extension>0
    a.addVectors(tenons[0],tenons[1]).multiplyScalar(.5)
    a.y+=23
    a.z+=2
    drum.position.lerpVectors(origin,a,ease(u,.56,.74))
    drum.position.z=origin.z+(a.z-origin.z)*ease(u,.65,.92)
    drum.rotation.z=Math.atan2(tenons[1].y-tenons[0].y,tenons[1].x-tenons[0].x)*extension
    link(stem,start,drum.position)
    for(let i=0;i<2;i++){
      b.lerpVectors(drum.position,tenons[i],.055+.945*extension)
      b.y-=13*extension
      link(joints[i],drum.position,b)
    }
  }
}

function mount(parent,metal,scheme,side) {
  const x=side*148,z=42
  solid(parent,side===1?'Gimbal cup':'Brace socket',metal,({ring,bar})=>{
    // Seat the collar in the curved knee bolster. A flat ring standing on
    // its high edge leaves daylight under the aft lip from the low seat.
    ring(x,-108,z,23.5,22,black,20.5)
    ring(x,-95,z,24,6,graphite,26)
    ring(x,-92,z,21,2,steel)
    ring(x,-91,z,19,2,black)
    ring(x,-89,z,14,4,graphite,17)
    bar(x,-94,z+24,18,1.8,2,scheme.primary)
    bar(x,-91,z+22,8,1.3,1.5,brass)
  })
  return solid(parent,side===1?'Rising piston':'Palm rest',metal,({ring})=>{
    ring(0,.5,0,7.5,1,steel)
    ring(0,.18,0,10,.40,black,13)
    ring(0,.33,0,10.2,.055,brass)
    ring(0,.73,0,9,.42,graphite)
    ring(0,.89,0,11,.09,brass)
  })
}

// Private choice for the next graphics construction. Never written to
// driver settings. A menu animation preference is independent of head motion.
let selected=false
export function setTransformingControls(value) {
  selected=value===true
}

export function transformingControls(mode,motion,recording) {
  if(!selected||motion!==1||!recording)return
  const reduced=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')
  if(reduced?.matches)return
  const flight=mode==='flight',dive=mode==='dive'
  return (rotor,scheme)=>{
    const metal=new T.MeshStandardMaterial({vertexColors:true,roughness:.42,metalness:.47})
    const fascia=group(rotor,'Retracting fascia')
    const originalRim=group(rotor,'Closed wheel')
    const rimBatch=new Map()
    const opened=[]
    function collect(parent,geo,tint,mat) {
      if(!rimBatch.has(parent))rimBatch.set(parent,new Map())
      const list=rimBatch.get(parent)
      if(!list.has(mat))list.set(mat,[])
      list.get(mat).push(colorize(geo.index?geo.toNonIndexed():geo,tint))
    }
    function stowedColumn(ink,mat) {
      collect(originalRim,new T.CylinderGeometry(26,26,148,24).rotateX(Math.PI/2).translate(0,0,-132),ink,mat)
    }
    function complete() {
      for(const [parent,batch] of rimBatch)for(const [mat,geos] of batch){
        const mesh=new T.Mesh(mergeGeometries(geos),mat)
        mesh.name=parent===display?'Lamp housing':parent===originalRim?'Stock grip assembly':'Released grip assembly'
        parent.add(mesh)
        if(parent!==originalRim&&parent!==display)opened.push(mesh)
      }
      rimBatch.clear()
      pose(null,0,0)
    }
    const display=group(rotor,'Instruments')
    const lampHousing=(geo,ink,mat)=>collect(display,geo,ink,mat)
    const binnacle=group(display,'Fixed instruments')
    instruments(binnacle,metal,scheme)
    const backbone=solid(rotor,'Instrument support',metal,({bar})=>bar(0,0,-.5,35,22,1,rubber))
    const shaft=solid(rotor,'Column sleeve',metal,({button})=>button(0,0,-.5,26,1,black,24))
    const grip=gripNames[mode].map(name=>group(rotor,name))
    const carrier=side=>grip[Number(side>0)]
    const doors=[-1,1].map(side=>shutter(rotor,metal,scheme,mode,side))
    const crowns=[-1,1].map(side=>transfer(rotor,metal,scheme,mode,side,carrier(side)))
    const mounts=group(rotor,'Sockets')
    const supports=[mount(mounts,metal,scheme,-1),mount(mounts,metal,scheme,1)]
    const sockets=[V(-148,-94,42),V(148,-94,42)]
    const joins=[V(-140,-50,0),V(140,-50,0)]
    const hinge=V(),up=V(0,1,0),axis=V(),tmp=V()
    const forward=V(0,0,-1),fore=V(0,0,-206)
    const helm=dive?yoke(group(rotor,'Diving yoke'),metal,scheme):null
    const tenons=[V(),V()]
    const blades=[]
    const sample=V(),seam=V()

    // Segment rows stay in their original wheel space when stowed. The
    // centre of the rubber rim, driver, index and trigger move as one part.
    function splitGrip(g,first,last,tint,mat,side) {
      collect(originalRim,g,tint,mat)
      const {radialSegments:segments,tubularSegments:n}=g.parameters
      const indices=g.index.array,stride=6*segments
      const index=indices.slice(first*stride,last*stride)
      const middle=g.clone().setIndex(new T.BufferAttribute(index,1))
      const rest=g.setIndex([...indices.slice(0,first*stride),...indices.slice(last*stride)])
      for(const [where,geo] of [[carrier(side),middle],[fascia,rest]]){
        collect(where,geo,tint,metal)
      }
      if(last===n)return
      // Close the two freshly exposed ends of the grip and both sockets.
      for(const i of [first,last]){
        seam.set(0,0,0)
        for(let j=0;j<segments;j++)seam.add(sample.fromBufferAttribute(g.attributes.position,i*(segments+1)+j))
        seam.multiplyScalar(1/segments)
        const tip=sample.copy(g.parameters.path.getTangentAt(i/n))
        if(i===last)tip.negate()
        for(const where of [carrier(side),fascia]){
          const cap=new T.CircleGeometry(15.9,segments)
          if(where!==fascia)cap.rotateY(Math.PI)
          cap.applyQuaternion(new T.Quaternion().setFromUnitVectors(V(0,0,1),tip))
          collect(where,cap.translate(...seam.toArray()),where===fascia?graphite:black,metal)
          if(where!==fascia){
            const lock=new T.CylinderGeometry(8,8,2,12).rotateX(Math.PI/2)
            lock.applyQuaternion(new T.Quaternion().setFromUnitVectors(V(0,0,1),tip))
            collect(where,lock.translate(...seam.toArray()),tipColor[mode],metal)
          }
        }
      }
    }

    // Keep the original index contact and flex. The inboard lever goes
    // home on the panel. The numbered tip slides down to clear the gate.
    function trigger(side,lever,bar,decal) {
      const profile=points=>new T.Shape(points.map(([x,y])=>new T.Vector2(side*x,y)))
      const shape=profile([[62,-24],[67,-28],[78,-26],[81,28],[60,28],[60,3]])
      for(const [x,y] of [[69,-13],[68,15]]){
        const hole=new T.Path()
        hole.absarc(side*x,y,3.9,0,Math.PI*2,true)
        shape.holes.push(hole)
      }
      function blade(path,name){
        const geo=new T.ExtrudeGeometry(path,{depth:3,curveSegments:8,bevelSegments:2,bevelSize:1.4,bevelThickness:1})
        const piece=new T.Mesh(geo,bar.material)
        piece.name=name
        lever.add(piece)
        return piece
      }
      const contact=blade(shape,'Released trigger')
      const arm=blade(profile([[0,-9],[48,-13],[54,-17],[54,20],[60,22],[60,33],[54,25],[40,12],[0,8]]),'Paddle link')
      fascia.add(arm)
      arm.position.copy(lever.position)
      opened.push(arm)
      const tab=blade(profile([[62,26],[81,26],[81,31],[90,46],[88,57],[78,61],[64,55],[60,30]]),'Sliding tab')
      tab.position.z=.32
      blades.push({bar,contact,tab,decal})
    }

    function pose(c,t,motion) {
      // Air here means physically released from the tyres, including a
      // stopped or reversing diver. Neither seal nor wing extension suffices.
      const tape=c&&motion===1&&!reduced?.matches?recording():null
      const age=tape?.handoffAge(t,c)
      const u=!tape?0:c.air?clamp(age/.94,0,1):clamp(1-age/.82,0,1)
      // Seat both pistons before unlocking the rim. On return the
      // wheel locks first, then the pistons withdraw into their wells.
      const seat=ease(u,0,.08),reach=ease(u,.08,.37),lift=ease(u,.37,.91)
      const moving=reach>0
      const slide=ease(u,.17,.69),fold=ease(u,.28,.73)
      const cover=ease(u,.54,.92),regrip=ease(u,.08,.33)
      const steer=rotor.rotation.z
      // Keep the original glass and warning lamps at their exact rack
      // angle, even during the handoff back to a turning road wheel.
      rotor.rotation.z=steer*(1-regrip)
      display.rotation.z=steer*regrip
      fascia.position.set(0,rise*slide,-travel*slide)
      fascia.rotation.x=-1.28*fold
      shaft.position.set(0,0,-58).applyQuaternion(fascia.quaternion).add(fascia.position)
      axis.subVectors(fore,shaft.position)
      shaft.scale.z=axis.length()
      shaft.quaternion.setFromUnitVectors(forward,axis.normalize())
      shaft.visible=moving
      originalRim.visible=!moving
      for(let i=0;i<opened.length;i++)opened[i].visible=moving
      binnacle.visible=backbone.visible=slide>0
      backbone.position.set(0,2,-1)
      backbone.scale.z=1+travel*slide
      backbone.rotation.x=Math.atan2(rise,travel)
      for(let i=0;i<2;i++){
        const {bar,contact,tab,decal}=blades[i]
        bar.visible=!moving
        contact.visible=tab.visible=moving
        tab.position.y=-27*ease(u,.08,.43)
        decal.position.y=48+tab.position.y
        decal.position.z=moving?4.52:4.2
        doors[i].visible=cover>0
        doors[i].position.set((i?1:-1)*(2+56*cover),13*(1-cover),-34)
      }
      mounts.visible=seat>0
      // A slow slipway entry can use much more road lock than a launch.
      // Keep both pistons low while the outside glove is below the wells.
      const drop=148*Math.abs(Math.sin(rotor.rotation.z))
      mounts.quaternion.copy(rotor.quaternion).invert()
      mounts.position.set(0,-45*(1-seat)-Math.max(0,drop-26),0).applyQuaternion(mounts.quaternion)
      // Render the actual control surfaces and burns, including assistance.
      // The old road rack relaxes to zero while the pilot is steering.
      const bank=(c?.air?c.bank:c?.landingBank)||0
      const incidence=(c?.air?c.alpha:c?.landingAlpha)||0
      // A valve can open in one tick. Show a prompt response, then carry
      // the rest of the travel on the slower recorded chassis attitude.
      const jet=c?.jetX||0
      const roll=flight ? .11*bank+.13*(c?.aileron||0) :
        dive ? .25*bank-.035*jet : .16*bank-.055*jet
      const lateral=clamp(roll+(c?.air?0:.15*steer),-.14,.14)
      const attitude=c?.air?c.pitch-(dive?0:c.climb):0
      const vertical=flight?clamp(.65*incidence-.035,-.08,.1):clamp(.04*(c?.jetY||0)+.2*attitude,-.085,.085)
      const power=flight?(c?.throttle||0)-(c?.brake||0):(c?.thrust||0)-(c?.reverse||0)
      for(let i=0;i<2;i++){
        const right=!!i,side=right?1:-1,g=grip[i]
        const turn=(dive||right)?reach*lateral:0
        const pitch=reach*((dive||right)?vertical:-(flight ? .093 : .055)*power)
        const away=12*reach-(dive?7:right?10:5)*lift
        const y=-17*reach+(dive?6:flight&&!right?1:19)*lift
        const z=41*reach+(dive?50*vertical:flight&&!right?-5*power:0)*lift
        hinge.set(dive?0:side*148,dive?-43:-94,0)
        g.rotation.set(pitch,0,turn,'ZXY')
        tmp.copy(hinge).applyQuaternion(g.quaternion)
        g.position.set(side*away,y,z).add(hinge).sub(tmp)
        crowns[i](u,power)
        const rod=supports[i]
        rod.position.copy(sockets[i])
        // The moving grip and the extending socket are siblings. Convert
        // the grip tenon into socket coordinates before aiming the shaft.
        tenons[i].copy(joins[i]).applyQuaternion(g.quaternion).add(g.position)
        axis.subVectors(tenons[i],mounts.position).applyQuaternion(rotor.quaternion).sub(rod.position)
        rod.scale.y=Math.max(1,axis.length()*seat)
        rod.quaternion.setFromUnitVectors(up,axis.normalize())
      }
      helm?.(u,tenons)
    }
    return {carrier,display,fascia,pose,splitGrip,trigger,stowedColumn,lampHousing,complete}
  }
}
