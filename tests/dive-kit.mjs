import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {createDiveKit,divePage} from '../src/dive/kit.js'
import {DiveRace} from '../src/dive/race.js'

function fixture(wakes){
  const model=new T.Group()
  for(const id of ['FL','FR','RL','RR']){
    const upright=new T.Group(),front=id[0]==='F'
    upright.name=id+' upright'
    upright.position.set((id[1]==='L'?-1:1)*(front?.839:.801),.354,front?-1.63:1.855)
    model.add(upright)
  }
  const pose=createDiveKit(model,0xff6021,wakes)
  const kit=model.getObjectByName('Borealis dive kit')
  function render(c,t){
    pose(c,t)
    model.updateMatrixWorld()
    const state=[]
    kit.traverseVisible(o=>{
      state.push(...o.matrixWorld.elements)
      if(o.isPoints){
        const {clock,power,trim}=o.material.uniforms
        state.push(clock.value,power.value,trim.value.x,trim.value.y)
      }
    })
    assert.ok(state.every(Number.isFinite))
    assert.equal(!!state.length,model.userData.thrusters)
    return state
  }
  return {model,kit,render}
}

test('Borealis pressure shell, pumps and fins rewind independently with the car',()=>{
  const {model,kit,render}=fixture()
  const race=new DiveRace({solo:true}),p=race.player
  const frames=[]
  for(const s of [0,158,264,337,384,560,901,1538,1589,1830]){
    while(p.s<s&&race.time<70)race.tick(1/120,{throttle:1,pitch:p.air&&!p.gates?-1:0})
    assert.ok(p.s>=s)
    const state=render(p,race.time)
    frames.push({car:{...p},time:race.time,state})
    if(!s||s>1800)assert.equal(state.length,0)
    if(s===264){
      assert.equal(p.canopy,1)
      assert.ok(p.covers>0&&p.covers<1)
      // Hardware remains in the covered bay. No disappearing waterjets.
      assert.ok(kit.getObjectByName('Port waterjet').visible)
      assert.equal(Math.abs(model.getObjectByName('Pump bay hatch').rotation.z),0)
    }
    if(s===337){
      assert.ok(p.jets>0&&p.jets<1)
      assert.equal(Math.abs(kit.getObjectByName('Dive plane').rotation.z),Math.PI/2)
    }
    if(s===384)assert.ok(p.fins>0&&p.fins<1)
    if(p.air){
      const jets=kit.getObjectsByProperty('name','Waterjet wake')
      assert.equal(jets.length,2)
      assert.ok(jets.every(x=>x.visible&&x.material.uniforms.power.value>0))
      for(const side of ['FL','FR','RL','RR']){
        const hub=model.getObjectByName(side+' upright')
        const skirt=kit.getObjectByName(side+' fairing')
        assert.ok(skirt.visible&&skirt.position.equals(hub.position))
      }
    }
  }
  assert.equal(p.resets,0)
  for(const frame of frames.reverse())assert.deepEqual(render(frame.car,frame.time),frame.state)
})

test('The wheel gives depth, signed rise rate and a route cue without a screen HUD',()=>{
  const lines=[],ctx={fillRect(){},fillText(s){lines.push(String(s))}}
  const c={air:false,depth:48.9,vertical:-7.6,s:960,x:0,y:-49,vz:-46,vx:0,targetDepth:50,route:2}
  assert.equal(divePage(ctx,c,165,2),false)
  assert.equal(lines.length,0)
  c.air=true
  assert.equal(divePage(ctx,c,165,2),true)
  for(const label of ['49','-8','VERT  M/S','CURRENT','LAP 2','165'])assert.ok(lines.includes(label))
  lines.length=0
  Object.assign(c,{vertical:11.65,route:1,depth:17.7,y:-17.7,targetDepth:18})
  divePage(ctx,c,145,3)
  for(const label of ['18','+12','ICE SLOT','LAP 3','145'])assert.ok(lines.includes(label))
})

