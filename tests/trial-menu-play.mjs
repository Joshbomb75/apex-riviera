// Actual input routing, saves and physics with HUD-only graphics and fixed clock.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {courses,courseCard} from '../src/courseCards.js'
import {hudGame} from './hud-browser.mjs'

const html=await hudGame(`
// Both fixture renderers assign the race before writing the view.
let drawn,parked
window.markHome=()=>{parked=session.race}
const samples=[]
window.detached=()=>!flight.active&&!recording&&!film&&!session.solo&&
  samples.every(({race})=>race!==session.race)
Object.defineProperty(window,'drawnView',{get:()=>drawn,set(view){
  drawn=view
  if(mode==='drive'||mode==='sky'){
    const race=mode==='drive'?window.roadFrame:window.eventFrame
    samples.push({view,mode,race,time:race.time})
  }
}})
window.gridCalls=(stale=false)=>samples.map(({mode,view,race,time},i)=>[
  mode,view,(stale&&i===0?parked:race)===(mode==='drive'?session.race:flight.race),time
])
window.entry=()=>mode==='drive'?[g.track.id,session.race.cars.length,session.solo]:
  [flight.course,gridRace.cars.length,gridRace.totalLaps===3&&!!document.querySelector('.trialTiming')]
`)
const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',
  args:['--no-sandbox','--disable-background-networking']})
