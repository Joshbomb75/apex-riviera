// Exercise world tour scoring, the two event controllers, replays and saves
// in Chromium. The test supplies throttle and a road pilot, stubs only the
// renderers, and advances the real simulation in 125 ms display frames.
import {leaveFromPause} from './pause-exit.mjs'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {gameScript} from './browser-renderer.mjs'
import {chromium} from 'playwright-core'
import {schedule,standings,tourKey} from '../src/tour/series.js'
import {createSeason} from '../src/championship.js'
import {duration} from '../src/session.js'

const read=path=>readFileSync(path,'utf8')
const main=read('src/main.js').replaceAll('requestAnimationFrame(loop)','window.frame=loop')
  .replace('benchmark?benchmark.control(session):input','pilot.control(session)')
const clock=`
const pilot=new Benchmark();
window.scenes=0;
window.opens=0;
window.draws=0;
window.tick=()=>{window.frame(last+100);return window.draws};
window.maxOpen=0;
window.trackScene=()=>{
  window.opens++;
  window.maxOpen=Math.max(window.maxOpen,++window.scenes);
};
window.mode=()=>mode;
window.interruptLap=()=>window.frame(last+301000);
window.advance=(frames)=>{
  for(let n=0;n<frames;n++){
    if(mode!=='drive'&&mode!=='sky')break;
    window.frame(last+125);
  }
  return {mode,track:g?.track.id,field:session?.race.cars.length,wet:settings.wet,golden:settings.golden,
    special:window.special,stage:session?.stage};
};`
const road=`
  import {createTrack} from './track.js';
  export function createGraphics(canvas,settings){
    window.trackScene();
    const track=createTrack(null,settings.venue);
    track.setLights=()=>{};
    return {renderer:{domElement:canvas,getContext:()=>null},track,draw(){window.draws++},updateSettings(){},dispose(){window.scenes--}};
  }`;
const events=`
  export {createFlightGraphics as createOrbitGraphics,createFlightGraphics as createDiveGraphics};
  export function createFlightGraphics(canvas,settings){
    window.trackScene();
    return {renderer:{domElement:canvas,getContext:()=>null},draw(dt,race){
      window.special={course:race.course,field:race.cars.length,assist:race.assist,wet:race.wet};
    },dispose(){window.scenes--;window.special=null}};
  }`;
const script=await gameScript({main,probe:clock,road,events});
// Run npm run build first to check the packaged fonts and style cascade.
const style=read('dist/index.html').match(/<style>.*?<\/style>/s)[0]
const html=read('src/index.html').replace(/<meta http-equiv=.*?>/,'')
  .replace('<!--style-->',()=>style)
  .replace('<!--bundle-->',()=>'<script>'+script+'</script>')