test('Rigid pump bay, skirt shutters and planes follow reversible linkages and trim',()=>{
  const {model,kit,render}=fixture()
  const c={...new DiveRace().player,canopy:1}
  const port=kit.getObjectByName('Port waterjet')
  const hatch=model.getObjectByName('Pump bay hatch')
  const shutter=kit.getObjectByName('FL skirt shutter')
  const fin=kit.getObjectByName('Dive plane')
  const nozzle=port.getObjectByName('Vector nozzle')
  const rotor=port.getObjectByName('Pump impeller')
  const unit=new T.Vector3(1,1,1)
  const sample=(covers,jets,fins)=>{
    Object.assign(c,{covers,jets,fins})
    const state=render(c,4)
    for(const part of [port,hatch,shutter,fin,nozzle,rotor]){
      assert.ok(part.scale.equals(unit),part.name+' must not stretch')
    }
    return state
  }
  sample(.13,0,0)
  const tucked=shutter.rotation.x
  sample(.8,.32,0)
  assert.ok(Math.abs(shutter.rotation.x-tucked)>.6)
  assert.equal(shutter.position.length(),0,'shutter must pivot around the spindle')
  assert.ok(Math.abs(hatch.rotation.z)>1.35)
  const stowed=port.position.clone()
  const mid=sample(1,.77,.42),angle=fin.rotation.z
  sample(1,1,1)
  assert.ok(port.position.distanceTo(stowed)>.7)
  assert.ok(Math.abs(fin.rotation.z-angle)>1)
  assert.equal(Math.abs(hatch.rotation.z),0)
  c.jetX=.6
  c.jetY=-.8
  c.impeller=2
  sample(1,1,1)
  assert.ok(nozzle.rotation.x<0&&nozzle.rotation.y<0&&fin.rotation.x<0)
  assert.equal(rotor.rotation.z,-2)
  c.jetX=c.jetY=c.impeller=0
  assert.deepEqual(sample(1,.77,.42),mid)
})

// Sample the actual skins in a moving reference frame, not just pivot
// centres. This catches a skirt rotating inside the rubber even if the
// entire assembly looks correctly aligned at the end of each stroke.
function vertices(part,relativeTo,visit){
  const local=relativeTo.matrixWorld.clone().invert(),m=new T.Matrix4(),p=new T.Vector3()
  part.traverseVisible(mesh=>{
    if(!mesh.isMesh)return
    const position=mesh.geometry.attributes.position
    m.multiplyMatrices(local,mesh.matrixWorld)
    for(let i=0;i<position.count;i++)visit(p.fromBufferAttribute(position,i).applyMatrix4(m))
  })
}

test('All four shutter packs clear the tyre, floor and front wing across steer, travel and spin',()=>{
  const {model,kit,render}=fixture()
  const c=new DiveRace().player
  for(const key of ['FL','FR','RL','RR']){
    const front=key[0]==='F',half=front?.154:.196
    const side=key[1]==='L'?-1:1
    const hub=model.getObjectByName(key+' upright')
    const crown=model.getObjectByName(key+' cassette')
    const carrier=kit.getObjectByName(key+' fairing')
    const spindle=new T.Group()
    hub.add(spindle)
    let tyre=Infinity,wing=Infinity,ground=Infinity,floor=Infinity
    const v=new T.Vector3()
    for(let i=0;i<=100;i++){
      c.covers=Math.min(i,100-i)/50
      const travel=.062*Math.cos(.31*i)
      spindle.rotation.x=-.43*i
      hub.position.y=.352+travel
      hub.rotation.set(0,front?.43*Math.sin(.59*i):0,side*((front?.029:.02)+.24*travel),'YXZ')
      render(c,i/60)
      const measure=p=>{
        // A 360 mm tread and the offset 12 mm axle nut at the centre.
        const radius=Math.hypot(p.y,p.z)
        tyre=Math.min(tyre,Math.max(radius-.36,Math.abs(p.x)-half-(radius<.024?.012:0)))
        v.copy(p).applyMatrix4(hub.matrixWorld)
        ground=Math.min(ground,v.y)
        if(front)wing=Math.min(wing,v.z+2.075)
        if(!front&&v.z<1.69)floor=Math.min(floor,v.y-.097)
      }
      vertices(crown,hub,measure)
      vertices(carrier,hub,measure)
      if(c.covers)assert.ok(hub.quaternion.angleTo(carrier.quaternion)<1e-6)
    }
    assert.ok(tyre>.0025&&tyre<.02,key+' tyre gap '+tyre)
    assert.ok(ground>.01&&wing>.004&&floor>.005,key+' road / wing / floor '+[ground,wing,floor])
  }
})

