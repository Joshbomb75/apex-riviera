// Run from the same build as orbit-trials.mjs. Keep every car in its own
// slot, with its original equipment and livery. Only the chase camera moves.
import {readFileSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {build} from 'esbuild'
import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'

const {SHOTS='dist/orbit-pace',WIDTH='640',CHROME='/usr/bin/chromium'}=process.env
const width=Number(WIDTH),height=Math.round(width*9/16)
const frames=JSON.parse(readFileSync(resolve(SHOTS,'frames.json')))
const {outputFiles}=await build({bundle:true,write:false,stdin:{resolveDir:process.cwd(),contents:`
import {Vector3} from 'three'
import {createOrbitGraphics} from './src/orbit/render.js'
import * as course from './src/orbit/course.js'
import {eventCamera} from './src/flight/camera.js'
import {FreeLook} from './src/freeLook.js'
import {applyProfile,profiles} from './src/profile.js'
const canvas=document.querySelector('canvas')
const settings={wet:false,scale:1,halo:0,motion:1,fov:63,blur:.65,tear:0,dirt:false,chassis:0,livery:0}
applyProfile(settings,profiles[0])
const g=createOrbitGraphics(canvas,settings)
const glance=new FreeLook()
const models=()=>g.scene.children.filter(m=>m.userData.mirrors)
let state
g.scene.onBeforeRender=(_renderer,_scene,camera)=>{
  if(!state||camera!==g.camera)return
  if(state.pair){
    const cars=models()
    const centre=cars[0].position.clone().lerp(cars[3].position,.5)
    const {yaw}=course.sample(state.cars[0].s)
    camera.position.copy(centre).add(new Vector3(19*Math.sin(yaw),14,19*Math.cos(yaw)))
    camera.lookAt(centre)
    camera.updateMatrixWorld()
    return
  }
  if(!state.focus)return
  const {focus,cars,time}=state
  eventCamera('orbit',course,camera,models()[focus],cars[focus],5,time,settings,glance)
}
window.ready=g.prepare()
window.draw=shot=>{
  state=shot
  g.draw(1/60,state,5)
  const visible=(shot.pair?[0,3]:[shot.focus]).every(id=>{
    const car=models()[id]
    const centre=car.position.clone().add(new Vector3(0,.55,0)).project(g.camera)
    return car.visible&&centre.toArray().every(v=>Math.abs(v)<1)
  })
  return {visible,error:g.renderer.getContext().getError(),
    triangles:g.renderer.info.render.triangles,jpeg:canvas.toDataURL('image/jpeg',.96).split(',')[1]}
}
window.closeView=()=>g.dispose()
`}})
assert.equal(frames.length,63)
const browser=await chromium.launch({executablePath:CHROME,args:[
  '--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-dev-shm-usage'
]})
try{
  const page=await browser.newPage({offline:true,viewport:{width,height}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,300))})
  await page.setContent('<!doctype html><canvas></canvas>')
  await page.addScriptTag({content:outputFiles[0].text})
  await page.evaluate(()=>window.ready)
  const cells=[]
  for(const shot of frames){
    const {assist,focus,label}=shot
    const pair=['behind','alongside','ahead'].includes(label)
    const {visible,error,triangles,jpeg}=await page.evaluate(s=>window.draw(s),{...shot,pair})
    const name=(assist?'assisted':'direct')+'-'+(pair?'pass':focus)+'-'+label+'.jpg'
    assert.deepEqual(errors,[])
    assert.ok(visible&&triangles>0&&jpeg.length>1000,name)
    assert.equal(error,0)
    writeFileSync(resolve(SHOTS,name),Buffer.from(jpeg,'base64'))
    console.log(name,triangles)
    const start=frames.find(f=>f.focus===focus&&f.assist===assist&&f.label==='launch').time
    const description=(assist?'Assisted':'Direct')+' · '+(pair?'Player and rival 3':focus?'Rival '+focus:'Player')+' · '+label
    cells.push('<figure><img src="'+name+'" alt="'+description+'"><figcaption>'+description+
      '<br>+'+(shot.time-start).toFixed(3)+' s · '+Math.round(shot.cars[focus].speed*3.6)+' km/h</figcaption></figure>')
  }
  writeFileSync(resolve(SHOTS,'index.html'),'<!doctype html><meta charset="utf-8"><title>Earthrise flight splits</title>'+
    '<style>body{background:#151923;color:white;font:16px sans-serif}main{display:grid;grid-template-columns:repeat(3,1fr)}'+
    'img{width:100%}figure{margin:6px}</style><h1>Earthrise flight splits</h1><main>'+cells.join('')+'</main>')
  await page.evaluate(()=>window.closeView())
}finally{await browser.close()}
