// Run after npm run build. Exercise native Chromium pointer hit testing with
// the shipped fonts and styles. Substitute only the WebGL renderer and the
// time spent driving before the chequered flag.
import assert from 'node:assert/strict'
import {gameHtml} from './browser-renderer.mjs'
import {chromium} from 'playwright-core'

const probe=`
  window.finishRace=()=>{
    if(mode!=='drive'||session.solo)throw Error('Expected a Grand Prix')
    session.finishTime=180
    session.results.set(session.player,session.finishTime)
    results()
  }`
const html=await gameHtml({probe})
// Avoid software GPU frame pacing on high-resolution CI desktops.
const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',
  args:['--no-sandbox','--disable-gpu','--disable-frame-rate-limit']})

// Record the initial hit rectangles once. Re-reading the target position to
// steer the pointer on every move would let buttons escape unnoticed.
function watch(){
  const buttons=[...document.querySelectorAll('#choices button:not([hidden])')]
  // A preview persists outside its row. Visit the first road again after
  // Borealis so the Format and Conditions rectangles are both available.
  if(document.querySelector('#panel.venues[data-preview]')){
    buttons.splice(buttons.findIndex(b=>b.classList.contains('launch')),0,buttons[0])
  }
  const bounds=b=>b.getBoundingClientRect()
  const boxes=buttons.map(bounds)
  const note=document.getElementById('note'),footer=document.getElementById('footer')
  let moves=0,failure=''
  function check(e){
    if(failure)return
    const pass=Math.floor(moves/buttons.length),index=moves++%buttons.length
    const target=buttons[pass%2?buttons.length-1-index:index]
    const issue=reason=>{failure=target.textContent+' at '+e.clientX+','+e.clientY+' · '+reason}
    if(!e.isTrusted||!target.contains(e.target))return issue('pointer missed')
    if(target.classList.contains('active')===target.disabled)return issue('incorrect focus')
    // Inspect the first frame. The dark label used to arrive 120 ms before
    // the mint highlight, making a newly focused circuit look blank.
    if(target.getAnimations().some(a=>a.transitionProperty==='background-color'))
      return issue('highlight lags behind label')
    for(const [i,b] of buttons.entries()){
      // Format is omitted on flight courses, weather on Earthrise. Every
      // visible control must keep its original rectangle across all seven.
      if(b.hidden)continue
      const now=bounds(b),start=boxes[i]
      if(['x','y','width','height'].some(k=>Math.abs(now[k]-start[k])>.05))return issue('moved '+b.textContent)
    }
    if(!target.contains(document.elementFromPoint(e.clientX,e.clientY)))return issue('lost hit after focus')
    if(note.textContent){
      const text=document.createRange()
      text.selectNodeContents(note)
      if(text.getBoundingClientRect().bottom>bounds(footer).top+1)return issue('help overlaps footer')
    }
  }
  const stray=()=>{failure='unexpected activation'}
  document.addEventListener('pointermove',check)
  document.addEventListener('click',stray)
  window.endSweep=()=>{
    document.removeEventListener('pointermove',check)
    document.removeEventListener('click',stray)
    return {moves,failure}
  }
  return boxes.map(({x,y,right,bottom})=>[Math.ceil(x)+1,Math.ceil(y)+1,Math.floor(right)-2,Math.floor(bottom)-2])
}

