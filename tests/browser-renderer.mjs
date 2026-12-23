// Build an instrumented game for browser tests. Change only the road import
// in main. The real event renderers can still import atmosphere and rearView
// from graphics.js, and camera probes may import the actual road renderer.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {build} from 'esbuild'

const stub=`
  import {createTrack} from './track.js'
  export function createGraphics(canvas,settings){
    const track=createTrack(null,settings.venue)
    track.setLights=()=>{}
    return {renderer:{domElement:canvas,getContext:()=>null},track,draw(){},updateSettings(){},changeCar(){},dispose(){}}
  }
`

export async function gameScript({
  main=readFileSync('src/main.js','utf8'),probe='',road=stub,events,plugins=[],define,minify
}={}){
  const sourcefile=resolve('src/main.js'),resolveDir=resolve('src')
  let loaded=false
  const replaced=new Set()
  const renderer={name:'test-renderer',setup(builder){
    builder.onResolve({filter:/^\.\/graphics\.js$/},({importer})=>{
      if(importer===sourcefile)return {path:'road',namespace:'fixture'}
    })
    builder.onLoad({filter:/.*/,namespace:'fixture'},()=>{
      loaded=true
      return {contents:road,resolveDir}
    })
    if(events)builder.onLoad({filter:/[\\/]src[\\/](flight|orbit|dive)[\\/]render\.js$/},({path})=>{
      replaced.add(path)
      return {contents:events}
    })
  }}
  const bundle=await build({
    stdin:{contents:main+'\n'+probe,sourcefile,resolveDir},bundle:true,write:false,
    plugins:[renderer,...plugins],define,minify
  })
  assert.ok(loaded,'Expected main to import the test road renderer')
  if(events)assert.equal(replaced.size,3,'Expected flight, orbit and dive renderers')
  return bundle.outputFiles[0].text
}

// Instrumented tests get the built styles and artwork. Tests of the offline
// bundle and its security policy load dist/index.html directly, without this.
export async function gameHtml(options){
  const script=await gameScript(options)
  return readFileSync('dist/index.html','utf8').replace(/<meta http-equiv=.*?>/,'')
    .replace(/<script>[\s\S]*<\/script>/,()=>'<script>'+script+'</script>')
}

// A transform on the short menu used to place the readout on top of
// Capture or Cancel. Check compact layouts before continuing with input.
export async function checkDeviceLayout(page,selector){
  const original=page.viewportSize()
  try{
    for(const [width,height] of [[320,480],[400,400],[568,320],[800,450]]){
      await page.setViewportSize({width,height})
      const problem=await page.evaluate(async selector=>{
        await document.fonts.ready
        const instrument=document.querySelector(selector).getBoundingClientRect()
        const actions=document.querySelector('#choices').getBoundingClientRect()
        for(const r of [instrument,actions]){
          if(!r.width||!r.height||r.left<0||r.right>innerWidth+.5||
              r.top<0||r.bottom>innerHeight+.5)return 'missing or out of view'
        }
        if(instrument.left<actions.right&&instrument.right>actions.left&&
          instrument.top<actions.bottom&&instrument.bottom>actions.top)return 'overlap'
        for(const button of document.querySelectorAll('#choices button:enabled')){
          const b=button.getBoundingClientRect()
          if(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)?.closest('button')!==button)
            return 'blocked '+button.textContent
        }
        return null
      },selector)
      assert.equal(problem,null,selector+' '+width+'x'+height+' '+problem)
    }
  }finally{await page.setViewportSize(original)}
}
