import test from 'node:test'
import assert from 'node:assert/strict'
import {MeshLambertMaterial,Ray,Texture,Vector3} from 'three'
import {createTrack} from '../src/track.js'
import {siroccoDetail} from '../src/sirocco.js'

// Record the actual triangle split used in scenery.js. Keep other lots
// unavailable to isolate the race-day structures from hotels and palms.
function venue(){
  const track=createTrack(null,'dune')
  const faces=[],update=[],poles=[],lamps=[]
  const unlit={
    pole(a,b,r,color,sides=4){poles.push({a,b,sides})},
    quad(a,b,c,d,color){lamps.push({a,b,c,d,color})}
  }
  siroccoDetail({
    track,update,scene:{},free:()=>false,glow(){},luminous:unlit,
    canvasMap:()=>new Texture(),lit:opts=>new MeshLambertMaterial(opts),
    batch(x,z,material,size,shadow=true){
      function tri(a,b,c){faces.push({a,b,c,material,shadow})}
      return {...unlit,tri,quad(a,b,c,d){tri(a,b,c);tri(a,c,d)}}
    }
  })
  return {track,faces,poles,lamps,advance:wet=>update.forEach(fn=>fn(0,wet))}
}

const hit=new Vector3()
const cast=(ray,faces)=>faces.find(({a,b,c})=>ray.intersectTriangle(a,b,c,false,hit))

test('Sirocco canopy casts one broad band of daylight shade across Turn 3',()=>{
  const {track,faces}=venue()
  const cloth=faces.filter(f=>f.shadow&&f.material&&!f.material.map)
  const ray=new Ray(new Vector3(),new Vector3(-.52,.29,-.78).normalize())
  for(const x of [-6,0,6]){
    const shaded=[]
    for(let s=1990;s<=2150;s++){
      const {pos,right}=track.sample(s)
      ray.origin.copy(pos).addScaledVector(right,x)
      if(cast(ray,cloth))shaded.push(s)
    }
    assert.ok(shaded.length>=36,'Too little shade at offset '+x)
    assert.equal(shaded.at(-1)-shaded[0]+1,shaded.length,'Broken shade at offset '+x)
  }
})

test('Sirocco wall inlay ends 194 m before Turn 4 and stays lit in rain',()=>{
  const {track,faces,advance}=venue()
  const tile=faces.filter(f=>f.material?.map)
  const wall=distance=>{
    const {pos,right,up}=track.sample(track.turns[3].start-distance)
    return cast(new Ray(pos.addScaledVector(up,.65),right.negate()),tile)
  }
  // The cue is fixed. Actual braking varies with approach speed and grip.
  for(const d of [290,250,225,200,195]){
    const panel=wall(d)
    assert.ok(panel,'Missing tile at '+d+' m')
    const {pos,right}=track.sample(track.turns[3].start-d)
    const edge=pos.sub(hit).dot(right)
    assert.ok(edge>8.9&&edge<9,'Inlay must stay on the outside barrier')
  }
  for(const d of [193,185,169])assert.equal(wall(d),undefined)
  const {material}=wall(200)
  advance(false)
  const dry=material.emissiveIntensity
  advance(true)
  assert.ok(material.emissiveIntensity>dry)
  advance(false)
  assert.equal(material.emissiveIntensity,dry)
})

test('Sirocco has two low shade roofs clear of the Turn 11 approach',()=>{
  const {track,faces,poles,lamps}=venue()
  const east=({a})=>a.x>1000&&a.z>200
  const roofs=faces.filter(east),supports=poles.filter(east),edges=lamps.filter(east)
  // Cast through the interior of each span, well away from its trim.
  for(const [x,z] of [[1190,334],[1135,348]]){
    const ray=new Ray(new Vector3(x,120,z),new Vector3(0,-1,0))
    assert.ok(cast(ray,roofs),'Missing shade over the dune at '+x)
  }
  const approach=[]
  const turn=track.turns[10]
  for(let s=track.turns[9].end;s<=turn.end;s+=5)approach.push(track.sample(s).pos)
  const points=[...roofs,...supports,...edges].flatMap(({a,b,c,d})=>[a,b,c,d].filter(Boolean))
  for(const {x,y,z} of points){
    assert.ok(y<90,'Keep the roofline below the old tower')
    assert.ok(approach.every(p=>(p.x-x)**2+(p.z-z)**2>35**2),'Keep the braking zone clear')
  }
  assert.ok(edges.length>0&&edges.every(({color})=>color.r>color.g&&color.g>color.b),'Warm lip lighting')
  const triangles=roofs.length+edges.length*2+supports.reduce((sum,p)=>sum+2*p.sides,0)
  assert.ok(triangles<=1731,'Stay inside the previous landmark triangle budget')
})
