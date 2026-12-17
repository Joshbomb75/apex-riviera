// Drive through the real key router and 120 Hz physics. Only drawing and
// the animation clock are substituted. Changing views must take no race time.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {hudGame} from './hud-browser.mjs'

const html=await hudGame()
const sizes=[[800,450],[1280,720],[2560,1440],[3440,1440]]
const names=['Port Azur','Col du Vent','Sirocco Park','Canyon Flight','Frostfjord','Earthrise','Borealis Sound']
const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',args:['--no-sandbox']})
try{
  const page=await browser.newPage()
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  await page.route('**/*',r=>r.fulfill({contentType:'text/html',body:html}))
  await page.addInitScript(()=>{
    localStorage.clear()
    const settings={manual:true,view:1,wet:false,films:false,volume:0,radio:false}
    localStorage.setItem('riviera-08',JSON.stringify({settings}))
    window.hold=(code,down)=>dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',{code}))
    window.tap=code=>{hold(code,true);hold(code,false)}
  })
  const frame=t=>page.evaluate(t=>{advance(t)},t)
  for(const [i,name] of names.entries()){
    const road=i<3
    await page.goto('http://localhost/gears')
    await page.waitForFunction(()=>window.currentMode?.()==='home')
    await page.evaluate(()=>document.fonts.ready)
    const click=label=>page.locator('#choices button:enabled').filter({hasText:new RegExp('^'+label)}).first().click()
    await click('Race');await click(name)
    if(road){
      await click('Race setup')
      assert.match(await page.locator('#extra').innerText(),/W \/ S.*↑ \/ ↓.*A \/ D.*← \/ →.*Manual · Q \/ E/is)
      await click('Grand Prix')
    }else{
      await click('Start Grand Prix')
    }
    await page.waitForFunction(expected=>currentMode()===expected,road?'drive':'sky')
    await frame(4.3)
    if(road)assert.equal(await page.evaluate(()=>advance().track),['azur','summit','dune'][i])
    else assert.equal(await page.locator('.racePlace:visible small').textContent(),name)
    // Read the very first rendered state before toggling any camera.
    const check=async(expected,blocked=false)=>{
      const drive=await page.evaluate(road=>{
        const p=road?roadFrame.cars[0]:gridRace.player
        const root=document.querySelector(road?'#hud':'[id$="HUD"]:not([hidden])')
        return {gear:p.gear,shown:root.querySelector('.raceGear')?.textContent,manual:p.manual,
          blocked:p.shiftDenied>0,pilot:!!root.querySelector('.pilotControls')?.checkVisibility(),
          notice:root.querySelector(road?'#toast':'.raceSpeed small').innerText,speed:p.speed,air:!!p.air}
      },road)
      const label=name+' '+JSON.stringify(drive)
      assert.ok(drive.manual&&!drive.air&&!drive.pilot,label)
      assert.equal(drive.gear,expected,label)
      const text=expected<0?'R':String(expected)
      assert.equal(drive.shown,text,label)
      assert.equal(drive.blocked,blocked,label)
      if(blocked)assert.match(drive.notice,/DOWNSHIFT BLOCKED/,label)
      if(expected>0)assert.ok(drive.speed>15,label)
      for(const [width,height] of sizes){
        await page.setViewportSize({width,height})
        const rows=await page.evaluate(road=>{
          const root=document.querySelector(road?'#hud':'[id$="HUD"]:not([hidden])')
          const gear=root.querySelector('.raceGear'),speed=root.querySelector(road?'#speed':'.raceSpeed b')
          const monitor=document.querySelector('#grip')
          const visible=el=>el.checkVisibility({visibilityProperty:true,opacityProperty:true})
          const rows=[]
          for(let t=0;t<2;t++){
            for(let v=0;v<4;v++){
              for(const rear of [false,true]){
                hold('Space',rear)
                const {settings}=advance()
                const g=gear.getBoundingClientRect(),s=speed.getBoundingClientRect()
                const readout=root.querySelector(road?'#dash':'.raceReadout').getBoundingClientRect()
                rows.push({view:settings.view,drawn:window.drawnView,rear:window.drawnRear,
                  telemetry:visible(monitor),gear:visible(gear),speed:visible(speed),
                  pixels:parseFloat(getComputedStyle(gear).fontSize),
                  together:g.width>0&&g.left>=0&&g.top>=0&&s.right<=innerWidth&&g.bottom<=innerHeight&&
                    g.right<s.left&&s.top<g.bottom&&s.bottom>g.top&&
                    (!visible(monitor)||monitor.getBoundingClientRect().bottom<readout.top),
                  text:gear.textContent,value:Number(speed.textContent)})
              }
              hold('Space',false)
              tap('KeyC')
            }
            tap('KeyT')
          }
          advance()
          return rows
        },road)
        assert.equal(rows.length,16)
        for(const [j,row] of rows.entries()){
          const view=(1+Math.floor(j/2))%4,rear=!!(j%2),visible=view!==0||rear
          const detail=label+' '+width+' '+JSON.stringify(row)
          assert.equal(row.view,view,detail)
          assert.equal(row.drawn,!road&&view===3?5:view,detail)
          assert.equal(row.rear,rear,detail)
          assert.equal(row.telemetry,j>=8,detail)
          assert.equal(row.gear,visible,detail)
          assert.equal(row.speed,visible,detail)
          assert.equal(row.text,text,detail)
          assert.equal(row.value,Math.round(3.6*drive.speed),detail)
          if(visible)assert.ok(row.together&&row.pixels>=height*.07,detail)
        }
      }
    }
    const key=k=>page.keyboard.press(k)
    await key('q');await frame(.25);await check(-1)
    await key('e');await frame(.25)
    await page.keyboard.down('w');await frame(3.35);await check(1)
    await key('e');await frame(1.2);await check(2)
    await key('q');await frame(.05);await check(2,true)
    if(!road){
      const pilot=await page.evaluate(()=>{
        const p=gridRace.player,d=gridRace.road.cars[0]
        const hud=document.querySelector('[id$="HUD"]:not([hidden])')
        const gear=hud.querySelector('.raceGear'),keys=hud.querySelector('.pilotControls')
        for(let j=0;j<600&&!p.air&&!p.resets;j++){
          if(p.rpm>.955&&p.gear<7&&!d.shiftTime)tap('KeyE')
          advance(1/30)
          if(!p.air&&(gear.hidden||gear.textContent!==String(d.gear)||!keys.hidden))
            throw new Error('Lost gear before takeoff or submersion at '+p.s+' m')
        }
        return {air:p.air,gear:gear.checkVisibility(),keys:keys.innerText}
      })
      assert.ok(pilot.air&&!pilot.gear,name)
      assert.match(pilot.keys,/A \/ D.*E \/ Q.*W \/ S/s,name)
      const landing=await page.evaluate(()=>{
        const p=gridRace.player,d=gridRace.road.cars[0]
        for(let j=0;j<6500&&p.air&&!p.resets;j++)advance(1/120)
        return {air:p.air,gear:d.gear,s:p.s,resets:p.resets,gates:p.gates}
      })
      assert.ok(!landing.air&&!landing.resets&&landing.gear>0&&landing.gates>=2,JSON.stringify(landing))
      await check(landing.gear)
      console.log(name,'first contact',landing)
    }
    await page.keyboard.up('w')
    await key('h');await frame()
    assert.equal(await page.locator('.raceGear:visible').count(),0)
    console.log(name,'R, first, second and rejected downshift at four sizes, telemetry on/off, cockpit, chase, T-cam, high chase and rear')
  }
  assert.deepEqual(errors,[])
}finally{await browser.close()}
