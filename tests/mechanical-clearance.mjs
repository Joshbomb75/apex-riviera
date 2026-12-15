// Run from the project root after npm ci.
// node tests/mechanical-clearance.mjs [flight|orbit|dive ...]
// SAMPLES=100 CHASSIS=0 MATCH='hatch|shutter' REPORT=1 node tests/mechanical-clearance.mjs
// REPORT lists all crossings without failing. Without it, a crossing fails QA.
// INTERNAL=1 includes intentional overlaps in telescopes and support joints.
// Coordinates are car-local metres (+X starboard, +Y up, -Z forward).
import {build} from 'esbuild'
import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'

const args=process.argv.slice(2),kits=args.length?args:['flight','orbit','dive']
const samples=Number(process.env.SAMPLES||100),chassis=Number(process.env.CHASSIS||0)
assert.ok(Number.isInteger(samples)&&samples>=4&&samples<=5000)
assert.ok([0,1,2].includes(chassis)&&kits.every(k=>['flight','orbit','dive'].includes(k)))
const bundle=await build({stdin:{resolveDir:process.cwd(),contents:`
  export * as T from 'three'
  export {createCar,createHelmet} from './src/car.js'
  export {createWings} from './src/flight/wings.js'
  export {createOrbitalKit} from './src/orbit/kit.js'
  export {createDiveKit} from './src/dive/kit.js'
  export {CanyonRace} from './src/flight/race.js'
  export {OrbitRace} from './src/orbit/race.js'
  export {DiveRace} from './src/dive/race.js'
  export {sample as slipway} from './src/dive/course.js'`},
  bundle:true,write:false,format:'iife',globalName:'Rig'})

