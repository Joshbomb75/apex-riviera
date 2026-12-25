// Run after npm run build. The HUD fixture controls the clock and replaces
// rendering. Exercise the original road meshes separately in the same page.
import {leaveFromPause} from './pause-exit.mjs'
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {bindings} from '../src/keyboard.js'
import {hudGame} from './hud-browser.mjs'

const html=await hudGame(`
import {Scene,Vector3} from 'three';
import {createTrack} from './track.js';
import {releaseScene} from './sceneResources.js';
import {OrbitAudio} from './orbit/audio.js';
import {DiveAudio} from './dive/audio.js';
window.firstTone=async orbital=>{
  // The sealed cabin silences the exterior bus until the first driving
  // update. The whole first 3 must still sound on a slow handoff frame.
  const ctx=new OfflineAudioContext(1,4800,48000);
  const device=window.AudioContext;
  const sound=orbital?new OrbitAudio():new DiveAudio();
  try{
    window.AudioContext=function(){return ctx};
    sound.start();
    sound.update(0,{countdown:3,time:0,player:{}},0,.7);
  }finally{window.AudioContext=device}
  const samples=(await ctx.startRendering()).getChannelData(0);
  return samples.slice(1440,3360).reduce((peak,v)=>Math.max(peak,Math.abs(v)),0);
};
window.quickRestart=async fallback=>{
  const ctx=new OfflineAudioContext(1,12000,48000);
  const audio=new RaceAudio();
  audio.ctx=ctx;
  audio.limiter=audio.output=ctx.createGain();
  audio.output.connect(ctx.destination);
  audio.beep(true);
  const pause=ctx.suspend(.025);
  const render=ctx.startRendering();
  await pause;
  if(fallback)Object.defineProperty(audio.startCue,'cancelAndHoldAtTime',{value:undefined});
  audio.setVolume(0);
  audio.setVolume(.8);
  await ctx.resume();
  const samples=(await render).getChannelData(0);
  const peak=s=>s.reduce((max,v)=>Math.max(max,Math.abs(v)),0);
  return [peak(samples.slice(0,960)),peak(samples.slice(4320))];
};
window.gantry=id=>{
  const scene=new Scene(),track=createTrack(scene,id);
  const lamps=scene.children.filter(o=>o.name==='Grid lamp');
  const frames=['SET','3','2','1','GO',''].map(beat=>{
    track.setLights(beat);
    return lamps.map(o=>o.material.color.getHex());
  });
  // Inspect the real wet mesh as well as the grid. A change of light
  // density must neither move a bridge nor leave a pool under a missing LED.
  track.setWet(true);
  const {length,lampOffset,lampSpacing,sample}=track;
  const banks={azur:77,summit:121,dune:157}[id];
  const original={azur:153,summit:242,dune:314}[id];
  const check=(ok,label)=>{if(!ok)throw Error(id+' '+label)};
  const mesh=name=>scene.getObjectByName(name);
  const near=(a,b)=>Math.abs(a-b)<1e-6;
  check(near(lampOffset,length/original*.19)&&near(lampSpacing*banks,length),'lamp origin or lap seam');
  for(const name of ['Asphalt','Edge lines & kerbs']){
    const shader={vertexShader:'',fragmentShader:'',uniforms:{}};
    mesh(name).material.onBeforeCompile(shader);
    const {spacing,originS}=shader.uniforms;
    check(spacing.value===lampSpacing&&originS.value===lampOffset,'reflection spacing');
  }
  const halo=mesh('Floodlight halos').geometry.attributes.centre;
  const rain=mesh('Rain in floodlights').geometry.attributes.source;
  const led=mesh('Floodlight panels').geometry.attributes.position;
  check(halo.count===2*banks&&rain.count===halo.count&&led.count===12*halo.count,'lamp count');
  const vertex=(a,i)=>new Vector3().fromBufferAttribute(a,i);
  for(let i=0;i<halo.count;i++){
    const {pos,right,up}=sample(lampOffset+Math.floor(i/2)*lampSpacing);
    pos.addScaledVector(right,i%2?5.35:-5.35).addScaledVector(up,8.6);
    const middle=vertex(led,i*12+4).lerp(vertex(led,i*12+6),.5);
    for(const v of [middle,vertex(halo,i),vertex(rain,i)])
      check(pos.distanceTo(v)<.001,'bank '+i+' out of alignment');
  }
  // Fixed stations measured on 4.13.0, in metres. Check the front
  // and back sign faces together so a sign-width change is harmless.
  const stations={
    azur:[85,632,1335,2064],
    summit:[85,1097.35858,2257.67881,3322.89082,4140.82146],
    dune:[85,1437.27224,2918.40891,4285.61199,5367.98109]
  }[id];
  const signs=mesh('Circuit signage').geometry.attributes.position;
  check(signs.count===stations.length*8,'missing bridge');
  for(const [i,s] of stations.entries()){
    const {pos,up}=sample(s);
    const center=new Vector3();
    for(let j=0;j<8;j++)center.add(vertex(signs,8*i+j));
    check(center.multiplyScalar(1/8).distanceTo(pos.addScaledVector(up,7.83))<.001,'moved bridge '+i);
    const gap=s-lampOffset;
    check(Math.abs(gap-Math.round(gap/lampSpacing)*lampSpacing)>5,'bridge clearance '+i);
  }
  track.setWet(false);
  check(!mesh('Floodlights').visible,'daylight floodlights');
  releaseScene(scene);
  return frames;
};
window.startClock=()=>{
  const s=flight.active?window.gridRace:session;
  return {left:s.countdown,time:(s.race??s).time,mode};
};
window.slowStarts=()=>{
  // Single real loop calls, deliberately slower than the driving frame cap.
  // Alternating 10 and 4 FPS used to stretch only the second beat.
  const frames=ms=>{for(let t=0;t<1000;t+=ms)window.nextFrame(last+ms)};
  if(mode==='drive')frames(100);
  const beat=()=>document.getElementById('count').textContent;
  const result=[beat()];
  for(const ms of [100,250,200]){
    frames(ms);
    result.push(beat());
  }
  return result;
};
`)

