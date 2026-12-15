// Exercise the real deployment materials in WebGL. Keep the Ultra+ light
// count and HDR path, but use tiny shadow maps and omit unrelated scenery.
import assert from 'node:assert/strict'
import {build} from 'esbuild'
import {chromium} from 'playwright-core'

const {outputFiles}=await build({stdin:{resolveDir:process.cwd(),contents:`
  import * as T from 'three'
  import {createCar} from './src/car.js'
  import {createOrbitalKit} from './src/orbit/kit.js'
  import {createDiveKit} from './src/dive/kit.js'
  import {OrbitRace} from './src/orbit/race.js'
  import {DiveRace} from './src/dive/race.js'
  import {prepareCar} from './src/flight/prepare.js'
  import {sunCascades} from './src/cascades.js'
  import {createOptics} from './src/optics.js'

  window.run=async kind=>{
    const orbit=kind==='orbit'
    const renderer=new T.WebGLRenderer()
    renderer.setSize(160,90)
    renderer.toneMapping=T.ACESFilmicToneMapping
    renderer.shadowMap.enabled=true
    renderer.shadowMap.type=T.PCFSoftShadowMap
    const gl=renderer.getContext()
    const scene=new T.Scene(),camera=new T.PerspectiveCamera(53,16/9,.065,4300)
    camera.position.set(-3,2,4)
    camera.lookAt(0,.65,0)
    const light=new T.DirectionalLight()
    light.position.set(-3,9,4)
    light.castShadow=true
    light.shadow.mapSize.setScalar(64)
    scene.add(light,light.target,new T.HemisphereLight())
    const cascades=sunCascades(scene,light),budget={cascade:64}
    const optics=createOptics(renderer)
    if(!optics)throw Error('HDR test requires float attachments')
    optics.resize(3,160,90)
    const car=createCar(0xff5d0a,true,0,0,0,kind)
    const pose=(orbit?createOrbitalKit:createDiveKit)(car,0xff5d0a)
    const race=new (orbit?OrbitRace:DiveRace)({assist:true,solo:true})
    scene.add(car)
    pose(race.player,0)
    await prepareCar(renderer,scene,camera,car,null,{cascades,budget,optics})
    if(renderer.getRenderTarget()!==null)throw Error('Prewarming left its framebuffer bound')
    const prepared=renderer.info.programs.length
    function render(){
      cascades.update(budget,camera)
      renderer.setRenderTarget(optics.hdr)
      renderer.render(scene,camera)
      renderer.setRenderTarget(null)
      return renderer.info.programs.length
    }
    const grid=render()
    pose({...race.player,canopy:.5},0)
    const closing=render()
    for(let i=0;race.player.s<480&&i<2400;i++)race.tick(1/120,{throttle:1})
    pose(race.player,race.time)
    const deployed=render()
    const result={prepared,grid,closing,deployed,canopy:race.player.canopy,jets:race.player.jets,error:gl.getError()}
    renderer.dispose()
    renderer.forceContextLoss()
    return result
  }
`},bundle:true,write:false})
const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',
  args:['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader']})
try{
  const page=await browser.newPage()
  const errors=[]
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  await page.addScriptTag({content:outputFiles[0].text})
  for(const kind of ['orbit','dive']){
    const result=await page.evaluate(kind=>window.run(kind),kind)
    console.log(kind,result)
    assert.deepEqual(errors,[])
    assert.equal(result.error,0)
    assert.equal(result.canopy,1)
    assert.equal(result.jets,1)
    assert.ok(result.prepared>0)
    assert.equal(result.closing,result.grid)
    assert.equal(result.deployed,result.grid)
  }
}finally{await browser.close()}
