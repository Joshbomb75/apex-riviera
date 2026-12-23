// Check real DOM layout with the bundled fonts, posters and desktop Quit button.
// Replace the WebGL road scene only. Run npm run build before this script.
import {gameHtml} from './browser-renderer.mjs'
import {chromium} from 'playwright-core'
import {readFileSync as read,mkdirSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
const out=process.env.DST??'dist/menu'
mkdirSync(out,{recursive:true})
const roads=['wet','dry','golden'],flight=['day','wet']
const courses=[
 ['azur','Port Azur',roads],['summit','Col du Vent',roads],['dune','Sirocco Park',roads],
 ['canyon','Canyon Flight',flight],['fjord','Frostfjord',flight],
 ['orbit','Earthrise',['station']],['dive','Borealis Sound',['day','aurora']]
]
const labels={wet:'Night rain',dry:'Sunny day',golden:'Golden hour',aurora:'Aurora',station:'Orbital station'}
const weather=(id,key)=>key==='day'?(id==='dive'?'Polar day':'Sunny day'):labels[key]
// Compare the JPEG actually painted by CSS with the source file. A correct
// data-course alone can't detect a stale image after a condition change.
const signatures=new Map()
function poster(id,key){
 const file=key==='station'?'earthrise':id==='dive'&&key==='day'?'borealis':id+'-'+(key==='changing'?'dry':key)
 if(!signatures.has(file)){
   const data=read('media/venues/'+file+'.jpg','base64')
   signatures.set(file,createHash('sha256').update(data).digest('hex'))
 }
 return signatures.get(file)
}
const road=`
 import {createTrack} from './track.js'
 export function createGraphics(el,settings){
   const track=createTrack(null,settings.venue)
   track.setLights=()=>{}
   function updateSettings(){el.dataset.sky=settings.wet?'wet':settings.golden?'golden':'dry'}
   updateSettings()
   return {renderer:{domElement:el},track,draw(){},updateSettings,dispose(){},changeCar(){}}
 }`
// This fixture starts directly on Home without the opening script.
// Remove its matching pre-paint cover so the CSS posters are visible.
const html=(await gameHtml({road})).replace('<html lang="en" data-arrival>','<html lang="en">')
const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',args:['--no-sandbox']})
try{
 const page=await browser.newPage({offline:true,userAgent:'Mock Electron/45.7.0'})
 page.setDefaultTimeout(30000)
 const errors=[]
 page.on('pageerror',e=>{errors.push(e.message);console.error(e)})
 await page.route('http://localhost/menu',r=>r.fulfill({contentType:'text/html',body:html}))
 const button=name=>page.locator('#choices button').filter({hasText:new RegExp('^'+name,'i')}).first()
 const click=name=>button(name).click()
 const active=async name=>assert.ok((await page.locator('#choices button.active').textContent()).startsWith(name),'focus '+name)
 const option=async(name,value)=>assert.equal((await button(name).locator('i').textContent()).trim(),value,name)
 const key=k=>page.keyboard.press(k)
 const hold=async k=>{
   await page.keyboard.down(k)
   await page.keyboard.down(k)
   await page.keyboard.up(k)
   assert.ok(await page.locator('#choices button.active:focus').count(),'keyboard focus after '+k)
 }
 const panel=page.locator('#panel')
 async function scene(id,condition,loaded){
   const live=id===loaded
   const actual=await panel.evaluate(async el=>{
     const pseudo=el.classList.contains('hangar')?null:'::before'
     const style=getComputedStyle(el,pseudo)
     const image=style.display==='none'||style.opacity==='0'||(pseudo&&style.content==='none')?null:
       style.backgroundImage.match(/data:image\/jpeg;base64,([\w+/=]+)/)?.[1]
     const bytes=image&&await crypto.subtle.digest('SHA-256',new TextEncoder().encode(image))
     const jpeg=bytes?Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join(''):null
     return {id:el.dataset.course,condition:el.dataset.condition,live:el.hasAttribute('data-live'),jpeg}
   })
   assert.deepEqual(actual,{id,condition,live,jpeg:live?null:poster(id,condition)},'preview '+id+' '+condition)
   if(live)assert.equal(await page.getAttribute('#world','data-sky'),condition==='changing'?'dry':condition)
 }
 const preview=async(name,ready=true)=>{
   assert.equal(await page.textContent('#survey strong'),name)
   const choice=page.locator('#choices button[aria-pressed=true]')
   assert.equal(await choice.count(),Number(ready))
   if(ready)assert.ok((await choice.textContent()).startsWith(name),'selection '+name)
   assert.equal(await button('Start').isEnabled(),ready)
   assert.equal(await button('Race setup').isEnabled(),ready)
   assert.equal(await button('Garage').isEnabled(),true)
   assert.equal(await button('Garage').getAttribute('aria-keyshortcuts'),'G')
   assert.match(await page.textContent('#footer'),/G Garage/)
   for(const label of ['Format','Conditions']){
     if(await button(label).count())assert.equal(await button(label).isEnabled(),ready)
   }
   assert.equal(await button('Back').isEnabled(),true)
 }
 // Start the 1440p pass on another road to exercise Port Azur's stills too.
 await page.addInitScript(()=>{
   localStorage.clear()
   localStorage.setItem('riviera-08',JSON.stringify({settings:{venue:innerWidth===2560?'summit':'azur',wet:true}}))
 })
 for(const [width,height] of [[1280,720],[800,540],[1680,720],[1024,768],[2560,1440]]){
   let loaded=width===2560?'summit':'azur'
   await page.setViewportSize({width,height})
   await page.goto('http://localhost/menu')
   await page.waitForSelector('#panel.home')
   await page.mouse.move(0,0)
   const shot=async name=>{
     await page.evaluate(()=>document.fonts.ready)
     await page.evaluate(()=>Promise.all(document.querySelector('#choices').getAnimations({subtree:true}).map(a=>a.finished)))
     const mistakes=await page.evaluate(()=>{
       const rect=x=>{
         // The text rows share a card with an absolutely positioned map.
         if(!x.matches('#survey>:is(div,header,strong)'))return x.getBoundingClientRect()
         const range=document.createRange()
         range.selectNodeContents(x)
         return range.getBoundingClientRect()
       }
       const nodes=Array.from(document.querySelectorAll('#choices button,#footer>div,#heading,#subtitle,#note,.flightHelp #extra .row,.flightHelp #extra p,#survey header,#survey strong,#survey svg,#survey>div,#survey footer,#event,#version,#brand,#sheet,.seasonBoard,:is(.championship,.round,.standings) #extra>.row')).filter(el=>rect(el).width>0)
       const overlaps=(a,b)=>a.left+1<b.right&&a.right-1>b.left&&a.top+1<b.bottom&&a.bottom-1>b.top
       const name=node=>node.id||node.textContent.slice(0,15)||node.tagName
       const issues=[]
       for(const [i,x] of nodes.entries()){
        const a=rect(x)
        if(a.top<0||a.bottom>innerHeight+.1||a.right>innerWidth||a.left<0||x.scrollWidth>x.clientWidth+5)issues.push([name(x),'out',Math.round(a.top),Math.round(a.bottom)])
        for(const y of nodes.slice(i+1)){
          if(x.contains(y)||y.contains(x))continue
          if(overlaps(a,rect(y)))issues.push([name(x),name(y)])
        }
       }
       return issues
     })
     if(mistakes.length||[800,1280,2560].includes(width)||['home','race'].includes(name))await page.screenshot({path:out+'/'+name+width+'.jpg',quality:90})
     assert.deepEqual(mistakes,[],width+' '+name)
   }
   const seasonShot=async name=>{
     const check=async label=>{
       const problems=await page.evaluate(()=>{
         const issues=[]
         const rect=s=>document.querySelector(s).getBoundingClientRect()
         const board=document.querySelector('.seasonBoard,.round #survey')?.getBoundingClientRect()
         const gutter=rect('#footer').top
         if(board&&(board.left<rect('.sheet').right||board.top<0||board.bottom>gutter))issues.push('circuit or standings board')
         // Measure the actual help text. Its last line can extend beyond
         // the fixed-height note, especially when a controller is active.
         const selected=document.querySelector('#choices .active')
         for(const button of document.querySelectorAll('#choices button')){
           button.focus()
           const range=document.createRange()
           range.selectNodeContents(document.querySelector('#note'))
           if(range.getBoundingClientRect().bottom>gutter)issues.push(button.textContent+' help')
         }
         selected.focus()
         return issues
       })
       assert.deepEqual(problems,[],width+' '+label)
       await shot(label)
     }
     await check(name)
     if(width===800){
       await page.setViewportSize({width,height:450})
       await check(name+'-short')
       await page.setViewportSize({width,height})
     }
   }
   await shot('home')
   const heights=await page.locator('#choices button:not(.quit)').evaluateAll(nodes=>{
     const rem=parseFloat(getComputedStyle(document.documentElement).fontSize)
     return nodes.map(node=>node.getBoundingClientRect().height/rem)
   })
   assert.ok(heights.length&&heights.every(h=>Math.abs(h-1.94)<.05),'home row heights '+heights)
   assert.equal(await button('Quit').count(),1)
   await active('Race')
   await key('ArrowDown');await active('Conditions');await option('Conditions','Night rain')
   await key('ArrowRight');await option('Conditions','Sunny day')
   assert.equal(await page.getAttribute('#world','data-sky'),'dry')
   await key('ArrowLeft');await option('Conditions','Night rain')
   assert.equal(await page.getAttribute('#world','data-sky'),'wet')
   await click('Race')
   await active(loaded==='summit'?'Col du Vent':'Port Azur')
   assert.equal(await page.locator('#choices button[aria-pressed]').count(),7)
   await shot('browse')
   if(width===1280){
     // Up still jumps to the last course. Down visits Garage before
     // wrapping. The bottom pair must leave the preview unconfirmed.
     await key('ArrowRight');await active('Port Azur');await preview('Port Azur',false)
     await key('ArrowUp');await active('Borealis Sound')
     await key('ArrowDown');await active('Garage');await preview('Borealis Sound',false)
     assert.match(await page.textContent('.route[data-preview]'),/^Borealis Sound/)
     assert.match(await page.textContent('#note'),/Up.*Borealis Sound/)
     await shot('browse-garage')
     await hold('Enter');await active('Chassis')
     await click('Car setup');assert.equal(await page.textContent('#sheet strong'),'Borealis Sound')
     await key('Escape');await click('Done');await active('Garage');await preview('Borealis Sound',false)
     await key('ArrowRight');await active('Back');await preview('Borealis Sound',false)
     await key('ArrowLeft');await active('Garage')
     await key('ArrowDown');await active('Port Azur');await preview('Port Azur',false)
     await key('Shift+Tab');await active('Back')
     await key('Shift+Tab');await active('Garage');await preview('Port Azur',false)
     await key('Enter');await active('Chassis')
     await key('Escape');await active('Garage');await preview('Port Azur',false)
     await key('ArrowUp');await active('Port Azur');await preview('Port Azur',false)
     await key('Shift+Tab');await active('Back')
     await key('Tab');await active('Port Azur')
     await key('ArrowDown');await active('Col du Vent');await preview('Col du Vent',false)
     await scene('summit','wet',loaded)
     await hold('Enter');await active('Start');await preview('Col du Vent')
     await key('ArrowRight');await active('Race setup')
     await key('ArrowLeft');await active('Start')
     await key('ArrowUp');await active('Garage')
     await key('ArrowUp');await active('Conditions')
     await key('ArrowUp');await active('Format')
     await key('ArrowUp');await active('Start')
     await key('End');await active('Back')
     await key('Tab');await active('Start')
     await key('Shift+Tab');await active('Back')
     await key('Home');await active('Start')
     // Cross Earthrise on the way to Start, then stop in the open space
     // between them. The road preview, format and selection must agree.
     const memory=()=>page.evaluate(()=>JSON.stringify({...localStorage}))
     const prior=await memory()
     await button('Earthrise').hover();await preview('Col du Vent')
     await page.mouse.move(570,375);await preview('Col du Vent')
     await active('Start Grand Prix');await scene('summit','wet',loaded)
     assert.equal(await memory(),prior)
     await hold('Escape');await active('Col du Vent');await preview('Col du Vent',false)
     // A key takes over the preview, even with a stale mouse on a route.
     await button('Frostfjord').hover();await key('ArrowDown');await preview('Earthrise',false)
     await page.mouse.move(570,375);await preview('Earthrise',false)
     await key('ArrowRight');await active('Earthrise');await preview('Earthrise',false)
     await button('Borealis Sound').hover();await preview('Borealis Sound',false)
     await scene('dive','day',loaded)
     await page.mouse.move(570,375);await active('Borealis Sound');await preview('Borealis Sound',false)
     await key('g');await active('Chassis')
     assert.equal(await panel.getAttribute('data-course'),'dive')
     assert.equal(await panel.getAttribute('data-condition'),'day')
     await click('Car setup')
     assert.equal(await page.textContent('#sheet strong'),'Borealis Sound')
     assert.match(await page.textContent('#sheet'),/Polar day/)
     await key('Escape');await active('Car setup')
     await click('Done');await active('Borealis Sound');await preview('Borealis Sound',false)
     await key('Tab');await active('Garage');await preview('Borealis Sound',false)
     await key('ArrowUp');await active('Borealis Sound')
     await button('Col du Vent').hover();await preview('Col du Vent',false)
     await scene('summit','wet',loaded)
     assert.equal(await memory(),prior)
     await key('Enter');await preview('Col du Vent')
     await click('Garage');await click('Car setup')
     assert.equal(await page.textContent('#sheet strong'),'Col du Vent')
     assert.match(await page.textContent('#sheet'),/Night rain/)
     await shot('car-setup')
     await key('Escape');await active('Car setup')
     await key('Escape');await active('Garage');await preview('Col du Vent')
     await click('Back');await active('Col du Vent')
   }
   for(const [i,[id,name,conditions]] of courses.entries()){
     if(i)await key('Escape')
     await click(name)
     await active('Start');await preview(name)
     const road=conditions===roads
     const conditionsRow=button('Conditions')
     assert.equal(await conditionsRow.count(),Number(id!=='orbit'),name+' conditions')
     assert.equal(await button('Format').count(),1,name+' format')
     // Cover the complete weather matrix once, and repeat Port Azur
     // with Col du Vent loaded to include all three static previews.
     const exhaustive=width===1280||width===2560&&id==='azur'
     for(const [n,condition] of conditions.entries()){
       if(id!=='orbit')await option('Conditions',weather(id,condition))
       await scene(id,condition,loaded)
       if(n===0)await shot(i===0?'race':'race'+i)
       if(exhaustive||i===courses.length-1){
         await click('Race setup')
         assert.equal(await page.textContent('#heading'),name)
         await scene(id,condition,loaded)
         if(id==='orbit')assert.equal(await conditionsRow.count(),0)
         else await option('Conditions',weather(id,condition))
         if(n===0){
           await shot(i===courses.length-1?'setup':'setup-'+id)
           assert.match(await page.textContent('#footer'),/Navigate.*Adjust.*Select.*Back/)
           if(id==='azur'&&width===1280){
             // Check both sides of the short-sheet scaling breakpoint.
             const stops=button('Pit stops')
             await stops.focus()
             for(const h of [510,511]){
               await page.setViewportSize({width,height:h})
               const target=await stops.boundingBox()
               for(const value of ['Off','On']){
                 await key('ArrowRight');await option('Pit stops',value)
                 assert.match(await page.textContent('#note'),/Off mutes the engineer/)
                 assert.deepEqual(await stops.boundingBox(),target,'Pit stops moved')
                 await shot('setup-pits-'+value+'-'+h+'-')
               }
             }
             await page.setViewportSize({width,height})
           }
           const field=button('Field')
           const bounds=await field.locator('i svg').first().boundingBox()
           for(let cars=road?6:4;cars>=1;cars--){
             await page.mouse.click(bounds.x+bounds.width/2,bounds.y+bounds.height/2)
             const n=road&&cars===1?7:cars
             await option('Field',n===1?'Solo':n+' cars · '+(n-1)+(n===2?' rival':' rivals'))
             assert.deepEqual(await field.locator('i svg').first().boundingBox(),bounds,'Field arrow moved')
           }
           if(!road)await key('ArrowLeft')
         }
         if(!road&&n===0){
           await click(id==='dive'?'Dive controls':'Flight controls')
           assert.match(await page.textContent('#extra'),/Look around.*LB.*Telemetry.*D-pad down/)
           await shot('controls-'+id)
           await key('Escape')
         }
         if(id==='dive'&&n===0){
           await option('Guidance','Follow road')
           assert.match(await page.textContent('#extra'),/GearboxAutomaticGuidanceAssisted/)
           const guidance=button('Guidance'),box=await guidance.boundingBox()
           for(const next of ['Direct','Assisted','Follow road']){
             await page.mouse.click(box.x+18,box.y+box.height/2)
             await option('Guidance',next)
             assert.deepEqual(await guidance.boundingBox(),box,'Guidance moved at '+width)
             assert.equal(await button('Approach').count(),Number(next==='Direct'))
             if(next==='Direct')await shot('setup-direct')
           }
         }
         if(exhaustive&&n===0&&conditions.length>1){
           await conditionsRow.focus();await key('ArrowRight')
           await scene(id,conditions[1],loaded)
           await key('ArrowLeft');await scene(id,condition,loaded)
         }
         await key('Escape');await active('Race setup');await preview(name)
       }
       if(!exhaustive||conditions.length===1)break
       await conditionsRow.focus();await key('ArrowRight')
     }
     if(exhaustive&&road){
       await option('Format','Grand Prix')
       await button('Format').focus();await key('ArrowRight');await option('Format','Time trial')
       assert.equal(await button('Start Time trial').count(),1)
       await key('ArrowRight');await option('Format','Grand Prix')
       await click('Race setup')
       assert.equal(await button('Race weekend').count(),0)
       await click('Sessions');await page.waitForSelector('#panel.weekend');await active('Practice')
       loaded=id
       assert.match(await page.textContent('#footer'),/Navigate.*Adjust.*Select.*Back/)
       await shot('weekend-'+id)
       await key('Escape');await active('Sessions')
       await key('Escape');await active('Race setup')
       await conditionsRow.focus();await key('ArrowRight');await key('ArrowRight')
       await option('Conditions','Changing')
       await scene(id,'changing',loaded)
       await key('Escape');await active(name);await preview(name,false)
       await key('g');await click('Car setup')
       assert.equal(await page.textContent('#sheet strong'),name)
       assert.match(await page.textContent('#sheet'),/Changing/)
       await key('Escape');await key('Escape');await active(name);await preview(name,false)
       await scene(id,'changing',loaded)
       await key('Enter');await active('Start race');await preview(name)
       await key('g');await click('Done');await active('Garage');await preview(name)
       await option('Format','Weekend race');await option('Conditions','Changing')
       assert.match(await page.textContent('#survey header'),/Sun.*Rain.*Sun/i)
       await click('Race setup');await scene(id,'changing',loaded);await key('Escape')
       await conditionsRow.focus()
       await key('ArrowLeft');await key('ArrowLeft')
       await button('Format').focus();await key('ArrowRight');await option('Format','Grand Prix')
     }
   }
   await click('Garage')
   await shot('garage')
   await click('Car setup')
   assert.equal(await page.textContent('#sheet strong'),'Borealis Sound')
   assert.match(await page.textContent('#sheet'),/Polar day/)
   await key('Escape');await key('Escape');await key('Escape')
   await active('Borealis Sound');await key('Escape')
   await active('Race')
   await click('Settings')
   await shot('settings')
   await click('Sound & radio');await shot('sound')
   await key('Escape');await click('Graphics');await shot('graphics')
   await click('Performance test');await shot('tests');await click('Circuit test');await shot('focused')
   await key('Escape');await key('Escape');await key('Escape');await key('Escape')
   await click('Series');await shot('series')
   for(const name of ['Riviera Cup','Championship','World Tour']){
     await click(name)
     if(name==='Championship'){
       assert.match(await page.textContent('#footer'),/Navigate.*Adjust.*Select.*Back/)
       await shot('championship')
       await click('Calendar')
       assert.equal(await page.locator('.calendarEntry').count(),3)
       await shot('championship-3')
       await click('Start season')
       await click('Race weekend');await active('Practice')
       assert.equal(await page.locator('#survey svg').count(),2)
       assert.equal(await button('Start tyres').count(),1)
       await seasonShot('round')
       await key('Escape');await click('Standings')
       await seasonShot('standings')
       await key('Escape');await click('New season')
       await click('Weather');await click('Weather')
       await option('Weather','Night rain')
       await click('Start season');await active('Keep season')
       await seasonShot('replace')
       await click('Replace season');await click('Race weekend')
       assert.equal(await button('Start tyres').count(),0)
       await seasonShot('round-wet')
       await key('Escape')
     }
     await key('Escape')
     assert.ok((await page.locator('#panel.series button.active').textContent()).startsWith(name))
   }
   console.log('verified',width)
 }
 assert.deepEqual(errors,[])
}finally{await browser.close()}
