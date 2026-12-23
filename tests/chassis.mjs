import test from 'node:test';
import { Color, Matrix4, Quaternion, Raycaster, Vector3 } from 'three';
import assert from 'node:assert/strict';
import { headMotion, headNod } from '../src/helmet.js';
import { chassis, liveries, getChassis, getLivery } from '../src/constructor.js';
import { createCar, createHelmet } from '../src/car.js';
import { CanyonRace } from '../src/flight/race.js';
import { FlightReplay } from '../src/flight/replay.js';
import { deckSupport } from '../src/flight/contact.js';
import { flightCourse } from '../src/flight/course.js';
import { createWings } from '../src/flight/wings.js';
import { createWheel, wheelAlert } from '../src/wheel.js';

test('garage retains default AX-27 and Papaya on old or invalid saves',()=>{
  for(const i of [undefined,-1,Infinity,1.5,'1',900]){
    assert.equal(getChassis(i).code,'AX-27');
    assert.equal(getLivery(i).primary,0xff5d0a);
  }
  assert.equal(chassis[0].drag,1);
  assert.equal(chassis[0].downforce,1);
  assert.ok(chassis[1].drag<1 && chassis[1].downforce<1);
  assert.ok(chassis[2].drag>1 && chassis[2].downforce>1);
  const colors=new Set(liveries.map(l=>l.primary));
  assert.equal(colors.size,liveries.length);
  for(const rival of [0x0fe2c7,0xffb815,0x2a75f0,0xfafcfc,0xb254ff,0xfe2862])assert.ok(!colors.has(rival));
});

// Build actual Three meshes in Node. Only the texture painter is stubbed.
// Restore globals for the other suites running in this same process.
async function withCanvas(check){
  const labels=[];
  const pixels=(w,h)=>({data:new Uint8ClampedArray(w*h*4)});
  const gradient=()=>({addColorStop(){}});
  const document={createElement(){
    const canvas={};
    const ctx=new Proxy({
      canvas,createImageData:pixels,getImageData:(x,y,w,h)=>pixels(w,h),
      createLinearGradient:gradient,createRadialGradient:gradient,
      fillText(text){labels.push(text);}
    },{get:(obj,k)=>obj[k]??(()=>{})});
    canvas.getContext=()=>ctx;
    return canvas;
  }};
  const before={document:globalThis.document,Path2D:globalThis.Path2D};
  Object.assign(globalThis,{document,Path2D:class{}});
  try{await check(labels);}
  finally{
    for(const [name,value] of Object.entries(before)){
      if(value===undefined)delete globalThis[name];
      else globalThis[name]=value;
    }
  }
}

test('landing support clears the runway with the real tyres, floor and all three front wings',()=>withCanvas(()=>{
  const route=flightCourse('canyon'),point=new Vector3();
  for(const id of [0,1])for(const frame of id?[0]:chassis.keys()){
    const car=createCar(0xff5d0a,!id,id,frame,0,'flight');
    for(const bank of [-.239,-.086,0,.086,.239])for(const pitch of [-.22,-.04,.016,.04,.13]){
      const c={id,air:true,y:.001,x:0,s:route.touchdown,steer:.04,heading:0,ride:0,pitch,bank};
      const travel=[],support=deckSupport(route,c,travel);
      assert.ok(travel.every(h=>h>=-.03&&h<=.062));
      car.rotation.set(pitch,0,bank,'YXZ');
      car.position.y=c.y+.011+support;
      car.userData.update(c.steer,1.41,0,{},travel);
      car.updateMatrixWorld(true);
      // Include the actual tread before compression, a conservative bound.
      // Ignore soft shadows, lamp glow and instanced suspension hardware.
      let low=Infinity,treads=0,wing=false;
      car.traverseVisible(o=>{
        if(!o.isMesh||o.isInstancedMesh||o.material.transparent||o.renderOrder===-1)return;
        // The square sidewall decals discard the pixels outside the tyre.
        const wheel=o.parent.parent?.name.endsWith(' upright');
        if(wheel&&o.material.alphaTest)return;
        const a=o.geometry.attributes.position;
        if(wheel&&a.count===14*(id?33:73))treads++;
        if(o.parent.name==='Front wing')wing=true;
        for(let i=0;i<a.count;i++){
          point.fromBufferAttribute(a,i).applyMatrix4(o.matrixWorld);
          low=Math.min(low,point.y);
        }
      });
      assert.equal(treads,4);
      assert.ok(wing&&low>=-.001,JSON.stringify({id,frame,pitch,bank,low}));
      if(pitch===.016)assert.ok(low<.005,'the car should still touch the runway');
      const lip=s=>deckSupport(route,{...c,s},[]);
      assert.ok(Math.abs(lip(route.landing-.001)-lip(route.landing+.001))<.001);
      assert.equal(lip(route.launch+10),0);
    }
  }
}));

