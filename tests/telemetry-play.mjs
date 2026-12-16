// Exercise the seven real race loops, menus, input router and HUD in Chromium.
// Only drawing and frame scheduling are replaced. No driver state is injected.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {build} from 'esbuild'
import {chromium} from 'playwright-core'

const read=file=>readFileSync(file,'utf8')
const main=read('src/main.js').replaceAll('requestAnimationFrame(loop)','window.nextFrame=loop')
const clock=`
let sampledTime=performance.now();
performance.now=()=>sampledTime;
window.currentMode=()=>mode;
window.advance=(frames,button,until)=>{
  window.padButton=button;
  for(let i=0;i<frames;i++){
    sampledTime=last+125;
    window.nextFrame(sampledTime);
    const p=window.eventRace?.player;
    if(until==='gate'&&p?.air&&p.gates>0||until==='land'&&p&&!p.air)break;
  }
};
window.driveState=()=>{
  const road=mode==='drive',race=road?session.race:window.eventRace;
  const car=(road?race:race.road).cars[0],p=road?car:race.player;
  return {clock:race.time,air:!!p.air,gates:p.gates,resets:road?Number(race.recoveryTime!=null):p.resets,
    pressure:car.pressure,water:Math.round(25*car.water.reduce((a,b)=>a+b,0)),
    vertical:p.vertical,height:p.y,depth:p.depth,vz:p.vz,reverse:p.waterReverse,
    loads:car.loads.map(v=>(v*.001).toFixed(1)),temps:car.temps.map(Math.round),
    wear:car.wear.map(v=>Math.round(v*100)),brakes:car.brakeTemp?.map(Math.round)};
};
`
const bundle=await build({stdin:{contents:main+clock,resolveDir:process.cwd()+'/src'},bundle:true,write:false,
  plugins:[{name:'headless-graphics',setup(builder){
    builder.onLoad({filter:/[\\/]src[\\/]graphics\.js$/},()=>({contents:`
      import {createTrack} from './track.js';
      export function createGraphics(canvas,settings){
        const track=createTrack(null,settings.venue);
        track.setLights=()=>{};
        return {renderer:{domElement:canvas},track,draw(){},updateSettings(){},dispose(){}};
      }`}))
    builder.onLoad({filter:/[\\/](flight|orbit|dive)[\\/]render\.js$/},()=>({contents:`
      export {createFlightGraphics as createOrbitGraphics,createFlightGraphics as createDiveGraphics};
      export function createFlightGraphics(canvas){
        return {renderer:{getContext:()=>null,domElement:canvas},draw(dt,race){
          if(!race.replay)window.eventRace=race;
        },dispose(){window.eventRace=null}};
      }`}))
  }}]})
const css=['style','flight/event','lab/lab','orbit/hud','dive/hud','raceMenu','raceHud'].map(n=>read('src/'+n+'.css'))
for(const [name,weight,style='normal'] of [['barlow',500],['barlow',700],['barlow',900,'italic'],['barlow-condensed',600],['barlow-condensed',700,'italic']]){
  const data=readFileSync('node_modules/@fontsource/'+name+'/files/'+name+'-latin-'+weight+'-'+style+'.woff2','base64')
  css.push('@font-face{font-family:'+name+';font-weight:'+weight+';font-style:'+style+';src:url(data:font/woff2;base64,'+data+')}')
}
const html=read('src/index.html').replace(/<meta http-equiv=.*?>/,'')
  .replace('<!--style-->',()=>'<style>'+css.join('\n')+'</style>')
  .replace('<!--bundle-->',()=>'<script>'+bundle.outputFiles[0].text+'</script>')

