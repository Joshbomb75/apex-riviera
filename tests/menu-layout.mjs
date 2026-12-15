// Check real DOM layout with the bundled fonts, posters and desktop Quit button.
// Replace the WebGL road scene only. Run npm run build before this script.
import {build} from 'esbuild'
import {chromium} from 'playwright-core'
import {readFileSync as read,mkdirSync} from 'node:fs'
import assert from 'node:assert/strict'
const out=process.env.DST??'dist/menu'
mkdirSync(out,{recursive:true})
const main=read('src/main.js','utf8').replace("import {createGraphics} from './graphics.js';", `
 import {createTrack} from './track.js'
 function createGraphics(el,settings){
   const track=createTrack(null,settings.venue)
   track.setLights=()=>{}
   return {renderer:{domElement:el},track,draw(){},updateSettings(){},dispose(){},changeCar(){}}
 }`)
const js=(await build({stdin:{contents:main,resolveDir:process.cwd()+'/src'},bundle:true,write:false})).outputFiles[0].text
const html=read('dist/index.html','utf8').replace(/<meta http-equiv=.*?>/,'').replace(/<script>[\s\S]*<\/script>/,()=>'<script>'+js+'</script>')
const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',args:['--no-sandbox']})
try{
 const page=await browser.newPage({offline:true,userAgent:'Mock Electron/45.7.0'})
 page.setDefaultTimeout(30000)
 const errors=[]
 page.on('pageerror',e=>{errors.push(e.message);console.error(e)})
 await page.route('http://localhost/menu',r=>r.fulfill({contentType:'text/html',body:html}))
 const click=name=>page.locator('#choices button').filter({hasText:new RegExp('^'+name,'i')}).first().click()
 const key=k=>page.keyboard.press(k)
 for(const [width,height] of [[1280,720],[800,540],[1680,720],[1024,768]]){
   await page.setViewportSize({width,height})
   await page.goto('http://localhost/menu')
   await page.waitForSelector('#panel.home')
   await page.mouse.move(0,0)
   const shot=async name=>{
     await page.evaluate(()=>document.fonts.ready)
     const mistakes=await page.evaluate(()=>{
       const rect=x=>x.getBoundingClientRect()
       const nodes=Array.from(document.querySelectorAll('#choices button,#footer,#note,#survey header,#survey strong,#survey svg,#event,#version,#brand')).filter(el=>rect(el).width>0)
       const overlaps=(a,b)=>a.left+1<b.right&&a.right-1>b.left&&a.top+1<b.bottom&&a.bottom-1>b.top
       const name=node=>node.id||node.textContent.slice(0,15)
       const issues=[]
       for(const [i,x] of nodes.entries()){
        const a=rect(x)
        if(a.top<0||a.bottom>innerHeight+.1||a.right>innerWidth||a.left<0||x.scrollWidth>x.clientWidth+5)issues.push([name(x),'out',Math.round(a.top),Math.round(a.bottom)])
        for(const y of nodes.slice(i+1)){
          if(x.contains(y)||y.contains(x))continue
          if((x.id==='footer'||y.id==='footer')&&(x.id==='version'||y.id==='version'||x.classList.contains('quit')||y.classList.contains('quit')))continue
          if(overlaps(a,rect(y)))issues.push([name(x),name(y)])
        }
       }
       return issues
     })
     assert.deepEqual(mistakes,[],width+' '+name)
     if([800,1280].includes(width))await page.screenshot({path:out+'/'+name+width+'.jpg',quality:90})
   }
   await shot('home')
   await click('Race')
   await shot('race')
   for(let i=0;i<6;i++){
     await key('ArrowRight')
     await shot('race'+(i+1))
   }
   await click('Race setup')
   await shot('setup')
   await key('Escape')
   await click('Garage')
   await shot('garage')
   await key('Escape');await key('Escape')
   await click('Settings')
   await shot('settings')
   await click('Sound & radio');await shot('sound')
   await key('Escape');await click('Graphics');await shot('graphics')
   await click('Performance test');await shot('tests');await click('Circuit test');await shot('focused')
   await key('Escape');await key('Escape');await key('Escape');await key('Escape')
   await click('Series');await shot('series')
   for(const name of ['Riviera Cup','Championship','World Tour']){
     await click(name)
     await key('Escape')
     assert.ok((await page.locator('#panel.series button.active').textContent()).startsWith(name))
   }
   console.log('verified',width)
 }
 assert.deepEqual(errors,[])
}finally{await browser.close()}