test('flight wing paint follows each car, including rivals on the standard chassis',()=>withCanvas(labels=>{
  for(const [selected,frame] of chassis.entries()){
    for(const [id,number] of ['27','91','04','38','72'].entries()){
      const player=id===0,code=player?frame.code:'AX-27';
      const car=createCar(0xff5d0a,player,id,selected,0,'flight');
      assert.ok(car.name.endsWith(' '+code+' #'+number));
      labels.length=0;
      createWings(car,{body:car,scale:player?1:.25});
      assert.deepEqual(labels.filter(s=>/^[A-Z]{2}-\d+$/.test(s)),[code,code]);
      assert.deepEqual(labels.filter(s=>/^\d{2}$/.test(s)),[number,number]);
      assert.ok(labels.includes(code+'   //   LIFT'));
    }
  }
}));

test('distinct single-seater body meshes have a functional DRS flap and mirror pair',()=>withCanvas(()=>{
  const counts=new Set();
  for(const [index,frame] of chassis.entries()){
    const car=createCar(0,true,0,index,index);
    assert.ok(car.name.includes(frame.code));
    assert.equal(car.userData.livery,liveries[index].name);
    assert.equal(car.userData.mirrors.length,2);
    const paint=car.children.find(obj=>obj.material?.isMeshPhysicalMaterial);
    counts.add(paint.geometry.attributes.position.count);
    const flap=car.getObjectByName('DRS flap');
    assert.equal(flap.rotation.x,0);
    car.userData.update(.1,0,.05,{drs:true});
    const open=flap.rotation.x;
    assert.ok(open>0);
    car.userData.update(.1,0,.1,{drs:false});
    assert.ok(flap.rotation.x>0 && flap.rotation.x<open);
  }
  assert.equal(counts.size,chassis.length);
}));

test('six front links meet the nose and track each upright at full lock and full travel',()=>withCanvas(()=>{
  for(const car of [...chassis.map((_,i)=>createCar(0,true,0,i)),createCar(0x0fe2c7,false,1)]){
    const arms=car.getObjectByName('Carbon suspension links')??car.getObjectByName('Articulated wishbones and uprights');
    const shell=car.children.filter(m=>m.isMesh&&!m.isInstancedMesh&&!m.material.transparent);
    const joints=[],matrix=new Matrix4();
    for(let i=0;i<arms.count;i++){
      arms.getMatrixAt(i,matrix);
      const base=new Vector3().applyMatrix4(matrix);
      if(base.z>-.8||Math.abs(base.x)>.4)continue;
      const hub=car.getObjectByName(base.x<0?'FL upright':'FR upright');
      const tip=new Vector3(0,1,0).applyMatrix4(matrix);
      // Cast inwards along the arm, stopping short of the bearing centre.
      // The arm must pass through real bodywork before it can end.
      const ray=new Raycaster(tip,base.clone().sub(tip).normalize(),0,base.distanceTo(tip)-.003);
      assert.ok(ray.intersectObjects(shell,false).some(hit=>Math.abs(hit.point.x)<.30),
        car.name+' detached at '+base.toArray().join(', '));
      joints.push({i,base,hub,local:hub.worldToLocal(tip)});
    }
    for(const side of [-1,1])assert.equal(joints.filter(j=>Math.sign(j.base.x)===side).length,6);
    for(const steer of [-.44,0,.44])for(const stroke of [-.062,.062]){
      const travel=[stroke,-stroke,0,0];
      car.userData.update(steer,1,2,{bent:[1,.4,0,0],toe:[-.035,.035,0,0]},travel);
      const nuts=[];
      for(const {i,base,hub,local} of joints){
        arms.getMatrixAt(i,matrix);
        assert.ok(base.equals(new Vector3().applyMatrix4(matrix)));
        // At 88% of the span the exposed locknuts must pass one another
        // before the arms converge into the common upright bearings.
        const nut=new Vector3(0,.88,0).applyMatrix4(matrix);
        for(const other of nuts)assert.ok(nut.distanceTo(other)>.030,car.name+' crossing arms');
        nuts.push(nut);
        const tip=hub.worldToLocal(new Vector3(0,1,0).applyMatrix4(matrix));
        assert.ok(tip.distanceTo(local)<1e-6);
        assert.ok(Math.abs(tip.x)>.154&&Math.abs(tip.x)<.19,'link should meet inner hub face');
      }
    }
  }
}));

