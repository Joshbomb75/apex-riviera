// Run after npm run build. Exercise native Chromium pointer hit testing with
// the shipped fonts and styles. Substitute only the WebGL renderer and the
// time spent driving before the chequered flag.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {build} from 'esbuild'
import {chromium} from 'playwright-core'

const read=file=>readFileSync(file,'utf8')
const main=read('src/main.js').replace("import {createGraphics} from './graphics.js';",`
  import {createTrack} from './track.js'
  function createGraphics(canvas,settings){
    const track=createTrack(null,settings.venue)
    track.setLights=()=>{}
    return {renderer:{domElement:canvas},track,draw(){},changeCar(){},dispose(){},updateSettings(){}}
  }`)+`
  window.finishRace=()=>{
    if(mode!=='drive'||session.solo)throw Error('Expected a Grand Prix')
    session.finishTime=180
    session.results.set(session.player,session.finishTime)
    results()
  }`
const js=(await build({stdin:{contents:main,resolveDir:process.cwd()+'/src'},bundle:true,write:false})).outputFiles[0].text
const html=read('dist/index.html').replace(/<meta http-equiv=.*?>/,'').replace(/<script>[\s\S]*<\/script>/,()=>'<script>'+js+'</script>')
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
    const passes=20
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
  await choose('Advanced');await sweep('advanced');await back()
  await choose('Performance test');await sweep('tests');await back();await back()
  await back();await choose('Garage');await sweep('car')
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
  // Move through the intervening rows toward Garage instead of teleporting.
  // No temporary course, confirmation or race start should leak through.
  await button('Col du Vent').hover();await focused('Col du Vent')
  // A deliberate stop along the same diagonal must still preview that row.
  const stop=await button('Sirocco Park').boundingBox()
  await page.mouse.move(stop.x+stop.width*.47,stop.y+stop.height/2,{steps:5})
  await page.waitForSelector('#panel.venues[data-course=dune] .route.active')
  await focused('Sirocco Park')
  await button('Col du Vent').hover();await focused('Col du Vent')
  await page.evaluate(()=>{
    window.crossed=[]
    window.observeCourse=new MutationObserver(()=>window.crossed.push(document.getElementById('panel').dataset.course))
    window.observeCourse.observe(document.getElementById('panel'),{attributes:true,attributeFilter:['data-course']})
  })
  const garage=await button('Garage').boundingBox()
  await page.mouse.move(garage.x+garage.width/2,garage.y+garage.height/2,{steps:36})
  await focused('Garage')
  assert.deepEqual(await page.evaluate(()=>{window.observeCourse.disconnect();return window.crossed}),[],width+'px path to Garage')
  await choose('Garage',true);await focused('Chassis')
  await choose('Car setup')
  assert.equal(await page.textContent('#sheet strong'),'Col du Vent')
  await back();await choose('Done');await focused('Col du Vent')
  assert.ok(await button('Start').isDisabled())
  assert.ok(await button('Col du Vent').isEnabled())
  await choose('Earthrise',true);await focused('Start')
  await clickDisabled('Canyon Flight');await focused('Start')
  assert.equal(await page.textContent('#survey strong'),'Earthrise')
  await sweep('venues[data-ready]')
  await choose('Race setup');await sweep('hangar')
  await back();await focused('Race setup')
  await choose('Back');await focused('Earthrise')
  await choose('Port Azur');await sweep('venues[data-ready]')
  await choose('Race setup');await sweep('raceSetup')
  await choose('Race weekend');await sweep('weekend');await back()
  await choose('Grand Prix',true);await page.waitForSelector('#hud')
  await back();await sweep('pause')
  await choose('Resume');await page.evaluate(()=>window.finishRace())
  await sweep('finish');await choose('Main menu',true)
  await page.waitForSelector('#panel.home')
  assert.deepEqual(errors,[])
  await page.close()
  console.log(width+' × '+height+' · '+screens+' screens, '+hits+' trusted pointer moves')
}

try{
  await Promise.all([play(800,540),play(1280,720)])
  await Promise.all([play(1680,720),play(2560,1440)])
}finally{await browser.close()}
