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
  s.lap=3;s.completedLaps=2;s.laps=[55,55]
  function hold(x,n){p.x=x;while(n--)trackLimits(s,step)}
  for(let i=0;i<priors;i++){hold(7.99,10);hold(0,31)}
  const gaps=spread?[.1,25,55,95,135,180,2200]:[.1,25,8,49,90,145,245]
  for(const c of r.cars){
    Object.assign(c,{s:s.finish-gaps[c.id],speed:41,x:0})
    if(!c.id)Object.assign(c,{gear:4,yaw:0,heading:0})
    resetTyres(c)
  }
  if(r.cars.length===7)r.cars[2].penalty=3
  hold(7.99,9)
  const start=p.s
  window.advance(.009)
  return {line:s.finish,start,wet:r.wet,window:s.lateWindow}
}
window.readFlag=()=>({
  mode,position:session.position,pending:!!session.pendingResults,
  title:el('heading').textContent,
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
    if(r.wet)r.surface.step(r.cars,step)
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
window.activeWindow=()=>session.lateWindow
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
  async function grid(n,wet){
    await page.goto('http://localhost/finish')
    await page.evaluate(settings=>localStorage.setItem('riviera-08',JSON.stringify({settings})),
      {roadCars:n,wet,films:false,radio:false,volume:0,sprintStops:false})
    await page.reload()
    await wait('home')
    for(const name of ['Race','Port Azur','Race setup','Grand Prix'])await click(name)
    await wait('drive')
  }
  for(const [n,wet,spread] of [[2,false,false],[7,true,false],[7,false,true]])for(const priors of [0,2])for(const film of ['off','full','skip']){
    await grid(n,wet)
    const info=await page.evaluate(([p,f,w])=>flag(p,f,w),[priors,film!=='off',spread])
    assert.equal(info.wet,wet)
    assert.equal(info.window,15)
    const frozen=(await read()).frozen
    const expected=await page.evaluate(info=>trace(info),info)
    if(film==='full')await advance(12)
    if(film==='skip')await page.keyboard.press('Enter')
    await wait('finish')
    const first=await read()
    assert.equal(first.frozen,frozen)
    if(first.pending)assert.ok(first.rows.some(r=>r[1]==='Timing…'))
    // Display frames can each carry at most 32 optional simulation steps.
    await page.evaluate(()=>{
      for(let i=0;i<1802&&readFlag().pending;i++)advance(1/60)
    })
    const result=await read()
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
    assert.equal(result.times.filter(t=>t[0]!==null).length,spread?6:n)
    if(n===2)assert.equal(result.position,priors?2:1)
    console.log(n,wet,priors,film,first.rows,result.rows,result.times)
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
  assert.deepEqual(errors,[])
}finally{await browser.close()}
