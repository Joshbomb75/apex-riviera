// Exercise the real WebGL renderers in one Chromium process. This checks the
// lifetime of the scene graphs and contexts, not total video memory usage.
// Run separately from npm test on systems with Chromium and WebGL 2.
import {build} from 'esbuild'
import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'

const {outputFiles}=await build({
  bundle:true,write:false,
  stdin:{resolveDir:process.cwd(),contents:`
    import {createGraphics} from './src/graphics.js'
    import {createFlightGraphics} from './src/flight/render.js'
    import {createOrbitGraphics} from './src/orbit/render.js'
    import {createDiveGraphics} from './src/dive/render.js'
    import {Session} from './src/session.js'
    import {CanyonRace} from './src/flight/race.js'
    import {OrbitRace} from './src/orbit/race.js'
    import {DiveRace} from './src/dive/race.js'
    import {applyProfile,profiles} from './src/profile.js'

    const seen=[]
    window.audit=()=>seen.filter(item=>item.ref.deref()).map(item=>item.id)
    window.visit=async(course)=>{
      const settings={course,venue:course,assist:true,wet:false,scale:1,view:0,halo:0,
        motion:1,fov:63,blur:.65,tear:0,dirt:false,chassis:0,livery:0}
      applyProfile(settings,profiles[0])
      const canvas=document.createElement('canvas')
      document.body.replaceChildren(canvas)
      const special={
        canyon:[createFlightGraphics,CanyonRace],fjord:[createFlightGraphics,CanyonRace],
        orbit:[createOrbitGraphics,OrbitRace],dive:[createDiveGraphics,DiveRace]
      }[course]
      const make=special?special[0]:createGraphics
      const g=make(canvas,settings)
      const gl=g.renderer.getContext()
      seen.push({id:course+' scene',ref:new WeakRef(g.scene)},
        {id:course+' renderer',ref:new WeakRef(g.renderer)})
      let error,triangles
      try{
        await g.prepare?.()
        if(special)g.draw(1/60,new special[1](settings),0)
        else{
          const race=new Session(g.track,false,false).race
          g.draw(1/60,0,race,1,false,false)
          if(course==='azur'){
            // Swap chassis, tyre markings, tread and weather before leaving.
            settings.chassis=1
            settings.wet=true
            g.updateSettings()
            g.changeCar()
            const wet=new Session(g.track,false,true).race
            for(const car of wet.cars)car.speed=65
            g.draw(1/60,1/60,wet,1,false,false)
          }
        }
        triangles=g.renderer.info.render.triangles
        gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4))
        error=gl.getError()
      }finally{
        g.dispose()
        g.dispose() // Cancellation and navigation may both tear down the same scene.
        canvas.remove()
      }
      return {course,triangles,error,lost:gl.isContextLost()}
    }
  `}
})
const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',
  args:['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-dev-shm-usage']})
try{
  const page=await browser.newPage({viewport:{width:480,height:270}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,200))})
  await page.setContent('<!doctype html><body></body>')
  await page.addScriptTag({content:outputFiles[0].text})
  const client=await page.context().newCDPSession(page)
  for(const course of ['azur','summit','dune','canyon','fjord','orbit','dive','azur']){
    const {triangles,error,lost}=await page.evaluate(name=>window.visit(name),course)
    assert.ok(triangles>0,course)
    assert.equal(error,0,course)
    assert.equal(lost,true,course)
    console.log(course,triangles,'triangles, context released')
    await client.send('HeapProfiler.collectGarbage')
  }
  // Pending WebGL loss events may hold the canvas through the next task.
  await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))))
  await client.send('HeapProfiler.collectGarbage')
  assert.deepEqual(await page.evaluate(()=>window.audit()),[])
  assert.deepEqual(errors,[])
  console.log('All eight renderers and eight scene graphs collected.')
}finally{
  await browser.close()
}