test('every rival has one team-coloured moving helmet with a visor and a seated harness',()=>withCanvas(()=>{
  const colors=[0x0fe2c7,0xffb815,0x2a75f0,0xfafcfc,0xb254ff,0xfe2862];
  const visors=new Set();
  for(const [i,color] of colors.entries()){
    const car=createCar(color,false,i+1,2,7);
    const driver=car.getObjectByName('Driver'),helmet=car.getObjectByName('Helmet');
    assert.ok(driver&&helmet,car.name);
    const painted=mesh=>{
      const attr=mesh.geometry.attributes.color;
      for(let j=0;j<attr.count;j++)if(new Color().fromBufferAttribute(attr,j).getHex()===color)return true;
      return false;
    };
    assert.ok(driver.children.some(m=>m.isMesh&&painted(m)),'harness');
    assert.ok(helmet.children.some(painted),'helmet stripes');
    const visor=helmet.children.find(m=>m.material.roughness<.1&&m.material.metalness>.5);
    assert.ok(visor,'missing visor');
    assert.equal(visor.material.vertexColors,true,'reuse the bodywork shader in the mirrors');
    assert.ok(visor.geometry.attributes.color.array.every(x=>x===1),'preserve the visor tint');
    visors.add(visor.material.color.getHex());
    // Detect a second head baked into the static monocoque.
    for(const mesh of car.children.filter(m=>m.isMesh&&!m.isInstancedMesh)){
      const p=mesh.geometry.attributes.position;
      for(let j=0;j<p.count;j++)if(p.getY(j)>.93&&p.getZ(j)>.04&&p.getZ(j)<.45)
        assert.ok(Math.abs(p.getX(j))>.18,'duplicate driver');
    }
    const pose={steer:.44,latG:4.5};
    car.userData.update(.44,0,2,pose);
    const head=()=>helmet.getWorldQuaternion(new Quaternion());
    const left=head();
    pose.steer=-.44;
    car.userData.update(-.44,0,3,pose);
    assert.ok(head().angleTo(left)>.5);
    pose.steer=.44;
    car.userData.update(.44,0,2,pose);
    assert.ok(head().angleTo(left)<1e-6,'seek must restore the recorded pose');
  }
  assert.equal(visors.size,colors.length);
}));

test('contact shadows use the same vertex colours as rear lamp halos in the mirrors',()=>withCanvas(()=>{
  for(const car of [createCar(0xff5d0a,true),createCar(0x0fe2c7,false,1)]){
    const shadow=car.children.find(m=>m.renderOrder===-1);
    const halo=car.getObjectByName('Rear lamp halos');
    assert.equal(shadow.material.vertexColors,halo.material.vertexColors,'share the transparent mirror shader');
    assert.ok(shadow.geometry.attributes.color.array.every(x=>x===1),'keep contact patches untinted');
    assert.ok(shadow.material.transparent&&halo.material.transparent);
    assert.ok(shadow.material.map&&halo.material.map);
  }
}));

