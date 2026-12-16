// Compare the old painted wing texture with the live Garage pigment on a
// fixed rig. Give the 4.11.1 checkout as an argument. Both use the same GL
// context settings, lights, angle, flex and dimensions for every sample.
import assert from 'node:assert/strict'
import {resolve,join} from 'node:path'
import {build} from 'esbuild'
import {chromium} from 'playwright-core'
import {mkdirSync,writeFileSync} from 'node:fs'

const {CHROME='/usr/bin/chromium',OUT='dist/garage-wings'}=process.env
const reference=process.argv[2]
assert.ok(reference,'supply the 4.11.1 source root')
mkdirSync(OUT,{recursive:true})
const browser=await chromium.launch({executablePath:CHROME,
  env:{...process.env,LIBGL_ALWAYS_SOFTWARE:'1',LP_NUM_THREADS:'1',EGL_PLATFORM:'surfaceless'},
  args:['--no-sandbox','--ignore-gpu-blocklist','--enable-webgl','--enable-gpu','--use-gl=angle','--use-angle=gl-egl']})
try{
  const page=await browser.newPage()
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(-500))})
  for(const test of [false,true]){
    const {outputFiles}=await build({bundle:true,write:false,stdin:{
      resolveDir:resolve(test?'.':reference),contents:`
        import * as T from 'three'
        import {createWings} from './src/flight/wings.js'
        import {liveries,chassis} from './src/constructor.js'
        ${test?"import {channels,paintwork} from './src/garage.js'":"const channels=null"}
        const scene=new T.Scene()
        const key=new T.DirectionalLight(0xffffff,2.6)
        key.position.set(-1,5,-1)
        scene.add(new T.HemisphereLight(0xffffff,0xcccccc,1.45),key)
        const camera=new T.OrthographicCamera(-5,5,1.5,-1.5,.1,25)
        camera.up.set(0,0,-1)
        camera.position.set(0,10,.55)
        camera.lookAt(0,0,.55)
        const renderer=new T.WebGLRenderer({preserveDrawingBuffer:true})
        renderer.setSize(1000,300)
        const gl=renderer.getContext()
        let rig,pose,repaint,lastScale
        window.sample=(index,j,scale)=>{
          const model=chassis[index].code,paint=liveries[j]
          if(!channels||scale!==lastScale){
            if(rig){
              scene.remove(rig)
              const old=new Set()
              rig.traverse(({geometry,material})=>{
                if(geometry)old.add(geometry)
                if(material)for(const m of [material].flat()){
                  if(m.map)old.add(m.map)
                  old.add(m)
                }
              })
              for(const item of old)item.dispose()
            }
            rig=new T.Group()
            const color='#'+new T.Color(paint.primary).getHexString()
            pose=createWings(rig,{body:rig,color,model,scale,palette:channels})
            if(channels)repaint=paintwork(rig,j)
            lastScale=scale
            scene.add(rig)
          }
          if(channels){
            repaint(j)
            rig.userData.wingPaint(paint,model)
          }
          pose(1,.05,.37,{alpha:.075,air:true,flex:.75})
          renderer.render(scene,camera)
          const pixels=new Uint8Array(1000*300*4)
          gl.readPixels(0,0,1000,300,gl.RGBA,gl.UNSIGNED_BYTE,pixels)
          if(gl.getError())throw Error('GL error on '+model)
          const id=[scale,model,paint.name].join('-')
          let count=0,total=0,above=0
          if(!channels)(window.original??={})[id]=pixels
          else{
            const old=original[id]
            for(let i=0;i<old.length;i+=4){
              if(!old[i]&&!old[i+1]&&!old[i+2]&&!pixels[i]&&!pixels[i+1]&&!pixels[i+2])continue
              const error=(Math.abs(old[i]-pixels[i])+Math.abs(old[i+1]-pixels[i+1])+Math.abs(old[i+2]-pixels[i+2]))/3
              count++
              total+=error
              if(error>20)above++
            }
          }
          return {id,count,mean:total/count,above,preview:j%4===0&&renderer.domElement.toDataURL()}
        }
        window.done=()=>{renderer.dispose();renderer.forceContextLoss()}
      `}})
    await page.addScriptTag({content:outputFiles[0].text})
    const results=[]
    for(const scale of [.5,1])for(let i=0;i<3;i++)for(let j=0;j<8;j++){
      const {preview,...row}=await page.evaluate(args=>sample(...args),[i,j,scale])
      assert.deepEqual(errors,[])
      if(preview)writeFileSync(join(OUT,(test?'after-':'before-')+row.id+'.png'),Buffer.from(preview.split(',')[1],'base64'))
      if(test){
        assert.ok(row.count>25000,'both wings rendered')
        results.push(row)
      }
    }
    await page.evaluate(()=>done())
    if(test){
      writeFileSync(join(OUT,'comparison.json'),JSON.stringify(results,null,2))
      console.table(results)
      // Double application of stencil coverage visibly darkened fine edges.
      // That version exceeded 1.5 in mean error and 3% in high-error pixels.
      for(const row of results)assert.ok(row.mean<.5&&row.above/row.count<.002,row.id)
    }
  }
}finally{await browser.close()}
