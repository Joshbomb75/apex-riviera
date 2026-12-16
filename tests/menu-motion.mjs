// Record consecutive frames of the actual offline game. Set VIDEO=0 to
// measure the same route without screen captures, or PRESET=8 for Ultra+.
// MOTION=full OS_MOTION=reduce exercises the override on a quiet desktop.
// SwiftShader timings are for regression checks on this runner only.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {chromium} from 'playwright-core'

const {CHROME='/usr/bin/chromium',HTML='dist/index.html',WIDTH='960',FPS='12',PRESET='0',
  OUT='dist/menu-motion/'+PRESET,VIDEO='1',MOTION='system',OS_MOTION='no-preference'}=process.env
const width=Number(WIDTH),height=width*9/16,fps=Number(FPS),preset=Number(PRESET)
assert.ok(width>=800&&Number.isInteger(height/2)&&Number.isInteger(fps)&&fps>=8&&[0,8].includes(preset))
assert.ok(['system','full','reduced'].includes(MOTION)&&['no-preference','reduce'].includes(OS_MOTION))
const still=MOTION==='system'?OS_MOTION==='reduce':MOTION==='reduced'
const html=readFileSync(HTML)
const settings={venue:'azur',wet:false,golden:false,chassis:1,livery:3,volume:0,music:0,
  preset,quality:preset===8?3:0,scale:1,menuMotion:MOTION}
const report={html:createHash('sha256').update(html).digest('hex'),width,height,fps,settings,system:OS_MOTION,
  video:VIDEO==='1',frames:[]}
mkdirSync(OUT,{recursive:true})

