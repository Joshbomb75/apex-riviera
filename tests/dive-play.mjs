// Run after npm run build. Exercise the complete offline bundle, including
// the content security policy and the real road-to-dive WebGL context swap.
// Use dive-views.mjs for specific positions and flight-play.mjs for replays.
import {chromium} from 'playwright-core'
import {resolve} from 'node:path'
import {mkdirSync} from 'node:fs'
import assert from 'node:assert/strict'
const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',
  args:['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-dev-shm-usage']})
const out=process.env.SHOTS||'dist/dive-play'
mkdirSync(out,{recursive:true})
try{
  const page=await browser.newPage({viewport:{width:960,height:540},userAgent:'Electron/45.7.0'})
  page.setDefaultTimeout(210000)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',e=>{if(e.type()==='error')errors.push(e.text().slice(0,400))})
  const click=name=>page.evaluate(name=>{
    const button=Array.from(document.querySelectorAll('#choices button')).find(n=>n.textContent.startsWith(name))
    if(!button)throw Error('No button '+name)
    button.click()
  },name)
  const shot=async name=>{
    await page.screenshot({type:'jpeg',quality:95,path:out+'/'+name+'.jpg'})
    console.log(name)
    assert.deepEqual(errors,[])
  }
  const layout=async()=>{
    const metrics=await page.evaluate(()=>{
      const rect=s=>document.querySelector(s).getBoundingClientRect()
      return [rect('#choices').top,rect('#note').bottom,rect('#footer').top]
    })
    assert.ok(metrics[0]>0&&metrics[1]<metrics[2]+1,JSON.stringify(metrics))
  }
  await page.addInitScript(()=>{
    localStorage.setItem('riviera-08',JSON.stringify({settings:{quality:0,preset:0,profile5060:false,scale:.7,volume:0}}))
  })
  await page.route('**/*',r=>r.fulfill({contentType:'text/html',path:resolve('dist/index.html')}))
  await page.goto('http://localhost/dive')
  await page.waitForSelector('#panel.home',{state:'attached'})
  await shot('home')
  await layout()
  await click('Series')
  await click('World Tour')
  await shot('tour')
  await layout()
  await click('Main menu')
  await click('Race')
  await click('Borealis Sound')
  await click('Race setup')
  await shot('hangar')
  await layout()
  await click('Dive controls')
  await layout()
  await click('Back')
  if(process.env.NIGHT)await click('Conditions')
  await click('Start Grand Prix')
  await page.waitForSelector('#diveHUD #divePlace')
  await shot('grid')
  assert.match(await page.locator('#divePlace').textContent(),/Borealis Sound.*P[1-5].*Lap 1/)
  await page.keyboard.press('Escape')
  await page.waitForSelector('#panel.skyPause')
  assert.deepEqual(errors,[])
}finally{await browser.close()}
