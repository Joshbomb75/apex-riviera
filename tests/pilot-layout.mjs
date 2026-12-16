// Use the game's settings, keyboard events, replay and fixed steps. As in
// the HUD tests only the renderer and the animation clock are substituted.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {hudGame} from './hud-browser.mjs'
import {leaveFromPause} from './pause-exit.mjs'
import {flightCourse} from '../src/flight/course.js'
import * as orbit from '../src/orbit/course.js'
import * as dive from '../src/dive/course.js'

const html=await hudGame(`
window.sessionRecovered=()=>session.race.recoveryTime>0;
window.observe=()=>{
  const road=mode==='drive',race=road?session:flight.race,car=race.player,tick=race.tick;
  let samples=[];
  race.tick=function(...args){
    const {steer,throttle,brake,pitch=0,shift}=args[road?0:1];
    const air=!!car.air;
    tick.apply(this,args);
    samples.push({air,controls:[throttle,brake,steer,pitch,shift]});
  };
  window.motion=(seconds=1/30)=>{
    samples=[];
    window.advance(seconds);
    const {s,speed,air,gear,gates,resets}=car;
    return {s,speed,air,gear,gates,resets,samples};
  };
  window.approach=(target,runway)=>{
    for(let i=0;i<500&&car.s<target&&!car.resets;i++){
      if(!car.air&&car.gear<7&&car.rpm>.955&&!race.road.cars[0].shiftTime){
        for(const type of ['keydown','keyup'])dispatchEvent(new KeyboardEvent(type,{code:'KeyU'}));
      }
      window.motion(target-car.s>14?.125:1/60);
    }
    if(car.s<target||car.resets)throw Error('Failed approach at '+car.s+' m. '+race.message);
    // The mint stripe is a target, not a fixed landing point. Wait
    // until the wheels are one or two steps from the runway plane.
    if(runway)for(let i=0;i<240&&car.air&&car.y>-car.vertical/60;i++)window.motion(1/120);
    return window.motion(0);
  };
};
`)
const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',args:['--no-sandbox']})
try{
  const page=await browser.newPage({offline:true,viewport:{width:1280,height:720}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  await page.route('http://localhost/pilot',r=>r.fulfill({contentType:'text/html',body:html}))
  await page.addInitScript(()=>{
    // A previous-version profile with no layout field.
    if(!localStorage.getItem('riviera-08')){
      const settings={wet:false,manual:true,assist:true,films:false,volume:0,view:1,roadCars:1}
      localStorage.setItem('riviera-08',JSON.stringify({settings}))
      for(const id of ['flight-11','earthrise-16','borealis-19']){
        localStorage.setItem('riviera-'+id,JSON.stringify({config:{cars:1,hasField:true,solo:true}}))
      }
    }
    window.device={id:'Pad',mapping:'standard',index:0,connected:true,axes:[0,0,0,0],
      buttons:Array.from({length:17},()=>({pressed:false,value:0}))}
    navigator.getGamepads=()=>[window.device]
  })
  const mode=name=>page.waitForFunction(n=>window.currentMode?.()===n,name)
  const press=k=>page.keyboard.press(k),down=k=>page.keyboard.down(k),up=k=>page.keyboard.up(k)
  const click=label=>page.evaluate(name=>{
    const button=[...document.querySelectorAll('#choices button')].find(b=>!b.disabled&&!b.hidden&&b.textContent.startsWith(name))
    if(!button)throw Error('Missing '+name+' on '+window.currentMode())
    button.click()
  },label)
  const text=selector=>page.locator(selector).textContent()
  const load=async()=>{await page.goto('http://localhost/pilot');await mode('home')}
  const tick=dt=>page.evaluate(t=>window.motion(t),dt)
  const approach=(target,runway=false)=>page.evaluate(args=>window.approach(...args),[target,runway])
  const neutral=[0,0,0,0,0],power=[1,0,0,0,0],brake=[0,1,0,0,0]
  function controls({samples},expected=neutral){
    assert.ok(samples.length)
    for(const row of samples)assert.deepEqual(row.controls,expected)
  }
  async function start(live){
    await click('Start Grand Prix');await mode(live)
    await page.evaluate(()=>{window.observe();window.advance(4)})
  }
  async function pauseHold(key,paused,live){
    await press('Escape');await mode(paused)
    await down(key)
    if(key==='ArrowDown')assert.match(await text('#choices button.active'),/^Restart/)
    await click('Resume');await mode(live)
    controls(await tick())
    await down(key) // OS repeat after the menu closes
    controls(await tick())
    await up(key)
  }
  await load();await click('Settings');await click('Keyboard')
  assert.match(await text('#choices'),/Arrow keysDriving/)
  for(const [name,key] of [['Accelerate','j'],['Brake','k'],['Shift up','u'],['Shift down','n']]){
    await click(name);await press(key)
  }
  await press('Escape');await press('Escape')
  await click('Race');await click('Canyon Flight');await start('sky')
  await down('ArrowUp')
  const old=await approach(flightCourse('canyon').launch+4)
  assert.ok(old.air)
  controls(await tick(),power)
  await up('ArrowUp');await down('ArrowDown');controls(await tick(),brake)
  await press('Escape');await click('Settings');await click('Keyboard');await click('Arrow keys')
  assert.match(await text('#choices'),/Arrow keysPiloting/)
  assert.match(await text('#note'),/J.*K/)
  await press('Escape');await press('Escape');await click('Resume')
  controls(await tick())
  await up('ArrowDown');await down('ArrowDown');controls(await tick(),[0,0,0,-1,0])
  await press('r')
  const retry=await tick()
  assert.ok(!retry.air&&retry.resets===1)
  controls(retry)
  await up('ArrowDown')
  // Leave the gearbox in first for a slow, rejected launch. A retry
  // returns to pavement, even though the car never went airborne.
  await down('ArrowUp')
  const slow=await tick(18)
  assert.ok(!slow.air&&slow.resets===2)
  controls(await tick())
  await up('ArrowUp')
  console.log('Upgraded arrow pedals and a layout change while paused in flight')

  await load();await click('Race');await click('Port Azur');await start('drive')
  await down('ArrowUp')
  assert.ok((await tick(2)).speed>10)
  await up('ArrowUp')
  for(const k of ['ArrowDown','k','s'])await pauseHold(k,'pause','drive')
  await down('k');controls(await tick(),brake);await up('k')
  await down('ArrowLeft');await down('ArrowDown');await press('r')
  controls(await tick())
  assert.ok(await page.evaluate(()=>sessionRecovered()))
  await up('ArrowLeft');await up('ArrowDown')
  await press('Escape');await leaveFromPause(page,click,'Main menu')
  console.log('Moving road pause, remapped brake and road recovery')

  for(const [name,route] of [['Canyon Flight',flightCourse('canyon')],['Frostfjord',flightCourse('fjord')],
    ['Earthrise',orbit],['Borealis Sound',dive]]){
    await mode('home');await click('Race');await click(name);await click('Race setup')
    const water=route===dive
    assert.match(await text('#note'),water?/↑.*↓.*depth.*←.*→.*J.*K/:/↑.*↓.*pitch.*←.*→.*J.*K/)
    await click(water?'Dive controls':'Flight controls')
    const help=await text('#extra')
    assert.match(help,/J.*K.*N.*U.*←.*→.*U.*↑.*N.*↓/)
    await press('Escape');await start('sky')
    await down('ArrowUp')
    const ground=await approach(route.launch-4)
    assert.ok(!ground.air&&ground.gear>1&&ground.speed>40)
    await down('ArrowLeft');await down('u')
    const launch=await tick(.125)
    assert.ok(launch.air&&!launch.resets)
    assert.ok(launch.samples.some(s=>!s.air&&s.controls[0]&&s.controls[2]===-1&&s.controls[4]===1))
    controls({samples:launch.samples.filter(s=>s.air)})
    // Even a release and fresh press between adjacent samples must work.
    await up('u');await down('u');controls(await tick(),[0,0,0,1,0])
    await up('u');await up('ArrowLeft');await up('ArrowUp')
    await down('w');await down('s');await down('q');await down('e')
    controls(await tick())
    await up('w');await up('s');await up('q');await up('e')
    await down('j');await down('ArrowUp');await down('ArrowRight')
    controls(await tick(),[1,0,1,1,0])
    await page.evaluate(()=>window.device.axes=[0,0,1,-1])
    controls(await tick(),[1,0,1,1,0])
    await page.evaluate(()=>window.device.axes=[0,0,0,0])
    await up('j');await up('ArrowUp');await up('ArrowRight')
    await down('k');await down('ArrowDown')
    controls(await tick(),[0,1,0,-1,0])
    await up('k');await up('ArrowDown')
    await pauseHold('ArrowDown','skyPause','sky')
    await press('Escape');await click('Instant replay');await mode('skyReplay')
    await press('Space');await down('ArrowRight')
    const sought=await page.evaluate(()=>window.advance().time)
    assert.equal(sought,3)
    await press('Escape');await click('Resume')
    controls(await tick())
    await up('ArrowRight')
    await down('j')
    const runway=route!==orbit&&!water
    const before=await approach(runway?route.landing:(route.touchdown??route.landing)-2,runway)
    assert.ok(before.air&&before.gates===route.gates.length)
    await up('j');await down('ArrowDown');await down('ArrowRight');await down('n')
    const contact=await tick(.125)
    assert.ok(contact.samples.some(s=>s.air&&s.controls[3]===-1))
    assert.ok(!contact.air&&!contact.resets&&contact.gear>=1,JSON.stringify(contact))
    controls({samples:contact.samples.filter(s=>!s.air)})
    controls(await tick())
    await up('n');await up('ArrowRight');await up('ArrowDown')
    await down('ArrowDown');controls(await tick(),brake);await up('ArrowDown')
    await down('u')
    const shifted=await tick()
    assert.deepEqual(shifted.samples.map(s=>s.controls[4]),[1,0,0,0])
    assert.equal(shifted.gear,Math.min(8,contact.gear+1))
    await up('u')
    await press('Escape');await leaveFromPause(page,click,'Leave race');await mode('hangar')
    await press('Escape');await press('Escape');await press('Escape')
    console.log(name,'held takeoff, flight, pause, seek, landing and first fresh road commands')
  }
  assert.deepEqual(errors,[])
}finally{await browser.close()}