try{
  for(const [i,id] of courses.entries()){
    const p=await browser.newPage({offline:true}),name=courseCard(id).name,errors=[]
    p.on('pageerror',e=>errors.push(e.message))
    await p.route('**/*',r=>r.fulfill({contentType:'text/html',body:html}))
    await p.addInitScript(()=>{
      if(!localStorage.getItem('riviera-08'))
        localStorage.setItem('riviera-08',JSON.stringify({settings:{films:false,volume:0}}))
      const pad={index:0,id:'Standard',mapping:'standard',connected:true,axes:[0,0,0,0],
        buttons:Array.from({length:17},()=>({pressed:false,value:0}))}
      Object.defineProperty(navigator,'getGamepads',{value:()=>[pad]})
      window.tap=n=>{
        for(const pressed of [false,true,false]){
          pad.buttons[n]={pressed,value:+pressed}
          window.advance(.05)
        }
      }
    })
    const pad=n=>p.evaluate(n=>tap(n),n)
    const click=s=>p.locator('#choices button:enabled:visible').filter({hasText:new RegExp('^'+s)}).first().click()
    const key=k=>p.keyboard.press(k)
    const mode=m=>p.waitForFunction(m=>window.currentMode?.()===m,m)
    const memory=()=>p.evaluate(()=>({...localStorage}))
    const active=async s=>assert.ok((await p.locator('#choices button.active:focus').textContent()).startsWith(s),name+' '+s)
    const entry=async()=>{
      await mode(i<3?'drive':'sky')
      return p.evaluate(()=>{advance(.25);return window.entry()})
    }
    const cameras=['Cockpit','Low chase','T-cam','High chase']
    const start=async(view,stored=true)=>{
      assert.deepEqual(await entry(),[id,1,true])
      // Transforming courses reserve renderer IDs 3 and 4 for replay.
      const expected=i<3?view:[0,1,2,5][view]
      const check=pair=>assert.deepEqual(pair,[view,expected],name+' '+cameras[view])
      const pair=await p.evaluate(()=>[advance().settings.view,window.drawnView])
      check(pair)
      if(view===3)assert.throws(()=>check([pair[0],i<3?5:3]),assert.AssertionError)
      const [rows,stale]=await p.evaluate(()=>[gridCalls(),gridCalls(true)])
      const verify=calls=>{
        assert.ok(calls.length>=3,name)
        assert.equal(calls[0][3],0,name)
        for(const [mode,drawn,current] of calls)
          assert.deepEqual([mode,drawn,current],[i<3?'drive':'sky',expected,true],name)
      }
      verify(rows)
      assert.throws(()=>verify(stale),assert.AssertionError)
      for(const index of [0,rows.length-1]){
        const bad=structuredClone(rows)
        bad[index][1]=-1
        assert.throws(()=>verify(bad),assert.AssertionError)
      }
      const last=JSON.parse((await memory())['riviera-last-race'])
      assert.deepEqual([last.course,last.trial,last.weekend],[id,true,false])
      await p.reload();await mode('home');await p.evaluate(()=>markHome());await click('Race');await active(name);await key('Enter')
      await active('Start Time trial')
      assert.equal(await p.evaluate(()=>advance().settings.view),view,name)
      if(stored)assert.equal(JSON.parse((await memory())['riviera-08']).settings.view,view,name)
    }
    await p.goto('http://localhost/menu')
    await mode('home')
    await p.evaluate(()=>markHome())
    const before=await memory()
    await click('Race');await click(name)
    const format=p.locator('#choices button:visible:enabled').filter({hasText:/^Format/})
    const checkFormat=async()=>assert.equal(await format.count(),1,name)
    await checkFormat()
    // A row present but hidden must also fail the picker check.
    const row=await format.elementHandle()
    await row.evaluate(b=>b.hidden=true)
    await assert.rejects(checkFormat,assert.AssertionError)
    await row.evaluate(b=>b.hidden=false)
    await click('Race setup')
    await key('ArrowDown');await active('Field');await key('ArrowDown');await active('Time trial')
    await key('Escape');await active('Race setup')
    await key('ArrowDown');await active('Format');await key('ArrowRight')
    assert.equal(await format.textContent(),'FormatTime trial')
    assert.match(await p.textContent('#survey'),/Time trial.*Solo/s)
    await click('Race setup');await mode('raceSetup')
    await active('Time trial')
    for(const [width,height] of [[320,568],[800,540],[1280,720]]){
      await p.setViewportSize({width,height})
      const buttons=await p.locator('#choices button:enabled:visible').evaluateAll(rows=>rows.map(b=>{
        const {x,y,width:w,height:h}=b.getBoundingClientRect()
        if(x<0||y<0||x+w>innerWidth+1||y+h>innerHeight+1||!b.contains(document.elementFromPoint(x+w/2,y+h/2)))
          throw Error('Unreachable '+b.textContent)
        return b.lastChild.previousSibling.textContent
      }))
      assert.deepEqual(buttons,['Time trial','Camera','Back'])
    }
    await pad(13);await active('Camera');await pad(13);await active('Back')
    await pad(1);await active('Race setup')
    assert.deepEqual(await memory(),before)
    await click('Start Time trial');await start(0,false)
    for(const view of [1,2,3,0]){
      await click('Race setup');await pad(13);await active('Camera'+cameras[(view+3)%4])
      await pad(15);await active('Camera'+cameras[view])
      await pad(12);await active('Time trial');await pad(0);await start(view)
      if(view===1){
        await click('Format');await click('Race setup');await click('Time trial');await start(1)
      }
    }
    // Same circuit, deliberately different format. Check the live session.
    await click('Format');await click('Start Grand Prix')
    assert.deepEqual(await entry(),[id,i<3?7:5,false])
    assert.equal(JSON.parse((await memory())['riviera-last-race']).trial,false)
    assert.deepEqual(errors,[])
    console.log(name,'quick, mixed, four selected cameras, six reloads, High chase ID',i<3?3:5)
    await p.close()
  }
  // Sweep every ordered pair with one continuous series of real starts.
  // Each nonzero stride visits all seven circuits and returns to Port Azur.
  const path=[0]
  for(let stride=1;stride<7;stride++)for(let j=1;j<=7;j++){
    if(stride===1)path.push(path.at(-1))
    path.push(j*stride%7)
  }
  const p=await browser.newPage({offline:true,viewport:{width:960,height:540}}),errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  await p.route('**/*',r=>r.fulfill({contentType:'text/html',body:html}))
  await p.addInitScript(()=>{
    localStorage.setItem('riviera-08',JSON.stringify({settings:{films:false,volume:0,profileResolved:true}}))
    const {setItem,getItem}=Storage.prototype
    window.writes=[]
    Storage.prototype.setItem=function(k,v){
      writes.push(k)
      if(window.blocked)throw new Error('Unavailable')
      setItem.call(this,k,v)
    }
    Storage.prototype.getItem=function(k){
      if(window.blocked)throw new Error('Unavailable')
      return getItem.call(this,k)
    }
  })
  const press=k=>p.keyboard.press(k)
  const click=prefix=>p.evaluate(prefix=>{
    const b=[...document.querySelectorAll('#choices button:enabled')].find(b=>b.textContent.startsWith(prefix))
    if(!b||b.hidden)throw Error('Missing '+prefix+' in '+currentMode())
    b.click()
  },prefix)
  const mode=m=>p.waitForFunction(m=>window.currentMode?.()===m,m)
  const focus=()=>p.textContent('#choices button.active:focus')
  const read=()=>p.evaluate(()=>[...writes])
  const state=()=>p.evaluate(()=>[currentMode(),document.querySelector('#panel').dataset.course,
    document.querySelector('#panel[data-preview] button.active:focus')?.textContent,
    document.querySelector('.launch')?.disabled,detached()])
  const browse=(n,row)=>assert.deepEqual(row,['venues',courses[n],courseCard(courses[n]).name+
    ['Road','Road','Road','Flight','Flight','Zero-G','Dive'][n],true,true])
  const enter=async n=>{
    await mode(n<3?'drive':'sky')
    assert.deepEqual(await p.evaluate(()=>{advance(.25);return entry()}),[courses[n],1,true])
  }
  await p.goto('http://localhost/pairs')
  await mode('home');await click('Race');await click('Port Azur')
  await click('Format');await click('Start Time trial');await enter(0)
  const pairs=new Set()
  for(const [j,to] of path.slice(1).entries()){
    const from=path[j],dest=courseCard(courses[to]).name
    const saved=await p.evaluate(()=>JSON.parse(localStorage.getItem('riviera-last-race')))
    assert.deepEqual([saved.course,saved.trial,saved.weekend],[courses[from],true,false])
    const before=await read()
    if(from===to)await p.evaluate(()=>advance(4))
    await press('Escape')
    if(from===to){
      // Check each course once. The controls row returns to the same
      // paused attempt and must not offer a pit call in a solo trial.
      const stopped=await p.evaluate(()=>vehicle().clock)
      assert.ok(Number.isFinite(stopped)&&stopped>0)
      await click('Controls');await mode('help')
      const help=await p.textContent('#extra')
      assert.doesNotMatch(help,/Call \/ cancel pit/)
      assert.match(help,from===6?/Rise \/ dive/:/Climb \/ descend/)
      if(from>=3)assert.doesNotMatch(help,/Deploy energy/)
      await p.evaluate(()=>advance(.25))
      await press('Escape');await mode(from<3?'pause':'skyPause')
      assert.equal(await focus(),'Controls')
      assert.equal(await p.evaluate(()=>vehicle().clock),stopped)
      if(from===0){
        // A closed pit lane should not disable the player's key binding.
        await click('Settings');await click('Keyboard');await mode('keyboard')
        await click('Pit request');await mode('capture')
        await press('Escape');await mode('keyboard')
        await press('Escape');await mode('settings')
        await press('Escape');await mode('pause')
        assert.equal(await focus(),'Settings')
      }
    }
    await click('Choose circuit')
    assert.equal(await focus(),'Stay')
    await press('ArrowRight');await press('Enter');await mode('venues')
    const row=await state()
    browse(from,row)
    if(!j)assert.throws(()=>browse(from,['home',...row.slice(1)]),assert.AssertionError)
    await press('Home')
    for(let i=0;i<to;i++)await press('ArrowDown')
    browse(to,await state())
    assert.equal(await p.textContent('#survey strong'),dest)
    assert.match(await p.textContent('#survey'),/Solo/)
    assert.match(await p.textContent('.launch'),/^Start Time trial/)
    await press('Enter')
    assert.equal(await focus(),'Start Time trial'+(to<3?'Unlimited':'3 laps'))
    await click('Race setup')
    assert.equal(await p.textContent('#panel.trialSetup button.active:focus'),'Time trial')
    assert.deepEqual(await read(),before)
    await press('Enter');await enter(to)
    pairs.add(from+'-'+to)
  }
  assert.equal(pairs.size,49)
  // Browse and start another venue without a writable or readable store.
  await p.evaluate(()=>window.blocked=true)
  await press('Escape');await click('Choose circuit');await click('Leave for Choose circuit')
  await mode('venues');await click('Canyon Flight');await click('Start Time trial');await enter(3)
  await press('Escape');await click('Main menu');await click('Leave for Main menu')
  await mode('home');assert.match(await focus(),/^Race.*Canyon Flight/)
  await press('Enter');browse(3,await state())
  await press('Home')
  assert.match(await p.textContent('.launch'),/^Start Grand Prix/)
  await press('ArrowDown');await press('ArrowDown');await press('ArrowDown')
  assert.match(await p.textContent('.launch'),/^Start Time trial/)
  assert.deepEqual(errors,[])
  console.log(pairs.size,'ordered trial pairs and blocked storage shortcut')
  await p.close()
  await profileJourneys(browser)
}finally{await browser.close()}