const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',args:['--no-sandbox']})
try{
  const page=await browser.newPage({viewport:{width:1280,height:720}})
  const errors=[]
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
  page.setDefaultTimeout(30000)
  const original={
    'riviera-08':{settings:{venue:'dune',wet:true,films:false,volume:0,radio:false},records:{'azur-dry':42.456},
      cup:[[2,0,1,3,4,5,6]],season:createSeason()},
    'riviera-flight-11':{config:{solo:true,assist:false,course:'fjord'},records:{'fjord-0011':63}},
    'riviera-earthrise-16':{config:{solo:true,assist:false},records:{'0011':62}},
    'riviera-borealis-19':{config:{solo:true,assist:false},records:{'0011':70}}
  }
  await page.route('**/*',route=>route.fulfill({contentType:'text/html',body:html}))
  await page.addInitScript(seed=>{
    for(const [key,value] of Object.entries(seed))if(!localStorage.getItem(key))
      localStorage.setItem(key,JSON.stringify(value))
  },original)
  const get=key=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key)
  const mode=name=>page.waitForFunction(n=>window.mode?.()===n,name)
  const advance=n=>page.evaluate(frames=>window.advance(frames),n)
  const click=label=>page.evaluate(label=>{
    const buttons=[...document.querySelectorAll('#choices button')]
    const button=buttons.find(b=>b.textContent.startsWith(label))
    if(!button)throw Error('No '+label+' among '+buttons.map(b=>b.textContent))
    button.click()
  },label)
  const go=async(label,id)=>{await click(label);await mode(id)}
  const checkOriginal=async()=>{
    for(const [k,v] of Object.entries(original)){
      const saved=await get(k)
      for(const [name,value] of Object.entries(v)){
        if(name==='settings')for(const setting of Object.keys(value))
          assert.equal(saved.settings[setting],value[setting],setting)
        else assert.deepEqual(saved[name],value)
      }
    }
  }
  const layout=async()=>{
    for(const [width,height] of [[800,500],[1280,720],[3440,1440]]){
      await page.setViewportSize({width,height})
      const problems=await page.evaluate(()=>{
        const board=document.querySelector('.seasonBoard')?.getBoundingClientRect()
        const actions=document.getElementById('choices').getBoundingClientRect()
        const bad=[...document.querySelectorAll('.seasonBoard, #heading, #choices, #note')].filter(el=>{
          const b=el.getBoundingClientRect()
          return b.top<0||b.bottom>document.getElementById('footer').getBoundingClientRect().top||b.right>innerWidth
        }).map(el=>el.id||el.className)
        if(board&&actions.right>board.left)bad.push('overlap')
        return bad
      })
      assert.deepEqual(problems,[],width+'px')
    }
    await page.setViewportSize({width:1280,height:720})
  }
  await page.goto('http://localhost/world-tour')
  await mode('home')
  // Exercise scene disposal, return to a different road, and cancellation
  // during a full-lap GPU test. Keep the same standalone preferences.
  const performanceMenu=async()=>{
    await go('Settings','settings')
    await go('Graphics','display')
    await go('Performance test','tests')
  }
  await performanceMenu()
  await layout()
  await go('Quick sample','drive')
  await advance(185)
  await mode('finish')
  await layout()
  await go('Main menu','home')
  await performanceMenu()
  await click('All seven')
  for(const id of ['drive','drive','drive','sky','sky','sky','sky']){
    await mode(id)
    await advance(id==='drive'?185:1600)
  }
  await mode('finish')
  const rows=await page.locator('.comparison tbody tr').allTextContents()
  assert.equal(rows.length,7)
  assert.match(rows[6],/Borealis Sound/)
  const download=page.waitForEvent('download')
  await click('Export CSV')
  const csv=read(await (await download).path())
  assert.equal(csv.trim().split('\n').length,24)
  assert.match(csv,/Earthrise.*Docking/)
  assert.match(csv,/Borealis Sound.*Under ice/)
  await page.keyboard.press('Home')
  assert.match(await page.locator('#note').textContent(),/Highest section/)
  await layout()
  await checkOriginal()
  // A prolonged interruption invalidates the entire benchmark. Preserve
  // the last completed recommendation and restore the original settings.
  await click('Run again')
  for(let i=0;i<3;i++){await mode('drive');await advance(185)}
  await mode('sky')
  await advance(95)
  await page.evaluate(()=>window.interruptLap())
  await mode('tests')
  assert.match(await page.locator('#note').textContent(),/Test incomplete.*Time limit/)
  await checkOriginal()
  await go('Last results','finish')
  assert.deepEqual(await page.locator('.comparison tbody tr').allTextContents(),rows)
  await click('Run again')
  for(let i=0;i<3;i++){await mode('drive');await advance(185)}
  await mode('sky')
  await advance(95)
  await page.keyboard.press('Escape')
  await mode('tests')
  await checkOriginal()
  await go('Back','display')
  assert.match(await page.locator('button.active').textContent(),/^Performance test/)
  await go('Back','settings')
  await go('Back','home')
  const scenes=await page.evaluate(()=>[window.opens,window.scenes,window.maxOpen,document.querySelectorAll('#world').length])
  assert.ok(scenes[0]>=10)
  assert.deepEqual(scenes.slice(1),[1,1,1])
  console.log(scenes[0],'scene creations, one live renderer and one world canvas after cancellation.')
  console.log('Seven benchmarks, four full transformation laps, report layout, special cancellation and save restoration.')
  await go('Series','series')
  await go('World Tour','worldTour')
  await layout()
  for(const [index,event] of schedule.entries()){
    const road=event.type==='road',live=road?'drive':'sky',pause=road?'pause':'skyPause'
    const final=road?'finish':'skyResults'
    if(index===0||index===1||index===3){
      if(!road){
        // Returning from the table keeps Standings focused. The next
        // round's driving advice belongs to Start round.
        assert.equal(await page.textContent('#choices button.active'),'Standings')
        assert.match(await page.textContent('#note'),/points, wins and podiums/)
        await page.keyboard.press('Home')
        assert.equal(await page.textContent('#choices button.active'),'Start round')
        assert.match(await page.locator('#choices').textContent(),/Guidance\s*Profile/)
        assert.match(await page.locator('#note').textContent(),/Direct · Manual/)
      }
      await go('Start round',live)
      const started=await advance(36)
      if(!road)assert.equal(started.special.assist,false,'Tour should inherit the saved Direct choice')
      await page.keyboard.press('Escape')
      await go('Restart',live)
      const restarted=await advance(2)
      if(!road)assert.equal(restarted.special.assist,false)
      await page.keyboard.press('Escape')
      await mode(pause)
      await page.evaluate(()=>{
        window.returnLabels=[]
        const cover=document.querySelector('#loading')
        window.returnWatch=new MutationObserver(()=>{
          if(!cover.hidden)window.returnLabels.push(document.querySelector('#status').textContent)
        })
        window.returnWatch.observe(cover,{attributes:true,subtree:true,childList:true})
      })
      await leaveFromPause(page,click,'World Tour');await mode('worldTour')
      const labels=await page.evaluate(()=>{window.returnWatch.disconnect();return window.returnLabels})
      assert.ok(labels.length>0&&labels.every(s=>s==='Returning to World Tour'),event.name+' exit destination')
      assert.equal((await get(tourKey))?.results.length||0,index)
    }
    if(index===3){
      await click('Guidance')
      const direct=await get(tourKey)
      assert.equal(direct.followProfile,false)
      assert.equal(direct.assist,false)
      await click('Guidance')
      const assisted=await get(tourKey)
      assert.equal(assisted.followProfile,false)
      assert.equal(assisted.assist,true)
    }
    await go('Start round',live)
    const state=await advance(1)
    if(road){
      assert.equal(state.track,event.course)
      assert.equal(state.stage,'world')
      assert.equal(state.field,5)
      assert.equal(state.wet,event.wet)
      assert.equal(state.golden,!!event.golden)
      assert.equal(await page.locator('#field').textContent(),'/ 5')
    }else{
      assert.deepEqual(state.special,{course:event.course,field:5,assist:true,wet:event.wet})
      // A deliberate camera change follows the driver. The forced Tour
      // guidance must never replace the shared Direct preference.
      const before=(await get('riviera-08')).settings
      await page.keyboard.press('c')
      const after=(await get('riviera-08')).settings
      assert.equal(after.view,(before.view+1)%4)
      assert.equal(after.guidance,'direct')
      await page.keyboard.down('w')
    }
    if(index===6){
      await advance(8*22)
      assert.match(await page.locator('#diveDelta').textContent(),/split/i)
    }
    assert.equal((await advance(8*540)).mode,final)
    await page.keyboard.up('w')
    const saved=await get(tourKey)
    assert.equal(saved.results.length,index+1)
    assert.equal(saved.results.at(-1).course,event.course)
    assert.equal(saved.results.at(-1).assist,road?null:true)
    assert.equal(saved.results.at(-1).layout,index===3?'ridge':index===5?'arc':index===6?'narrows':undefined)
    assert.equal(await get('riviera-canyon-ridge-414'),null)
    assert.equal(await get('riviera-earthrise-arc-415'),null)
    assert.equal(await get('riviera-borealis-narrows-416'),null)
    for(const course of ['flight','earthrise','borealis']){
      for(const version of [1,2])assert.equal(await get('riviera-'+course+'-grid-'+version),null)
    }
    assert.equal(await get('riviera-flight-grid-3'),null)
    assert.equal(await get('riviera-flight-grid-4'),null)
    assert.equal(await get('riviera-world-tour-arc-415'),null)
    assert.equal(await get('riviera-world-tour-ridge-414'),null)
    assert.equal(await get('riviera-world-tour-21'),null)
    if(index===3||index===5||index===6){
      assert.equal(await page.textContent('#extra .row:first-child b'),duration(saved.results[index].times[0]))
      assert.doesNotMatch(await page.textContent('#extra'),/Ridge best|Arc best|Narrows best/)
    }
    assert.match(await page.locator('#note').textContent(),/pts/)
    if(index===6){
      await layout()
      assert.match(await page.locator('#extra').textContent(),/Sector vs/)
      assert.equal((await get('riviera-dive-ghost-narrows-416-11153')).layout,'narrows')
      assert.equal(await get('riviera-dive-ghost-narrows-416-01153'),null)
      assert.equal(await get('riviera-dive-ghost-21-11153'),null)
    }
    await go(road?'Instant replay':'Watch replay',road?'film':'skyReplay')
    if(index===0){
      const tick=()=>page.evaluate(()=>window.tick())
      const key=code=>page.keyboard.press(code)
      await key('Space')
      const count=await tick()
      assert.equal(await tick(),count)
      for(const rate of ['0.5','0.25','2','1']){
        await key('Enter');await tick()
        assert.ok((await page.locator('#filmTime').textContent()).includes(rate+'×'))
      }
      await key('h');assert.equal(await page.locator('#film').isVisible(),false)
      await key('h');await key('c');await tick()
      assert.equal(await page.locator('#filmSub').textContent(),'Cockpit')
      for(let i=0;i<11;i++)await key('ArrowRight')
      await tick()
      assert.match(await page.locator('#filmHelp').textContent(),/Replay/)
      await key('Space');await tick()
      assert.match(await page.locator('#filmHelp').textContent(),/Pause/)
      assert.ok((await page.locator('#filmTime').textContent()).startsWith('0:00'))
    }
    await page.keyboard.press('Escape')
    await mode(final)
    assert.deepEqual(await get(tourKey),saved)
    await go('World Tour','worldTour')
    if(event.course!=='dune')assert.equal(await page.locator('#status').textContent(),'Returning to World Tour')
    await checkOriginal()
    await page.reload()
    await mode('home')
    await go('Series','series')
    await go('World Tour','worldTour')
    assert.deepEqual(await get(tourKey),saved)
    await go('Standings','worldTable')
    const table=await page.locator('.driverLine[data-id]').evaluateAll(nodes=>nodes.map(n=>[
      +n.dataset.id,+n.querySelector('.driverPoints').textContent]))
    assert.deepEqual(table,standings(saved).map(d=>[d.id,d.points]))
    await go('Round results','worldArchive')
    assert.equal(await page.locator('#heading').textContent(),event.name)
    if(index===3||index===5||index===6){
      assert.match(await page.textContent('#subtitle'),index===3?/Ridge layout/:index===5?/Arc layout/:/Narrows layout/)
      assert.ok((await page.textContent('.resultLine.player')).includes(duration(saved.results[index].times[0])))
      await layout()
    }
    const buttons=await page.locator('#choices button').allTextContents()
    assert.equal(buttons.some(name=>name.startsWith('Round')),index>0)
    assert.ok(!buttons.includes('Standings'),'Back must be the only route to this table')
    await go('Back','worldTable')
    assert.match(await page.textContent('#choices button.active'),/^Round results/)
    await go('Back','worldTour')
    assert.match(await page.textContent('#choices button.active'),/^Standings/)
    console.log(event.name,saved.results.at(-1).times[0].toFixed(3),'s, round reloaded')
  }
  await layout()
  await go('New tour','worldReset')
  await go('Keep tour','worldTour')
  assert.equal(await page.textContent('#choices button.active'),'New tour')
  assert.equal((await get(tourKey)).results.length,7)
  await go('New tour','worldReset')
  await go('Replace tour','worldTour')
  assert.equal((await get(tourKey)).results.length,0)
  await go('Main menu','home')
  await checkOriginal()
  assert.deepEqual(errors,[])
  console.log('All seven rounds, replay, reloads, standings, restart, reset and independent saves passed.')
}finally{await browser.close()}
