// Real menu, fonts, input routing and fallback photos. Replace the road renderer.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {gameHtml} from './browser-renderer.mjs'

const html=await gameHtml()
const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',args:['--no-sandbox']})
const names=['Port Azur','Col du Vent','Sirocco Park','Canyon Flight','Frostfjord','Earthrise','Borealis Sound']

function inspect(){
  const rect=e=>e.getBoundingClientRect()
  const boxes=[...document.querySelectorAll('#choices button,#footer>div,#survey,#note,#heading,#subtitle')].filter(e=>e.offsetWidth)
  const name=e=>e.id||e.textContent.trim().slice(0,24)
  const faults=[]
  let smallest=Infinity,gap=Infinity
  for(const [i,e] of boxes.entries()){
    const r=rect(e)
    if(r.left<-.5||r.right>innerWidth+.5||r.top<-.5||r.bottom>innerHeight+.5)faults.push('off screen '+name(e))
    for(const other of boxes.slice(i+1)){
      const s=rect(other)
      const space=Math.max(r.left-s.right,s.left-r.right,r.top-s.bottom,s.top-r.bottom)
      gap=Math.min(gap,space)
      if(space<-.5)faults.push(name(e)+' overlaps '+name(other)+' by '+(-space).toFixed(1))
    }
    if(e.matches('button:enabled')){
      const hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)
      if(!e.contains(hit))faults.push('blocked '+name(e))
    }
    const nodes=document.createTreeWalker(e,NodeFilter.SHOW_TEXT)
    while(nodes.nextNode()){
      const node=nodes.currentNode,p=node.parentElement
      if(!node.data.trim()||p.closest('svg')||!p.getClientRects().length)continue
      smallest=Math.min(smallest,parseFloat(getComputedStyle(p).fontSize))
      const range=document.createRange()
      range.selectNodeContents(node)
      for(const t of range.getClientRects()){
        if(t.left<r.left-1||t.right>r.right+1)faults.push('text outside '+name(e)+' '+node.data.trim())
      }
    }
  }
  if(document.documentElement.scrollWidth>innerWidth)faults.push('horizontal overflow')
  if(smallest<10)faults.push('small type '+smallest)
  const weather=document.querySelector('#choices .option:last-child')
  return {faults,smallest,gap,weather:weather.hidden?null:rect(weather).top,back:rect(document.querySelector('.close')).top}
}

try{
  const page=await browser.newPage({offline:true,reducedMotion:'reduce'})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.route('http://localhost/picker',r=>r.fulfill({contentType:'text/html',body:html}))
  await page.addInitScript(()=>{
    const queue=[]
    const pad={index:0,id:'Standard',mapping:'standard',connected:true,axes:[0,0,0,0]}
    Object.defineProperty(navigator,'getGamepads',{value:()=>{
      const key=queue.shift()
      pad.buttons=Array.from({length:17},(_,i)=>({pressed:i===key,value:Number(i===key)}))
      return [pad]
    }})
    window.pickerQueue=queue
  })
  await page.goto('http://localhost/picker')
  await page.waitForSelector('#panel.home')
  const input=async (pad,key)=>{
    if(!pad)return page.keyboard.press(key)
    await page.evaluate(i=>window.pickerQueue.push(-1,i,-1),{Enter:0,Escape:1,ArrowDown:13}[key])
    await page.waitForFunction(()=>!window.pickerQueue.length)
  }
  for(const [width,height] of [[320,568],[360,640],[800,540],[1280,720]]){
    await page.setViewportSize({width,height})
    for(const pad of [false,true]){
      await input(pad,'Enter')
      await page.waitForSelector('#panel.venues')
      await page.evaluate(()=>document.fonts.ready)
      let back,weather
      for(const [i,title] of names.entries()){
        if(i)await input(pad,'ArrowDown')
        for(const ready of [false,true]){
          if(ready)await input(pad,'Enter')
          const label=width+' '+title+' '+(pad?'pad':'keys')+' '+(ready?'confirmed':'browse')
          assert.ok((await page.textContent('#choices button.active:focus')).startsWith(ready?'Start':title),label)
          assert.equal(await page.textContent('#survey strong'),title)
          assert.equal(/D-pad/i.test(await page.innerText('#footer')),pad)
          const result=await page.evaluate(inspect)
          if(title==='Earthrise')assert.equal(result.weather,null,label)
          else{
            assert.notEqual(result.weather,null,label)
            weather??=result.weather
            assert.ok(Math.abs(result.weather-weather)<1,label+' Conditions moved')
          }
          back??=result.back
          assert.ok(Math.abs(result.back-back)<1,label+' Back moved')
          assert.deepEqual(result.faults,[],label)
        }
        await input(pad,'Escape')
      }
      await input(pad,'Escape')
      await page.waitForSelector('#panel.home')
      console.log(width,height,pad?'pad':'keys','seven circuits passed')
    }
  }
  assert.deepEqual(errors,[])
}finally{await browser.close()}