// Each case gets its own empty browser context. Seed only the first document,
// never a reload. Exercise the real menu and read the resulting grid and car.
async function profileJourneys(browser){
  // Preserve built CSS and fonts. The HUD renderer has no need for the
  // fallback JPEG payload on each cold document.
  const body=html.replace(/<style>.*?<\/style>/s,css=>css.replace(/url\(data:image\/jpeg;base64,[^)]*\)/g,'none'))
  const road='riviera-08',backup='riviera-before-4.11',last='riviera-last-race'
  const aids={manual:true,assist:false,abs:false,tc:false}
  const legacy={
    [road]:{settings:{...aids,view:0,films:false,volume:0},records:{'azur-dry':88},opaque:45}
  }
  for(const [i,slot] of ['flight-11','earthrise-16','borealis-19'].entries()){
    const dive=i===2
    legacy['riviera-'+slot]={config:{view:+dive,assist:dive,followRoad:false,approach:'manual'},
      records:{[i?'0101':'fjord-0011']:71+i},opaque:[i]}
  }
  const labels=['Cockpit   /   Follow road','Cockpit   /   Direct · Manual','Low chase   /   Assisted']
  const guidance=['follow','direct','assisted']
  const notes=['Road','Flight + Earthrise','Borealis'].map((name,i)=>
    name+'   /   '+(i===2?'Assisted':'Direct · Manual')+'. Change any time in Settings.')
  async function journey(id,path,choice,variant=''){
    const conflict=choice>=0,compact=path==='compact',quick=path==='quick',name=courseCard(id).name
    const title=[id,path,choice,variant].join(' '),errors=[]
    const cameraEdit=variant==='view',pilotEdit=variant==='guidance'
    const answers=cameraEdit?labels.map(s=>'High chase'+s.slice(s.indexOf('   /'))):
      pilotEdit?[labels[1],'Low chase   /   Direct · Manual']:labels
    const help=pilotEdit?['Road + Flight + Earthrise'+notes[0].slice(4),'Borealis'+notes[0].slice(4)]:notes
    const data=structuredClone(legacy)
    // Non-conflicts: no pilot history, compatible pilot slots, or already resolved.
    if(!conflict){
      if(quick){for(const k of Object.keys(data))if(k!==road)delete data[k]}
      else if(compact)data['riviera-borealis-19'].config=data['riviera-flight-11'].config
      else Object.assign(data[road].settings,{profileResolved:true,guidance:'direct'})
    }
    const raw=Object.fromEntries(Object.entries(data).map(([k,v])=>[k,JSON.stringify(v,null,2)]))
    const p=await browser.newPage({offline:true,hasTouch:true,
      viewport:choice===2?{width:320,height:568}:{width:960,height:540}})
    p.on('pageerror',e=>errors.push(e.message))
    await p.route('**/*',r=>r.fulfill({contentType:'text/html',body}))
    await p.addInitScript(raw=>{
      if(performance.getEntriesByType('navigation')[0].type!=='reload'){
        if(localStorage.length)throw Error('Nonempty cold profile')
        for(const [k,v] of Object.entries(raw))localStorage.setItem(k,v)
      }
      const set=Storage.prototype.setItem
      window.writes=[]
      Storage.prototype.setItem=function(k,v){
        writes.push(k)
        if(k===window.denied)throw Error('Blocked save')
        return set.call(this,k,v)
      }
      const pad={id:'Standard',index:0,connected:true,mapping:'standard',axes:[0,0,0,0],
        buttons:Array.from({length:17},()=>({pressed:false,value:0}))}
      Object.defineProperty(navigator,'getGamepads',{value:()=>[pad]})
      window.selectPad=pressed=>{
        pad.buttons[0]={pressed,value:+pressed}
        window.advance(.3)
      }
    },raw)
    const click=(...prefixes)=>p.evaluate(prefixes=>{
      for(const prefix of prefixes){
        const b=[...document.querySelectorAll('#choices button:enabled:not([hidden])')]
          .find(b=>b.textContent.startsWith(prefix))
        if(!b?.getClientRects().length)throw Error('Missing '+prefix+' in '+currentMode())
        b.click()
      }
    },prefixes)
    const memory=()=>p.evaluate(()=>({...localStorage}))
    const mode=()=>p.evaluate(()=>currentMode())
    const wait=m=>p.waitForFunction(m=>window.currentMode?.()===m,m)
    const active=()=>p.textContent('#choices button.active:focus')
    const key=k=>p.keyboard.press(k)
    const records=stored=>{
      for(const [slot,v] of Object.entries(data))assert.deepEqual(JSON.parse(stored[slot]).records,v.records,title)
    }
    const open=quick?'Start Time trial':'Race setup'
    const reload=async()=>{await p.reload();await wait('home')}
    const question=async()=>{
      const prompt=await p.evaluate(()=>{
        const panel=document.querySelector('#panel'),first=document.activeElement
        const rows=[...document.querySelectorAll('#choices button:enabled')].map(b=>{
          const {x,y,width:w,height:h}=b.getBoundingClientRect()
          if(x<0||y<0||x+w>innerWidth+1||y+h>innerHeight+1||!b.contains(document.elementFromPoint(x+w/2,y+h/2)))
            throw Error('Profile button unreachable '+b.textContent+' '+[x,y,w,h])
          b.focus()
          return [b.textContent,document.querySelector('#note').textContent]
        })
        first.focus()
        return {mode:currentMode(),course:panel.dataset.course,condition:panel.dataset.condition,
          heading:document.querySelector('#heading').textContent,extra:document.querySelector('#extra').textContent,
          active:first.textContent,rows}
      })
      assert.deepEqual([prompt.mode,prompt.course,prompt.condition,prompt.heading],
        ['guidance',id,lighting,'One driver'],title)
      assert.match(prompt.extra,/flight, space and diving\. Road assists stay unchanged\./)
      assert.equal(prompt.active,answers[0],title)
      assert.deepEqual(prompt.rows.map(([text])=>text),[...answers,'Back'],title)
      assert.deepEqual(prompt.rows.slice(0,-1).map(([,note])=>note),help,title)
    }
    const grid=async(course,view,policy,assist=false)=>{
      const roadRace=courses.indexOf(course)<3,live=roadRace?'drive':'sky'
      await wait(live)
      const {entry,car,calls,settings,wet,approach}=await p.evaluate(()=>{
        const {settings}=advance(.25)
        return {entry:window.entry(),car:vehicle(),calls:gridCalls(),settings,wet:window.flightFrame?.wet,
          approach:window.gridRace?.approach}
      })
      if(variant==='weather')assert.equal(wet,true)
      assert.deepEqual(entry,[course,1,true],title)
      const rendered=!roadRace&&view===3?5:view
      assert.ok(calls.length>=3,title)
      assert.equal(calls[0][3],0,title)
      for(const [mode,drawn,current] of calls)assert.deepEqual([mode,drawn,current],[live,rendered,true],title)
      assert.deepEqual([settings.view,settings.guidance,settings.approach,settings.profileResolved],
        [view,policy,'manual',true],title)
      for(const [k,v] of Object.entries({...aids,assist}))assert.deepEqual([settings[k],car[k]],[v,v],title+' '+k)
      if(!roadRace)assert.equal(approach,'manual',title)
      assert.equal(car.pilot,roadRace?null:policy==='follow'?assist:policy==='assisted',title)
      const stored=await memory()
      records(stored)
      assert.deepEqual(JSON.parse(stored[last]),{course,trial:true,weekend:false,played:true,road:roadRace?course:'azur'})
    }
    await p.goto('http://localhost/profile')
    await wait('home')
    assert.deepEqual(await memory(),raw,title)
    if(cameraEdit||pilotEdit){
      if(cameraEdit)await click('Settings','Camera & seat','Camera','Camera','Camera')
      else await click('Settings','Driving aids','Flight & dive','Guidance')
      const {profileEdited,profileResolved}=JSON.parse((await memory())[road]).settings
      assert.deepEqual([profileEdited,profileResolved],[variant,false])
      await reload()
    }
    await click('Race',name)
    if(variant==='weather')await click('Conditions')
    if(path!=='mixed')await click('Format')
    const lighting=await p.evaluate(()=>{
      return document.querySelector('#panel').dataset.condition
    })
    if(variant==='weather')assert.equal(lighting,'wet')
    const before=await memory()
    if(!variant)assert.deepEqual(before,raw,title)
    if(variant==='held'){
      await key('Home');await key('ArrowRight')
      assert.equal(await active(),open)
      await p.evaluate(()=>selectPad(false))
      await p.evaluate(()=>selectPad(true))
      await p.evaluate(()=>selectPad(true))
      await p.evaluate(()=>selectPad(false))
    }else await click(open)
    if(conflict){
      await question()
      if(variant==='cancel')for(const back of [()=>key('Escape'),()=>click('Back')]){
        await back()
        assert.equal(await mode(),'venues')
        assert.ok((await active()).startsWith(open))
        assert.deepEqual(await memory(),before,title)
        assert.deepEqual(await p.evaluate(()=>writes),[])
        await click(open)
        await question()
      }
      if(variant===road||variant===backup)await p.evaluate(k=>window.denied=k,variant)
      for(let n=0;n<choice;n++)await key('ArrowDown')
      assert.equal(await active(),answers[choice])
      if(variant==='held'){
        await p.evaluate(()=>selectPad(true))
        await p.evaluate(()=>selectPad(false))
      }else if(choice===2)await p.locator('#choices button.active:focus').tap()
      else await key('Enter')
      if(variant===road||variant===backup){
        assert.equal(await mode(),'raceSetup')
        assert.ok(await p.isVisible('#saveWarning'))
        assert.deepEqual(await memory(),variant===road?{...raw,[backup]:JSON.stringify(raw)}:raw)
        await reload()
        await click('Race',name,'Format',open)
        await question()
        await click(answers[choice])
        assert.ok(await p.isHidden('#saveWarning'))
      }
      assert.deepEqual(JSON.parse((await memory())[backup]),raw,title)
    }
    const view=cameraEdit?3:pilotEdit?choice:+(choice===2)
    const policy=pilotEdit?'direct':conflict?guidance[choice]:quick?'follow':'direct'
    if(!quick){
      assert.equal(await mode(),compact||courses.indexOf(id)<3?'raceSetup':'hangar',title)
      assert.equal(await active(),compact?'Time trial':courses.indexOf(id)<3?'Grand Prix3 laps':'Start Grand Prix',title)
      const stored=await memory()
      records(stored)
      assert.equal(stored[last],undefined)
      await click('Time trial')
    }
    await grid(id,view,policy)
    assert.deepEqual(await p.evaluate(k=>writes.filter(key=>key===k),last),[last],title)
    const saved=await memory()
    if(conflict)assert.deepEqual(JSON.parse(saved[backup]),raw,title)
    await reload()
    assert.deepEqual(await memory(),saved,title)
    const pref=await p.evaluate(()=>advance().settings)
    assert.deepEqual([pref.view,pref.guidance,pref.profileResolved],[view,policy,true],title)
    await click('Race')
    assert.ok((await active()).startsWith(name))
    await key('Enter')
    assert.ok((await active()).startsWith('Start Time trial'))
    await click('Race setup')
    assert.equal(await mode(),'raceSetup')
    assert.equal(await active(),'Time trial')
    assert.deepEqual(await memory(),saved,title)
    if(id==='canyon'&&quick&&conflict){
      await reload()
      await click('Settings','Driving aids','Braking & steering assist')
      await key('Escape');await key('Escape')
      await click('Race',name,'Start Time trial')
      await grid(id,view,policy,true)
    }
    assert.deepEqual(errors,[])
    await p.close()
  }
  for(const id of courses){
    for(const path of ['quick','compact','mixed']){
      for(const choice of [0,1,2,-1])await journey(id,path,choice)
      console.log(id,path,'three cold choices, one non-conflict, all solo grids and reloads')
    }
  }
  await journey('azur','quick',0,'cancel')
  await journey('canyon','compact',1,'cancel')
  await journey('azur','compact',1,'held')
  await journey('canyon','mixed',1,'weather')
  await journey('fjord','compact',1,'view')
  await journey('canyon','mixed',1,'guidance')
  for(const slot of [backup,road])await journey('azur','compact',1,slot)
  console.log('Cancellation, held Select, partial edits, weather, separate backup and primary failures recovered')
}
