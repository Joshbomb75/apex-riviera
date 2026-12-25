// Live Home regression check. Run after npm run build. Uses the shipped
// offline HTML, unmodified shaders, real saves and Chromium's SwiftShader.
// To capture more frames, set FRAMES (per condition) and OUT. For a matched
// 4.2 reference set LEGACY=1 and HTML=/path/to/4.2.html.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {createHash} from 'node:crypto'

const {HTML='dist/index.html',OUT='dist/menu-live',CHROME='/usr/bin/chromium',LEGACY,
  FRAMES='4',WIDTH='1280',SCALE='.8'}=process.env
const frames=Number(FRAMES),width=Number(WIDTH),height=width*9/16,step=125
assert.ok(Number.isInteger(frames)&&frames>=4&&Number.isInteger(height))
const settings={venue:'azur',wet:false,golden:false,chassis:1,livery:3,volume:0,music:0,
  preset:0,quality:0,scale:Number(SCALE)}
const html=readFileSync(HTML)
const arrival=html.includes('<html lang="en" data-arrival>')
const report={html:createHash('sha256').update(html).digest('hex'),settings,width,height,step,frames,conditions:[]}
mkdirSync(OUT,{recursive:true})
const browser=await chromium.launch({executablePath:CHROME,args:[
  '--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-dev-shm-usage'
]})
const errors=[]
try{
  const page=await browser.newPage({offline:true,userAgent:'Chrome/156.0.0 Electron/45.7.0',viewport:{width,height}})
  page.setDefaultTimeout(240000)
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(-1200))})
  // Advance only the game's animation callbacks. Two real compositor turns
  // surround each sample so the screenshot contains exactly that game frame.
  await page.addInitScript(({settings,step,arrival})=>{
    localStorage.setItem('riviera-08',JSON.stringify({settings}))
    // Browse without a confirmed circuit now opens through Explore.
    if(arrival)localStorage.setItem('riviera-campaign-1',JSON.stringify({version:1,completed:2}))
    const next=requestAnimationFrame.bind(window),callbacks=new Map()
    let token=0,t=1000
    performance.now=()=>t
    window.requestAnimationFrame=fn=>{callbacks.set(++token,fn);return token}
    window.cancelAnimationFrame=id=>callbacks.delete(id)
    window.sampleMenu=()=>new Promise((ok,fail)=>next(()=>{
      try{
        t+=step
        const queue=[...callbacks.values()]
        callbacks.clear()
        for(const fn of queue)fn(t)
        next(()=>ok(t))
      }catch(e){fail(e)}
    }))
  },{settings,step,arrival})
  await page.route('http://localhost/menu',route=>route.fulfill({body:html,contentType:'text/html'}))
  await page.goto('http://localhost/menu')
  await page.evaluate(()=>document.fonts.ready)
  const tick=async()=>{
    await page.evaluate(()=>sampleMenu())
    assert.deepEqual(errors,[])
  }
  const saved=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('riviera-08')).settings)
  const button=(name,selector='button')=>page.locator('#panel '+selector).filter({hasText:name}).first()
  const click=async(name,selector)=>{
    const target=button(name,selector)
    assert.ok(await target.isVisible(),String(name)+' not available')
    const box=await target.boundingBox()
    await page.mouse.click(box.x+.43*box.width,box.y+box.height/2)
    await page.mouse.move(0,0)
  }
  const home=page.locator('#panel.home')
  const start=Date.now()
  if(arrival){
    assert.ok(await page.locator('#arrival .blackout').isVisible())
    assert.equal(await page.locator('#arrival .credit').textContent(),'The Josh Johnson Game Studio')
    assert.ok(await page.locator('#arrival .skip').isHidden())
    await page.screenshot({path:join(OUT,'loading.png')})
    await page.keyboard.press('Enter')
    assert.ok(await page.locator('#arrival .skip').isVisible())
    await page.keyboard.press('Enter')
    for(let i=0;i<120&&await page.locator('#arrival').count();i++)await tick()
    assert.equal(await page.locator('#arrival').count(),0)
    assert.equal(await page.locator('html[data-arrival]').count(),0)
    assert.equal(await page.locator('#panel').evaluate(el=>el.inert),false)
  }else if(LEGACY!=='1'){
    // The boot callback is still queued. The first paint must already
    // identify the loading state before the expensive WebGL prewarm.
    const status=page.locator('#loading #status')
    assert.ok(await status.isVisible(),'missing initial loading status')
    report.loading=(await status.textContent()).trim()
    assert.equal(report.loading,'Loading game')
    await page.screenshot({path:join(OUT,'loading.png')})
  }
  await tick()
  assert.ok(await home.isVisible(),await page.locator('#status').textContent())
  assert.equal(await page.locator('#loading').isVisible(),false)
  report.gl=await page.evaluate(()=>{
    const canvas=document.getElementById('world'),gl=canvas.getContext('webgl2')
    return [canvas.width,canvas.height,gl.getParameter(gl.VERSION),gl.isContextLost(),gl.getError()]
  })
  assert.deepEqual(report.gl.slice(-2),[false,0])
  console.log('Ready',report.gl,Date.now()-start+'ms')
  // Compare visible composited pixels, not only the WebGL canvas. A poster
  // obscuring an active renderer or a changing menu label cannot pass this.
  const capture=async name=>page.screenshot({path:join(OUT,name+'.jpg'),quality:96})
  async function compare(first,last){
    return page.evaluate(async pair=>{
      const probe=document.createElement('canvas')
      probe.width=256
      probe.height=144
      const ctx=probe.getContext('2d',{willReadFrequently:true})
      const [a,b]=await Promise.all(pair.map(async base64=>{
        const image=new Image()
        image.src='data:image/jpeg;base64,'+base64
        await image.decode()
        // Exclude buttons, footer, event captions and the upper sky.
        ctx.drawImage(image,image.width*.47,image.height*.27,image.width*.46,image.height*.46,0,0,256,144)
        return ctx.getImageData(0,0,256,144).data
      }))
      let changed=0,total=0
      for(let i=0;i<a.length;i+=4){
        const diff=Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2])
        changed+=Number(diff>48)
        total+=diff
      }
      return {changed:+(4*changed/a.length).toFixed(4),mae:+(4*total/a.length/3).toFixed(3)}
    },[first.toString('base64'),last.toString('base64')])
  }

  const labels=['Sunny day','Golden hour','Night rain']
  const conditions=async (change,label)=>{
    if(arrival){
      await click(/^Race/)
      assert.ok(await page.locator('#panel.venues[data-ready] .launch.active:enabled').isVisible())
    }
    if(change)await click('Conditions','button.option')
    assert.ok((await button('Conditions','.option').textContent()).includes(label),'expected '+label)
    if(arrival)await page.keyboard.press('Escape')
    assert.ok(await home.isVisible())
  }
  let prior
  for(const [i,label] of labels.entries()){
    await conditions(i>0,label)
    const state=await saved()
    assert.equal(state.wet,i===2)
    assert.equal(state.golden,i===1)
    const chapter=Date.now()
    let first,last
    for(let j=0;j<frames;j++){
      await tick()
      last=await capture(String(i*frames+j).padStart(4,'0'))
      first??=last
      if(j===0||(j+1)%6===0)console.log(label,j+1,'of',frames,Math.round((Date.now()-chapter)/(j+1))+'ms mean')
    }
    const motion=await compare(first,last),weather=prior?await compare(prior,first):null
    report.conditions.push({label,motion,weather})
    console.log(label,{motion,weather})
    assert.ok(motion.changed>.004&&motion.mae>.5,label+' scene is static')
    if(weather)assert.ok(weather.changed>.15,label+' did not change the lighting')
    prior=last
  }
  if(LEGACY!=='1'){
    // Keep captures from the actual bundle. Moving one pixel horizontally
    // under Back used to switch to World Tour, even with the pointer still
    // on the very same scanline.
    await click('Series')
    const tour=await button(/^World Tour/).boundingBox()
    const back=await button(/^Back/).boundingBox()
    const at=b=>page.mouse.move(b.x+b.width/2,b.y+b.height/2)
    await at(tour)
    await capture('series-tour')
    await at(back)
    for(let i=0;i<8;i++){
      await page.mouse.move(back.x+back.width/2+(i%2),back.y+back.height/2)
      assert.equal(await page.locator('button.active').textContent(),'Back')
      assert.deepEqual(await button(/^Back/).boundingBox(),back)
    }
    await capture('series-back')
    await page.keyboard.press('Escape')
    if(arrival){
      await click(/^Campaign/)
      await click(/^Explore/)
      assert.ok(await page.locator('#panel.venues[data-preview]').isVisible())
    }else await click(/^Race/)
    const orbit=await button(/^Earthrise/).boundingBox()
    await at(orbit)
    assert.equal(await page.textContent('#survey strong'),'Earthrise')
    const showLive=async key=>{
      for(let tries=0;tries<60;tries++){
        await tick()
        if(await page.getAttribute('#panel','data-live')===key)return
        if(tries===0)await capture('transition-'+key)
      }
      assert.fail('Missing live selector '+key)
    }
    await showLive('orbit-station')
    await capture('hover-earthrise')
    // Crossing empty space toward Garage must leave the hovered course intact.
    await page.mouse.move(width*.51,orbit.y+orbit.height/2)
    assert.equal(await page.textContent('#survey strong'),'Earthrise')
    const garage=button(/^Garage/)
    assert.ok(await garage.isEnabled())
    await click(/^Garage/)
    assert.ok(await page.locator('#panel.car[data-course=orbit]').isVisible())
    await showLive('orbit-station')
    await capture('garage-before-confirm')
    await page.keyboard.press('Escape')
    assert.ok(await page.locator('#panel.venues[data-live][data-preview]').isVisible())
    assert.match(await page.textContent('#choices button.active'),/^Garage/)
    assert.equal(await page.textContent('#survey strong'),'Earthrise')
    assert.ok(await button(/^Start/).isDisabled())
    await page.keyboard.press('ArrowUp')
    assert.ok((await page.textContent('.route.active')).startsWith('Earthrise'))
    await at(await button(/^Port Azur/).boundingBox())
    assert.equal(await page.textContent('#survey strong'),'Port Azur')
    await showLive('azur-wet')
    await capture('return-to-grid')
    // Keep real bundle captures of the same three states against both
    // the road and orbital cars in the same live selector.
    const settled=async name=>{
      await page.evaluate(()=>Promise.all(document.querySelector('#choices').getAnimations({subtree:true}).map(a=>a.finished)))
      await capture(name)
    }
    for(const [name,course] of [['Port Azur','azur'],['Earthrise','orbit']]){
      const target=await button(name).boundingBox()
      await at(target)
      const row=button(name)
      assert.ok(await row.isEnabled())
      assert.ok(await button(/^Start/).isDisabled())
      assert.ok(await garage.isEnabled())
      const view=course==='orbit'?'orbit-station':'azur-wet'
      await showLive(view)
      await settled('browse-'+course)
      await page.keyboard.press('Enter')
      assert.ok(await row.isEnabled())
      assert.equal(await row.getAttribute('aria-pressed'),'true')
      assert.equal(await row.evaluate(b=>document.activeElement===b),true)
      await page.keyboard.press('ArrowRight')
      assert.ok(await page.locator('.launch.active:enabled').isVisible())
      assert.ok(await garage.isEnabled())
      await showLive(view)
      await settled('ready-'+course)
      await page.keyboard.press('Escape')
      assert.ok(await row.isEnabled())
      assert.ok((await page.textContent('.route.active')).startsWith(name))
      assert.ok(await button(/^Start/).isDisabled())
      await showLive(view)
      await settled('reselect-'+course)
    }
    await page.keyboard.press('Escape')
    await conditions(true,labels[0])
    await tick()
    const initial=await capture('before-garage')
    await click('Garage')
    assert.ok(await page.locator('#panel.car').isVisible())
    await click('Chassis','button.option')
    await click('Livery','button.option')
    await click('Done')
    assert.ok(await home.isVisible())
    await tick()
    const changed=await saved()
    assert.equal(changed.wet,false)
    assert.equal(changed.golden,false)
    assert.notEqual(changed.chassis,settings.chassis)
    assert.notEqual(changed.livery,settings.livery)
    const result=await capture('after-garage')
    report.garage={chassis:changed.chassis,livery:changed.livery,delta:await compare(initial,result)}
    assert.ok(report.garage.delta.changed>.05,'Garage change not visible')
  }
  assert.deepEqual(errors,[])
  writeFileSync(join(OUT,'report.json'),JSON.stringify(report,null,2)+'\n')
  console.log('Verified',Date.now()-start+'ms')
}finally{await browser.close()}