test('The rigid folded pump passes through the actual door aperture and the linkage stays connected',()=>{
  const {model,kit,render}=fixture()
  const c={...new DiveRace().player,canopy:1}
  const doors=model.getObjectsByProperty('name','Pump bay hatch')
  const yokes=kit.getObjectsByProperty('name','Pump yoke')
  let aperture=Infinity,door=Infinity,hinge=Infinity,arm=Infinity
  for(let i=0;i<=160;i++){
    const j=Math.min(i,160-i)/80
    // Demand full trim near retraction to exercise the interlock as well.
    Object.assign(c,{jets:j,fins:1,jetX:Math.cos(i*.7),jetY:Math.sin(i*.8),impeller:12*i})
    render(c,i/60)
    for(const [index,side] of [[0,-1],[1,1]]){
      const pump=kit.getObjectByName((side<0?'Port':'Starboard')+' waterjet')
      const hatch=doors[index],yoke=yokes[index]
      const x=side*pump.position.x
      if(x>.65&&x<1.4){
        assert.ok(Math.abs(hatch.rotation.z)>1.55)
        assert.ok(Math.abs(pump.getObjectByName('Dive plane').rotation.z)===Math.PI/2)
      }
      const braces=pump.getObjectsByProperty('name','Locking swing arm')
      assert.equal(braces.length,2)
      for(const brace of braces){
        if(Math.abs(hatch.rotation.z)>1e-5)assert.equal(Math.abs(brace.rotation.y),0)
        if(j===1){
          const end=new T.Vector3(0,0,.235).applyMatrix4(brace.matrixWorld)
          assert.ok(Math.abs(end.x-side*.988)<1e-6&&Math.abs(end.y-.406)<1e-6)
        }
      }
      vertices(pump,model,p=>{
        if(Math.abs(p.x)<.93)aperture=Math.min(aperture,p.y-.218,.601-p.y,p.z+.164,1.255-p.z)
      })
      vertices(pump,hatch,p=>{
        // A conservative rectangular envelope includes the ribs, fastener
        // heads and lip of the rotating door down to the lower gasket.
        const u=side*p.x
        door=Math.min(door,Math.max(-.014-u,u-.077,-.354-p.y,p.y+.022))
        hinge=Math.min(hinge,Math.hypot(p.x,p.y)-.024)
      })
      vertices(yoke,model,p=>{
        arm=Math.min(arm,p.z+.164,1.255-p.z,p.y-.195,.279-p.y)
      })
      for(let k=0;k<4;k+=2){
        const [inner,outer]=yoke.children.slice(k,k+2)
        const elbow=new T.Vector3(side*.482,0,0).applyMatrix4(inner.matrixWorld)
        const end=new T.Vector3(side*.482,0,0).applyMatrix4(outer.matrixWorld)
        assert.ok(elbow.distanceTo(outer.position)<1e-6)
        assert.ok(Math.abs(end.x-pump.position.x)<1e-6&&Math.abs(end.z-inner.position.z)<1e-6)
      }
    }
  }
  assert.ok(aperture>.005&&aperture<.02,'housing clearance '+aperture)
  assert.ok(door>.002&&door<.02,'door clearance '+door)
  assert.ok(hinge>.005,'hinge clearance '+hinge)
  assert.ok(arm>.005&&arm<.01,'arm channel '+arm)
})

test('Only the two immutable waterjet seed buffers are shared within one race',()=>{
  const wakes=new Map()
  const jets=cache=>fixture(cache).kit.getObjectsByProperty('name','Waterjet wake')
  const player=jets(wakes),other=jets(wakes),fresh=jets()
  assert.equal(wakes.size,2)
  assert.notEqual(player[0].geometry,player[1].geometry)
  for(const [i,jet] of player.entries()){
    assert.equal(jet.geometry,other[i].geometry)
    assert.notEqual(jet.geometry,fresh[i].geometry)
    assert.deepEqual(jet.geometry.attributes.position.array,fresh[i].geometry.attributes.position.array)
    jet.material.uniforms.power.value=.8
    assert.equal(other[i].material.uniforms.power.value,0)
  }
})
