// Run from the repository root. BASE may point to an installed 4.11.2
// checkout. Run AUDIO=1 for the Web Audio and vibration comparisons alone.
import {build} from 'esbuild'
import {chromium} from 'playwright-core'
import {mkdirSync,writeFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'

const {BASE,CHROME='/usr/bin/chromium',SHOTS='dist/impact',AUDIO}=process.env
const browser=await chromium.launch({executablePath:CHROME,args:['--no-sandbox','--disable-dev-shm-usage',
  '--use-angle=swiftshader','--enable-unsafe-swiftshader']})
const all={}
try{
  for(const [buildName,resolveDir] of [['4.11.2',BASE],['4.11.3',process.cwd()]]){
    if(!resolveDir)continue
    const bundle=await build({write:false,bundle:true,stdin:{resolveDir,contents:`
      import {OrbitRace} from './src/orbit/race.js'
      import {DiveRace} from './src/dive/race.js'
      import {OrbitAudio} from './src/orbit/audio.js'
      import {DiveAudio} from './src/dive/audio.js'
      import {CanyonRace} from './src/flight/race.js'
      import {resetTyres} from './src/tyres.js'
      import {FlightReplay} from './src/flight/replay.js'
      import {EventRumble} from './src/flight/rumble.js'
      import {FlightAudio} from './src/flight/audio.js'
      import {RaceAudio} from './src/audio.js'
      import {createFlightGraphics} from './src/flight/render.js'
      import {applyProfile,profiles} from './src/profile.js'

      const canvas=document.querySelector('canvas')
      const settings={course:'canyon',wet:false,scale:1,halo:0,motion:0,fov:63,blur:.65,tear:0,dirt:false,chassis:0,livery:0}
      applyProfile(settings,profiles[0])
      const g=${AUDIO==='1'}?null:createFlightGraphics(canvas,settings)
      window.ready=g?.prepare()
      let tape

      function offline(length){
        const ctx=new OfflineAudioContext(2,length,48000)
        window.AudioContext=function(){return ctx}
        return ctx
      }

      function unpack(samples){
        const out=new Int16Array(samples.length*2)
        const rms=[]
        let peak=0,pcm=''
        for(let i=0;i<2;i++){
          let energy=0
          samples.getChannelData(i).forEach((v,j)=>{
            energy+=v*v
            peak=Math.max(peak,Math.abs(v))
            out[j*2+i]=Math.round(v*32767)
          })
          rms.push(Math.sqrt(energy/samples.length))
        }
        const bytes=new Uint8Array(out.buffer)
        for(let i=0;i<bytes.length;i+=4096)pcm+=String.fromCharCode(...bytes.subarray(i,i+4096))
        return {pcm:btoa(pcm),peak,rms}
      }

      // Identical starts in both builds. One second of ordinary 120 Hz
      // gameplay. Only the driver has prescribed controls after the start.
      window.play=async name=>{
        const race=new CanyonRace({assist:false,solo:name!=='side'})
        race.countdown=0
        const wall=race.route.width*.5-1.05
        function place(i,x,heading,speed,s=12){
          const c=race.cars[i],d=race.road.cars[i]
          Object.assign(c,{s,x,speed,gear:speed<22?1:4,heading})
          Object.assign(d,{s,x,speed,gear:c.gear,heading,yaw:heading})
          resetTyres(d)
        }
        if(name==='square')place(0,1.5,Math.PI/2,20)
        else if(name==='brush')place(0,wall-.255,.016,58)
        else{
          place(0,.95,-.1,50)
          place(1,-3,0,47,13.5)
          for(const c of race.cars.slice(2))c.finishTime=0
        }
        tape=new FlightReplay()
        const live=[],pulses=[],knocks=[]
        const pad={index:0,vibrationActuator:{playEffect(_,p){pulses.push([race.time,p.strongMagnitude,p.weakMagnitude])}}}
        const rumble=new EventRumble()
        let seed=91
        Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
        const ctx=offline(48000)
        const audio=new FlightAudio()
        audio.start()
        const knock=audio.mix.knock.bind(audio.mix)
        audio.mix.knock=(...args)=>{knocks.push([race.time,...args]);knock(...args)}
        function tick(i){
          if(i)race.tick(1/120,{steer:name==='brush'&&i>27&&i<=54?-.45:0,throttle:.25,assist:false,manual:true,abs:true,tc:true})
          tape.record(race)
          const cars=race.cars.filter(c=>c.finishTime==null)
          live.push(cars.map(({s,x,heading,speed,impact,impactSide=0,scrape=0,gear})=>({s,x,heading,speed,impact,impactSide,scrape,gear})))
          if(i%2===0){
            rumble.update(pad,race.player,race.time*1000,1)
            audio.update(1/60,race,1,.5,1)
          }
        }
        tick(0)
        let error
        for(let i=1;i<60;i++)ctx.suspend(i/60).then(()=>{
          try{tick(i*2-1);tick(i*2)}catch(e){error=e}
          return ctx.resume()
        })
        const mix=unpack(await ctx.startRendering())
        if(error)throw error
        tick(119);tick(120)
        audio.dispose()

        // Also render the first actual knock on its own. Measure stereo
        // placement through the same bus, reflections, limiter and gain.
        const iso=offline(14400),isolated=new RaceAudio()
        isolated.start();isolated.setVolume(.5)
        if(knocks.length)isolated.knock(...knocks[0].slice(1))
        const hit=unpack(await iso.startRendering())
        isolated.dispose()

        // The real replay frame is a stable object, shared across draws.
        // A muted seek into the tail must never produce another impact.
        const schedules=[]
        offline(48000)
        const sound=new FlightAudio()
        sound.start()
        for(const rate of [.25,.5,1,2]){
          const frame={},events=[]
          const emit=(...args)=>events.push([frame.time,...args])
          sound.mix.knock=emit
          sound.mute()
          function play(t){
            Object.assign(frame,tape.at(t))
            sound.update(1/60,frame,1,.5,rate)
          }
          for(let i=0;i*rate<60;i++)play(i*rate/60)
          const count=events.length
          const at=live.findIndex(row=>row[0].impact>0)/120
          sound.mute()
          play(at+.02)
          play(at+.02+rate/60)
          sound.mute()
          play(at+.03)
          const resumed=events.length-count
          sound.mute()
          for(let i=0;i*rate<24;i++)play(at-.1+i*rate/60)
          schedules.push({rate,count,resumed,events})
        }
        sound.dispose()
        return {live,pulses,knocks,mix,hit,schedules}
      }

      // Check the complete sound update path across 30 Hz pose boundaries.
      // A change in gear can generate its own knock at the same time as
      // landing. Count the two separately from general road impacts.
      window.landings=()=>{
        const rows=[]
        for(const course of ['canyon','fjord','orbit','dive']){
          const Simulation=course==='orbit'?OrbitRace:course==='dive'?DiveRace:CanyonRace
          const Audio=course==='orbit'?OrbitAudio:course==='dive'?DiveAudio:FlightAudio
          offline(48000)
          const sound=new Audio()
          sound.start()
          const mix=sound.mix,update=mix.update.bind(mix),knock=mix.knock.bind(mix)
          let inside=false,row
          mix.update=(...args)=>{inside=true;update(...args);inside=false}
          mix.knock=(...args)=>{
            if(!inside)row.landing++
            else if(args[0]===.25||args[0]===.18)row.shift++
            else row.road++
            knock(...args)
          }
          for(const wet of [false,true]){
            const race=new Simulation({course,solo:true,wet})
            race.countdown=0
            const tape=new FlightReplay()
            let end
            for(let i=0;i<47*120&&(!end||race.time<end+.15);i++){
              const air=race.player.air
              race.tick(1/120,{throttle:1})
              tape.record(race)
              if(air&&!race.player.air)end=race.time
            }
            if(!end||race.player.resets)throw Error('No clean landing on '+course)
            for(const fps of [30,60,120])for(const rate of [.25,.5,1,2]){
              const frame={}
              row={course,wet,fps,rate,landing:0,shift:0,road:0}
              sound.mute()
              for(let t=end-.095;t<end+.1;t+=rate/fps){
                Object.assign(frame,tape.at(t))
                sound.update(1/fps,frame,1,.5,rate)
              }
              rows.push(row)
            }
          }
          sound.dispose()
        }
        return rows
      }

      window.draw=({t,view,motion})=>{
        settings.motion=motion
        const frame=tape.at(t)
        g.draw(1/12,frame,view)
        return {valid:g.camera.matrixWorld.elements.every(Number.isFinite),
          error:g.renderer.getContext().getError(),triangles:g.renderer.info.render.triangles,
          image:canvas.toDataURL('image/jpeg',.96).split(',')[1]}
      }
      window.finish=()=>g?.dispose()
    `}})
    const page=await browser.newPage({offline:true,viewport:{width:512,height:288}})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(-500))})
    await page.setContent('<canvas></canvas>')
    await page.addScriptTag({content:bundle.outputFiles[0].text})
    await page.evaluate(()=>window.ready)
    const records=all[buildName]={}
    for(const name of ['brush','square','side']){
      const out=SHOTS+'/'+buildName+'/'+name
      mkdirSync(out,{recursive:true})
      const data=records[name]=await page.evaluate(key=>window.play(key),name)
      for(const channel of ['mix','hit']){
        const sound=data[channel]
        assert.ok(sound.peak<1)
        if(channel==='mix')assert.ok(sound.rms.every(level=>level>.005))
        writeFileSync(out+'/'+channel+'.pcm',Buffer.from(sound.pcm,'base64'))
        delete sound.pcm
      }
      writeFileSync(out+'/telemetry.json',JSON.stringify(data,null,2))
      const tick=data.live.findIndex(row=>row[0].impact>0)
      assert.ok(tick>0&&tick<60)
      assert.deepEqual(errors,[])
      console.log(buildName,name,'contact at tick',tick,'knocks',data.knocks,'replay counts',data.schedules.map(row=>row.count))
      if(buildName==='4.11.3'){
        assert.equal(data.knocks.length,1)
        for(const {count,resumed,events} of data.schedules){
          assert.equal(count,1)
          assert.equal(resumed,0)
          assert.equal(events.length,2)
        }
      }
      if(AUDIO==='1')continue
      for(const [label,view] of [['chase',1],['cockpit',0]]){
        for(let i=0;i<12;i++)for(const motion of [0,1]){
          const {image,error,triangles,valid}=await page.evaluate(args=>window.draw(args),{t:i/12,view,motion})
          assert.ok(valid&&triangles>0&&image.length>5000)
          assert.equal(error,0)
          assert.deepEqual(errors,[])
          writeFileSync(out+'/'+label+'-'+motion+'-'+String(i).padStart(2,'0')+'.jpg',Buffer.from(image,'base64'))
        }
      }
      const views=['chase-0','chase-1','cockpit-0','cockpit-1']
      const labels=views.map((v,i)=>'['+i+':v]drawtext=text='+(v.endsWith('0')?'Off':'Full')+
        ':x=12:y=12:fontcolor=white:fontsize=16:box=1:boxcolor=black@0.65[p'+i+']').join(';')
      execFileSync('ffmpeg',['-loglevel','error','-y','-filter_complex_threads','1',
        ...views.flatMap(v=>['-framerate','12','-i',v+'-%02d.jpg']),
        '-f','s16le','-ar','48000','-ac','2','-i','mix.pcm','-filter_complex',
        labels+';[p0][p1][p2][p3]xstack=inputs=4:layout=0_0|w0_0|0_h0|w0_h0[v]',
        '-map','[v]','-map','4:a','-c:v','libx264','-threads','1','-crf','17','-pix_fmt','yuv420p','-c:a','aac',
        '-movflags','+faststart',name+'.mp4'],{cwd:out})
    }
    const landings=await page.evaluate(()=>window.landings())
    writeFileSync(SHOTS+'/'+buildName+'/landings.json',JSON.stringify(landings,null,2))
    assert.equal(landings.length,96)
    console.log(buildName,'clean landing passes with an extra knock',landings.filter(row=>row.road).length)
    if(buildName==='4.11.3')for(const row of landings){
      assert.equal(row.road,0)
      if(row.course==='canyon'||row.course==='fjord')assert.equal(row.landing,1)
    }
    assert.deepEqual(errors,[])
    await page.evaluate(()=>window.finish())
    await page.close()
  }
  const {brush,square,side}=all['4.11.3']
  const level=d=>Math.hypot(...d.hit.rms)
  assert.ok(level(square)>level(side)&&level(side)>level(brush))
  assert.ok(brush.hit.rms[1]>brush.hit.rms[0]*2&&side.hit.rms[0]>side.hit.rms[1]*2)
  assert.ok(Math.abs(square.hit.rms[1]-square.hit.rms[0])<.002)
  assert.ok(brush.live[28][0].speed>brush.live[27][0].speed*.98)
  assert.ok(square.live[35][0].speed<.01)
  assert.ok(side.live[40][0].impactSide<-.9&&side.live[40][1].impactSide>.9)
  if(BASE)for(const name of ['brush','square','side']){
    assert.deepEqual(all['4.11.2'][name].live[0],all['4.11.3'][name].live[0])
  }
}finally{await browser.close()}
