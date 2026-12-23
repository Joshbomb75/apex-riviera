// Real menu, model poses and blend with a recording renderer. Advance the
// display clock by hand so the first frame after each image decode is observable.
import assert from 'node:assert/strict'
import {readFileSync,readdirSync} from 'node:fs'
import {gameScript} from './browser-renderer.mjs'
import {chromium} from 'playwright-core'

const read=path=>readFileSync(path,'utf8')
const plates=Object.fromEntries(readdirSync('media/preview').filter(name=>name.endsWith('.jpg'))
  .map(name=>[name.slice(0,-4),'/'+name]))
const road=`
  import * as T from 'three'
  import {createTrack} from './track.js'
  import {menuCamera,menuTime} from './menuCamera.js'
  import {circuitPreview} from './circuitPreview.js'
  export function createGraphics(canvas,s){
    const track=createTrack(null,s.venue)
    track.setLights=()=>{}
    const camera=new T.PerspectiveCamera(),look=new T.Vector3()
    const renderer={
      domElement:canvas,info:{reset(){}},copyFramebufferToTexture(){},
      render(scene,camera){
        const car=scene.children.flatMap(group=>group.children).find(o=>o.visible&&o.userData.livery)
        const plate=scene.children.find(o=>o.renderOrder===-100).material.uniforms
        window.view={position:camera.position.toArray(),bank:car.rotation.z,
          image:plate.image.value.image.src.split('/').at(-1),weight:plate.weights.value[0],
          paint:car.userData.livery,wing:car.userData.wingMotion?.[21],
          orbital:!!car.getObjectByName('Orbital flight kit')?.visible}
      }
    }
    const preview=circuitPreview(renderer,new T.Scene(),s,()=>s.venue+'-dry')
    return {track,preview,renderer,draw(dt,t){
      menuCamera(camera,look,menuTime(t))
      window.view={position:camera.position.toArray()}
    },updateSettings(){},changeCar(){},dispose(){}}
  }
`
const script=await gameScript({road,define:{RIVIERA_BACKDROPS:JSON.stringify(plates)}})
const html=read(process.env.HTML||'dist/index.html').replace(/<meta http-equiv=.*?>/,'')
  .replace(/<script>[\s\S]*<\/script>/,()=>'<script>'+script+'</script>')
const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',
  args:['--no-sandbox','--disable-gpu']})
