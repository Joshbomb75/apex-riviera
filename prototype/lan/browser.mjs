// Exercise both real browser clients with a live host and independent cameras.
import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {host} from './host.mjs'
import {relay} from './relay.mjs'
import {keys} from './sprint.mjs'
import {setTimeout as delay} from 'node:timers/promises'

// Prediction can move the HUD before the relay has delivered the pedal.
// Observe a real throttle packet and positive speed on the host as well.
async function throttle(page,driver){
  assert.equal(driver.race.cars[0].speed,0)
  await page.keyboard.down('w')
  const deadline=performance.now()+12000
  while(performance.now()<deadline){
    if((driver.buttons&keys.gas)&&driver.race.cars[0].speed>0)break
    await delay(10)
  }
  assert.ok(driver.buttons&keys.gas,'The host did not receive throttle')
  assert.ok(driver.race.cars[0].speed>0,'The host did not accelerate this driver')
  await page.waitForFunction(()=>document.querySelector('#speed').textContent!=='1 · 0 km/h')
}

const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',
  args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-accelerated-2d-canvas']})
const hub=process.argv.includes('--relay')?await relay({port:0}):null
const {links,sprint,server,invite}=await host({port:0,relay:hub?.link})
if(hub)links[1]=invite
try{
  const errors=[]
  const pages=[]
  for(const [i,link] of links.entries()){
    const page=await browser.newPage({viewport:{width:800,height:540},deviceScaleFactor:.75})
    page.setDefaultTimeout(210000)
    page.on('pageerror',e=>{errors.push(e.message);console.log(e.message)})
    page.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.log(m.text().slice(0,200))}})
    // The guest has no direct route to the host in the forced trial.
    if(hub&&i===1)await page.route(new URL(links[0]).origin+'/**',route=>route.abort())
    await page.goto(link,{waitUntil:'commit'})
    await page.waitForFunction(label=>document.querySelector('#driver')?.textContent.includes(label),i?'RIGHT':'LEFT')
    const path=await page.locator('#route').textContent()
    assert.equal(path,hub&&i===1?'RELAY':'DIRECT')
    console.log('Seat',i,'loaded',path)
    pages.push(page)
  }
  const [a,b]=pages
  await b.keyboard.press('c')
  assert.equal(await a.locator('#camera').textContent(),'LOW CHASE')
  assert.equal(await b.locator('#camera').textContent(),'T-CAM')
  if(process.env.CAPTURES)for(const [i,p] of pages.entries()){
    await p.screenshot({path:process.env.CAPTURES+'/seat-'+i+'.jpg',quality:90})
  }
  console.log('Independent cameras passed')
  await Promise.all(pages.map(p=>p.keyboard.press('Enter')))
  await throttle(a,sprint.drivers[0])
  assert.equal(sprint.drivers[1].race.cars[0].speed,0)
  await throttle(b,sprint.drivers[1])
  assert.deepEqual(errors,[])
  console.log('Independent seat assignments, cameras, HUD and throttle passed.')
}finally{
  await browser.close()
  server.close()
  hub?.server.close()
}
