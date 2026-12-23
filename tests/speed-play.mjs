// Shared renderer fixture. Exercise the real menus, HUD, simulation and
// replay. Place the car only for short-lived pit and approach warnings.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {hudGame} from './hud-browser.mjs'

const html=await hudGame(`
  import {dock,launch} from './orbit/course.js'
  import {createTrack as referenceTrack} from './track.js'
  import {baseline as lapSetup} from './setup.js'
  import {LapBook,Trace,trialKey} from './lab/trace.js'
  window.roadSession=()=>session
  window.orbitMarks={dock,launch}
  window.seedLaps=()=>{
    const track=referenceTrack(null,'azur'),length=track.length
    const key=trialKey({track,race:{wet:false}},settings)
    const book=new LapBook()
    for(const speed of [10,12.3]){
      const samples=[0,length].map(s=>({s,time:s/speed,speed,steer:0,throttle:1,brake:0,x:0,yaw:0,pitch:0,roll:0}))
      book.save(key,new Trace(samples,{...lapSetup,manual:false,abs:true,tc:true,assist:true},[60,120]))
    }
    return key
  }
`)
const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',args:['--no-sandbox']})
try{
  const page=await browser.newPage({viewport:{width:800,height:450}})
  const errors=[]
  page.on('pageerror',error=>errors.push(error.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  await page.route('**/*',route=>route.fulfill({contentType:'text/html',body:html}))
  await page.addInitScript(()=>{
    if(!localStorage.getItem('riviera-08'))localStorage.setItem('riviera-08',
      JSON.stringify({settings:{films:false,volume:0,wet:false,radio:false,view:1,coach:true}}))
  })
  await page.goto('http://localhost/packaged')
  const mode=name=>page.waitForFunction(n=>window.currentMode?.()===n,name)
  const click=prefix=>page.evaluate(prefix=>{
    const b=[...document.querySelectorAll('#choices button')].find(b=>b.textContent.startsWith(prefix))
    if(!b||b.disabled||!b.checkVisibility())throw Error(prefix+' unavailable in '+window.currentMode())
    b.click()
  },prefix)
  const back=()=>page.keyboard.press('Escape')
  const text=s=>page.locator(s).textContent()
  const frame=(t=0)=>page.evaluate(t=>{window.advance(t)},t)
  const reload=async()=>{await page.reload();await mode('home')}
  const saved=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('riviera-08')).settings.speedUnits)
  async function units(unit){
    await click('Settings')
    const row=page.locator('#choices button').filter({hasText:/^Speed units/})
    assert.equal(await row.count(),1)
    if(await row.locator('i').textContent()!==unit)await click('Speed units')
    assert.equal(await row.locator('i').textContent(),unit)
    await back()
  }
  async function speed(kind,unit,replay=false){
    const result=await page.evaluate(({kind,replay})=>{
      const el=id=>document.getElementById(id)
      const p=kind?window.eventFrame.player:window.roadFrame.cars[0]
      const value=kind?el(kind+'Speed').querySelector('b'):el('speed')
      const label=kind?el(kind+'Speed').querySelector('em'):el('speedUnit')
      const film=kind?el(kind+'Film').firstElementChild:el('filmTime')
      const visible=n=>n.checkVisibility()&&n.getBoundingClientRect().right<=innerWidth+.1
      return {mps:p.speed,shown:replay?visible(film):visible(value)&&visible(label),
        display:replay?film.textContent:value.textContent+' '+label.textContent.trim().toLowerCase()}
    },{kind,replay})
    assert.ok(result.shown&&result.mps>0,JSON.stringify(result))
    const expected=Math.round(result.mps*3600/(unit==='mph'?1609.344:1000))+' '+unit
    if(replay)assert.ok(result.display.endsWith(' '+expected),result.display)
    else assert.equal(result.display,expected)
    return result.mps
  }
  await mode('home')
  await units('km/h')
  const names=['Port Azur','Col du Vent','Sirocco Park','Canyon Flight','Frostfjord','Earthrise','Borealis Sound']
  for(const [i,name] of names.entries()){
    const kind=['','','','flight','flight','orbit','dive'][i]
    const live=kind?'sky':'drive',paused=kind?'skyPause':'pause'
    await click('Race');await click(name)
    if(kind&&kind!=='dive'){
      await click('Race setup');await click('Flight controls');await mode('flightHelp')
      assert.match(await text('#extra'),kind==='orbit'?/100 mph/:/117 mph/)
      await back()
    }
    await click('Start Grand Prix');await mode(live)
    await page.keyboard.down('w');await frame(7);await page.keyboard.up('w')
    const raw=await speed(kind,i?'mph':'km/h')
    await back();await mode(paused)
    if(i===0){
      await units('mph')
      await click('Pit strategy');assert.match(await text('#note'),/37 mph/)
      await back()
    }
    await click('Instant replay');await mode(kind?'skyReplay':'film')
    await frame(2)
    const sample=await speed(kind,'mph',true)
    await page.keyboard.press('Space');await frame(.1)
    assert.equal(await speed(kind,'mph',true),sample)
    if(kind){
      // At 800 × 450 the paused status and seek controls should stay on one line.
      assert.ok(await page.locator('#'+kind+'Film').evaluate(film=>{
        const [summary,help]=[...film.children].map(el=>el.getBoundingClientRect())
        return summary.right<help.left&&help.top<summary.bottom&&help.right<=innerWidth
      }))
    }
    await page.keyboard.press('ArrowRight');await frame()
    assert.ok(await speed(kind,'mph',true)>sample)
    await back();await mode(paused)
    await click('Resume');await mode(live);await frame()
    assert.equal(await speed(kind,'mph'),raw)
    if(i===0){
      assert.match(await text('#coach'),/mph/)
      await page.evaluate(()=>{
        const s=window.roadSession()
        Object.assign(s.player,{s:s.track.length-165.1,x:0,speed:60,gear:4})
      })
      await page.keyboard.press('x');await frame(.1)
      assert.ok(await page.evaluate(()=>window.roadSession().player.pitting))
      for(const [unit,limit] of [['mph','37 mph'],['km/h','60 km/h']]){
        if(unit==='km/h'){await back();await units(unit);await click('Resume');await frame()}
        for(const selector of ['#toast','#stint'])assert.ok((await text(selector)).includes(limit))
      }
      // Reach the actual limiter, then change units on the same tick.
      await frame(3.5)
      assert.equal(await speed(kind,'km/h'),60/3.6)
      await back();await units('mph');await click('Resume');await frame()
      assert.equal(await speed(kind,'mph'),60/3.6)
      // Keep driving through the actual release, not just the limited stretch.
      const reach=phase=>page.evaluate(phase=>{
        const p=window.roadSession().player
        for(let step=0;step<200;step++){
          window.advance(.1)
          if(phase?p.pitPhase===phase:!p.pitting)return p.speed
        }
        throw Error('Missing pit phase '+phase)
      },phase)
      await reach('service')
      assert.match(await text('#stint'),/^Service\s+[0-9.]+ s$/)
      await reach('exit')
      assert.ok((await text('#stint')).includes('37 mph'))
      await reach('merge')
      await frame(.25)
      assert.ok((await speed(kind,'mph'))>60/3.6)
      for(const unit of ['mph','km/h']){
        if(unit==='km/h'){await back();await units(unit);await click('Resume');await frame()}
        assert.match(await text('#stint'),/^Pit exit\s+\/\s+Auto merge$/)
        assert.ok(await page.locator('#stint').isVisible())
      }
      await reach('')
      assert.doesNotMatch(await text('#stint'),/Pit exit|Auto merge|60 km\/h/)
      assert.match(await text('#toast'),/You have control/)
      await back();await units('mph');await click('Resume');await frame()
    }
    if(kind==='flight'||kind==='orbit'){
      const orbital=kind==='orbit'
      await page.evaluate(orbital=>{
        const r=window.gridRace
        const s=(orbital?window.orbitMarks:r.route).launch-1
        Object.assign(r.player,{s,speed:18,x:0})
        window.advance()
      },orbital)
      const cue='#'+kind+'Cue'
      assert.match(await text(cue),orbital?/100 mph/:/117 mph/)
      await frame(.125)
      assert.match(await text(cue),orbital?/Launch straight above 100 mph/:/Launch straight above 117 mph/)
      await back();await units('km/h');await click('Resume');await frame()
      assert.match(await text(cue),orbital?/160 km\/h/:/188 km\/h/)
      await back();await units('mph');await click('Resume')
      await page.evaluate(orbital=>{
        const r=window.gridRace
        r.message=''
        r.messageTime=r.player.ghost=0
        Object.assign(r.player,orbital?{s:window.orbitMarks.dock-80,air:true,vz:19,speed:23,gates:3}:
          {s:r.route.launch+60,air:true,stall:true,speed:30,gates:0})
        window.advance()
      },orbital)
      if(orbital){
        assert.match(await text('#orbitSpeed'),/Add thrust.*45 mph min/)
        assert.equal(await text('#orbitSpeed b'),'43')
      }else assert.match(await text(cue),/Min 76 mph/)
    }
    assert.equal(await saved(),'mph')
    await reload()
    console.log(name,'live, pause, replay and saved mph')
  }
  const slot=await page.evaluate(()=>window.seedLaps())
  const data=()=>page.evaluate(key=>localStorage.getItem(key),slot)
  const before=await data()
  assert.equal(slot,'riviera-trial-14-azur-dry-AX-27')
  assert.ok(before)
  await click('Race');await click('Port Azur');await click('Race setup');await click('Time trial')
  await mode('drive')
  assert.equal(await page.evaluate(()=>window.roadSession().track.id),'azur')
  await back()
  for(const [unit,latest,prior] of [['mph','28','22'],['km/h','44','36']]){
    if(unit==='km/h')await units(unit)
    await click('Lap analysis')
    assert.equal(await page.locator('#labValues').isVisible(),true)
    const row='#labValues div:first-child '
    assert.equal(await text(row+'em'),unit)
    await click('Inspect')
    assert.equal(await text(row+'b'),latest)
    assert.equal(await text(row+'i'),prior)
    await back()
  }
  assert.equal(await data(),before)
  assert.deepEqual(errors,[])
}finally{await browser.close()}
