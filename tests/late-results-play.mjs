// Offline game and HUD with the controlled display clock of hud-integration.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {hudGame} from './hud-browser.mjs'
import {drivers,duration} from '../src/session.js'

const html=await hudGame(`
import {resetTyres} from './tyres.js'
import {trackLimits} from './stewards.js'
window.flag=(priors,films,spread=false)=>{
  settings.films=films
  const s=session,r=s.race,p=s.player
  s.countdown=0;s.signal='';r.time=171;s.start=116
  s.lap=s.totalLaps;s.completedLaps=s.lap-1;s.laps=Array(s.completedLaps).fill(55)
  function hold(x,n){p.x=x;while(n--)trackLimits(s,step)}
  for(let i=0;i<priors;i++){hold(7.99,10);hold(0,31)}
  const gaps=spread===true?[.1,25,55,95,135,180,2200]:[.1,25,8,49,90,145,245]
  if(spread==='lapped')gaps[6]=s.track.length+.1
  if(spread==='early')gaps[6]=s.track.length+300
  for(const c of r.cars){
    Object.assign(c,{s:s.finish-gaps[c.id],speed:41,x:0})
    if(!c.id)Object.assign(c,{gear:4,yaw:0,heading:0})
    resetTyres(c)
  }
  if(r.cars.length===7)r.cars[2].penalty=3
  if(s.totalLaps===9){
    for(const c of r.cars)c.stops=[1,3,2,2,3,2,0][c.id]
    r.cars[6].pitRequested=true
  }
  hold(7.99,9)
  const start=p.s
  window.advance(.009)
  return {line:s.finish,start,wet:r.wet,window:s.lateWindow}
}
window.readFlag=()=>({
  mode,position:session.position,pending:!!session.pendingResults,
  title:el('heading').textContent,
  subtitle:el('subtitle').textContent.replace(/\\s+/g,' ').trim(),
  decision:el('extra').querySelector('.decision')?.textContent,
  rows:[...el('extra').querySelectorAll('.row')].map(e=>[e.firstChild.textContent,e.lastChild.textContent]),
  times:session.race.cars.map(c=>[session.rawTime(c),session.finishPenalty(c),session.results.get(c)??null]),
  frozen:JSON.stringify([session.race.time,session.race.cars,recording.end,recording.length,
    session.race.surface.version,records,history,season,localStorage])
})
// Trace every rival independently through the cutoff. Apply the mandatory
// and optional limits only afterwards, in physical arrival order.
window.trace=({line,start})=>{
  const live=session.race
  const r=Object.assign(Object.create(Object.getPrototypeOf(live)),live,
    structuredClone({cars:live.cars,touches:live.touches}))
  r.surface=Object.assign(Object.create(Object.getPrototypeOf(live.surface)),structuredClone(live.surface))
  const p=r.cars[0],raw=171+step*(line-start)/(p.s-start)
  const arrivals=[]
  const rows=r.cars.map(c=>({id:c.id,s:c.s,penalty:c.penalty,raw:c.id?null:raw}))
  Object.assign(p,{pitting:true,speed:0,pitPhase:''})
  while(r.time<raw+15&&arrivals.length<r.cars.length-1){
    const old=r.cars.map(c=>c.s),t=r.time
    r.step(step,{})
    r.surface.step(r.cars,step)
    trackLimits({race:r,track:r.track,results:new Map(),solo:false},step)
    for(const c of r.cars){
      if(c.pitting||c.s<line)continue
      const at=t+step*(line-old[c.id])/(c.s-old[c.id])
      arrivals.push({id:c.id,raw:at,penalty:c.penalty})
      Object.assign(c,{pitting:true,speed:0,pitPhase:''})
    }
  }
  let deadline=raw+p.penalty
  for(const a of arrivals.sort((a,b)=>a.raw-b.raw)){
    if(a.raw<=deadline)deadline=Math.max(deadline,a.raw+a.penalty)
    else if(a.raw>raw+15)break
    Object.assign(rows[a.id],a)
  }
  return rows
}
window.waitingForTimes=()=>!!session?.pendingResults
window.lastSample=()=>{lastReport={
  statsHtml:'<div>Stored sample</div>',advice:'Retain',goal:60,csv:'',venue:settings.venue,weather:conditions(),view:settings.view
}}
window.activeWindow=()=>session.lateWindow
window.finishOrder=()=>session.order.map(c=>c.id)
`)

