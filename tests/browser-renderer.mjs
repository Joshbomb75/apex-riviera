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