// Input times in twelfths of a second. The game keeps rendering through
// every key press, including the quick return through all seven circuits.
const route=[
  [0,null,'home'],
  [7,'Enter','browse','azur'],
  [15,'ArrowDown','browse','summit'],
  [22,'ArrowDown','browse','dune'],
  [29,'ArrowDown','browse','canyon'],
  [40,'ArrowDown','browse','fjord'],
  [48,'ArrowDown','browse','orbit'],
  [58,'g','car','orbit'],
  [63,'ArrowDown','car','orbit'],
  [67,'ArrowRight','car','orbit'],
  [75,'Escape','browse','orbit'],
  [81,'ArrowDown','browse','dive'],
  [93,'Enter','ready','dive'],
  [100,'g','car','dive'],
  [106,'Escape','ready','dive'],
  [111,'Escape','browse','dive'],
  [116,'ArrowUp','browse','orbit'],
  [118,'ArrowUp','browse','fjord'],
  [120,'ArrowUp','browse','canyon'],
  [122,'ArrowUp','browse','dune'],
  [124,'ArrowUp','browse','summit'],
  [126,'ArrowUp','browse','azur'],
  [134,'Escape','home']
]
const at=tick=>Math.round(tick*fps/12)
const entries=new Map(route.map(([t,key,phase,course])=>[at(t),{key,phase,course}]))
const count=at(142)
const browser=await chromium.launch({executablePath:CHROME,args:[
  '--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-dev-shm-usage'
]})
const errors=[]
try{
  const page=await browser.newPage({offline:true,userAgent:'Chrome/156.0.0 Electron/45.7.0',
    viewport:{width,height},reducedMotion:OS_MOTION})
  page.setDefaultTimeout(180000)
  // Hold compositor animations from their first instant. On SwiftShader
  // a 150 ms fade could otherwise finish between a keydown and the next draw.
  const cdp=await page.context().newCDPSession(page)
  await cdp.send('Animation.enable')
  await cdp.send('Animation.setPlaybackRate',{playbackRate:0})
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(-500))})
  await page.addInitScript(({settings,fps})=>{
    localStorage.setItem('riviera-08',JSON.stringify({settings}))
    const next=requestAnimationFrame.bind(window),wall=performance.now.bind(performance)
    const callbacks=new Map(),started=new WeakMap()
    let time=1000,id=0
    performance.now=()=>time
    window.requestAnimationFrame=fn=>{callbacks.set(++id,fn);return id}
    window.cancelAnimationFrame=token=>callbacks.delete(token)
    window.advanceMenu=()=>new Promise((resolve,reject)=>next(()=>{
      try{
        time+=1000/fps
        const start=wall(),queue=[...callbacks.values()]
        callbacks.clear()
        for(const fn of queue)fn(time)
        const draw=wall()-start
        // Keep the real CSS easing in step with WebGL on a slow renderer.
        for(const a of document.getAnimations()){
          if(!started.has(a)){a.pause();started.set(a,time)}
          a.currentTime=time-started.get(a)
        }
        const panel=document.querySelector('#panel')
        const phase=panel.matches('.venues')?(panel.hasAttribute('data-ready')?'ready':'browse'):panel.className
        const active=document.querySelector('#choices .active')?.textContent
        next(()=>resolve({phase,active,course:panel.dataset.course,live:panel.dataset.live,
          loading:!document.querySelector('#loading').hidden,drawMs:draw,turnMs:wall()-start}))
      }catch(e){reject(e)}
    }))
  },{settings,fps})
  await page.route('http://localhost/menu-motion',r=>r.fulfill({body:html,contentType:'text/html'}))
  await page.goto('http://localhost/menu-motion')
  await page.evaluate(()=>document.fonts.ready)
  const step=async()=>{
    const data=await page.evaluate(()=>advanceMenu())
    assert.deepEqual(errors,[])
    assert.equal(data.loading,false,'Loading screen interrupted the menu')
    return data
  }
  report.boot=await step()
  assert.equal(report.boot.phase,'home')
  assert.equal(await page.getAttribute('html','data-menu-motion'),still?'reduced':'full')
  const first=performance.now()
  let current
  for(let i=0;i<count;i++){
    const action=entries.get(i)
    if(action)current=action
    const key=action?.key,{phase,course}=current
    const start=performance.now()
    if(key)await page.keyboard.press(key)
    const inputMs=performance.now()-start
    const data=await step()
    const stepMs=performance.now()-start
    report.frames.push({frame:i,key,inputMs,stepMs,...data})
    if(action)console.log(i,key,data.phase,data.course,data.active,Math.round(stepMs)+' ms')
    assert.equal(data.phase,phase,'Unexpected menu at frame '+i)
    assert.equal(data.course,course,'Circuit changed at frame '+i)
    if(course){
      assert.ok(data.live,'Static image at frame '+i)
      // Each deliberate selection must settle. The rapid return can
      // change direction again before a previous blend has finished.
      if(entries.has(i+1)&&(i<at(116)||i>=at(126)))assert.ok(data.live.startsWith(course+'-'),data.live)
    }
    if(report.video)await page.screenshot({path:join(OUT,String(i).padStart(4,'0')+'.png')})
  }
  report.elapsedMs=performance.now()-first
  report.after=await page.evaluate(()=>{
    const gl=document.querySelector('#world').getContext('webgl2')
    return {lost:gl.isContextLost(),error:gl.getError(),
      livery:JSON.parse(localStorage.getItem('riviera-08')).settings.livery,last:localStorage.getItem('riviera-last-race')}
  })
  assert.deepEqual(report.after,{lost:false,error:0,livery:4,last:null})
  assert.deepEqual(errors,[])
}finally{await browser.close()}

report.seconds=count/fps
report.worstSteps=report.frames.slice().sort((a,b)=>b.stepMs-a.stepMs).slice(0,5)
writeFileSync(join(OUT,'report.json'),JSON.stringify(report,null,2)+'\n')
console.log(count+' frames, '+report.seconds.toFixed(2)+' seconds. Slowest steps, excluding capture')
console.table(report.worstSteps.map(({frame,key,course,stepMs})=>({frame,key,course,ms:Math.round(stepMs)})))
if(report.video)execFileSync('ffmpeg',['-v','error','-y','-framerate',FPS,'-i',join(OUT,'%04d.png'),
  '-frames:v',String(count),'-c:v','libx264','-crf','15','-pix_fmt','yuv420p','-movflags','+faststart',
  join(OUT,'menu-motion.mp4')])
