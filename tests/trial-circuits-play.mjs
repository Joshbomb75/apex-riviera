// Use the real event loop and controls with a fixed display clock and the
// HUD renderer fixture. TRIAL_SHOTS captures layouts, not game scenery.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {hudGame} from './hud-browser.mjs'
import {leaveFromPause} from './pause-exit.mjs'
import {duration} from '../src/session.js'

const courses=[
  ['fjord','Frostfjord','flight','fjord'],
  ['orbit','Earthrise','orbit','arc'],
  ['dive','Borealis Sound','dive','narrows'],
  ['canyon','Canyon Flight','flight','ridge']
]
const sizes=[[320,568],[640,540],[960,540],[1680,720],[1280,720]]
const html=await hudGame()
const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',
  args:['--no-sandbox','--disable-background-networking']})
try{
  for(const [id,name,kind,layout] of courses){
    const page=await browser.newPage({offline:true,viewport:{width:1280,height:720}})
    const errors=[]
    page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
    await page.route('**/*',r=>r.fulfill({contentType:'text/html',body:html}))
    await page.addInitScript(()=>{
      if(!localStorage.getItem('riviera-08'))
        localStorage.setItem('riviera-08',JSON.stringify({settings:{films:false,volume:0,assist:true}}))
      const pad=window.pad={index:0,id:'Standard',mapping:'standard',connected:true,axes:[0,0,0,0],
        buttons:Array.from({length:17},()=>({value:0,pressed:false}))}
      Object.defineProperty(navigator,'getGamepads',{value:()=>[pad,window.spare]})
    })
    const key=k=>page.keyboard.press(k)
    const click=label=>page.locator('#choices button').filter({hasText:new RegExp('^'+label)}).first().click()
    const mode=id=>page.waitForFunction(id=>window.currentMode?.()===id,id)
    const text=q=>page.locator(q).textContent()
    const advance=t=>page.evaluate(t=>window.advance(t),t)
    const pad=i=>page.evaluate(i=>{
      for(const pressed of [false,true,false]){
        window.pad.buttons[i]={pressed,value:+pressed}
        window.advance(.05)
      }
    },i)
    const place='#'+kind+'Place',clock='#'+kind+(kind==='flight'?'Time':'Clock')
    const slot='riviera-trial-'+id+'-'+layout+'-1'
    const value=()=>page.evaluate(k=>localStorage.getItem(k),slot)
    const other=()=>page.evaluate(()=>Object.fromEntries(Object.entries(localStorage)
      .filter(([k])=>!k.startsWith('riviera-trial-')&&k!=='riviera-08')))
    const setup=async(timed=false)=>{
      await page.goto('http://localhost/trial-circuits')
      await mode('home')
      for(const label of ['Race',name,'Race setup'])await click(label)
      await mode(timed?'raceSetup':'hangar')
    }
    const check=async(view,selector,shot=view)=>{
      for(const [width,height] of sizes){
        await page.setViewportSize({width,height})
        const issues=await page.locator(selector).evaluateAll(nodes=>nodes.flatMap(el=>{
          const {left,top,right,bottom,width}=el.getBoundingClientRect()
          return width&&left>=-1&&top>=-1&&right<=innerWidth+1&&bottom<=innerHeight+1&&
            el.scrollWidth<=el.clientWidth+1?[]:[[el.id||el.className,left,top,right,bottom,el.scrollWidth,el.clientWidth]]
        }))
        assert.deepEqual(issues,[],id+' '+view+' '+width+' '+JSON.stringify(issues))
        if(['pause','controls','results'].includes(view)){
          const gap=await page.evaluate(()=>{
            const footer=document.getElementById('footer').getBoundingClientRect()
            const note=document.getElementById('note').getBoundingClientRect()
            return (footer.height?footer.top:innerHeight)-note.bottom
          })
          assert.ok(gap>=-1,[id,view,width,'footer gap',gap].join(' '))
        }
        if(view==='practice'||view==='air'||view==='telemetry'){
          const overlaps=await page.locator('.trialTiming .racePlace,.trialTiming .raceClock,.trialTiming .raceCue,.trialTiming .raceMap,.trialTiming .raceReadout,#signals,.trialTiming #grip').evaluateAll(nodes=>{
            const list=nodes.map(n=>n.getBoundingClientRect()).filter(r=>r.width)
            return list.flatMap((a,i)=>list.slice(i+1).filter(b=>a.right>b.left&&a.left<b.right&&a.top<b.bottom&&a.bottom>b.top))
          })
          assert.deepEqual(overlaps,[],id+' '+view+' '+width+' overlap')
        }
        if(process.env.TRIAL_SHOTS)await page.screenshot({path:process.env.TRIAL_SHOTS+'/'+id+'-'+shot+'-'+width+'.png'})
      }
    }
    await setup()
    await click('Field')
    await click('Field')
    const saved=await other()
    const options=()=>page.locator('#choices button').allTextContents()
    const initial=await options()
    assert.ok(initial.some(x=>x.startsWith('Field2 cars')))
    await pad(13)
    assert.equal(await text('button.active'),'Time trial')
    await check('setup','#choices button,#note')
    await key('Enter');await mode('sky')
    const recent=JSON.parse((await other())['riviera-last-race'])
    assert.deepEqual([recent.course,recent.trial,recent.weekend],[id,true,false])
    saved['riviera-last-race']=JSON.stringify(recent)
    const start=await advance(.125)
    assert.equal(start.count,1);assert.equal(start.laps,3)
    assert.match(await text(place),/Out lap/)
    assert.match(await text(clock),/Practice/)
    await check('practice',place+','+clock)
    await key('t');await advance(.05)
    await check('telemetry',place+','+clock+',.trialTiming #grip')
    assert.ok(await page.locator('.trialTiming #grip').isVisible())
    await key('t');await advance(.05)
    // Early reverse keeps practice eligible. Preserve
    // the normal two-press brake gesture and real start countdown.
    await advance(5)
    await page.keyboard.down('s');await advance(.4);await page.keyboard.up('s');await advance(.125)
    await page.keyboard.down('s');await advance(.5);await page.keyboard.up('s')
    assert.equal(await page.evaluate(()=>window.gridRace.reversed),true,id)
    assert.match(await text(clock),/Practice/)
    await check('practice',place+','+clock,'practice-reverse')
    await page.evaluate(()=>window.dispatchEvent(new Event('blur')))
    await mode('skyPause')
    assert.match(await text('#note'),/Finish both flying laps.*Recovery voids the current lap/)
    await check('pause','#subtitle,#heading,#extra,#choices button,#note','pause-reverse')
    await click('Settings');await key('Escape');await mode('skyPause')
    await click('Restart');await advance(.125)
    assert.match(await text(clock),/Practice/)
    assert.match(await text(place),/Out lap/)
    assert.equal(await value(),null)
    await page.keyboard.down('w')
    await page.evaluate(()=>{
      for(let i=0;i<200&&!window.gridRace.player.air;i++)window.advance(.125)
      if(!window.gridRace.player.air)throw Error('No launch')
    })
    await check('air',place+','+clock)
    // Drive the original three laps, pausing on the second flyer. In
    // Borealis wait until the new channel differs from the completed one.
    const drive=(stop,frames=0)=>page.evaluate(({place,clock,slot,id,stop,frames})=>{
      const labels=new Set(),channels=new Set()
      const r=window.gridRace
      while(frames<3200&&r.finishTime==null){
        frames++
        const p=r.player
        // Hold a shift over the finish. Some controllers mirror it as Enter
        // before the next menu poll, after the asynchronous record check.
        if(id==='canyon'&&p.s>3*r.route.length-80)window.pad.buttons[0]={pressed:true,value:1}
        // The last flying lap takes the lower channel by stick input.
        window.pad.axes[1]=id==='dive'&&r.lap===3&&p.air&&!p.gates?-1:0
        window.advance(.125)
        if(r.finishTime!=null)break
        if(localStorage.getItem(slot)!=null)throw Error('Premature save')
        labels.add(document.querySelector(place).textContent+' '+document.querySelector(clock+' small').textContent)
        if(p.route)channels.add(p.route)
        if(stop&&r.lap===3&&(id!=='dive'||p.route===2))break
      }
      return {frames,laps:r.laps,finish:r.finishTime,labels:[...labels],channels:[...channels],resets:r.player.resets}
    },{place,clock,slot,id,stop,frames})
    const focus=()=>text('#choices button.active[tabindex="0"]:focus')
    const risk=async(action,time)=>{
      assert.equal(await page.evaluate(()=>window.currentMode()),'leaveRace',id)
      assert.deepEqual(await options(),['Stay',action])
      assert.equal(await focus(),'Stay')
      assert.equal(await text('#heading'),(action==='Restart'?'Restart':'Leave')+' time trial?')
      assert.equal(await text('#extra strong'),'Unsaved best: '+duration(time)+(id==='dive'?' · Ice Slot':''))
      assert.match(await text('#extra'),/lose this time.*Finish both flying laps to try to save it/)
    }
    const firstFly=await drive(true)
    await page.keyboard.up('w')
    assert.equal(firstFly.laps.length,2)
    if(id==='dive')assert.deepEqual(firstFly.channels,[1,2])
    const provisional=firstFly.laps[1]
    const state=()=>page.evaluate(()=>[window.gridRace.time,window.gridRace.player.s,window.gridRace.laps])
    const stopped=await state()
    await key('Escape');await key('ArrowDown')
    assert.equal(await focus(),'Restart')
    assert.ok((await options()).includes('Instant replay'))
    assert.ok((await text('#extra')).includes('Unsaved best'+duration(provisional)+(id==='dive'?' · Ice Slot':'')))
    await check('pause','#subtitle,#heading,#extra,#choices button,#note')
    await click('Controls');await mode('help')
    await check('controls','#subtitle,#heading,#extra,#choices button,#note')
    await key('Escape');await mode('skyPause')
    assert.equal(await focus(),'Controls')
    assert.deepEqual(await state(),stopped)
    await key('Home');await key('ArrowDown')
    assert.equal(await focus(),'Restart')
    const hold=pressed=>page.evaluate(pressed=>{
      window.pad.buttons[0]={pressed,value:+pressed}
      window.advance(.5)
    },pressed)
    await hold(true)
    await risk('Restart',provisional)
    await check('restart','#heading,#extra,#choices button')
    await key('ArrowRight');await hold(true);await hold(false)
    assert.equal(await focus(),'Restart')
    await key('Escape');await mode('skyPause')
    assert.equal(await focus(),'Restart')
    for(const dest of ['Garage','Choose circuit','Main menu']){
      await click(dest);await risk('Leave for '+dest,provisional)
      await check('leave','#heading,#extra,#choices button')
      await click('Stay');await mode('skyPause')
      assert.equal(await focus(),dest)
    }
    assert.deepEqual(await state(),stopped)
    assert.equal(await value(),null)
    await key('Escape');await mode('sky')
    await page.keyboard.down('w')
    const race=await drive(false,firstFly.frames)
    for(const k of ['labels','channels'])race[k]=[...new Set([...firstFly[k],...race[k]])]
    await page.keyboard.up('w')
    console.log(id,race)
    assert.equal(race.resets,0)
    assert.equal(race.laps.length,3)
    assert.ok(Math.abs(race.finish-race.laps.reduce((a,b)=>a+b))<1e-8)
    if(id==='dive')assert.deepEqual(race.channels,[1,2])
    for(const lap of ['Out lap','Fly 1/2','Fly 2/2'])
      assert.equal(race.labels.filter(v=>v.includes(lap)).length,3)
    await mode('skyResults')
    if(id==='canyon'){
      assert.ok(await page.evaluate(()=>window.pad.buttons[0].pressed))
      await key('Enter')
      assert.equal(await page.evaluate(()=>window.currentMode()),'skyResults')
      await hold(false)
    }
    assert.equal(await text('button.active'),'Retry')
    assert.deepEqual((await options()).slice(3),['Watch replay','Choose circuit','Main menu'])
    await check('results','#subtitle,#heading,.trialReview table,.sectorMap,#choices button,#note')
    const records=await value()
    assert.deepEqual(await other(),saved)
    const times=Object.values(JSON.parse(records).records).map(r=>r.time)
    assert.deepEqual(times.sort(),(id==='dive'?race.laps.slice(1):[Math.min(...race.laps.slice(1))]).sort())
    const profiles=[]
    for(const i of [2,1]){
      const rows=await page.locator('.trialReview tbody td:nth-child(2)').allTextContents()
      assert.equal(rows[0],duration(race.laps[i]))
      const ms=rows.map(t=>Number(t.split(':')[0])*60000+Math.round(Number(t.split(':')[1])*1000))
      assert.equal(ms[0],ms.slice(1).reduce((a,b)=>a+b,0))
      if(id==='dive'){
        assert.match(await text('.trialLine'),i===2?/Current Channel/:/Ice Slot/)
        assert.match(await text('.sectorMap'),i===2?/50 m deep/:/18 m deep/)
        assert.ok((await page.locator('tbody td:nth-child(3)').allTextContents()).every(v=>!/[0-9]/.test(v)))
        profiles.push(await page.locator('.sectorMap svg').innerHTML())
      }
      await click('Lap')
    }
    if(id==='dive')assert.notEqual(...profiles)
    await click('Section')
    const first=await text('.sectorMap')
    await pad(15);assert.notEqual(await text('.sectorMap'),first)
    await check('split','.trialReview table,.sectorMap,#choices button')
    await click('Watch replay');await advance(.125);await key('ArrowLeft');await advance(.125)
    await key('Escape');await mode('skyResults')
    assert.equal(await focus(),'Watch replay')
    const t=Date.now()
    await click('Retry');await mode('sky');await advance(.125)
    assert.match(await text(place),/Out lap/)
    await page.keyboard.down('w');await advance(4);await page.keyboard.up('w')
    assert.ok(await page.evaluate(()=>window.gridRace.player.speed>0))
    console.log(id,'one retry press through 4 simulated seconds (ms)',Date.now()-t)
    await key('Escape');await leaveFromPause(page,click,'Choose circuit');await mode('venues')
    assert.ok((await focus()).startsWith(name))
    await key('Enter');await click('Race setup');await mode('raceSetup')
    assert.equal(await focus(),'Time trial')
    await key('Escape');await click('Format');await click('Race setup');await mode('hangar')
    assert.deepEqual(await options(),initial);assert.deepEqual(await other(),saved)
    assert.equal(await value(),records)
    await setup(true)
    assert.equal(await text('button.active'),'Time trial')
    assert.match(await text('#note'),/\d+:\d\d\.\d{3}/)
    await key('Escape');await click('Format');await click('Race setup')
    assert.deepEqual(await options(),initial)
    await click('Start Grand Prix');await mode('sky')
    const gp=await advance(.125)
    assert.equal(gp.count,2);assert.equal(gp.laps,1)
    assert.doesNotMatch(await text(place),/Out lap|Fly /)
    assert.equal(await value(),records)
    assert.equal(await page.locator('.trialTiming').count(),0)
    // A final downshift can be mirrored as Escape in either layout.
    const nintendo=id==='canyon'
    if(nintendo)await page.evaluate(()=>{
      const data=JSON.parse(localStorage.getItem('riviera-08'))
      data.settings.nintendo=true
      localStorage.setItem('riviera-08',JSON.stringify(data))
    })
    await page.addInitScript(()=>Object.defineProperty(navigator,'locks',{value:undefined}))
    await setup()
    await key('ArrowDown');await key('ArrowDown')
    assert.match(await text('#note'),/No save lock/)
    await key('Enter');await mode('sky')
    assert.equal((await advance(.125)).settings.nintendo,nintendo)
    await page.keyboard.down('w')
    const back=nintendo?0:1
    const protect=nintendo||id==='fjord'
    const pressed=await page.evaluate(({back,protect})=>{
      const r=window.gridRace
      for(let i=0;i<3200&&r.finishTime==null;i++){
        if(protect&&r.player.s>3*r.route.length-80&&!window.pad.buttons[back].pressed){
          window.pad.buttons[back]={pressed:true,value:1}
          // A spare connected with B held must not keep Escape blocked
          // after the driver releases the original shift button.
          if(back===1)window.spare={...window.pad,index:1,id:'Spare',buttons:[...window.pad.buttons]}
        }
        window.advance(.125)
      }
      return window.pad.buttons[back].pressed
    },{back,protect})
    assert.equal(pressed,protect)
    await page.keyboard.up('w');await mode('skyResults')
    if(protect){
      await key('Escape')
      assert.equal(await page.evaluate(()=>window.currentMode()),'skyResults')
      assert.equal(await focus(),'Retry')
      await page.evaluate(i=>{window.pad.buttons[i]={pressed:false,value:0}},back)
      await advance(.05)
    }
    assert.match(await text('#note'),/No save lock/)
    assert.equal(await value(),records)
    // Finish is settled. Back and either destination must leave without
    // the unfinished-trial prompt or a detour through Grand Prix setup.
    const stored=await other()
    if(id==='dive'){
      await click('Main menu');await mode('home')
      assert.ok((await focus()).startsWith('Race'))
    }else{
      if(id==='fjord')await key('Escape')
      else if(id==='orbit')await pad(1)
      else await click('Choose circuit')
      await mode('venues')
      assert.ok((await focus()).startsWith(name))
      assert.match(await text('.launch'),/^Start Time trial/)
      await key('Enter')
      assert.ok((await focus()).startsWith('Start Time trial'))
    }
    assert.equal(await value(),records)
    assert.deepEqual(await other(),stored)
    // Separate comparison fixtures. Drive again from the grid, never change
    // the live race, and keep the finished slot unchanged during each run.
    const changeClass=async()=>{
      await click('Settings');await click('Driving aids');await click('Anti-lock brakes')
      await key('Escape');await key('Escape');await mode('skyPause')
    }
    const immediate=async()=>{
      assert.doesNotMatch(await text('#extra'),/Unsaved best/)
      await click('Main menu');await mode('leaveRace')
      assert.doesNotMatch(await text('#extra'),/Unsaved best/)
      await key('Escape');await click('Restart')
      const next=await advance(.125)
      assert.equal(next.mode,'sky')
      assert.equal(next.time,0)
      assert.match(await text(place),/Out lap/)
    }
    for(const sample of id==='fjord'?['tie','gain']:[id==='orbit'?'invalid':'new class']){
      if(sample==='gain'){
        // Only the stored reference changes. The gain rounds to zero.
        const packet=JSON.parse(records),best=Object.values(packet.records)[0]
        assert.equal(best.time,provisional)
        best.time+=.000001
        assert.equal(duration(best.time),duration(provisional))
        await page.evaluate(([slot,data])=>localStorage.setItem(slot,data),[slot,JSON.stringify(packet)])
      }
      const prior=await value()
      await setup(true);await key('Enter');await mode('sky');await advance(.125)
      if(id!=='fjord'){
        await key('Escape');await changeClass();await key('Escape');await advance(.125)
        assert.equal(await page.evaluate(()=>window.vehicle().abs),false)
      }
      await page.keyboard.down('w')
      const untilLap=lap=>page.evaluate(lap=>{
        const r=window.gridRace
        for(let i=0;i<2600&&r.lap<lap;i++)window.advance(.125)
        if(r.lap!==lap)throw Error('Missing lap '+lap)
        return r.laps.at(-1)
      },lap)
      if(sample==='invalid'){await untilLap(2);await key('r')}
      const time=await untilLap(3)
      await page.keyboard.up('w');await key('Escape');await mode('skyPause')
      console.log(id,sample,time)
      assert.equal(await page.evaluate(()=>window.gridRace.player.resets),+(sample==='invalid'))
      if(id==='fjord')assert.equal(time,provisional)
      if(sample==='tie'||sample==='invalid'){
        await immediate()
        // On the fresh attempt spoil the final lap too. A clean tie
        // counts without improving the record. Two recoveries leave none.
        await page.keyboard.down('w')
        if(sample==='invalid'){
          await untilLap(2);await key('r');await advance(.125)
          await page.keyboard.up('w');await key('Escape')
          assert.match(await text('#note'),/second flying lap can still count/)
          await key('Escape');await page.keyboard.down('w')
        }
        const first=await untilLap(3)
        if(sample==='tie')assert.equal(first,provisional)
        await page.keyboard.up('w');await key('r');await advance(.125)
        await key('Escape');await mode('skyPause')
        assert.match(await text('#note'),sample==='tie'?/first flying lap still counts/:/Both flying laps invalid/)
        await immediate()
      }else if(id==='dive'){
        await click('Choose circuit');await risk('Leave for Choose circuit',time)
        await click('Leave for Choose circuit');await mode('venues')
        assert.ok((await focus()).startsWith(name))
        await key('Enter');await click('Format');await click('Race setup');await mode('hangar')
      }else{
        if(id==='canyon'){
          await changeClass();await key('Escape');await key('r');await advance(.125)
          assert.equal(await page.evaluate(()=>window.vehicle().abs),true)
          assert.equal(await page.evaluate(()=>window.gridRace.player.resets),1)
          await key('Escape')
          assert.match(await text('#note'),/Finish to try to save your first flying lap/)
          await check('pause','#subtitle,#heading,#extra,#choices button,#note','pause-recovery')
        }
        await click('Restart');await risk('Restart',time)
        if(id==='canyon'){
          await key('Escape');await key('Escape')
          assert.match(await text(clock),/Invalid/) // Recovery spoiled only this lap.
          await page.keyboard.down('s');await advance(4);await page.keyboard.up('s');await advance(.125)
          await page.keyboard.down('s');await advance(.5);await page.keyboard.up('s')
          assert.equal(await page.evaluate(()=>window.gridRace.reversed),true)
          assert.match(await text(clock),/Invalid/)
          // Backing up must not erase the provisional first flying lap.
          await key('Escape')
          assert.match(await text('#note'),/Finish to try to save your first flying lap/)
          await click('Restart');await risk('Restart',time)
          await click('Restart');await mode('sky');await advance(.125)
          assert.match(await text(place),/Out lap/)
        }else{
          await pad(15);await pad(0);await mode('sky')
          assert.match(await text(place),/Out lap/)
        }
        await key('Escape');await immediate()
      }
      if(sample==='gain'){
        // Leave a genuine improvement behind in the garage. Confirm the
        // prior saved time survives, even when both times display alike.
        await page.keyboard.down('w')
        const abandoned=await untilLap(3)
        await page.keyboard.up('w');await key('Escape');await mode('skyPause')
        assert.equal(abandoned,provisional)
        await click('Garage');await risk('Leave for Garage',abandoned)
        await click('Leave for Garage');await mode('car')
        await click('Done');await mode('venues')
        assert.equal(await focus(),'Garage')
        assert.equal(await text('#survey strong'),name)
        await click('Start Time trial');await mode('sky')
        const fresh=await advance(.125)
        assert.match(await text(place),/Out lap/)
        assert.equal(fresh.count,1)
      }
      assert.equal(await value(),prior)
    }
    assert.deepEqual(errors,[])
    await page.close()
  }
}finally{await browser.close()}