const names=['Port Azur','Col du Vent','Sirocco Park','Canyon Flight','Frostfjord','Earthrise','Borealis Sound']
const sizes=[[800,540],[1280,720],[1680,720],[2560,1440],[800,450],[1024,768],[3440,1440]]
const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',args:['--no-sandbox']})
try{
  const page=await browser.newPage({offline:true})
  const errors=[]
  page.on('pageerror',e=>{errors.push(e.message);console.error(e)})
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  await page.route('http://localhost/grid',r=>r.fulfill({contentType:'text/html',body:html}))
  const keys=Object.fromEntries(bindings.map(([,code])=>[code,code]))
  await page.addInitScript(map=>{
    const settings={volume:100,music:0,films:true,hud:true,wet:true,telemetry:true,coach:true,quality:0,preset:0,profileResolved:true}
    localStorage.setItem('riviera-08',JSON.stringify({settings}))
    localStorage.setItem('riviera-keys-10',JSON.stringify({...map,KeyW:'Numpad7'}))
    const start=OscillatorNode.prototype.start
    window.tones=[]
    OscillatorNode.prototype.start=function(...args){
      if([740,1280].includes(this.frequency.value))window.tones.push(this.frequency.value)
      return start.apply(this,args)
    }
  },keys)
  await page.goto('http://localhost/grid')
  await page.evaluate(()=>document.fonts.ready)
  const mode=id=>page.waitForFunction(id=>window.currentMode?.()===id,id)
  const click=prefix=>page.evaluate(prefix=>{
    const target=[...document.querySelectorAll('#choices button')].find(b=>!b.disabled&&b.textContent.startsWith(prefix))
    if(!target)throw Error(prefix+' missing from '+window.currentMode())
    target.click()
  },prefix)
  const back=()=>page.keyboard.press('Escape')
  const clear=()=>page.evaluate(()=>window.tones.length=0)
  const hidden=()=>page.locator('#signals').isHidden()
  await mode('home')
  for(const orbit of [true,false]){
    assert.ok(await page.evaluate(o=>window.firstTone(o),orbit)>.08,'missing first tone on sealed grid')
  }
  for(const fallback of [false,true]){
    const [tone,tail]=await page.evaluate(f=>window.quickRestart(f),fallback)
    assert.ok(tone>.1&&tail<.001,'stale green tone on rapid restart')
  }
  for(const id of ['azur','summit','dune']){
    const lamps=await page.evaluate(id=>window.gantry(id),id)
    assert.deepEqual(lamps,[0x202733,0xff1717,0xff1717,0xffd629,0x2bff72,0x202733].map(v=>Array(10).fill(v)))
  }
  const scan=(hz,frames,hud,muted)=>page.evaluate(({hz,frames,hud,muted})=>{
    const by=id=>document.getElementById(id)
    const panel=by('signals')
    const visible=el=>!!el.getClientRects().length
    const insist=(ok,reason)=>{if(!ok)throw Error(reason+' at '+JSON.stringify(window.startClock()))}
    const colours={'3':'rgb(255, 81, 75)','2':'rgb(255, 81, 75)','1':'rgb(255, 218, 50)',GO:'rgb(67, 246, 140)'}
    const beats=[]
    let box
    for(let n=0;n<=frames;n++){
      if(n)window.advance(1/hz)
      const {mode,left,time}=window.startClock()
      const road=mode==='drive'
      insist(road||mode==='sky','left driving mode')
      // The road grid remains locked for the positive residue on tick 474.
      const ticks=Math.round(120*left)+Number(road)
      const expected=left<=0?(time<.72?'GO':''):ticks>360?'SET':String(Math.ceil(ticks/120))
      const beat=visible(panel)?by('count').textContent:''
      insist(beat===expected,'expected '+expected+', saw '+beat)
      if(road)insist(window.drawnLights===expected,'gantry '+window.drawnLights+' at '+beat)
      const tones=muted?[]:[740,740,740,1280].slice(0,beat==='SET'?0:Number(beat)?4-Number(beat):4)
      insist(String(window.tones)===String(tones),'tones '+window.tones+' for '+expected)
      if(beats.at(-1)===beat)continue
      beats.push(beat)
      if(!beat)continue
      const a=panel.getBoundingClientRect(),digits=by('count')
      if(!box)box=a
      insist(box.x===a.x&&box.width===a.width&&box.height===a.height,'signal moved')
      insist(a.top>0&&a.bottom<innerHeight*.22&&Math.abs(a.x+a.width/2-innerWidth/2)<1,'signal position')
      const displays=document.querySelectorAll(':is(#hud,#flightHUD,#orbitHUD,#diveHUD):not([hidden])')
      insist(displays.length===Number(hud),'HUD setting')
      const lamps=Array.from(by('lamps').children)
      insist(lamps.length===5&&lamps.every(visible),'lamps missing')
      for(const lamp of lamps){
        const colour=getComputedStyle(lamp).backgroundColor
        insist(colour===(colours[beat]??'rgb(37, 53, 74)'),'lamp mismatch '+colour)
        if(beat!=='SET')insist(getComputedStyle(digits).color===colour&&parseFloat(getComputedStyle(digits).fontSize)>=46,'numeral mismatch')
      }
      const hint=by('hint')
      insist(hint.textContent==='Hold Numpad7'+(beat==='GO'?'':' to launch'),'wrong key')
      insist(hint.clientHeight<parseFloat(getComputedStyle(hint).fontSize)*1.4,'prompt wrapped')
      for(const node of document.querySelectorAll('#position,#clock,#coach,#toast,.racePlace,.raceClock,.raceCue,#radio')){
        if(!visible(node))continue
        const b=node.getBoundingClientRect()
        insist(b.right<=a.x||b.x>=a.right||b.y>=a.bottom||b.bottom<=a.y,'collision with '+node.id)
      }
    }
    return {beats,...window.startClock()}
  },{hz,frames,hud,muted})
  for(const [i,name] of names.entries()){
    const road=i<3,pause=road?'pause':'skyPause',live=road?'drive':'sky'
    for(const hz of [30,60]){
      const [width,height]=sizes[(i+(hz===60?3:0))%sizes.length]
      await page.setViewportSize({width,height})
      await clear()
      await click('Race');await click(name);await click('Start Grand Prix');await mode('film')
      assert.ok(await hidden())
      if(hz===30)await page.evaluate(()=>{
        for(let i=0;i<240&&window.currentMode()==='film';i++){
          if(window.tones.length||!document.getElementById('signals').hidden)throw Error('early countdown')
          window.advance(1/30)
        }
      })
      else await page.keyboard.down('Enter')
      await mode(live)
      const initial=await scan(hz,0,true,false)
      assert.equal(initial.left,road?3.95:3)
      assert.equal(initial.time,0)
      const before=await scan(hz,(road?2:1)*hz+3,true,false)
      assert.deepEqual(before.beats,road?['SET','3','2']:['3','2'])
      if(hz===30)await page.evaluate(()=>window.dispatchEvent(new Event('blur')))
      else {await page.keyboard.up('Enter');await back()}
      await mode(pause);assert.ok(await hidden())
      await page.evaluate(()=>window.advance(5))
      await click('Resume');await mode(live)
      const resumed=await scan(hz,0,true,false)
      assert.equal(resumed.left,before.left)
      await page.keyboard.press('h')
      await page.evaluate(()=>window.advance(0))
      const go=await scan(hz,2*hz,false,false)
      assert.deepEqual(go.beats,['2','1','GO'])
      await back();await mode(pause);assert.ok(await hidden())
      await click('Resume');await mode(live)
      assert.equal((await scan(hz,0,false,false)).time,go.time)
      assert.deepEqual((await scan(hz,hz,false,false)).beats,['GO',''])
      await back();await click('Settings');await click('Sound & radio');await click('Master volume')
      await back();await back();await clear()
      await click('Restart');await mode(live)
      const restart=await scan(hz,5*hz,false,true)
      assert.deepEqual(restart.beats,[...(road?['SET']:[]),'3','2','1','GO',''])
      await back();await click('Restart');await mode(live)
      assert.deepEqual(await page.evaluate(()=>window.slowStarts()),['3','2','1','GO'])
      assert.deepEqual(await page.evaluate(()=>window.tones),[])
      await page.keyboard.press('h')
      await back();await click('Settings');await click('Sound & radio');await page.keyboard.press('ArrowLeft')
      await back();await back()
      if(road)await leaveFromPause(page,click,'Main menu')
      else{await leaveFromPause(page,click,'Leave race');await mode('hangar');await back();await back();await back()}
      await mode('home');assert.ok(await hidden())
      assert.deepEqual(errors,[])
      console.log(name,width+'×'+height,hz+' Hz',hz===30?'natural':'skip','tones, pause, HUD off, muted restart')
    }
  }
}finally{await browser.close()}
