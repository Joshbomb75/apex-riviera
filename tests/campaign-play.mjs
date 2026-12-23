// Private Campaign comparison. Run after node build.mjs --first-five.
// Drive the actual session, menus and saves. Replace the renderers
// and own the clock. Do not treat this as graphics or real-device evidence.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {chromium} from 'playwright-core'
import {gameScript} from './browser-renderer.mjs'

const file='out/first-five-22/one-more-race/index.html'
const template=readFileSync(file,'utf8')
assert.match(template,/PRIVATE · FIRST FIVE/)
const main=readFileSync('src/main.js','utf8')
  .replaceAll('requestAnimationFrame(loop)','window.frame=loop')
  .replace('session.tick(benchmark?benchmark.control(session):input,audio)',
    'session.tick(window.auto?window.auto.control(session):benchmark?benchmark.control(session):input,audio)')
const probe=`
window.read=()=>({
  filmKind:mode==='film'?film.kind:null,photoActive:photo.active,
  heading:el('heading').textContent,clip:recording?recording.end-recording.start:0,
  mode,active:list[selected]?.[0],course:g?.track.id,ready:session?.waiting,
  raceVolume:audio?.volume,
  count:story.completed,clock:session?.race.time,speed:session?.player.speed,
  gear:session?.player.gear,at:session?.player.s,lap:session?.completedLaps,
  venue:settings.venue,view:settings.view,guidance:settings.guidance,airCourse:airEvent.course,
  manual:settings.manual,profileSlots:{...localStorage},wet:settings.wet,
  sky:flight.active?{count:flight.race.cars.length,lap:flight.race.totalLaps,
    clock:flight.race.time,waiting:flight.race.waiting,grid:flight.race.countdown,
    player:flight.race.player.s,rival:flight.race.cars[1]?.s,air:flight.race.player.air,
    finish:flight.race.finishTime,retries:flight.race.player.resets}:null,
  notice:story.notice,action:list[selected]?.[3],slot:localStorage.getItem('riviera-campaign-1'),
  previous:localStorage.getItem('riviera-last-race'),profile:localStorage.getItem('riviera-08')
})
window.run=(ticks=1,auto=false)=>{
  window.auto=auto?new Benchmark(null):null
  for(let i=0;i<ticks;i++){
    window.frame(last+(auto?100:1000/60))
    if(auto&&(mode!=='drive'||session.completedLaps))break
  }
  window.auto=null
  return window.read()
}
window.settled=()=>{
  for(let i=0;i<160&&session.pendingResults;i++)window.frame(last+100)
  if(session.pendingResults)throw Error('Missing final order')
  const [a,b]=session.race.cars.map(car=>session.results.get(car))
  return {a,b,summary:chart.rows.textContent}
}
`
const events=`
  export {createFlightGraphics as createOrbitGraphics,createFlightGraphics as createDiveGraphics}
  export function createFlightGraphics(canvas){
    return {renderer:{getContext:()=>null,domElement:canvas},draw(){
      if(window.failFirstDraw){
        window.failFirstDraw=false
        throw Error('Simulated draw failure')
      }
    },dispose(){}}
  }`
const script=await gameScript({main,probe,events,define:{RIVIERA_OPENING:'true',RIVIERA_SERIES_FIRST:'false'}})
const html=template.replace(/<meta http-equiv=.*?>/,'').replace(/<script>[\s\S]*<\/script>/,()=>'<script>'+script+'</script>')
const browser=await chromium.launch({executablePath:process.env.CHROME,headless:true,chromiumSandbox:true,
  args:['--disable-background-networking','--disable-gpu','--mute-audio']})
