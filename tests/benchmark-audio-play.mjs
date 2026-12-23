// Fixed display clock and renderer fixtures, real simulation and Chromium audio.
// Hold the loading callbacks to hear the outgoing mixer without the next draw.
import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {hudGame} from './hud-browser.mjs'

const html=await hudGame(`
const taps=[],startSound=RaceAudio.prototype.start
RaceAudio.prototype.start=function(){
  const fresh=!this.ctx
  startSound.call(this)
  if(!fresh)return
  const meter=this.ctx.createAnalyser()
  meter.fftSize=1024
  this.output.connect(meter)
  taps.push(meter)
}
window.levels=()=>taps.map(meter=>{
  if(meter.context.state!=='running')return 0
  const data=new Float32Array(meter.fftSize)
  meter.getFloatTimeDomainData(data)
  return Math.sqrt(data.reduce((sum,x)=>sum+x*x,0)/data.length)
})
window.gateLoads=()=>{
  const frame=window.requestAnimationFrame.bind(window),pending=[]
  window.requestAnimationFrame=f=>window.hold&&mode==='loading'?pending.push(f):frame(f)
  window.releaseLoad=()=>{window.hold=false;pending.splice(0).forEach(f=>frame(f))}
}
window.snapshot=()=>[settings.volume,settings.music,settings.goal,settings.view,settings.wet,settings.venue]
window.csv=()=>lastReport.csv
`)
const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',
  args:['--no-sandbox','--disable-background-networking','--autoplay-policy=no-user-gesture-required']})
try{
  const page=await browser.newPage({offline:true})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.route('**/*',r=>r.fulfill({body:html,contentType:'text/html'}))
  await page.addInitScript(()=>localStorage.setItem('riviera-08',JSON.stringify({
    settings:{venue:'azur',wet:true,volume:70,music:40,view:2,preset:2,goal:90}
  })))
  await page.goto('http://localhost/benchmark-audio')
  await page.waitForSelector('#panel.home')
  await page.evaluate(()=>gateLoads())
  const click=n=>page.evaluate(n=>{
    const button=[...document.querySelectorAll('#choices button')].find(b=>b.textContent.startsWith(n))
    if(!button||button.disabled)throw Error('Missing '+n)
    button.click()
  },n)
  const mode=m=>page.waitForFunction(m=>window.currentMode()===m,m)
  const snapshot=()=>page.evaluate(()=>window.snapshot())
  const saved=await snapshot()
  const quiet=async()=>{
    await page.waitForTimeout(300)
    const values=await page.evaluate(()=>window.levels())
    assert.ok(values.length&&values.every(x=>x<.0001),'Residual mixer RMS '+values)
    return values
  }
  const active=async m=>{
    await mode(m)
    await page.evaluate(()=>{window.hold=true;window.advance(10)})
    await page.waitForFunction(()=>window.levels().filter(x=>x>.001).length===1)
  }
  const load=async()=>{
    await page.evaluate(()=>{
      for(let i=0;i<2000&&['drive','sky'].includes(window.currentMode());i++)window.advance(.125)
    })
    assert.equal(await page.evaluate(()=>window.currentMode()),'loading')
    assert.ok(await page.locator('#loading').isVisible())
    assert.doesNotMatch(await page.textContent('#status'),/RTX|5060/i)
  }
  const release=()=>page.evaluate(()=>window.releaseLoad())
  for(const item of ['Settings','Graphics','Performance test'])await click(item)
  assert.equal(await page.textContent('.testSetup b'),'High')
  await click('All seven')
  for(let i=0;i<7;i++){
    await active(i<3?'drive':'sky')
    const before=await page.evaluate(()=>window.levels())
    await load()
    console.log('sample',i+1,'active',before,'loading',await quiet())
    await release()
  }
  await mode('finish')
  const csv=await page.evaluate(()=>window.csv())
  assert.equal(csv.trim().split('\n').length,24)
  assert.doesNotMatch(csv+await page.textContent('#panel'),/RTX|5060/i)
  assert.deepEqual(await snapshot(),saved)

  // Escape or loss of focus between the two frames of a venue change.
  for(const cancel of ['Escape','blur']){
    await click('Run again')
    await active('drive')
    await load()
    if(cancel==='Escape')await page.keyboard.press('Escape')
    else await page.evaluate(()=>window.dispatchEvent(new Event('blur')))
    await release()
    await mode('tests')
    await quiet()
    assert.deepEqual(await snapshot(),saved)
    await click('Last results')
    assert.equal(await page.evaluate(()=>window.csv()),csv)
  }
  await click('Main menu')
  for(const item of ['Settings','Graphics','Performance test','Quick sample'])await click(item)
  await active('drive')
  await page.evaluate(()=>window.advance(12))
  await mode('finish')
  await quiet()
  await click('Run again')
  await active('drive')
  await page.keyboard.press('Escape')
  await mode('tests')
  await quiet()
  assert.deepEqual(await snapshot(),saved)
  await click('Circuit test')
  for(const cancel of ['Escape','blur']){
    await page.evaluate(()=>{window.hold=true})
    await click('Test full lap')
    await mode('loading')
    if(cancel==='Escape')await page.keyboard.press('Escape')
    else await page.evaluate(()=>window.dispatchEvent(new Event('blur')))
    await release()
    await page.waitForFunction(()=>window.currentMode()!=='loading')
    assert.equal(await page.evaluate(()=>window.currentMode()),'focusTest')
    await quiet()
    assert.deepEqual(await snapshot(),saved)
  }
  assert.deepEqual(errors,[])
}finally{await browser.close()}