function inspect(){
  const panel=document.querySelector('#grip'),rect=panel.getBoundingClientRect()
  const visible=node=>!!node?.getClientRects().length
  const text=selector=>[...panel.querySelectorAll(selector)].map(el=>el.textContent)
  const collisions=[]
  for(const el of panel.parentElement.querySelectorAll('#clock,.raceClock,.raceCue,.raceReadout,.raceMap,#diveDelta')){
    if(!visible(el))continue
    const box=el.getBoundingClientRect()
    if(rect.right>box.left&&rect.left<box.right&&rect.bottom>box.top&&rect.top<box.bottom)
      collisions.push(el.id||el.className)
  }
  return {...window.driveState(),count:document.querySelectorAll('#grip').length,
    host:panel.parentElement.id,mode:panel.dataset.mode,visible:visible(panel),text:panel.innerText,
    tyres:visible(panel.querySelector('#rubber')),unloaded:visible(panel.querySelector('#offGround')),
    cold:text('#coldPressure')[0],surface:text('#roadReadout')[0],values:text('#rubber b'),
    rotors:visible(panel.querySelector('#rotors')),discs:text('#rotors span'),
    instruments:Object.fromEntries([...panel.querySelectorAll('#offGround dt')].map(label=>
      [label.textContent,label.nextElementSibling.textContent])),
    heat:text('#rubber em'),used:text('#rubber i'),collisions,
    inside:rect.x>=0&&rect.y>=0&&rect.right<=innerWidth+.1&&rect.bottom<=innerHeight+.1}
}

