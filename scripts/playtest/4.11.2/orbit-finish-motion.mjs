// After orbit-finish.mjs, run from the game checkout with two SHOTS folders:
// node scripts/playtest/4.11.2/orbit-finish-motion.mjs /tmp/before /tmp/after
// Use the four 60 Hz samples ending on the crossing tick. Chromium decodes
// the saved PNGs without requesting a second race or a WebGL context.
import assert from 'node:assert/strict'
import {readFileSync,readdirSync} from 'node:fs'
import {join} from 'node:path'
import {chromium} from 'playwright-core'
import {PerspectiveCamera,Vector3} from 'three'
import {length,sample} from '../../../src/orbit/course.js'

const [before,after]=process.argv.slice(2)
assert.ok(before&&after,'Supply both SHOTS directories')
const ticks=[-6,-4,-2,0],line=sample(length).z
const read=(dir,name)=>JSON.parse(readFileSync(join(dir,name,'frames.json')))
  .filter(f=>ticks.includes(f.step))

function lens(frame,width,height){
  // Recover the focal length from the logged projection of the right end
  // of the 20 m reference span. This includes the actual speed-dependent FOV.
  const camera=new PerspectiveCamera(60,width/height)
  camera.matrixWorld.fromArray(frame.camera)
  camera.position.setFromMatrixPosition(camera.matrixWorld)
  camera.matrixWorldInverse.copy(camera.matrixWorld).invert()
  const edge=new Vector3(10,0,line).applyMatrix4(camera.matrixWorldInverse)
  const focal=(width/2-frame.line[5][0])*edge.z/edge.x
  assert.ok(Number.isFinite(focal)&&focal>0)
  camera.fov=360/Math.PI*Math.atan(.5*height/focal)
  camera.updateProjectionMatrix()
  return camera
}

function pairs(frame,next,width,height){
  const from=lens(frame,width,height),to=lens(next,width,height)
  const p=new Vector3(),o=from.position,points=[]
  for(let j=0;j<height;j++)for(let i=0;i<width;i++){
    p.set((i+.5)*2/width-1,1-(j+.5)*2/height,0).unproject(from).sub(o)
    if(p.y>=0)continue
    p.multiplyScalar((.036-o.y)/p.y).add(o)
    const x=Math.abs(p.x),s=line-p.z
    if(x<6.9||x>9.2||s<60||s>290)continue
    // Follow a fixed point on the same 36 mm reference plane on both
    // builds. Use bilinear filtering for subpixel coordinates.
    p.project(to)
    const u=(1+p.x)*width/2-.5,v=(1-p.y)*height/2-.5
    assert.ok(u>=0&&u<width-1&&v>=0&&v<height-1)
    points.push([i,j,u,v])
  }
  assert.equal(points.length,frame.strips.count,'Source region does not match the capture')
  return points
}

async function measure(page,dir,name,frames){
  const images=ticks.map(t=>readFileSync(join(dir,name,t+'.png')).toString('base64'))
  const [w,h]=await page.evaluate(async images=>{
    window.photos=[]
    for(const data of images){
      const image=new Image()
      image.src='data:image/png;base64,'+data
      await image.decode()
      const canvas=document.createElement('canvas')
      canvas.width=image.width
      canvas.height=image.height
      const ctx=canvas.getContext('2d')
      ctx.drawImage(image,0,0)
      photos.push(ctx.getImageData(0,0,image.width,image.height))
    }
    if(photos.some(p=>p.width!==photos[0].width||p.height!==photos[0].height))throw Error('Changing frame size')
    return [photos[0].width,photos[0].height]
  },images)
  const changes=[]
  for(let k=0;k<frames.length-1;k++){
    const points=pairs(frames[k],frames[k+1],w,h)
    const {bright,deltas}=await page.evaluate(({k,points})=>{
      const mean=(idx,x,y)=>{
        const {data,width}=photos[idx],i=4*(x+width*y)
        return (data[i]+data[i+1]+data[i+2])/3
      }
      let bright=0
      const deltas=points.map(([x,y,u,v])=>{
        const a=Math.floor(u),b=Math.floor(v),dx=u-a,dy=v-b
        const sample=row=>(1-dx)*mean(k+1,a,row)+dx*mean(k+1,a+1,row)
        const old=mean(k,x,y)
        if(old>140)bright++
        return Math.abs(old-((1-dy)*sample(b)+dy*sample(b+1)))
      })
      return {bright,deltas}
    },{k,points})
    assert.equal(bright,frames[k].strips.bright,'PNG does not match source frame')
    for(const delta of deltas)changes.push(delta)
  }
  assert.ok(changes.length)
  changes.sort((a,b)=>a-b)
  const rank=(changes.length-1)*.95,lo=Math.floor(rank),hi=Math.ceil(rank)
  const p95=changes[lo]+(changes[hi]-changes[lo])*(rank-lo)
  return {samples:changes.length,over40:changes.filter(d=>d>40).length,p95:+p95.toFixed(2)}
}

const names=readdirSync(before).filter(name=>/^(0|8)-solo-lap-(chase|cockpit)-live$/.test(name))
assert.ok(names.length,'No solo crossing pairs found')
const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',
  args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']})
try{
  const page=await browser.newPage()
  for(const name of names){
    const a=read(before,name),b=read(after,name)
    assert.deepEqual(a.map(f=>f.step),ticks)
    const pose=({strips,...state})=>state
    assert.deepEqual(a.map(pose),b.map(pose),'The two runs must use matching poses and time')
    const old=await measure(page,before,name,a),current=await measure(page,after,name,b)
    assert.equal(old.samples,current.samples)
    console.log(name,{before:old,after:current})
  }
}finally{await browser.close()}