test('rivals sharing a wheel geometry can change tyre compounds independently',()=>withCanvas(()=>{
  const a=createCar(0x0fe2c7,false,1,2,4);
  a.userData.update(0,0,1,{compound:'Soft'});
  const b=createCar(0xffb815,false,2,2,4);
  b.userData.update(0,0,1,{compound:'Hard'});
  assert.equal(a.name,'SORO AX-27 #91');
  const decal=c=>c.getObjectByName('FL upright').children[0].children.find(m=>m.material.alphaTest>0);
  assert.equal(decal(a).geometry,decal(b).geometry);
  assert.equal(decal(a).material.color.getHex(),0xff3749);
  assert.equal(decal(b).material.color.getHex(),0xf8fafc);
  b.userData.update(0,0,2,{compound:'Wet'});
  assert.equal(decal(b).material.color.getHex(),0x5dbdff);
  assert.equal(decal(a).material.color.getHex(),0xff3749);
}));

test('service takes all four tyres off the uprights and refits the selected compound',()=>withCanvas(()=>{
  const car=createCar(0xffb815,false,2);
  const hubs=['FL','FR','RL','RR'].map(name=>car.getObjectByName(name+' upright'));
  const pit={pitPhase:'service',compound:'Soft',replacement:'Hard',serviceLeft:1.25};
  car.userData.update(0,0,1,pit);
  for(const hub of hubs){
    const wheel=hub.children[0];
    assert.ok(wheel.position.x*Math.sign(hub.position.x)>.30);
    assert.equal(wheel.children.find(m=>m.material.alphaTest>0).material.color.getHex(),0xf8fafc);
  }
  car.userData.update(0,0,2,{...pit,serviceLeft:.2});
  for(const hub of hubs)assert.equal(hub.children[0].position.length(),0);
}));

test('a pit replay follows two separate sets, even with the same sidewall colour',()=>withCanvas(()=>{
  for(const player of [false,true])for(const next of ['Medium','Hard']){
    const car=createCar(0xffb815,player,player?0:2);
    const hubs=['FL','FR','RL','RR'].map(name=>car.getObjectByName(name+' upright'));
    const band=wheel=>wheel.children.find(o=>o.material.alphaTest>0).material.color.getHex();
    const job={pitPhase:'service',compound:'Medium',replacement:next,ride:0,
      wear:[.75,.7,.63,.66],brakeTemp:[810,860,575,620]};
    const fresh=next==='Medium'?0xffdd56:0xf8fafc;
    const point=new Vector3();
    function draw(c){
      car.userData.update(0,.25,1,c);
      car.updateMatrixWorld(true);
    }
    // A direct seek can be the first visit to this car's stop.
    function exchange(left){
      draw({...job,serviceLeft:left});
      const snapshot=[];
      for(const hub of hubs){
        assert.equal(hub.children.length,2);
        const [wheel,used]=hub.children;
        assert.notEqual(wheel,used);
        assert.equal(wheel.children[0].geometry,used.children[0].geometry);
        assert.equal(band(wheel),fresh);
        assert.equal(band(used),0xffdd56);
        assert.ok(wheel.visible&&used.visible);
        const from=wheel.getWorldPosition(point).clone();
        const to=used.getWorldPosition(point);
        assert.ok(Math.abs(to.z-from.z-1)<1e-6);
        for(const p of [from,to]){
          assert.ok(Math.abs(p.y-.35)<1e-6);
          assert.ok(Math.abs(p.x-hub.position.x)>.45);
        }
        snapshot.push([...wheel.matrixWorld.elements,...used.matrixWorld.elements]);
      }
      return snapshot;
    }
    const middle=exchange(1.3);
    const early=exchange(1.8);
    const late=exchange(.9);
    for(const [i,pose] of middle.entries()){
      for(const index of [14,30])assert.ok(early[i][index]<pose[index]&&pose[index]<late[i][index]);
    }
    draw({...job,pitPhase:'exit',compound:next,serviceLeft:0});
    for(const h of hubs){
      assert.ok(h.children[0].visible&&!h.children[1].visible);
      assert.equal(h.children[0].position.length(),0);
      assert.equal(band(h.children[0]),fresh);
    }
    assert.deepEqual(exchange(1.3),middle);
    draw({...job,wingChange:true,serviceLeft:4.2});
    for(const h of hubs){
      assert.ok(h.children[0].visible&&!h.children[1].visible);
      assert.equal(band(h.children[0]),0xffdd56);
    }
  }
}));