const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',args:['--no-sandbox']})
try{
  const page=await browser.newPage({viewport:{width:1280,height:720}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  page.setDefaultTimeout(10000)
  await page.route('**/*',route=>route.fulfill({contentType:'text/html',body:html}))
  await page.addInitScript(()=>{
    if(!localStorage.getItem('riviera-08')){
      const settings={pressure:26,films:false,view:1,volume:0,radio:false,assist:true,profileResolved:true}
      localStorage.setItem('riviera-08',JSON.stringify({settings}))
    }
    navigator.getGamepads=()=>[{id:'Telemetry pad',mapping:'standard',index:0,connected:true,axes:[0,0,0,0],
      buttons:Array.from({length:17},(_,i)=>({pressed:window.padButton===i,value:+(window.padButton===i)}))}]
  })
  const advance=(frames=1,button=-1,until)=>page.evaluate(args=>window.advance(...args),[frames,button,until])
  const mode=name=>page.waitForFunction(n=>window.currentMode?.()===n,name)
  const click=prefix=>page.evaluate(prefix=>{
    const button=[...document.querySelectorAll('#choices button')].find(el=>el.textContent.startsWith(prefix))
    if(!button)throw Error('Missing '+prefix+' in '+window.currentMode())
    button.click()
  },prefix)
  const key=k=>page.keyboard.press(k)
  const shown=()=>page.locator('#grip').isVisible()
  const saved=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('riviera-08')).settings.telemetry)
  await page.goto('http://localhost/telemetry')
  const courses=['Port Azur','Col du Vent','Sirocco Park','Canyon Flight','Frostfjord','Earthrise','Borealis Sound']
  for(const [i,name] of courses.entries()){
    const kind=['','','','flight','flight','orbit','dive'][i],road=!kind
    const live=road?'drive':'sky',paused=road?'pause':'skyPause'
    const check=async(air=false)=>{
      const s=await page.evaluate(inspect)
      assert.equal(s.count,1,name)
      assert.equal(s.visible,true,name)
      assert.equal(s.host,road?'hud':kind+'HUD',name)
      assert.equal(s.air,air,name)
      assert.equal(s.mode,air?kind:'road',name)
      assert.equal(s.inside,true,name)
      assert.deepEqual(s.collisions,[],name+' '+s.mode)
      assert.doesNotMatch(s.text,/NaN|Infinity|undefined|null/)
      assert.equal(s.tyres,!air,name)
      assert.equal(s.unloaded,air,name)
      if(air){
        assert.match(s.text,/Tyres unloaded/i)
        const fixed=n=>(Math.round(n*10)/10).toFixed(1)
        const label=kind==='dive'?'Depth':kind==='orbit'?'Above deck':'Height'
        assert.equal(s.instruments[label],fixed(kind==='dive'?s.depth:s.height)+' m')
        assert.equal(s.instruments.Vertical,fixed(s.vertical)+' m/s')
      }else{
        assert.equal(s.pressure,26,name)
        assert.match(s.cold,/Cold.*26.*psi/i)
        assert.deepEqual(s.values,s.loads,name+' contact loads')
        assert.deepEqual(s.heat,s.temps.map(t=>t+'°'),name+' tyre temperature')
        assert.deepEqual(s.used,s.wear.map(w=>w+'%'),name+' tyre wear')
        assert.ok(s.surface.startsWith(s.water?'Water '+s.water+'%':'Dry'),name+' tyre film')
        assert.equal(s.rotors,road,name+' show only simulated discs')
        if(road)assert.deepEqual(s.discs,s.brakes.map(n=>n+'°'))
      }
      return s
    }
    const toggle=async air=>{
      // A held D-pad edge changes the preference once. T restores the panel.
      await advance(3,13)
      assert.equal(await shown(),false,name+' D-pad down')
      assert.equal(await saved(),false)
      await advance()
      await key('t');await advance()
      assert.equal(await saved(),true)
      await check(air)
    }
    await mode('home');await click('Race');await click(name);await click('Start Grand Prix');await mode(live)
    await page.keyboard.down('w');await advance(48)
    if(i===0){
      assert.equal(await shown(),false)
      await key('t');await advance()
    }
    await check()
    await toggle(false)
    await key('h');await advance()
    assert.equal(await shown(),false)
    await key('t');await advance()
    await check()
    if(!road){
      await advance(200,-1,'gate')
      const crossing=await check(true)
      assert.ok(crossing.gates>0&&crossing.resets===0,name)
      await toggle(true)
    }
    await page.keyboard.up('w')
    if(kind==='dive'){
      // The speedometer is unsigned. Telemetry must distinguish reverse
      // thrust from forward motion, even in the same channel and gear.
      await page.keyboard.down('s');await advance(40)
      assert.equal((await check(true)).instruments.Stopped,'0.0 m/s')
      await page.keyboard.up('s');await advance(2)
      await page.keyboard.down('s');await advance(16)
      const backing=await check(true)
      assert.ok(backing.reverse&&backing.vz>0)
      assert.equal(backing.instruments.Reverse,backing.vz.toFixed(1)+' m/s')
      await page.keyboard.up('s')
    }
    const time=(await check(!road)).clock
    await key('Escape');await mode(paused)
    assert.equal(await shown(),false,name+' pause')
    await click('Instant replay');await mode(road?'film':'skyReplay')
    await advance();await key('t');await advance(2,13);await advance()
    assert.equal(await shown(),false,name+' replay')
    assert.equal(await saved(),true)
    await key('Escape');await mode(paused)
    await click('Resume');await mode(live)
    assert.equal((await page.evaluate(()=>window.driveState())).clock,time)
    await page.keyboard.down('w');await advance()
    await check(!road)
    await key('r');await advance()
    const recovered=await check(!road)
    assert.equal(recovered.resets,1,name+' reset')
    if(!road){
      await advance(360,-1,'land');await advance()
      const landed=await check()
      assert.equal(landed.resets,1,name+' landing after recovery')
    }
    await page.keyboard.up('w')
    if(i%2){await key('t');await advance();assert.equal(await shown(),false)}
    await key('Escape');await click('Restart');await mode(live);await advance(40)
    if(i%2){assert.equal(await shown(),false);await key('t');await advance()}
    assert.equal((await check()).resets,0,name+' restart')
    await key('Escape');await mode(paused)
    if(road)await click('Main menu')
    else{
      await click('Leave race');await mode('hangar')
      await key('Escape');await mode('venues')
      await key('Escape');await key('Escape')
    }
    await mode('home')
    assert.equal(await shown(),false)
    assert.deepEqual(errors,[])
    if(i===1)await page.reload()
    console.log('Telemetry passed · '+name)
  }
}finally{await browser.close()}
