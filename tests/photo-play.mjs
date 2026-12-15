// Exercise both the low and HDR paths with two identical resolution charts.
// The near chart is in focus. The farther chart should soften only when
// the lens opens. Decode the actual browser download to check the pixels.
import {build} from 'esbuild'
import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'

const {outputFiles}=await build({stdin:{resolveDir:process.cwd(),contents:`
  import * as T from 'three'
  import {photo} from './src/photo.js'
  import {frameCamera,mechanismFraming,renderFrame} from './src/photoLens.js'
  import {createOptics} from './src/optics.js'
  const renderer=new T.WebGLRenderer({antialias:true})
  const width=640,height=360
  renderer.setSize(width,height)
  renderer.toneMapping=T.ACESFilmicToneMapping
  renderer.domElement.id='world'
  document.body.append(renderer.domElement)
  const gl=renderer.getContext()
  const optics=createOptics(renderer)
  optics.resize(2,width,height)
  const camera=new T.PerspectiveCamera(30,width/height,.065,800)
  const car=new T.Group()
  const scene=new T.Scene()
  const race={cars:[{s:0,x:0,speed:0,air:true,deploy:1}]}
  const frame={camera,models:[car],race,dt:0,t:4,quality:2,cockpit:false,menu:false,behind:false}
  const mat=new T.ShaderMaterial({
    vertexShader:'void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:'void main(){float k=step(2.,mod(gl_FragCoord.x,4.));gl_FragColor=vec4(vec3(.025+.68*k),1.);}'
  })
  for(const d of [5,35]){
    const strip=new T.Mesh(new T.PlaneGeometry(100,100),mat)
    strip.position.set(d===5?-50:0,0,-d)
    scene.add(strip)
  }
  window.checkFraming=()=>{
    for(const kind of ['flight','orbit','dive'])for(const span of [0,.4,1]){
      const p={x:0,air:true,deploy:span,canopy:1,covers:span,jets:span}
      const pose=()=>{
        frameCamera(camera,[car],p,kind)
        return [...camera.matrixWorld.elements,camera.fov]
      }
      const replay=pose()
      photo.open(false,kind==='flight'?span:0,mechanismFraming(kind,p,camera.aspect))
      const matches=()=>pose().every((n,i)=>Math.abs(n-replay[i])<1e-8)
      if(!matches())throw Error('Changed framing on entry: '+kind)
      photo.press('ArrowRight')
      if(matches())throw Error('Orbit did not move: '+kind)
      photo.press('KeyR')
      if(!matches())throw Error('Changed framing on reset: '+kind)
      photo.close()
    }
  }
  window.input=()=>{
    photo.open(false,1)
    photo.tick(0)
    const pose=()=>{
      frameCamera(camera,[car],race.cars[0],'flight')
      return [...camera.position.toArray(),camera.fov]
    }
    const begin=pose()
    photo.press('ArrowUp')
    const turn=pose()
    photo.press('Equal')
    const zoom=pose()
    photo.tick(20,{axes:[1,0,0,0]})
    const stick=pose()
    photo.pad({2:true})
    const guide=!document.querySelector('#still aside').hidden
    photo.pad({4:true})
    const hidden=document.querySelector('#still').classList.contains('clean')
    photo.press('KeyH')
    photo.pad({3:true})
    const reset=pose()
    photo.pad({1:true})
    return {begin,turn,zoom,stick,guide,hidden,reset,closed:!document.querySelector('#still')}
  }
  // The same line profile works on WebGL RGBA and on decoded PNG RGBA.
  window.profile=(rgba)=>{
    const result=[]
    for(const start of [40,360]){
      let contrast=0
      for(let i=start;i<start+200;i++){
        const n=i*4
        contrast+=Math.abs(rgba[n]-rgba[n+8])
      }
      result.push(+(contrast/200).toFixed(2))
    }
    return result
  }
  window.still=(hdr,deep,save=false)=>{
    if(!photo.active)photo.open(true)
    Object.assign(photo.state,{distance:5,focus:0,plane:5,lens:120,fStop:deep?9:0,exposure:.1})
    if(save)photo.pad({0:true})
    camera.position.set(0,0,0)
    camera.quaternion.identity()
    camera.fov=30
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    renderFrame(renderer,scene,camera,hdr?optics:null,0,{quality:hdr?2:0,wet:false},'still',0,frame)
    const rgba=new Uint8Array(width*4)
    gl.readPixels(0,180,width,1,gl.RGBA,gl.UNSIGNED_BYTE,rgba)
    return {contrast:window.profile(rgba),error:gl.getError(),exposure:renderer.toneMappingExposure}
  }
  window.finish=()=>{
    photo.close()
    const closed=!document.body.classList.contains('photoMode')
    renderer.dispose()
    return closed
  }
`},bundle:true,write:false})
const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',
  args:['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-dev-shm-usage']})
try{
  const page=await browser.newPage({viewport:{width:960,height:540},acceptDownloads:true})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(-1600))})
  await page.setContent('<!doctype html><body></body>')
  await page.addScriptTag({content:outputFiles[0].text})
  await page.evaluate(()=>window.checkFraming())
  const {begin,turn,zoom,stick,guide,hidden,reset,closed}=await page.evaluate(()=>window.input())
  assert.notDeepEqual(turn,begin)
  assert.ok(zoom[3]<turn[3])
  assert.notDeepEqual(zoom,stick)
  assert.ok(guide&&hidden&&closed)
  assert.deepEqual(reset,begin)
  for(const hdr of [false,true]){
    const {deep,wide}=await page.evaluate(hdr=>({deep:window.still(hdr,true),wide:window.still(hdr,false)}),hdr)
    console.log(hdr?'HDR':'LDR',{deep,wide})
    assert.deepEqual(errors,[])
    for(const shot of [deep,wide]){
      assert.equal(shot.error,0)
      assert.equal(shot.exposure,1)
      assert.ok(shot.contrast[0]>50)
    }
    assert.ok(deep.contrast[1]>50)
    assert.ok(wide.contrast[1]<deep.contrast[1]*.65)
  }
  const [download]=await Promise.all([
    page.waitForEvent('download'),
    page.evaluate(()=>window.still(true,false,true))
  ])
  assert.match(download.suggestedFilename(),/^Riviera-.*\.png$/)
  const bytes=await readFile(await download.path())
  assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a')
  const {width,height,contrast}=await page.evaluate(async data=>{
    const image=await createImageBitmap(new Blob([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],{type:'image/png'}))
    const {width,height}=image
    const ctx=new OffscreenCanvas(width,height).getContext('2d')
    ctx.drawImage(image,0,0)
    image.close()
    return {width,height,contrast:window.profile(ctx.getImageData(0,180,width,1).data)}
  },bytes.toString('base64'))
  console.log('Downloaded PNG',{width,height,contrast})
  assert.equal(width,640)
  assert.equal(height,360)
  assert.ok(contrast[0]>50&&contrast[1]<contrast[0]*.75)
  assert.ok(await page.evaluate(()=>window.finish()))
  assert.deepEqual(errors,[])
}finally{await browser.close()}