test('cockpit supports telemetry without race fields and prioritizes pit instructions',()=>withCanvas(async labels=>{
  const column=createWheel(2);
  createHelmet(2).userData.update({},1/60);
  assert.ok(labels.includes('ERS 100%'));
  assert.ok(labels.includes('DRS'));
  // During a replay seek a new alert must bypass the display throttle.
  column.userData.update(0,0,1,.3,1,{energy:.42,deploying:true,drs:true,
    pitPhase:'service',serviceLeft:2.7,limiter:true},1);
  assert.ok(labels.includes('PWR 42%'));
  assert.ok(labels.includes('STOP 2.7 s'));
  assert.ok(!labels.includes('LIMITER'));
}));

test('damaged tips deform on all chassis and replay restores the original geometry',()=>withCanvas(()=>{
  for(const i of chassis.keys()){
    const car=createCar(0,true,0,i)
    const wing=car.getObjectByName('Front wing')
    const vertices=()=>wing.children.flatMap(m=>Array.from(m.geometry.attributes.position.array))
    const base=vertices()
    const hit={wingLeft:1,wingRight:0}
    car.userData.update(0,0,1,hit)
    const bent=vertices()
    assert.notDeepEqual(bent,base)
    for(let j=0;j<base.length;j+=3){
      if(base[j]>0)assert.deepEqual(bent.slice(j,j+3),base.slice(j,j+3))
    }
    const job={...hit,wingChange:true,pitPhase:'service'}
    car.userData.update(0,0,2,{...job,serviceLeft:5.2})
    assert.ok(wing.position.z<-.8)
    assert.deepEqual(vertices(),bent)
    car.userData.update(0,0,4,{...job,serviceLeft:1.5})
    assert.equal(wing.position.length(),0)
    assert.deepEqual(vertices(),base)
    car.userData.update(0,0,3,{...job,serviceLeft:6})
    assert.deepEqual(vertices(),bent)
    car.userData.update(0,0,7,{...hit,wingChange:true,pitPhase:''})
    assert.deepEqual(vertices(),bent)
  }
}))

test('a hot rotor glows independently and follows the upright when the tyre comes off',()=>withCanvas(()=>{
  const car=createCar(0,true)
  const discs=car.getObjectByName('Carbon brake discs')
  const hub=car.getObjectByName('FL upright')
  const c={brakeTemp:[355,355,325,325],toe:[.015,0,0,0]}
  car.userData.update(0,0,0,c)
  assert.equal(discs.visible,false)
  assert.equal(hub.rotation.y,-.015)
  c.brakeTemp[0]=950
  car.userData.update(0,0,.2,c)
  assert.ok(discs.visible)
  assert.ok(discs.instanceColor.array[0]>1 && discs.instanceColor.array[6]<.1)
  const x=discs.instanceMatrix.array[12]
  car.userData.update(0,0,.5,{...c,pitPhase:'service',serviceLeft:1.25})
  assert.ok(Math.abs(hub.children[0].position.x)>.3)
  assert.equal(discs.instanceMatrix.array[12],x)
}))