async function play(width,height){
  const page=await browser.newPage({offline:true,viewport:{width,height},userAgent:'Mock Electron/45.7.0'})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.route('http://localhost/pointer',r=>r.fulfill({contentType:'text/html',body:html}))
  await page.addInitScript(()=>localStorage.setItem('riviera-08',JSON.stringify({settings:{films:false,volume:0}})))
  await page.goto('http://localhost/pointer')
  const key=k=>page.keyboard.press(k)
  const back=()=>key('Escape')
  const button=name=>page.locator('#choices button').filter({hasText:new RegExp('^'+name)}).first()
  const focused=async name=>assert.ok((await page.textContent('#choices button.active')).startsWith(name),name)
  let screens=0,hits=0
  async function sweep(mode){
    await page.waitForSelector('#panel.'+mode)
    await page.mouse.move(0,0)
    await page.evaluate(()=>document.fonts.ready)
    const boxes=await page.evaluate(watch)
    assert.ok(boxes.length)
    const passes=40 // Twenty sweeps in each direction.
    for(let pass=0;pass<passes;pass++){
      // Alternate directions and corners, including the sloped right edge.
      for(const [l,t,r,b] of pass%2?boxes.slice().reverse():boxes){
        await page.mouse.move(pass%4<2?l:r,pass%4===0||pass%4===3?t:b)
      }
    }
    const result=await page.evaluate(()=>window.endSweep())
    assert.deepEqual(result,{moves:passes*boxes.length,failure:''},width+' '+mode)
    hits+=result.moves
    screens++
  }
  async function choose(name,hold=false){
    const target=button(name)
    if(!hold)return target.click()
    const {x,y,width:w,height:h}=await target.boundingBox()
    await page.mouse.move(Math.floor(x+w)-2,Math.floor(y+h)-2)
    await page.mouse.down()
    await page.waitForTimeout(160)
    await focused(name)
    await page.mouse.up()
  }
  async function presetArrows(){
    const preset=button('Preset')
    const value=()=>preset.locator('i').textContent()
    const arrows=()=>preset.locator('i svg').evaluateAll(nodes=>nodes.map(n=>{
      const {x,y,width,height}=n.getBoundingClientRect()
      return {x:x+width/2,y:y+height/2,width,height}
    }))
    await preset.focus()
    assert.equal(await value(),'High')
    const targets=await arrows()
    assert.equal(targets.length,2)
    // Two uninterrupted left clicks from High used to return to High.
    // The next two clicks from Low used to return to Low. Never re-aim.
    for(const [side,expected] of [
      ['Medium','Low','Ultra+','Ultra','High'],
      ['Ultra','Ultra+','Low','Medium','High']
    ].entries()){
      const {x,y,width:w,height:h}=targets[side]
      await page.mouse.move(x,y)
      const samples=[]
      for(const label of expected){
        await page.mouse.down()
        if(label===expected[0]){
          await page.waitForTimeout(160)
          assert.equal(await value(),'High')
        }
        await page.mouse.up()
        await focused('Preset')
        assert.equal(await value(),label,width+'px preset click')
        samples.push(await arrows())
      }
      for(const sample of samples)assert.deepEqual(sample,targets,width+'px preset targets moved')
      assert.ok(w>=23&&h>=20,'Arrow hit area at '+width+'px')
    }
    // A one-pixel resize previously replaced the pressed button before
    // Chromium could dispatch click. Keep both the press and its target.
    if(width===1280){
      const {x,y}=targets[0]
      await page.mouse.move(x,y)
      await page.mouse.down()
      await page.setViewportSize({width:width+1,height})
      await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))))
      await page.mouse.up()
      assert.equal(await value(),'Medium')
      await page.setViewportSize({width,height})
      await key('ArrowRight')
      assert.equal(await value(),'High')
    }
  }
  // These options previously reversed a stationary decrement in the same
  // way as the preset. Compare fixed-position clicks with keyboard taps.
  async function fixedLeft(name,count){
    const row=button(name),value=()=>row.locator('i').textContent()
    await row.focus()
    const start=await value(),expected=[]
    for(let i=0;i<count;i++){
      await key('ArrowLeft')
      expected.push(await value())
    }
    assert.equal(expected.at(-1),start)
    assert.equal(new Set(expected).size,count)
    const {x,y,width:w,height:h}=await row.locator('i svg').first().boundingBox()
    await page.mouse.move(x+w/2,y+h/2)
    for(const label of expected){
      await page.mouse.down()
      await page.mouse.up()
      await focused(name)
      assert.equal(await value(),label,name+' at '+width+'px')
    }
  }
  await sweep('home')
  await button('Series').hover()
  await key('ArrowDown');await focused('Garage')
  await choose('Series',true)
  await sweep('series')
  for(const [name,id] of [['World Tour','worldTour'],['Championship','championship'],['Riviera Cup','cup']]){
    await choose(name,true)
    await sweep(id)
    await back();await focused(name)
  }
  await back();await choose('Settings');await sweep('settings')
  for(const [name,id] of [['Driving aids','driving'],['Sound & radio','sound'],['Controls','help']]){
    await choose(name);await sweep(id);await back();await focused(name)
  }
  await choose('Graphics');await sweep('display')
  await presetArrows()
  await fixedLeft('Menu motion',3)
  await choose('Advanced');await sweep('advanced');await back()
  await choose('Performance test');await sweep('tests');await back();await back()
  await back();await choose('Garage');await sweep('car')
  await fixedLeft('Chassis',3);await fixedLeft('Livery',8)
  await choose('Car setup');await sweep('garage')
  await back();await choose('Done',true)
  await choose('Race');await sweep('venues')
  async function clickDisabled(name){
    const target=button(name)
    assert.ok(await target.isDisabled())
    const {x,y,width,height}=await target.boundingBox()
    // Bypass Playwright's click guard and exercise native disabled controls.
    await page.mouse.click(x+width/2,y+height/2)
  }
  await key('Home')
  for(const name of ['Start','Race setup','Format','Conditions']){
    await clickDisabled(name);await focused('Port Azur')
  }
  // Scroll over the last row. A wheel notch takes focus to Garage
  // without selecting the circuit under a parked pointer on release.
  const scroll=async delta=>{
    await page.evaluate(()=>{window.scrolled=new Promise(done=>addEventListener('wheel',()=>done(true),{once:true}))})
    await page.mouse.wheel(0,delta)
    await page.evaluate(()=>window.scrolled)
  }
  await button('Borealis Sound').hover()
  await page.mouse.down()
  await scroll(100);await focused('Garage')
  await page.mouse.up();await focused('Garage')
  await scroll(100);await focused('Garage')
  assert.ok(await button('Start').isDisabled())
  assert.equal(await page.textContent('#survey strong'),'Borealis Sound')
  await key('Enter');await focused('Chassis')
  await back();await focused('Garage')
  await scroll(-100);await focused('Borealis Sound')
  await key('Enter');await focused('Start')
  await scroll(-100);await focused('Start')
  await back();await focused('Borealis Sound')
  await key('Home');await scroll(-100);await focused('Port Azur')
  // Fractional wheel events in one gesture add up, but an intervening
  // navigation action or phase change must discard any partial step.
  const smallSteps=await page.evaluate(()=>{
    const send=(dy,dt=0)=>{
      const e=new WheelEvent('wheel',{bubbles:true,deltaY:dy})
      Object.defineProperty(e,'timeStamp',{value:1000+dt})
      document.getElementById('choices').dispatchEvent(e)
    }
    const tap=code=>{
      for(const type of ['keydown','keyup'])dispatchEvent(new KeyboardEvent(type,{code}))
    }
    const active=()=>document.querySelector('#choices button.active:focus')?.textContent
    const rows=[]
    for(const codes of [['End'],['KeyG','Escape'],['Enter','Escape']]){
      send(30)
      codes.forEach(tap)
      send(11)
      rows.push(active())
      tap('End')
    }
    send(30);send(11,250);rows.push(active())
    send(30,260);rows.push(active())
    return rows
  })
  assert.deepEqual(smallSteps,['Borealis SoundDive','Borealis SoundDive','Borealis SoundDive','Borealis SoundDive','Garage'])
  await key('Home');await focused('Port Azur')
  // Browse and Ready reuse the same buttons. Even a disabled Start can
  // receive a native click if it becomes enabled before the mouse comes up.
  async function heldAcrossPhase(name,keys,ready,course='Col du Vent'){
    const {x,y,width:w,height:h}=await button(name).boundingBox()
    await page.mouse.move(x+w/2,y+h/2)
    await page.mouse.down()
    for(const code of keys)await key(code)
    await page.mouse.up()
    const phase=await page.evaluate(()=>{
      const panel=document.getElementById('panel')
      return [!panel.hidden&&panel.classList.contains('venues'),panel.hasAttribute('data-ready'),
        document.querySelector('#survey strong')?.textContent]
    })
    assert.deepEqual(phase,[true,ready,course],width+'px stale '+name+' during '+keys.join(' '))
    await focused(ready?'Start':course)
  }
  await heldAcrossPhase('Start',['Enter'],true,'Port Azur')
  await heldAcrossPhase('Start',['Escape','Enter'],true,'Port Azur')
  await heldAcrossPhase('Start',['Escape','ArrowDown','Enter'],true)
  await heldAcrossPhase('Port Azur',['Escape'],false)
  await heldAcrossPhase('Race setup',['Enter'],true)
  await heldAcrossPhase('Race setup',['Escape','Enter'],true)
  await choose('Race setup');await focused('Grand Prix')
  await back();await focused('Race setup')
  for(const name of ['Garage','Back']){
    await heldAcrossPhase(name,['Escape'],false)
    await heldAcrossPhase(name,['ArrowUp','Enter'],true)
  }
  await choose('Back');await focused('Col du Vent')
  await choose('Port Azur');await focused('Start')
  await back();await focused('Port Azur')
  // Move through the intervening rows toward Garage instead of teleporting.
  // No temporary course, confirmation or race start should leak through.
  await button('Col du Vent').hover();await focused('Col du Vent')
  // A deliberate stop along the same diagonal must still preview that row.
  const stop=await button('Sirocco Park').boundingBox()
  await page.mouse.move(stop.x+stop.width*.47,stop.y+stop.height/2,{steps:5})
  await page.waitForSelector('#panel.venues[data-course=dune] .route.active')
  await focused('Sirocco Park')
  // A quick vertical pass must highlight each circuit during that very
  // pointer event. A one-pixel wobble must not look like a diagonal.
  const centres=await page.evaluate(()=>{
    const routes=[...document.querySelectorAll('#choices .route')]
    const hits=[],panel=document.getElementById('panel')
    const visit=e=>hits.push(e.isTrusted?[routes.findIndex(b=>b.classList.contains('active')),panel.dataset.course]:null)
    document.addEventListener('pointermove',visit)
    window.endPass=()=>{
      document.removeEventListener('pointermove',visit)
      return hits
    }
    return routes.map(b=>{
      const {x,y,width,height}=b.getBoundingClientRect()
      return [x+width/2,y+height/2]
    })
  })
  const order=[0,1,2,3,4,5,6,5,4,3,2,1,0,6]
  for(const jitter of [0,1])for(const i of order){
    const [x,y]=centres[i]
    await page.mouse.move(x+(i%2)*jitter,y)
  }
  const circuits=['azur','summit','dune','canyon','fjord','orbit','dive']
  const previews=order.map(i=>[i,circuits[i]])
  assert.deepEqual(await page.evaluate(()=>window.endPass()),[...previews,...previews],width+'px direct previews')
  // Fewer samples can cross one or more entire rows on the way to Garage.
  const garage=await button('Garage').boundingBox()
  for(const steps of [3,4,6,8,12,36]){
    await page.mouse.move(...centres[1]);await focused('Col du Vent')
    await page.evaluate(()=>{
      window.crossed=[]
      const panel=document.getElementById('panel')
      window.observeCourse=new MutationObserver(()=>window.crossed.push(panel.dataset.course))
      window.observeCourse.observe(panel,{attributes:true,attributeFilter:['data-course']})
    })
    await page.mouse.move(garage.x+garage.width/2,garage.y+garage.height/2,{steps})
    await focused('Garage')
    const crossed=await page.evaluate(()=>{window.observeCourse.disconnect();return window.crossed})
    assert.deepEqual(crossed,[],width+'px '+steps+'-step path to Garage')
  }
  await choose('Garage',true);await focused('Chassis')
  await choose('Car setup')
  assert.equal(await page.textContent('#sheet strong'),'Col du Vent')
  await back();await focused('Car setup');await choose('Done');await focused('Garage')
  await key('ArrowUp');await focused('Col du Vent')
  assert.ok(await button('Start').isDisabled())
  assert.ok(await button('Col du Vent').isEnabled())
  await choose('Earthrise',true);await focused('Start')
  await clickDisabled('Canyon Flight');await focused('Start')
  assert.equal(await page.textContent('#survey strong'),'Earthrise')
  await sweep('venues[data-ready]')
  await choose('Race setup');await sweep('hangar')
  await fixedLeft('Camera',4)
  await back();await focused('Race setup')
  await choose('Back');await focused('Earthrise')
  await choose('Port Azur');await sweep('venues[data-ready]')
  await choose('Race setup');await sweep('raceSetup')
  await choose('Sessions');await sweep('weekend');await back()
  await choose('Grand Prix',true);await page.waitForSelector('#hud')
  await back();await sweep('pause')
  await choose('Main menu',true);await sweep('leaveRace');await back();await focused('Main menu')
  await choose('Resume');await page.evaluate(()=>window.finishRace())
  await sweep('finish')
  await choose('Race again',true);await page.waitForSelector('#hud')
  await page.evaluate(()=>window.finishRace())
  await choose('Main menu',true)
  await page.waitForSelector('#panel.home')
  // A fresh press on the same Start button still launches normally.
  await choose('Race');await choose('Port Azur');await choose('Start')
  await page.waitForSelector('#hud')
  assert.deepEqual(errors,[])
  await page.close()
  console.log(width+' × '+height+' · '+screens+' screens, '+hits+' trusted pointer moves')
}

try{
  await Promise.all([play(800,540),play(1280,720)])
  await Promise.all([play(1680,720),play(2560,1440)])
}finally{await browser.close()}