const errors=[]
try{
  for(const deny of [false,true]){
    const page=await browser.newPage({offline:true,serviceWorkers:'block',acceptDownloads:false,
      viewport:deny?{width:320,height:568}:{width:1280,height:720}})
    page.setDefaultTimeout(10000)
    page.on('pageerror',e=>errors.push(e.message))
    await page.route('http://localhost/campaign',r=>r.fulfill({contentType:'text/html',body:html}))
    await page.addInitScript(deny=>{
      window.trigger=1
      navigator.getGamepads=()=>window.trigger==null?[]:[{
        id:'Test controller',index:0,connected:true,mapping:'standard',axes:[window.stick||0,0,0,0],
        buttons:Array.from({length:17},(_,i)=>{
          const value=i===7?window.trigger:(i===0&&window.selectPad||i===1&&window.backPad)?1:0
          return {pressed:value>.5,value}
        })
      }]
      if(!localStorage.getItem('riviera-08')){
        localStorage.setItem('riviera-08',JSON.stringify({settings:{
          venue:'dune',wet:true,manual:true,view:1,films:!deny,volume:40,music:0,profileResolved:true
        },records:{'azur-dry':58.252}}))
      }
      if(deny){
        const write=Storage.prototype.setItem
        Storage.prototype.setItem=function(k,v){
          if(k==='riviera-campaign-1')throw new DOMException('Denied','QuotaExceededError')
          write.call(this,k,v)
        }
      }
    },deny)
    const read=()=>page.evaluate(()=>window.read())
    const run=(n,auto=false)=>page.evaluate(([n,auto])=>window.run(n,auto),[n,auto])
    const set=v=>page.evaluate(v=>{window.trigger=v},v)
    const mode=name=>page.waitForFunction(m=>window.read?.().mode===m,name)
    const row=label=>page.locator('#choices button:visible').filter({has:page.getByText(label,{exact:true})})
    const choose=async (name,next)=>{
      await row(name).click({position:{x:32,y:12}})
      await mode(next)
    }
    const key=k=>page.keyboard.press(k)
    await page.goto('http://localhost/campaign')
    await mode('home')
    const prior=await run(3)
    assert.equal(prior.active,'Campaign')
    await choose('Campaign','drive')
    const held=await run(24)
    assert.ok(held.ready&&held.clock===0)
    assert.equal(held.raceVolume,0)
    await set(0)
    await run(3)
    for(const [i,id] of ['azur','summit'].entries()){
      let result=await run(3000,true)
      if(!deny){
        assert.equal(result.filmKind,'finish')
        assert.equal(result.count,i+1)
        assert.equal(result.slot,JSON.stringify({version:1,completed:i+1}))
        if(i===0){
          await page.keyboard.down('Enter')
          await page.evaluate(()=>{window.selectPad=true})
          assert.equal((await run()).mode,'finish')
          await page.keyboard.up('Enter')
          await page.evaluate(()=>{window.selectPad=false})
          await run()
        }else await run(420)
        result=await read()
      }
      assert.equal(result.mode,'finish')
      assert.equal(result.course,id)
      assert.equal(result.count,i+1)
      const {a,b,summary}=await page.evaluate(()=>window.settled())
      assert.ok(a>0&&b>0)
      const gap=Math.abs(Math.round(a*1000)-Math.round(b*1000))
      assert.ok(summary.includes('By '+(gap/1000).toFixed(3)+' s'),summary)
      assert.equal(result.slot,deny?null:JSON.stringify({version:1,completed:i+1}))
      assert.equal(!!result.notice,deny)
      assert.doesNotMatch(await page.locator('#panel').innerText(),/Marchi/i)
      assert.ok(result.clip>0&&result.clip<=30.001)
      await choose('Instant replay','film')
      const playing=await run(6)
      assert.equal(playing.filmKind,'replay')
      await key('f')
      assert.ok((await run()).photoActive)
      if(i===0)await page.keyboard.down('Escape')
      await page.evaluate(()=>{window.backPad=true})
      await run()
      if(i===1)await page.keyboard.down('Escape')
      assert.equal((await read()).photoActive,false)
      assert.equal((await read()).filmKind,'replay')
      await page.keyboard.up('Escape')
      await page.evaluate(()=>{window.backPad=false})
      await run()
      await key('Escape')
      const returned=await read()
      assert.equal(returned.active,'Instant replay')
      assert.equal(returned.mode,'finish')
      assert.equal(returned.count,result.count)
      assert.equal(returned.slot,result.slot)
      assert.equal(returned.clock,result.clock)
      assert.equal(returned.profile,result.profile)
      assert.equal(returned.heading,a<b?'You won!':a===b?'Level on time':a-b<=2?'So close!':'Good effort!')
      const free=row('Free drive')
      await free.hover()
      const box=await free.boundingBox()
      assert.equal((await read()).active,'Free drive')
      assert.equal((await read()).action,'Standing')
      await key('ArrowRight')
      assert.equal((await read()).action,'Rolling')
      await key('ArrowLeft')
      assert.equal((await read()).action,'Standing')
      await free.locator('i svg:last-child').click()
      assert.equal((await read()).action,'Rolling')
      await choose('Instant replay','film')
      await key('Escape')
      await free.hover()
      assert.equal((await read()).action,'Rolling')
      assert.deepEqual(await free.boundingBox(),box)
      assert.equal((await read()).mode,'finish')
      assert.equal((await read()).slot,result.slot)
      await set(1)
      if(i===0){
        await key('ArrowLeft')
        assert.equal((await run()).action,'Standing')
        await page.evaluate(()=>{window.stick=.8})
        assert.equal((await run()).action,'Rolling')
        await page.evaluate(()=>{window.selectPad=true})
        await run()
        await mode('drive')
        await page.evaluate(()=>{window.selectPad=false})
      }else await choose('Free drive','drive')
      const car=await run(30)
      assert.ok(car.ready&&car.clock===0&&car.at===85&&car.speed===34&&car.gear===2)
      if(i===0){
        await set(0)
        await run(8)
        await set(1)
        assert.equal((await run(60)).at,85)
        assert.match(await page.locator('#coach:visible').textContent(),/Centre left stick/)
      }
      assert.ok(await page.locator('#clock').isHidden())
      await set(null)
      assert.equal((await run(3)).mode,'pause')
      await choose('Resume','drive')
      await run(4)
      await page.evaluate(()=>{window.stick=.8})
      await set(1)
      const reconnect=await run(30)
      assert.ok(reconnect.ready&&reconnect.at===85&&reconnect.clock===0)
      assert.equal(reconnect.raceVolume,0)
      await set(0)
      await run(4)
      await set(1)
      const angled=await run(60)
      assert.ok(angled.ready&&angled.at===85&&angled.clock===0)
      assert.equal(angled.raceVolume,0)
      assert.match(await page.locator('#coach:visible').textContent(),/Centre left stick/)
      await page.evaluate(()=>{window.stick=.09})
      assert.ok((await run(4)).ready)
      assert.match(await page.locator('#coach:visible').textContent(),/Release RT/)
      await set(0)
      await run(4)
      await set(1)
      const moving=await run(6)
      assert.ok(moving.at>85)
      await page.evaluate(()=>{window.stick=0})
      assert.equal(moving.raceVolume,.40)
      await key('Escape')
      await choose('Restart','drive')
      const reset=await run(10)
      assert.ok(reset.ready&&reset.at===85&&reset.clock===0&&reset.gear===2)
      assert.equal(reset.raceVolume,0)
      await set(0)
      await run(3)
      const lap=await run(2200,true)
      assert.equal(lap.mode,'drive')
      assert.equal(lap.lap,1)
      assert.equal(lap.count,i+1)
      assert.equal(lap.slot,result.slot)
      await key('Escape')
      await choose('Campaign map','campaign')
      if(i===0){
        await choose('Free drive','drive')
        const ready=await run(10)
        assert.ok(ready.ready&&ready.speed===0&&ready.gear===1)
        await key('Escape')
        await choose('Campaign map','campaign')
        await choose('Race at Col du Vent','drive')
      }
    }
    await choose('Main menu','home')
    const back=await read()
    assert.equal(back.count,2)
    assert.equal(back.active,'Campaign')
    assert.equal(back.course,'dune')
    assert.equal(back.profile,prior.profile)
    assert.equal(back.previous,prior.previous)
    assert.equal(/this session only/i.test(await page.locator('#note').innerText()),deny)
    await page.reload()
    await mode('home')
    assert.equal((await read()).count,deny?0:2)
    assert.deepEqual(errors,[])
    console.log(deny?'Temporary':'Saved','both flags, adjustable solo starts, hot plug and return passed')
    // A fresh fragment gets its own road invitations. A temporary flight
    // must never replace even a previously saved, unrelated aircraft.
    await page.evaluate(deny=>{
      localStorage.setItem('riviera-flight-11',JSON.stringify({config:{course:'fjord',laps:3,cars:3,wet:true,assist:false}}))
      if(deny)localStorage.setItem('riviera-campaign-1-wings','unrecognized')
    },deny)
    await page.goto('http://localhost/campaign#wings')
    await page.reload()
    await mode('home')
    const original=await run(2)
    assert.equal(original.count,0)
    assert.equal(original.airCourse,'fjord')
    await choose('Campaign','drive')
    await set(0)
    await run(2)
    let flag=await run(3000,true)
    if(!deny){
      assert.equal(flag.filmKind,'finish')
      await page.evaluate(()=>{window.selectPad=true})
      await run()
      await page.keyboard.down('Enter')
      assert.equal((await read()).mode,'finish')
      await page.keyboard.up('Enter')
      await page.evaluate(()=>{window.selectPad=false})
      await run()
      flag=await read()
    }
    assert.equal(flag.mode,'finish')
    assert.equal(flag.active,'Canyon Flight')
    assert.equal(await page.locator('.chartCanyon circle[cx][cy]').count(),2)
    assert.match(await page.locator('.chartGeography').getAttribute('aria-label'),/Highlighted location, Canyon Flight/)
    await key('ArrowDown')
    assert.equal(await page.locator('.campaignChart').getAttribute('data-focus'),'summit')
    await key('ArrowUp')
    assert.equal(await page.locator('.campaignChart').getAttribute('data-focus'),'canyon')
    assert.equal(flag.count,1)
    const slots=flag.profileSlots
    assert.equal(slots['riviera-campaign-1-wings'],deny?'unrecognized':JSON.stringify({version:1,completed:1}))
    await choose('Canyon Flight','wingInvite')
    await key('Escape')
    assert.equal((await read()).mode,'finish')
    assert.equal((await read()).active,'Canyon Flight')
    await choose('Canyon Flight','wingInvite')
    await set(1)
    await choose('Fly with Marchi','sky')
    const grid=await run(60)
    assert.equal(grid.guidance,'assisted')
    assert.equal(grid.airCourse,'canyon')
    assert.equal(grid.view,3)
    assert.equal(grid.manual,false)
    assert.deepEqual(grid.sky,{count:2,lap:1,clock:0,waiting:true,grid:3,player:-22,rival:-6,air:false,finish:null,retries:0})
    assert.match(await page.locator('#hint').textContent(),/Release RT/)
    await set(null)
    assert.equal((await run(2)).mode,'skyPause')
    await choose('Resume','sky')
    await run(3)
    await set(1)
    assert.deepEqual((await run(30)).sky,grid.sky)
    await set(0)
    await run(3)
    await set(1)
    const launched=await run(760)
    assert.ok(launched.sky.air&&launched.sky.clock>9)
    await key('Escape')
    await choose('Instant replay','skyReplay')
    await run(15)
    await key('Escape')
    assert.equal((await read()).active,'Instant replay')
    await choose('Resume','sky')
    await key('r')
    await key('Escape')
    const immediate=await read()
    assert.equal(immediate.sky.retries,1)
    assert.equal(immediate.sky.clock,launched.sky.clock)
    await choose('Replay before reset','skyReplay')
    await run(2)
    await key('Escape')
    assert.equal((await read()).active,'Replay before reset')
    await choose('Resume','sky')
    await run(2)
    await key('Escape')
    assert.equal(await row('Instant replay').count(),1)
    assert.deepEqual((await read()).profileSlots,slots)
    await choose('Restart','sky')
    assert.deepEqual((await run(30)).sky,grid.sky)
    await set(0)
    await run(3)
    await set(1)
    await run(1260)
    await key('c')
    await key('h')
    await key('t')
    await key('Escape')
    const landed=await read()
    assert.ok(!landed.sky.air&&landed.sky.player>1036)
    await choose('Resume','sky')
    const result=await run(2400)
    assert.equal(result.mode,'skyResults')
    assert.equal(result.sky.retries,0)
    assert.ok(result.sky.finish>0)
    assert.match(await page.locator('#note').textContent(),/Both rings and touchdown/)
    await choose('Watch replay','skyReplay')
    await run(10)
    await key('Escape')
    assert.equal((await read()).active,'Watch replay')
    await choose('Fly again','sky')
    assert.deepEqual((await run(12)).sky,grid.sky)
    await key('Escape')
    await choose('Campaign','leaveRace')
    await key('Escape')
    assert.equal((await read()).mode,'skyPause')
    await choose('Campaign','leaveRace')
    await choose('Leave for Campaign','campaign')
    const restored=await read()
    assert.equal(restored.active,'Race at Col du Vent')
    for(const k of ['airCourse','venue','course','view','wet','manual','guidance'])assert.equal(restored[k],original[k],k)
    assert.equal(restored.count,1)
    assert.deepEqual(restored.profileSlots,slots)
    await choose('Canyon Flight','wingInvite')
    await page.evaluate(()=>{window.failFirstDraw=true})
    await choose('Fly with Marchi','campaign')
    const failure=await read()
    assert.equal(failure.active,'Canyon Flight')
    assert.equal(failure.airCourse,'fjord')
    assert.deepEqual(failure.profileSlots,slots)
    assert.match(await page.locator('.chartStatus').textContent(),/Unable to load/)
    await set(0)
    await choose('Race at Col du Vent','drive')
    const mountain=await run(3000,true)
    assert.equal(mountain.course,'summit')
    assert.equal(mountain.count,2)
    assert.deepEqual(errors,[])
    console.log(deny?'Stale':'Saved','voluntary flight, two starts, replay, recovery, interruption and return passed')
    await page.close()
  }
}finally{await browser.close()}