try{
  for(const system of ['no-preference','reduce']){
    const page=await browser.newPage({viewport:{width:960,height:540},reducedMotion:system,offline:true})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.route('http://localhost/test',r=>r.fulfill({body:html,contentType:'text/html'}))
    await page.route('http://localhost/*.jpg',r=>r.fulfill({path:'media/preview'+new URL(r.request().url()).pathname}))
    await page.addInitScript(()=>{
      // Start with the old profile shape. Later navigations read the actual save.
      if(!localStorage.getItem('riviera-08'))localStorage.setItem('riviera-08',JSON.stringify({
        settings:{wet:false,chassis:1,livery:3,volume:0,music:0,motion:.5,preset:0}}))
      window.requestIdleCallback=()=>0
      const queue=[]
      window.requestAnimationFrame=f=>queue.push(f)
      let time
      window.tick=(...keys)=>{
        for(const code of keys)for(const type of ['keydown','keyup'])dispatchEvent(new KeyboardEvent(type,{code}))
        time=(time??performance.now())+100
        for(const f of queue.splice(0))f(time)
        const panel=document.querySelector('#panel')
        const fading=panel.querySelector('.sheet').getAnimations().length>0
        return {mode:panel.className,fading,...panel.dataset,...window.view}
      }
      const decode=HTMLImageElement.prototype.decode
      window.decoding=0
      HTMLImageElement.prototype.decode=function(){
        if(window.failPreview)return Promise.reject(new Error('Simulated decode failure'))
        window.decoding++
        return decode.call(this).finally(()=>window.decoding--)
      }
    })
    const tick=(...keys)=>page.evaluate(keys=>window.tick(...keys),keys)
    const boot=async()=>{
      await page.goto('http://localhost/test')
      await page.evaluate(()=>document.fonts.ready)
      assert.equal((await tick()).mode,'home')
    }
    const click=label=>page.evaluate(label=>{
      const button=[...document.querySelectorAll('#choices button')].find(b=>b.textContent.startsWith(label))
      if(!button)throw Error('Missing '+label+' in '+document.querySelector('#panel').className)
      button.click()
    },label)
    const display=async()=>{await click('Settings');await click('Graphics')}
    const value=()=>page.locator('#choices button').filter({hasText:/^Menu motion/}).locator('i').textContent()
    const media=async(os,mode)=>{
      await page.emulateMedia({reducedMotion:os})
      await page.waitForFunction(v=>document.documentElement.dataset.menuMotion===v,mode,{polling:25})
    }
    const initial=system==='reduce'?'reduced':'full'
    const opposite=initial==='full'?'reduced':'full'
    const other=system==='reduce'?'no-preference':'reduce'
    await boot()
    await display()
    await media(other,opposite)
    assert.match(await value(),new RegExp('system.*'+opposite,'i'))
    await media(system,initial)
    assert.match(await value(),new RegExp('system.*'+initial,'i'))
    for(const choice of ['system','full','reduced']){
      const effective=choice==='system'?initial:choice,still=effective==='reduced'
      if(choice!=='system'){
        await display()
        await click('Menu motion')
        assert.equal((await value()).toLowerCase(),choice)
        await media(other,choice)
        await media(system,choice)
        const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('riviera-08')).settings)
        assert.equal(saved.menuMotion,choice)
        assert.equal(saved.motion,.5)
      }
      await boot()
      assert.equal(await page.getAttribute('html','data-menu-motion'),effective)
      const loading=await page.locator('#loading').evaluate(el=>getComputedStyle(el,'::after').animationName)
      assert.equal(loading,still?'none':'traverse')
      // The selection is immediate. Only the label and leading icon glide.
      // Inspect the path inside the first frame, before it can settle.
      const glide=await page.evaluate(()=>{
        const row=document.querySelectorAll('#choices button')[2]
        const rect=n=>n.getBoundingClientRect()
        const label=document.createRange(),icon=row.querySelector(':scope > svg'),end=row.querySelector('i')
        label.selectNodeContents(icon.nextSibling)
        const read=()=>[rect(row).left,rect(row).width,rect(end).left,rect(icon).left,rect(label).left]
        const base=read()
        window.tick('ArrowDown','ArrowDown')
        if(!row.matches('.active:focus[tabindex="0"]'))throw Error('Wrong selection')
        const items=row.getAnimations({subtree:true})
        const frames=[0,50,125].map(t=>{
          for(const a of items){a.pause();a.currentTime=t}
          return read().map((x,i)=>x-base[i])
        })
        for(const a of items)a.finish()
        window.tick('Home')
        return {frames,count:items.length}
      })
      assert.equal(glide.count,still?0:2)
      const [start,part,end]=glide.frames
      for(const [x,width,arrow,icon,label] of glide.frames){
        assert.ok(Math.max(Math.abs(x),Math.abs(width),Math.abs(arrow))<.05)
        assert.ok(Math.abs(icon-label)<.05)
        if(still)assert.equal(label,0)
      }
      assert.ok(Math.abs(start[4])<.05)
      if(!still)assert.ok(part[4]>0&&part[4]<end[4]&&end[4]<=6.05)
      if(choice==='system'&&!still){
        // A fast reversal leaves a return transition on an inactive row.
        // Pause both directions at a known fraction before the live switch.
        const held=await page.evaluate(()=>{
          const menu=document.querySelector('#choices')
          const option=menu.querySelector('button.option')
          const pos=()=>[...option.querySelectorAll('i svg')].map(s=>s.getBoundingClientRect().x)
          for(const a of menu.getAnimations({subtree:true}))a.finish()
          const start=pos()
          window.tick('ArrowDown')
          const running=menu.getAnimations({subtree:true})
          for(const a of running){a.pause();a.currentTime=55}
          const during=pos()
          window.tick('ArrowUp')
          const returning=menu.getAnimations({subtree:true})
          for(const a of returning){a.pause();a.currentTime=16}
          const label=option.querySelector('.menuLabel')
          const outgoing=returning.some(a=>a.effect.target===label&&a.transitionProperty==='transform')
          return {start,during,end:pos(),outgoing}
        })
        assert.equal(held.start.length,2)
        assert.deepEqual(held.during,held.start)
        assert.deepEqual(held.end,held.start)
        assert.ok(held.outgoing)
        await media('reduce','reduced')
        const rest=await page.locator('#choices').evaluate(nav=>({
          moving:nav.getAnimations({subtree:true}).length,
          still:[...nav.querySelectorAll('button > svg, .menuLabel')].every(x=>getComputedStyle(x).transform==='none')
        }))
        assert.deepEqual(rest,{moving:0,still:true})
        await media(system,initial)
      }
      const first=await tick(),second=await tick()
      assert.equal(first.position[0]===second.position[0],still)
      assert.equal((await tick('Enter')).fading,!still)
      const duration=await page.locator('.route').first().evaluate(b=>getComputedStyle(b).transitionDuration)
      assert.equal(duration.includes('0.18s'),!still)
      for(const [id,keys] of [['dune',['ArrowDown','ArrowDown']],['canyon',['ArrowDown']],['orbit',['ArrowDown','ArrowDown']]]){
        await tick(...keys)
        await page.waitForFunction(()=>!window.decoding,null,{polling:20})
        const frame=await tick()
        assert.equal(frame.image,id+'-'+frame.condition+'.jpg')
        // Sirocco blends against the live Home framebuffer, not a second plate.
        if(id!=='dune')assert.equal(frame.weight===1,still)
        assert.equal(frame.live==='pending',!still)
        await tick()
        const final=await tick(),later=await tick()
        assert.equal(final.live,id+'-'+frame.condition)
        assert.equal(final.paint,'Lagoon')
        assert.equal(final.position[0]===later.position[0],still)
        if(id==='canyon'){
          assert.ok(final.wing>0)
          assert.equal(frame.wing===final.wing,still)
          assert.equal(final.bank===later.bank,still)
        }
        if(id==='orbit')assert.ok(final.orbital)
      }
      const garage=await tick('KeyG')
      assert.equal(garage.mode,'car')
      assert.ok(garage.orbital)
      assert.equal(garage.position[0]===(await tick()).position[0],still)
      if(choice==='system'){
        await media(other,opposite)
        const switched=await tick()
        assert.equal(switched.position[0]===(await tick()).position[0],!still)
        await media(system,initial)
      }
      await tick('Escape')
      await tick('Enter')
      const check=await page.locator('.route[aria-pressed=true] i').evaluate(i=>getComputedStyle(i,'::after').animationName)
      assert.equal(check,still?'none':'confirmRoute')
      await click('Race setup')
      const setup=await tick()
      assert.equal(setup.mode.split(' ')[0],'hangar')
      assert.equal(setup.live,'orbit-station')
      assert.equal(await page.locator('#panel').evaluate(p=>getComputedStyle(p).backdropFilter),'none')
      assert.ok(setup.orbital)
      assert.equal(setup.position[0]===(await tick()).position[0],still)
      await tick('Escape')
      await tick('Escape');await tick('Escape')
      console.log(system,choice,'→',effective,'Home, Race, Sirocco, Canyon, Earthrise and Garage passed')
    }
    // An unavailable plate uses the fallback even with motion reduced.
    await page.evaluate(()=>window.failPreview=true)
    await tick('Enter','End')
    const failed=await tick()
    assert.equal(failed.course,'dive')
    assert.equal(failed.live,undefined)
    const suffix=readFileSync('media/venues/borealis.jpg','base64').slice(-96)
    assert.ok(await page.locator('#panel').evaluate((p,s)=>getComputedStyle(p,'::before').backgroundImage.includes(s),suffix))
    await tick('Escape')
    await click('Settings')
    await click('Restore defaults')
    await click('Restore defaults')
    await click('Graphics')
    assert.match(await value(),new RegExp('system.*'+initial,'i'))
    assert.equal(await page.getAttribute('html','data-menu-motion'),initial)
    assert.deepEqual(errors,[])
    await page.close()
  }
}finally{await browser.close()}