test('wheel warnings put live interventions above persistent damage and box instructions above both',()=>{
  const damaged={flat:[0,.5,0,0],bent:[0,.21,0,0]}
  assert.equal(wheelAlert(damaged),'ALIGNMENT')
  assert.equal(wheelAlert({...damaged,lockup:.41}),'LOCK UP')
  assert.equal(wheelAlert({...damaged,tcActive:true}),'TC')
  assert.equal(wheelAlert({...damaged,absActive:true,shiftDenied:.25}),'SHIFT DENIED')
  assert.equal(wheelAlert({...damaged,brakeFade:.1,brake:.8,absActive:true}),'BRAKE FADE')
  assert.equal(wheelAlert({...damaged,shiftDenied:.2,pitPhase:'merge'}),'MERGE')
})

test('rack pose and light pipes follow driver inputs, including a backwards seek',()=>withCanvas(labels=>{
  const wheel=createWheel(0)
  const part=name=>wheel.getObjectByName(name)
  const lights=part('Control light pipes')
  const draw=(c,t=1)=>wheel.userData.update(.06,208/3.6,4,.77,1,c,t)
  const colour=i=>Array.from(lights.instanceColor.array.slice(i*3,i*3+3))
  draw({})
  const initial=colour(0)
  const rest=part('Left thumb').quaternion.clone()
  draw({eligible:true,pitRequested:true,deploying:true,shiftDirection:-1,shiftTime:.095},1.0004)
  const ready=colour(0)
  assert.ok(ready[0]>initial[0]&&colour(1)[0]>.9&&colour(2)[1]>.9)
  assert.ok(labels.includes('BOX REQUEST'))
  assert.ok(part('Left paddle').rotation.y>.1)
  assert.equal(Math.abs(part('Right paddle').rotation.y),0)
  assert.ok(part('Left thumb').quaternion.angleTo(rest)>.01)
  draw({drs:true})
  assert.ok(colour(0)[1]>ready[1])
  draw({},.72)
  assert.deepEqual(colour(0),initial)
  assert.equal(Math.abs(part('Left paddle').rotation.y),0)
  assert.ok(part('Left thumb').quaternion.angleTo(rest)<1e-6)
}))

test('eye vibration uses recorded suspension, pressure hull and drivetrain channels',()=>{
  const p={speed:70,travel:[0,.035,0,.02],shock:.8,impact:.75,rpm:.94,thump:[0,.8,0,0]}
  const first=headMotion(p,3.17,true)
  assert.ok(Math.abs(first)<.015)
  assert.ok(Math.abs(headMotion(p,3.17))<Math.abs(first))
  const air={...p,air:true,thrust:1}
  assert.equal(headMotion(air,3.17),headMotion({...air,travel:null,thump:null},3.17))
  assert.notEqual(headMotion(air,3.17),headMotion({...air,thrust:0},3.17))
  assert.equal(headMotion(p,3.17,true),first)
  assert.equal(headNod({}),0)
  assert.ok(headNod({shiftTime:.107,shiftDirection:1})<0)
  assert.ok(headNod({shiftTime:.107,shiftDirection:-1})>0)
})

import {releaseScene} from '../src/sceneResources.js'
import {Mesh,BoxGeometry,MeshBasicMaterial,Texture,Group} from 'three'

test('garage changes preserve live assets, then venue exit releases shared resources exactly once',()=>{
  const texture=new Texture(),material=new MeshBasicMaterial({map:texture})
  const geometry=new BoxGeometry(),outgoing=new Group(),active=new Group(),old=new MeshBasicMaterial()
  outgoing.add(new Mesh(geometry,[material,old]))
  active.add(new Mesh(geometry,material),new Mesh(geometry,material))
  const counts=[0,0,0,0]
  ;[geometry,material,texture,old].forEach((asset,i)=>asset.addEventListener('dispose',()=>counts[i]++))
  releaseScene(outgoing,active)
  assert.deepEqual(counts,[0,0,0,1])
  releaseScene(active)
  assert.deepEqual(counts,[1,1,1,1])
})