const browser=await chromium.launch({executablePath:process.env.CHROME,args:['--no-sandbox']})
try{
  const page=await browser.newPage({offline:true,viewport:{width:800,height:450}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.route('http://localhost/finish',r=>r.fulfill({contentType:'text/html',body:html}))
  const click=label=>page.evaluate(name=>[...document.querySelectorAll('#choices button')]
    .find(b=>b.textContent.startsWith(name)).click(),label)
  const wait=name=>page.waitForFunction(m=>window.currentMode?.()===m,name)
  const read=()=>page.evaluate(()=>readFlag())
  const advance=t=>page.evaluate(t=>advance(t),t)
  async function grid(n,wet,distance=3,weekend=false){
    await page.goto('http://localhost/finish')
    await page.evaluate(settings=>localStorage.setItem('riviera-08',JSON.stringify({settings})),
      {roadCars:n,wet,distance,films:false,radio:false,volume:0,sprintStops:false})
    await page.reload()
    await wait('home')
    const event=weekend?['Sessions','Start race']:['Grand Prix']
    for(const name of ['Race','Port Azur','Race setup',...event])await click(name)
    await wait('drive')
  }
  for(const [n,wet,spread,weekend=false] of [[2,false,false],[7,true,false],[7,false,true],[7,false,false,true],[7,true,true,true]])for(const priors of [0,2])for(const film of ['off','full','skip']){
    await grid(n,wet,3,weekend)
    const info=await page.evaluate(([p,f,w])=>flag(p,f,w),[priors,film!=='off',spread])
    assert.equal(info.wet,wet)
    assert.equal(info.window,15)
    const frozen=(await read()).frozen
    const expected=await page.evaluate(info=>trace(info),info)
    if(film==='full')await advance(12)
    if(film==='skip')await page.keyboard.press('Enter')
    await wait('finish')
    const first=await read()
    assert.equal(first.subtitle,'Chequered flag / '+(weekend?'Race weekend':'Grand Prix'))
    assert.equal(first.frozen,frozen)
    if(first.pending)assert.ok(first.rows.some(r=>r[1]==='Timing…'))
    // Display frames can each carry at most 32 optional simulation steps.
    await page.evaluate(()=>{
      for(let i=0;i<1802&&readFlag().pending;i++)advance(1/60)
    })
    const result=await read()
    assert.equal(result.subtitle,first.subtitle)
    assert.equal(result.pending,false)
    assert.equal(result.frozen,frozen)
    assert.equal(expected.length,n)
    const adjusted=c=>c.raw===null?Infinity:c.raw+c.penalty
    expected.sort((a,b)=>adjusted(a)-adjusted(b)||(a.raw===null?b.s-a.s:a.raw-b.raw)||a.id-b.id)
    assert.equal(result.position,expected.findIndex(c=>!c.id)+1)
    assert.equal(result.title,'P'+result.position+' / '+n)
    for(const [i,c] of expected.entries()){
      const [raw,penalty,total]=result.times[c.id]
      assert.equal(penalty,c.penalty)
      if(c.raw===null)assert.deepEqual([raw,total],[null,null])
      else assert.ok(Math.abs(raw-c.raw)<1e-9&&Math.abs(total-adjusted(c))<1e-9)
      assert.deepEqual(result.rows[i],[(i+1)+'　'+drivers[c.id]+(penalty?'  +'+penalty+'s':''),
        c.raw===null?'No time recorded':duration(adjusted(c))])
    }
    assert.equal(result.rows.length,n)
    assert.equal(await page.locator('.pitBoard').count(),0)
    assert.equal(result.times.filter(t=>t[0]!==null).length,spread?6:n)
    if(n===2)assert.equal(result.position,priors?2:1)
    console.log(n,wet,priors,film,weekend,first.rows,result.rows,result.times)
  }
  for(const action of ['Race weekend','Main menu']){
    await grid(7,false,9,true)
    await page.evaluate(()=>flag(0,false,'lapped'))
    assert.equal((await read()).pending,true)
    const saved=await page.evaluate(()=>JSON.stringify(localStorage))
    await click(action)
    await wait(action==='Race weekend'?'weekend':'home')
    const panel=page.locator('#extra')
    const before=await panel.innerHTML()
    await advance(2)
    assert.equal(await panel.innerHTML(),before)
    assert.doesNotMatch(await panel.innerText(),/Timing…|No time recorded/)
    assert.equal(await page.evaluate(()=>JSON.stringify(localStorage)),saved)
    if(action==='Race weekend'){
      await click('Start race')
      await wait('drive')
      assert.deepEqual(await page.evaluate(()=>[activeWindow(),!!document.querySelector('.pitBoard')]),[15,false])
      assert.equal((await read()).pending,false)
    }
  }
  for(const waitFirst of [false,true])for(const action of ['Race again','Main menu','Instant replay']){
    await grid(2,false)
    await page.evaluate(()=>flag(0,false))
    assert.equal((await read()).pending,true)
    if(waitFirst)await advance(2)
    const saved=await page.evaluate(()=>JSON.stringify(localStorage))
    await click(action)
    if(action==='Instant replay'){
      await wait('film')
      for(const key of ['Space','ArrowRight','ArrowLeft'])await page.keyboard.press(key)
      await advance(1)
      await page.keyboard.press('Escape')
      await wait('finish')
      assert.equal((await read()).rows[1][1],'2:51.572')
    }else{
      const next=action==='Race again'?'drive':'home'
      await wait(next)
      // A rematch hides the panel and reuses its contents until the next menu.
      const extra=page.locator('#extra')
      const afterExit=await extra.innerHTML()
      console.log(action,waitFirst,await extra.isVisible(),await extra.innerText())
      await advance(1)
      assert.equal(await page.evaluate(()=>currentMode()),next)
      assert.equal(await page.evaluate(()=>activeWindow()),next==='drive'?15:0)
      assert.equal(await extra.innerHTML(),afterExit)
      if(next==='drive')assert.equal(await extra.isVisible(),false)
      else assert.doesNotMatch(await extra.innerText(),/Timing…|2:51\.572/)
    }
    assert.equal(await page.evaluate(()=>JSON.stringify(localStorage)),saved)
  }
  // A field still reaching the last pit entry retains the original
  // adjudication, including the unresolved state on return from replay.
  for(const priors of [0,2]){
    await grid(7,false,3,true)
    const info=await page.evaluate(p=>flag(p,false,'early'),priors)
    assert.equal(info.window,0)
    await wait('finish')
    const expected=await read()
    assert.equal(expected.subtitle,'Chequered flag / Race weekend')
    assert.ok(!expected.pending&&expected.rows.some(r=>r[1]==='On track'))
    assert.equal(await page.locator('.pitBoard').count(),0)
    await click('Instant replay')
    await wait('film')
    await advance(1)
    await page.keyboard.press('Escape')
    await wait('finish')
    assert.deepEqual(await read(),expected)
  }
  // Weekend flags record completed services. A call is not a stop.
  // Reorder the drivers by time and keep the count with its driver.
  for(const priors of [0,2]){
    await grid(7,false,9,true)
    const info=await page.evaluate(p=>flag(p,false,'lapped'),priors)
    assert.equal(info.window,15)
    await wait('finish')
    const first=await read()
    const board=page.getByRole('table',{name:'Race results'})
    assert.deepEqual(await board.getByRole('columnheader').allTextContents(),['Driver','Pit stops at your finish','Time'])
    const rows=()=>board.locator('tbody tr').evaluateAll(rs=>rs.map(r=>Array.from(r.cells,c=>c.textContent)))
    const stops=[1,3,2,2,3,2,0]
    if(first.pending)assert.ok((await rows()).some(r=>r[2]==='Timing…'))
    const reference=await page.evaluate(info=>trace(info),info)
    if(!priors){
      assert.equal(first.pending,true)
      await click('Instant replay')
      await wait('film')
      await advance(.2)
      await page.keyboard.press('Escape')
      await wait('finish')
    }
    await page.evaluate(()=>{
      for(let i=0;i<1802&&readFlag().pending;i++)advance(1/60)
    })
    const expected=await read(),ids=await page.evaluate(()=>finishOrder())
    assert.equal(expected.subtitle,'Chequered flag / Race weekend')
    assert.equal(expected.pending,false)
    assert.equal(expected.position,first.position)
    assert.equal(expected.frozen,first.frozen)
    assert.match(expected.decision,priors?/Track limits · \+3 s applied.*Raw P.*Adjusted P/:/Track limits · 1\/3/)
    const total=c=>c.raw===null?Infinity:c.raw+c.penalty
    reference.sort((a,b)=>total(a)-total(b)||(a.raw===null?b.s-a.s:a.raw-b.raw)||a.id-b.id)
    assert.deepEqual(ids,reference.map(c=>c.id))
    assert.ok(expected.times[2][0]!==null&&expected.times[2][0]<expected.times[1][0])
    assert.ok(ids.indexOf(1)<ids.indexOf(2))
    const table=reference.map((c,i)=>{
      const [time,penalty]=expected.times[c.id]
      assert.equal(penalty,c.penalty)
      if(c.raw===null)assert.equal(time,null)
      else assert.ok(Math.abs(time-c.raw)<1e-9)
      return [i+1+'　'+drivers[c.id]+(penalty?'  +'+penalty+'s':''),String(stops[c.id]),time==null?'No time recorded':duration(total(c))]
    })
    assert.equal(table.length,7)
    assert.equal(table.filter(r=>r[2]==='No time recorded').length,1)
    assert.equal(table.at(-1)[2],'No time recorded')
    assert.deepEqual(await rows(),table)
    assert.equal(await board.getByRole('rowheader').count(),7)
    assert.match(await board.locator('tr.me th').textContent(),/You/)
    // The full results, decision and controls share a short display.
    // Reserve room for a failed save alongside a time penalty.
    const alert=page.locator('#saveWarning')
    const hidden=await alert.evaluate(el=>el.hidden)
    if(priors)await alert.evaluate(el=>{el.hidden=false})
    for(const [width,height] of [[320,568],[460,320],[479,320],[480,320],[620,350],[640,360],[800,450],[800,540],[960,540],[1280,720]]){
      await page.setViewportSize({width,height})
      await page.evaluate(()=>document.fonts.ready)
      assert.ok(await page.evaluate(()=>{
        const rect=q=>document.querySelector(q).getBoundingClientRect()
        const table=rect('.pitBoard'),actions=rect('#choices'),note=rect('#note'),ruling=rect('.decision')
        const footer=rect('#footer'),warning=rect('#saveWarning')
        if(warning.width){
          if(warning.right>innerWidth||warning.bottom>innerHeight)return false
          for(const n of document.querySelectorAll('#extra,#note,#choices,#footer div')){
            const b=n.getBoundingClientRect()
            if(b.right>warning.left&&b.bottom>warning.top)return false
          }
        }
        return rect('#subtitle').top>=0&&table.top>=0&&table.right<=innerWidth&&
          ruling.top>=table.bottom-.5&&Math.max(note.bottom,ruling.bottom)<footer.top&&
          (ruling.bottom<=actions.top||actions.right<=table.left)&&
          [...document.querySelectorAll('#choices button')].every(el=>{
            const b=el.getBoundingClientRect()
            return el.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2))
          })
      }),width+' × '+height)
    }
    await alert.evaluate((el,value)=>{el.hidden=value},hidden)
    await page.setViewportSize({width:800,height:450})
    await click('Instant replay')
    await wait('film')
    await advance(1)
    await page.keyboard.press('Escape')
    await wait('finish')
    assert.deepEqual(await board.getByRole('columnheader').allTextContents(),['Driver','Pit stops at your finish','Time'])
    assert.deepEqual(await rows(),table)
    assert.deepEqual(await read(),expected)
  }
  // Race results and a stored graphics report use the same panel.
  // Going back through the picker can reuse the previous car and track.
  await grid(7,false,9,true)
  await page.evaluate(()=>{lastSample();flag(0,false,'lapped')})
  assert.equal((await read()).pending,true)
  await click('Race weekend')
  await wait('weekend')
  await click('Back')
  await wait('raceSetup')
  await click('Back')
  await wait('venues')
  await click('Back')
  await click('Back')
  await wait('home')
  for(const button of ['Settings','Graphics','Performance test','Last results'])await click(button)
  await wait('finish')
  const stats=page.locator('#extra')
  assert.equal(await stats.innerText(),'Stored sample')
  const before=await stats.innerHTML()
  await page.evaluate(()=>{
    for(let n=0;n<1802&&waitingForTimes();n++)advance(1/60)
    advance(.1)
  })
  assert.equal(await stats.innerHTML(),before)
  assert.equal(await page.evaluate(()=>waitingForTimes()),false)
  assert.deepEqual(errors,[])
}finally{await browser.close()}
