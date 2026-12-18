// Stress the real selector in isolation. Only the Home/race renderer is
// replaced. Capture the actual car, camera and sampled GPU texture during
// render. menu-live.mjs also drives the unmodified packaged HTML.
import {gameHtml} from './browser-renderer.mjs';
import {chromium} from 'playwright-core';
import {readFileSync,writeFileSync,readdirSync,mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';
import {join} from 'node:path';

const {CHROME='/usr/bin/chromium',OUT='dist/preview',CYCLES='1',WIDTH='960',STRESS_WIDTH=WIDTH,PRESETS='0,8'}=process.env;
const width=Number(WIDTH),height=Math.round(width*9/16);
const out=OUT;
mkdirSync(out,{recursive:true});
const source=path=>'data:image/jpeg;base64,'+readFileSync(path,'base64');
const images=Object.fromEntries(readdirSync('media/preview').filter(f=>f.endsWith('.jpg')).map(f=>
  [f.slice(0,-4),source('media/preview/'+f)]));
assert.equal(Object.keys(images).length,16);
const road=`
  import * as T from 'three';
  import {createTrack} from './track.js';
  import {circuitPreview} from './circuitPreview.js';
  import {pixelRatio} from './profile.js';
  export function createGraphics(canvas,s){
    const renderer=new T.WebGLRenderer({canvas,antialias:true});
    renderer.setPixelRatio(pixelRatio(s,innerWidth,innerHeight,devicePixelRatio));
    renderer.setSize(innerWidth,innerHeight,false);
    renderer.toneMapping=T.ACESFilmicToneMapping;
    renderer.toneMappingExposure=1.08;
    renderer.info.autoReset=false;
    // Reserve a synthetic grid key so every real circuit exercises
    // its plate while Home and cleanup take the normal game paths.
    const preview=circuitPreview(renderer,new T.Scene(),s,()=>'home-dry');
    const track=createTrack(null,s.venue);
    track.setLights=()=>{};
    const render=renderer.render.bind(renderer);
    const cars=new WeakMap();
    let picker;
    window.geometryIds=()=>{
      const ids=new Set();
      picker.traverse(o=>{if(o.geometry)ids.add(o.geometry.id)});
      return [...ids].sort((a,b)=>a-b);
    };
    renderer.render=(scene,camera)=>{
      render(scene,camera);
      const plane=scene.children.find(o=>o.renderOrder===-100);
      if(!plane)return;
      picker=scene;
      const car=scene.children.flatMap(group=>group.children).find(o=>o.visible&&o.userData.livery);
      if(!cars.has(car)){
        const kit=car.getObjectByName('Lift hydraulics')?'flight':
          car.getObjectByName('Orbital flight kit')?'orbit':car.getObjectByName('Pump yoke')?'dive':'road';
        cars.set(car,{kit,body:car.name,paint:car.userData.livery,uuid:car.uuid});
      }
      window.view={...cars.get(car),camera:camera.uuid,position:camera.position.toArray(),
        angle:camera.quaternion.toArray(),fov:camera.fov,
        weights:Array.from(plane.material.uniforms.weights.value),
        plate:plane.material.uniforms.image.value?.image?.dataset.key};
    };
    const gl=renderer.getContext();
    window.inspectFrame=()=>{
      gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4));
      return {...renderer.info.memory,error:gl.getError(),lost:gl.isContextLost()};
    };
    window.sizeForStress=width=>renderer.setSize(width,Math.round(width*innerHeight/innerWidth),false);
    window.releaseProbe=()=>{picker=null};
    // Start racing directly from Home, without a selector draw to submit
    // speculative shader links. Observe the real driver calls even on
    // software renderers that tolerate a link and delete in the same batch.
    window.unseenPreview=()=>{
      const link=gl.linkProgram,flush=gl.flush,remove=gl.deleteProgram;
      let linked=0,deleted=0,early=0;
      const warm=new Set(),pending=new Set();
      gl.linkProgram=function(p){
        link.call(this,p);
        linked++;
        warm.add(p);
        pending.add(p);
      };
      gl.flush=function(){
        flush.call(this);
        pending.clear();
      };
      gl.deleteProgram=function(p){
        if(pending.has(p))early++;
        if(warm.has(p))deleted++;
        remove.call(this,p);
      };
      preview.warm('azur','dry');
      window.retirePreview=()=>{
        preview.clear();
        gl.linkProgram=link;gl.flush=flush;gl.deleteProgram=remove;
        return {linked,deleted,early,...inspectFrame()};
      };
    };
    return {track,renderer,preview,draw(){},updateSettings(){},dispose(){},changeCar(){}};
  }
`
const html=await gameHtml({road,probe:'window.elapsed=()=>clock;',
  minify:true,define:{RIVIERA_BACKDROPS:JSON.stringify(images)}});
const browser=await chromium.launch({executablePath:CHROME,args:['--no-sandbox','--disable-accelerated-2d-canvas','--enable-unsafe-swiftshader',
  '--use-angle=swiftshader','--disable-dev-shm-usage']});
const ids=['azur','summit','dune','canyon','fjord','orbit','dive'];
const configs=['road','road','road','flight','flight','orbit','dive'];
try{
  for(const preset of PRESETS.split(',').map(Number)){
    const page=await browser.newPage({offline:true,viewport:{width,height}});
    page.setDefaultTimeout(180000);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{if(['error','warning'].includes(m.type())&&!m.text().includes('GPU stall'))errors.push(m.text().slice(-700))});
    const session=await page.context().newCDPSession(page);
    const heap=async()=>{
      await session.send('HeapProfiler.collectGarbage');
      return (await session.send('Runtime.getHeapUsage')).usedSize;
    };
    await page.addInitScript(({preset,names})=>{
      localStorage.setItem('riviera-08',JSON.stringify({settings:{volume:0,music:0,wet:false,
        chassis:1,livery:3,preset,quality:preset===8?3:0}}));
      let pending=0,writes=0,time;
      const set=Storage.prototype.setItem;
      Storage.prototype.setItem=function(...a){writes++;return set.apply(this,a)};
      const read=HTMLImageElement.prototype.decode;
      let hold;
      const late=new Promise(resolve=>hold=resolve);
      let fault=true;
      window.releaseLate=()=>{fault=false;hold()};
      HTMLImageElement.prototype.decode=async function(){
        const key=names[this.src.slice(-96)];
        if(!key)return read.call(this);
        this.dataset.key=key;
        pending++;
        try{
          if(fault&&key==='orbit-station')throw Error('forced failure');
          if(fault&&key==='dive-day')await late;
          await read.call(this);
        }finally{pending--}
      };
      const callbacks=[];
      window.requestAnimationFrame=f=>callbacks.push(f);
      // Between weather edits and a rapid pass, wait for the whole warmup.
      // Zero active image decodes can mean that the next circuit is still
      // queued for an idle callback. Never wait between the rapid presses.
      const idle=new Set();
      const request=window.requestIdleCallback.bind(window);
      const cancel=window.cancelIdleCallback.bind(window);
      window.requestIdleCallback=(fn,options)=>{
        const id=request(deadline=>{idle.delete(id);fn(deadline)},options);
        idle.add(id);
        return id;
      };
      window.cancelIdleCallback=id=>{idle.delete(id);cancel(id)};
      window.settled=()=>pending===0&&idle.size===0;
      window.sample=(keys=[])=>{
        const then=performance.now();
        time=(time??then)+125;
        for(const code of keys)for(const type of ['keydown','keyup'])
          window.dispatchEvent(new KeyboardEvent(type,{code}));
        for(const fn of callbacks.splice(0))fn(time);
        const panel=document.querySelector('#panel');
        const resources=inspectFrame();
        return {...panel.dataset,mode:panel.className,view:window.view,clock:elapsed(),resources,writes,
          ms:performance.now()-then};
      };
    },{preset,names:Object.fromEntries(Object.entries(images).map(([id,data])=>[data.slice(-96),id]))});
    await page.route('**/*',route=>route.fulfill({body:html,contentType:'text/html'}));
    await page.goto('http://localhost/preview');
    await page.evaluate(()=>document.fonts.ready);
    const frameStep=async(...keys)=>{
      const frame=await page.evaluate(keys=>sample(keys),keys);
      assert.deepEqual(errors,[]);
      assert.equal(frame.resources.error,0);
      assert.equal(frame.resources.lost,false);
      return frame;
    };
    // Deliberate navigation settles, rapid navigation below interrupts it.
    const sample=async(...keys)=>{
      let frame=await frameStep(...keys);
      for(let n=0;n<12&&frame.live==='pending';n++)frame=await frameStep();
      return frame;
    };
    const save=async name=>{
      await page.evaluate(()=>document.getAnimations().forEach(a=>a.finish()));
      await page.screenshot({path:join(out,preset+'-'+name+'.jpg'),quality:94});
    };
    const choose=name=>page.evaluate(name=>{
      const button=[...document.querySelectorAll('#choices button:enabled:not([hidden])')]
        .find(b=>b.textContent.startsWith(name));
      if(!button)throw Error('Missing '+name+' on '+document.querySelector('#panel').className);
      button.click();
    },name);
    const settle=()=>page.waitForFunction(()=>settled(),null,{polling:30,timeout:120000});
    const home=await sample();
    assert.equal(home.mode,'home');
    await sample('Enter');
    const late=await frameStep('End');
    assert.equal(late.live,'pending');
    assert.equal(late.view.plate,'azur-dry','Previous scene must keep moving during decode');
    const next=await frameStep();
    assert.equal(next.view.plate,'azur-dry');
    assert.notDeepEqual(next.view.position,late.view.position);
    const broken=await sample('ArrowUp');
    assert.equal(broken.course,'orbit');
    assert.equal(broken.live,undefined);
    const fallback=await page.evaluate(()=>getComputedStyle(document.querySelector('#panel'),'::before').backgroundImage);
    assert.ok(fallback.includes(source('media/venues/earthrise.jpg')));
    await save('fallback');
    await sample('Home');
    await page.evaluate(()=>releaseLate());
    await settle();
    assert.equal((await sample()).view.plate,'azur-dry');
    await sample('Escape');await sample();
    const back=await sample();
    assert.equal(back.mode,'home');
    assert.equal(back.writes,home.writes);
    await sample('Enter');
    await settle();
    const report={preset,width,height,cycles:Number(CYCLES),visits:[],samples:[],images:[]};
    const bodies=new Map();
    let previous;
    function verify(frame,rapid=false){
      const {course,condition,live,view,clock}=frame;
      assert.equal(frame.mode,'venues');
      const key=course+'-'+(condition==='changing'?'dry':condition);
      if(!rapid)assert.equal(live,key);
      else assert.ok(live===key||live==='pending');
      assert.ok(Math.abs(view.weights.reduce((a,b)=>a+b,0)-1)<1e-5);
      assert.ok(view.weights[0]>0);
      if(live===key)assert.equal(view.weights[0],1);
      assert.equal(view.plate,key);
      if(live===key)assert.equal(view.kit,configs[ids.indexOf(course)]);
      assert.equal(view.paint,'Lagoon');
      assert.match(view.body,/VX-12/);
      if(!bodies.has(view.kit))bodies.set(view.kit,view.uuid);
      assert.equal(view.uuid,bodies.get(view.kit));
      if(previous){
        assert.equal(view.camera,previous.view.camera);
        assert.ok(clock>previous.clock);
        const diff=k=>Math.hypot(...view[k].map((v,i)=>v-previous.view[k][i]));
        const dt=clock-previous.clock;
        assert.ok(diff('position')>0&&diff('position')<.126*dt);
        assert.ok(diff('angle')<.013*dt);
        assert.equal(view.fov,previous.view.fov);
        const a=clock*.19;
        const expected=[5.03+.53*Math.sin(a),1.18+.29*Math.sin(.8*a),-6.27+.3*Math.cos(a)];
        assert.ok(view.position.every((value,i)=>Math.abs(value-expected[i])<1e-10));
      }
      previous=frame;
    }
    // Entering Sessions releases the selector scene. Do this before the
    // uninterrupted camera, car identity and texture checks, then start
    // the sweep with the weekend forecast and its dry qualifying scene.
    const readyRoad=await sample('Enter');
    await choose('Race setup');
    await choose('Sessions');
    const weekend=await sample();
    assert.equal(weekend.mode,'weekend');
    assert.ok(weekend.resources.textures<readyRoad.resources.textures);
    assert.equal((await frameStep('Escape')).mode,'raceSetup');
    await frameStep('Escape');
    await settle();
    const sunny=await sample();
    verify(sunny);
    assert.equal(sunny.condition,'dry');
    assert.equal(sunny.writes,readyRoad.writes);
    const format=()=>page.locator('#choices .option').filter({hasText:/^Format/}).locator('i').textContent();
    assert.equal(await format(),'Weekend race');
    await choose('Conditions');
    await settle();
    const forecast=await sample();
    verify(forecast);
    assert.equal(forecast.condition,'changing');
    assert.equal(forecast.live,'azur-dry');
    assert.match(await page.textContent('#note'),/Dry qualifying/);
    await save('forecast');
    const restored=await sample('ArrowLeft');
    verify(restored);
    assert.equal(restored.condition,'dry');
    for(const expected of ['Grand Prix','Time trial','Grand Prix']){
      await choose('Format');
      const selected=await sample();
      verify(selected);
      assert.equal(await format(),expected);
      assert.equal(selected.condition,'dry');
      assert.equal(selected.writes,restored.writes);
    }
    verify(await sample('Escape'));
    console.log(preset,'Sessions, changing forecast, dry qualifying and quick formats passed.');
    // Slow inspection, both weather choices on the special events and
    // all three road conditions. Return each course to its starting light.
    for(const [i,id] of ids.entries()){
      const row=await sample(...(i?['ArrowDown']:[]));
      verify(row);
      assert.equal(row.course,id);
      verify(await sample('Enter'));
      const count=i<3?3:id==='orbit'?1:2;
      for(let j=0;j<count;j++){
        const shot=await sample();
        verify(shot);
        report.images.push(shot.live);
        await save(shot.live);
        if(count>1){
          await page.evaluate(()=>document.querySelector('#choices button.option:last-child').click());
          await settle();
          verify(await sample());
        }
      }
      verify(await sample('Escape'));
      console.log(preset,id,'reviewed',row.ms.toFixed(1)+'ms');
    }
    assert.deepEqual(report.images.slice().sort(),Object.keys(images).sort());
    report.stressWidth=Number(STRESS_WIDTH);
    if(report.stressWidth!==width)await page.evaluate(w=>sizeForStress(w),report.stressWidth);
    // Explicit changes before each rapid pass exercise both shared
    // weather settings (all roads, both flights) and independent dive light.
    // Each cycle starts at Borealis. Include the new focus stop on the way
    // to Port Azur and keep all seven live course checks in both loops.
    async function passGarage(writes){
      const frame=await frameStep('ArrowDown');
      verify(frame,true);
      assert.equal(frame.course,'dive');
      assert.equal(frame.writes,writes);
      assert.equal(await page.locator('#panel[data-preview] .customize.active:focus').count(),1);
    }
    const fast=new Set();
    for(let pass=0;pass<3;pass++){
      await page.evaluate(pass=>{
        const rows=document.querySelectorAll('#choices .route');
        for(const i of pass===2?[0,6]:[0,3,6]){
          rows[i].click();
          if(pass!==2||i===0)document.querySelector('#choices .option:last-child').click();
          document.querySelector('#choices .close').click();
        }
      },pass);
      await settle();
      const before=await sample();
      verify(before);
      await passGarage(before.writes);
      for(const id of ids){
        const frame=await frameStep('ArrowDown');
        verify(frame,true);
        assert.equal(frame.course,id);
        assert.equal(frame.writes,before.writes);
        fast.add(frame.view.plate);
      }
    }
    assert.deepEqual([...fast].sort(),report.images.slice().sort());
    const ready=await sample();
    verify(ready);
    const memory=async cycle=>report.samples.push({cycle,...previous.resources,heap:await heap()});
    const geometry=await page.evaluate(()=>geometryIds());
    await memory(0);
    for(let n=1;n<=Number(CYCLES);n++){
      await passGarage(ready.writes);
      for(const id of ids){
        const frame=await frameStep('ArrowDown');
        verify(frame,true);
        assert.equal(frame.course,id);
        assert.equal(frame.writes,ready.writes);
        report.visits.push([id,+frame.ms.toFixed(2),frame.clock,frame.view.position,frame.view.angle]);
      }
      if(n===1||n%10===0||n===Number(CYCLES)){
        await memory(n);
        console.log(preset,'cycle',report.samples.at(-1));
        // A previously culled part may reach the GPU as the camera moves.
        // Compare *all* scene geometries by identity, visible or not.
        assert.deepEqual(await page.evaluate(()=>geometryIds()),geometry);
        assert.equal(previous.resources.textures,ready.resources.textures);
        assert.ok(previous.resources.geometries<=geometry.length+back.resources.geometries);
      }
    }
    const times=report.visits.map(v=>v[1]).sort((a,b)=>a-b);
    report.frameMs={median:times[Math.floor(times.length*.5)],p95:times[Math.floor(times.length*.95)],max:times.at(-1)};
    const last=await sample();
    verify(last);
    assert.equal(last.course,'dive');
    const exit=await sample('Escape');
    assert.equal(exit.mode,'home');
    assert.equal(exit.writes,ready.writes);
    await sample();
    await sample();
    await page.evaluate(()=>releaseProbe());
    // Home retains the warm menu. Leaving for Series closes the entire
    // preview including queued uploads, hidden car bodies and blend buffers.
    const series=await sample('ArrowDown','ArrowDown','Enter');
    assert.equal(series.mode,'series');
    report.after=series.resources;
    assert.ok(report.after.textures<ready.resources.textures);
    assert.ok(report.after.geometries<ready.resources.geometries);
    console.log(preset,report.frameMs,'after',report.after);
    await page.evaluate(()=>unseenPreview());
    await settle();
    report.unseen=await page.evaluate(()=>retirePreview());
    assert.ok(report.unseen.linked>0&&report.unseen.deleted>0);
    assert.equal(report.unseen.early,0,'Submit unused preview shaders before disposal');
    assert.equal(report.unseen.error,0);
    assert.equal(report.unseen.lost,false);
    assert.deepEqual(errors,[]);
    console.log(preset,'unused preview released',report.unseen);
    writeFileSync(join(out,preset+'.json'),JSON.stringify(report)+'\n');
    await page.close();
  }
}finally{await browser.close()}