test('wheel redraws units at rest and in flight, preserves rack motion and shows the actual pit limit',()=>withCanvas(labels=>{
  const wheel=createWheel();
  const car={manual:true,thump:[.01,.02,0,0],pitting:true};
  let time=1;
  function draw(speedUnits,speed){
    labels.length=0;
    wheel.userData.update(0,speed,1,.35,1,car,time,false,2,1,{speedUnits});
    time+=.001;
    assert.ok(labels.includes(speedUnits.toUpperCase()));
  }
  draw('km/h',0);
  assert.ok(labels.includes('PIT 60 KM/H'));
  draw('mph',0);
  assert.ok(labels.includes('PIT 37 MPH'));
  car.pitting=false;
  draw('km/h',7);
  const y=wheel.children[0].position.y;
  time-=.001;
  draw('mph',7);
  assert.equal(wheel.children[0].position.y,y);
  assert.ok(labels.includes(16));
  Object.assign(car,{air:true,gates:1,y:12,vertical:-3,bank:0});
  draw('km/h',12.3);
  assert.ok(labels.includes(44));
  draw('mph',12.3);
  assert.ok(labels.includes(28)&&labels.includes('-3 M/S'));
  draw('km/h',0);
  draw('mph',0);
}));

test('the replay dial follows the actual shift and paints a stopped tape once',t=>withCanvas(labels=>{
  // One upload window. Consecutive ordinary poses must stay throttled.
  t.mock.method(performance,'now',()=>1000)
  for(const final of [true,false]){
    const wheel=createWheel()
    const texture=wheel.getObjectByName('Instrument glass').material.emissiveMap
    const race=new CanyonRace({solo:true}),clip=new FlightReplay()
    for(const [i,rpm] of [.64,.65,.81,.80,.74,.73].entries()){
      if(final&&i===5)break
      race.time=i/120
      Object.assign(race.player,{gear:i<2?8:7,rpm,speed:70})
      clip.record(race)
    }
    const clock=clip.playhead(),frame={},audio={}
    const paint=delta=>{
      clock.advance(delta)
      clock.read(frame,audio)
      const p=frame.player,version=texture.version
      assert.equal(p,audio.player)
      labels.length=0
      wheel.userData.update(0,p.speed,p.gear,p.rpm,frame.lap,p,frame.time,false,2,1,{},frame)
      return [texture.version-version,...labels.filter(x=>typeof x==='string'&&/^[0-9]+,[0-9]{3}$/.test(x))]
    }
    assert.deepEqual(paint(0),[1,'9,600'])
    assert.deepEqual(paint(1/120),[0])
    assert.deepEqual(paint(1/120),[1,'12,150'])
    assert.equal(frame.player.gear,7)
    assert.ok(Math.abs(audio.player.rpm-.69)<1e-10)
    assert.deepEqual(paint(1/120),[0])
    assert.deepEqual(paint(1/120),final?[1,'11,100']:[0])
    assert.equal(frame.replayEnd,final)
    if(final)assert.deepEqual(paint(0),[0])
  }
}))

test('a gate recovery refreshes flight instruments on the first draw without defeating the upload limit',t=>withCanvas(labels=>{
  // Same gate, gear and flight page on either side of a missed landing.
  // All draws happen inside a single texture upload interval.
  t.mock.method(performance,'now',()=>1000)
  const wheel=createWheel()
  const approach={air:true,gates:2,manual:true,y:.06544,bank:.30692,vertical:-9}
  const retry={...approach,y:16.9578,bank:0,vertical:0}
  const draw=(state,resets,tick)=>{
    labels.length=0
    wheel.userData.update(0,78,8,.8,1,{...state,resets},20+tick/120,false,2,1,{speedUnits:'km/h'})
    return [...labels]
  }
  function check(values,alt,bank,rate){
    for(const key of ['LAND','ALT '+alt+' M','BANK '+bank+'°',rate+' M/S'])
      assert.ok(values.includes(key),'missing '+key)
  }
  check(draw(approach,0,0),0,'+18',-9)
  assert.deepEqual(draw(retry,0,1),[])
  check(draw(retry,1,2),17,0,0)
  assert.deepEqual(draw(approach,1,3),[])
  check(draw({...retry,y:19},2,4),19,0,0)
  check(draw(approach,1,1),0,'+18',-9)
  check(draw(retry,1,1),17,0,0)
}))