function audit({kit,samples,chassis,match,internal}){
  const {T,createCar,createHelmet,createWings,createOrbitalKit,createDiveKit,CanyonRace,OrbitRace,DiveRace,slipway}=Rig
  const {Box3,Matrix4,Vector3:V}=T
  const {abs,min,max}=Math
  const started=performance.now()
  const flight=kit==='flight',dive=kit==='dive',test=match?new RegExp(match,'i'):null
  const color=0xff5d0a
  const car=createCar(color,true,0,chassis,0,kit)
  const driver=createHelmet(0,!flight)
  driver.name='Driver'
  car.add(driver)
  const base=new Set()
  car.traverse(o=>base.add(o))
  const pose=flight?createWings(car,{body:car,scale:.25}):(dive?createDiveKit:createOrbitalKit)(car,color)
  const Race=flight?CanyonRace:dive?DiveRace:OrbitRace
  const race=new Race({solo:true})
  const keys=dive?['covers','jets','fins']:flight?['deploy']:['jets']
  const state=()=>({...race.player,t:race.time})
  // Sample each stroke by travel, not clock time. Reversing the launch
  // sequence is wrong for Borealis. Covers and pump rates change on exit.
  const out=[state()],back=[]
  let launch
  for(let i=0;i<120*90;i++){
    race.tick(1/120,{throttle:1})
    const c=race.player
    if(c.resets)throw Error('Unexpected reset during clearance run')
    if(c.air){launch??=state();continue}
    if(launch){
      back.push(state())
      if(keys.every(key=>!c[key])&&!c.canopy)break
    }else out.push(state())
  }
  if(!launch||!back.length||keys.some(key=>back.at(-1)[key]))throw Error('Incomplete stroke')
  function stroke(list,n,axes=keys){
    const result=[]
    const total=c=>axes.reduce((v,k)=>v+c[k],0)
    const begin=total(list[0]),end=total(list.at(-1))
    if(abs(end-begin)<.99)throw Error('No travel for '+kit)
    let next=1
    for(let i=0;i<=n;i++){
      if(i===0||i===n){result.push(i?list.at(-1):list[0]);continue}
      const target=begin+(end-begin)*i/n
      while(next<list.length-1&&(target-total(list[next]))*(end-begin)>0)next++
      const a=list[next-1],b=list[next],f=(target-total(a))/(total(b)-total(a))
      const c={...a}
      // Resolve sub-tick positions just as the replay renderer does.
      for(const k of Object.keys(c))if(typeof c[k]==='number')c[k]+=f*(b[k]-a[k])
      result.push(c)
    }
    return result
  }

  // Identify the owning part before testing individual material batches.
  // Ignore plume sprites, decal planes, baked contact shadows and labels.
  function part(mesh){
    const path=[]
    for(let p=mesh;p&&p!==car;p=p.parent)if(p.name)path.push(p.name)
    const name=path[0]||'Body'
    if(base.has(mesh)){
      const wheel=path.find(s=>/^[FR][LR] upright$/.test(s))
      // The painted tyre letters are alpha cutouts on square billboards.
      if(wheel&&mesh.material.alphaTest>0)return
      return {name:wheel||name,kind:wheel?'wheel':'body'}
    }
    if(/pressure leaf|roll-up laminate|seal pins/i.test(name))return {name,kind:'seal'}
    if(path.includes('Canopy guides'))return {name,kind:'guide'}
    if(path.some(s=>/plume|wake/i.test(s)))return
    if(/skirt shutter/i.test(name))return {name,kind:'shutter'}
    if(/hatch|bay door|root panel/i.test(name))return {name,kind:'door'}
    if(/well|housing|cassette|sidepod/i.test(name))return {name,kind:'wall'}
    if(/sleeve|flaperon|spar locks|position lights|nacelle|bell|bayonet|nozzle|impeller|waterjet|plane|vernier|attitude port/i.test(name))
      return {name,kind:'payload'}
    if(/hydraulic|transfer ram|crosshead|rail slide|pump yoke|board link|lift carriage|swing arm/i.test(name))return {name,kind:'arm'}
  }
  function compare(a,b){
    const pair=[a.kind,b.kind]
    if(pair.includes('seal'))return !pair.includes('guide')&&a.kind!==b.kind
    if(pair.includes('guide'))return pair.some(k=>['payload','arm','door','shutter','wall'].includes(k))
    if(flight&&!internal){
      // Positive attachments: lamps seated in the outer tip, ram ends in
      // their clevises and a crosshead bearing under the first sleeve.
      const named=(r,s)=>r.test(a.name)&&s.test(b.name)||s.test(a.name)&&r.test(b.name)
      if(named(/position lights/,/sleeve 7$/)||named(/Lift hydraulics/,/sleeve [134]$/)||
          named(/crosshead/,/sleeve 1$/))return false
    }
    if(a.kind==='payload'&&b.kind==='payload')return a.name!==b.name
    if(pair.includes('arm'))return a.kind!==b.kind
    if(pair.includes('wheel'))return pair.some(k=>['payload','door','shutter','wall'].includes(k))
    if(pair.includes('body'))return pair.some(k=>['payload','door','shutter'].includes(k))
    if(pair.includes('wall'))return pair.some(k=>['payload','shutter','door'].includes(k))
    if(pair.includes('door'))return pair.some(k=>['payload','shutter'].includes(k))||
      a.kind===b.kind&&a.name!==b.name
    if(pair.includes('shutter'))return pair.every(k=>['payload','shutter'].includes(k))&&a.owner!==b.owner
    return false
  }

  // Refit the bounding volume hierarchy when world matrices or deformed
  // vertices change. A changed draw range needs a fresh tree instead.
  function tree(tris){
    const box=new Box3()
    for(const tri of tris)box.union(tri.box)
    if(tris.length<=8)return {box,tris}
    const size=box.getSize(new V())
    const axis=size.x>=size.y&&size.x>=size.z?'x':size.y>=size.z?'y':'z'
    const center=t=>t.box.min[axis]+t.box.max[axis]
    tris.sort((a,b)=>center(a)-center(b))
    const mid=tris.length>>1
    return {box,left:tree(tris.slice(0,mid)),right:tree(tris.slice(mid)),count:tris.length}
  }
  function fit(node){
    if(node.tris){
      node.box.makeEmpty()
      for(const tri of node.tris)node.box.union(tri.box)
    }else node.box.copy(fit(node.left)).union(fit(node.right))
    return node.box
  }
  function geometry(m){
    const {position,mesh,world}=m
    const {drawRange,index}=mesh.geometry
    const end=min(drawRange.start+drawRange.count,index?.count??position.count)
    if(!m.dirty&&m.root&&m.end===end&&m.first===drawRange.start)return m.root
    const verts=m.verts??=Array.from({length:position.count},()=>new V())
    for(let i=0;i<verts.length;i++)verts[i].fromBufferAttribute(position,i).applyMatrix4(world)
    if(!m.faces||m.end!==end||m.first!==drawRange.start){
      m.end=end
      m.first=drawRange.start
      m.root=null
      const vertex=i=>verts[index?index.getX(i):i]
      m.faces=[]
      for(let i=m.first;i<end;i+=3){
        m.faces.push({id:i/3,v:[vertex(i),vertex(i+1),vertex(i+2)],box:new Box3(),normal:new V()})
      }
    }
    for(const tri of m.faces){
      tri.box.setFromPoints(tri.v)
      T.Triangle.getNormal(...tri.v,tri.normal)
      tri.offset=tri.normal.dot(tri.v[0])
    }
    if(!m.root)m.root=tree(m.faces)
    else fit(m.root)
    m.dirty=false
    return m.root
  }
  const meshes=[],local=new Matrix4()
  car.traverse(mesh=>{
    if(!mesh.isMesh||mesh.renderOrder===-1||mesh.material.isShaderMaterial)return
    const tag=part(mesh)
    if(!tag)return
    const position=mesh.geometry.attributes.position
    if(!position?.count)return
    const count=mesh.isInstancedMesh?mesh.count:1
    for(let i=0;i<count;i++){
      meshes.push({...tag,mesh,owner:mesh.name?mesh:mesh.parent,position,i,box:new Box3(),world:new Matrix4()})
    }
  })
  function refresh(m){
    const {mesh,position,world}=m
    for(let node=mesh;node;node=node.parent)if(!node.visible)return false
    if(mesh.isInstancedMesh){
      if(m.i>=mesh.count)return false
      mesh.getMatrixAt(m.i,local)
      local.premultiply(mesh.matrixWorld)
    }else local.copy(mesh.matrixWorld)
    if(!mesh.geometry.drawRange.count)return false
    if(m.version!==position.version||!local.equals(world)){
      if(m.version!==position.version)mesh.geometry.computeBoundingBox()
      m.version=position.version
      world.copy(local)
      m.box.copy(mesh.geometry.boundingBox).applyMatrix4(world)
      if(!Number.isFinite(m.box.min.x+m.box.max.y+m.box.min.z))throw Error('Invalid pose '+m.name)
      m.dirty=true
    }
    return true
  }

  // Clip each triangle against the other triangle's plane. Their two
  // segments share one line. An overlap greater than 0.1 mm on that line
  // is a crossing. Coplanar faces and pure edge contacts do not count.
  const a0=new V(),a1=new V(),b0=new V(),b1=new V(),line=new V()
  function cut(face,plane,lo,hi){
    const [a,b,c]=face.v,n=plane.normal,d=plane.offset
    const x=n.dot(a)-d,y=n.dot(b)-d,z=n.dot(c)-d
    if(min(x,y,z)>=-1e-6||max(x,y,z)<=1e-6)return false
    if((x>0)===(y>0)){
      lo.lerpVectors(a,c,x/(x-z));hi.lerpVectors(b,c,y/(y-z))
    }else if((x>0)===(z>0)){
      lo.lerpVectors(a,b,x/(x-y));hi.lerpVectors(c,b,z/(z-y))
    }else{
      lo.lerpVectors(b,a,y/(y-x));hi.lerpVectors(c,a,z/(z-x))
    }
    return true
  }
  function crossing(a,b){
    if(!cut(a,b,a0,a1)||!cut(b,a,b0,b1))return
    line.subVectors(a1,a0).normalize()
    const start=a0.dot(line),end=a1.dot(line)
    const u=b0.dot(line),v=b1.dot(line)
    const low=max(start,min(u,v)),high=min(end,max(u,v))
    if(high-low>.0001)return a0.addScaledVector(line,.5*(low+high)-start)
  }
  // Exercise a true crossing and three false positives even on a clean kit.
  function face(...points){
    const v=points.map(p=>new V(...p)),normal=T.Triangle.getNormal(...v,new V())
    return {v,normal,offset:normal.dot(v[0])}
  }
  const xy=face([-1,-1,0],[1,-1,0],[0,1,0])
  const xz=y=>face([0,y,-1],[1,y,1],[-1,y,1])
  if(!crossing(xy,xz(0))||crossing(xy,xz(1))||crossing(xy,xz(2))||crossing(xy,xy))
    throw Error('Triangle intersection self-test failed')
  // Test moving parts outside the small regions that form their joints.
  // Derive pivots from this pose, never from the fully deployed positions.
  function bearing(a,b){
    const door=a.kind==='door'&&b.kind==='wall'?a:b.kind==='door'&&a.kind==='wall'?b:null
    if(door&&!/root panel/.test(door.name)){
      // The rotating and fixed hatch knuckles share a longitudinal pin.
      const p=door.owner.getWorldPosition(new V())
      return v=>Math.hypot(v.x-p.x,v.y-p.y)<.024
    }
  }
  let comparisons=0,boxes=0
  function hit(a,b,attached){
    boxes++
    if(!a.box.intersectsBox(b.box))return
    if((a.count||0)>(b.count||0))return hit(a.left,b,attached)||hit(a.right,b,attached)
    if(b.count)return hit(a,b.left,attached)||hit(a,b.right,attached)
    for(const ta of a.tris)for(const tb of b.tris){
      if(!ta.box.intersectsBox(tb.box))continue
      comparisons++
      const point=crossing(ta,tb)
      if(point&&attached?.(point))continue
      if(point)return {point:point.toArray().map(n=>+n.toFixed(4)),triangles:[ta.id,tb.id]}
    }
  }
  const pairs=[]
  for(let i=0;i<meshes.length;i++)for(const b of meshes.slice(i+1)){
    const a=meshes[i],pair=a.name+' × '+b.name
    if(compare(a,b)&&(!test||test.test(pair)))pairs.push({a,b,pair})
  }
  if(!pairs.length)throw Error('No matching pairs for '+kit)
  const hits=new Map(),covered=new Set(),names=new Set()
  function check(c,direction,canopy=false){
    const grade=dive?slipway(c.s).pitch:flight?race.route.rampAngle(c.s):0
    const travel=[0,1,2,3].map(i=>c.air?-.03:T.MathUtils.clamp(
      -c.ride+(i<2?-1.63:1.855)*(c.pitch-grade)+(i%2?-.815:.815)*c.bank,-.062,.062))
    driver.userData.update(c,1/60)
    car.userData.update(c.steer,c.spin,c.t,{},travel,0)
    if(flight)pose(c.deploy,c.bank,c.t,c)
    else pose(c,c.t)
    car.updateMatrixWorld(true)
    for(const m of meshes)m.active=refresh(m)
    const seen=new Set()
    for(const {a,b,pair} of pairs){
      if(canopy&&a.kind!=='seal'&&b.kind!=='seal')continue
      if(!a.active||!b.active||seen.has(pair))continue
      covered.add(a.kind);covered.add(b.kind);names.add(a.name);names.add(b.name)
      if(!a.box.intersectsBox(b.box))continue
      const found=hit(geometry(a),geometry(b),bearing(a,b))
      if(!found)continue
      seen.add(pair)
      const id=direction+' '+pair
      const progress=canopy?'canopy '+c.canopy.toFixed(4):keys.map(k=>+c[k].toFixed(4)).join('/')
      const entry=hits.get(id)??{id,from:progress,count:0,...found}
      entry.to=progress
      entry.count++
      hits.set(id,entry)
    }
  }
  for(const c of stroke(out,Math.floor(samples/2)))check(c,'out')
  check(launch,'full')
  // The largest bell excursions happen in free flight, not at launch.
  if(!flight)for(const jetX of [-1,1])for(const jetY of [-1,1])
    check({...launch,jetX,jetY},'vector')
  for(const c of stroke(back,Math.ceil(samples/2)))check(c,'in')
  // The canopy closes ahead of the payload and reopens after stowage.
  // Sample the flexible laminate separately so neither stroke is skipped.
  let poses=samples+(flight?3:7)
  // Stress the joints away from the ideal assisted line. Combine full
  // steering lock and heavy suspension travel on the road. In flight,
  // combine roll, flap, brake and flex extrema at both control stops.
  for(const turn of [-1,1])for(const load of [-1,1]){
    for(const c of [out[0],...stroke(out,4).slice(1,-1)]){
      check({...c,steer:.41*turn,ride:load*.062,latG:4.5*turn,longG:load>0?2.5:-4.5},'lock')
      poses++
    }
    if(flight){
      check({...launch,bank:turn*1.2,aileron:load,flex:load>0?3.1:-.6,alpha:.24,brake:1},'roll')
      poses++
    }
  }
  if(!flight&&pairs.some(({a,b})=>a.kind==='seal'||b.kind==='seal')){
    const n=Math.ceil(samples/4)
    for(const c of stroke(out,n,['canopy']))check(c,'seal',true)
    for(const c of stroke(back,n,['canopy']))check(c,'unseal',true)
    poses+=2*(n+1)
  }
  if(!flight){
    // Both tapered halves wrap around the helmet. Check actual triangles
    // at both steering stops, then shift the driver 3 mm aft to verify
    // clearance to the curved glass under braking and acceleration.
    pose({...launch,canopy:1},launch.t)
    const glass=meshes.filter(m=>m.name==='Roll-up laminate')
    const suit=meshes.filter(m=>driver.getObjectById(m.mesh.id))
    if(glass.length!==2||!suit.length)throw Error('Incomplete helmet clearance rig')
    const z=driver.position.z
    for(const steer of [-.43,0,.43])for(const latG of [-4.5,0,4.5])for(const longG of [-4.5,2.5]){
      driver.userData.update({...launch,steer,latG,longG,impact:0,shock:0},1)
      for(const dz of [0,.003]){
        driver.position.z=z+dz
        car.updateMatrixWorld(true)
        for(const pane of glass)for(const part of suit){
          if(!refresh(pane)||!refresh(part)||!pane.box.intersectsBox(part.box))continue
          const contact=hit(geometry(pane),geometry(part))
          if(contact)throw Error('Helmet clearance at '+contact.point.join(', '))
        }
      }
      driver.position.z=z
    }
  }
  if(!match){
    const required=flight?['Port sleeve 1','Starboard sleeve 7','Port root panel','Lift hydraulics']:
      ['Pressure leaf','Roll-up laminate','Canopy guides',...(dive?
        ['Pump impeller','Vector nozzle','Dive plane','RL skirt shutter','FR skirt shutter']:
        ['Orbital nacelle','Retro sleeve','Vector bell','Upper bay door','Lower bay door'])]
    for(const name of required)if(!names.has(name))throw Error('No clearance pairs for '+name)
  }
  return {kit,keys,poses,covered:[...covered],boxes,comparisons,ms:Math.round(performance.now()-started),hits:[...hits.values()]}
}

const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',args:['--no-sandbox']})
let failed=0
try{
  for(const kit of kits){
    const page=await browser.newPage()
    await page.addScriptTag({content:bundle.outputFiles[0].text})
    const result=await page.evaluate(audit,{kit,samples,chassis,match:process.env.MATCH,internal:process.env.INTERNAL})
    await page.close()
    console.log(kit,'chassis',chassis,result.keys.join('/'),result.poses,'poses',result.boxes,'BVH checks',result.comparisons,'triangle checks',result.ms+'ms',result.covered.join('/'))
    if(!process.env.MATCH)for(const kind of ['body','wheel','door','payload','arm','wall',...(kit==='dive'?['shutter']:[]),...(kit==='flight'?[]:['seal','guide'])])
      assert.ok(result.covered.includes(kind),'No samples for '+kind)
    for(const {id,from,to,count,point,triangles} of result.hits){
      console.log(id,from,'→',to,'('+count+' poses), first XYZ',point.join(', '),'faces',triangles.join('/'))
      failed++
    }
  }
}finally{await browser.close()}
if(!process.env.REPORT)assert.equal(failed,0,'Unexpected mechanical intersections')
