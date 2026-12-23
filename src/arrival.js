import {shore} from './shore.js';

// Poll the buttons only. Steering, pedals presented as axes, vibration and the
// driver's selected device stay with the driving controls. A pad can wake
// with buttons already down or send the same press through a key mapping.
export class ArrivalButtons {
  held=new Set();
  devices=new Map();
  count=0;
  reset(){
    this.held.clear();
    this.devices.clear();
  }
  levels(pads,native){
    const next=new Map();
    for(const pad of pads){
      if(!pad||pad.connected===false)continue;
      next.set(pad.index+' '+pad.id,pad.buttons.map(b=>b.pressed));
    }
    if(native?.connected)next.set('wheel',Array.from(native.buttons,Boolean));
    return next;
  }
  // After the reveal, follow only the buttons down on that final sample.
  // Ignore controls already held on connection and forget each release.
  stillPressed(pads,native){
    const current=this.levels(pads,native);
    for(const [device,held] of this.devices){
      const now=current.get(device);
      for(let i=0;i<held.length;i++)if(!now?.[i])held[i]=false;
      if(!held.some(Boolean))this.devices.delete(device);
    }
    return this.devices.size>0;
  }
  sample(pads,native){
    const next=this.levels(pads,native);
    let edge=false;
    const held=new Set(),pressed=new Set();
    for(const [device,buttons] of next){
      const before=this.devices.get(device);
      for(let i=0;i<buttons.length;i++){
        if(!buttons[i])continue;
        // Ignore a button already down at connection until it is released.
        // Some wheels report a permanently engaged selector. It must not
        // prevent the keyboard or the other buttons from skipping.
        if(before?.[i]==null)buttons[i]=null;
        else if(before[i])held.add(device);
        else pressed.add(device);
      }
    }
    this.devices=next;
    // Two buttons on one controller can be intentional. An overlapping
    // report from a second receiver is not a new physical press.
    for(const device of pressed)if(!held.size||held.has(device))edge=true;
    if(edge&&!this.held.size)this.count++;
  }
  press(key,repeat=false){
    if(this.held.has(key))return;
    this.held.add(key);
    if(!repeat&&![...this.devices.values()].some(buttons=>buttons.some(Boolean)))this.count++;
  }
  release(key){this.held.delete(key)}
}

// Keep the pass on the studio credit's clock. A browser can withhold
// playback until a trusted key or tap well after the first black frame.
export function coastSound(volume,elapsed){
  if(!volume||!globalThis.AudioContext)return;
  let ctx;
  try{
    ctx=new AudioContext();
    const gain=ctx.createGain(),sound=ctx.createBufferSource();
    const buffer=ctx.createBuffer(2,254400,24000);
    shore(buffer.getChannelData(0),buffer.getChannelData(1),buffer.sampleRate);
    gain.gain.value=Math.min(1,volume/100);
    sound.buffer=buffer;
    sound.connect(gain).connect(ctx.destination);
    let done=false,started=false,stopped=false,visible=true;
    const close=()=>{
      if(done)return;
      done=true;
      ctx.close().catch(()=>{});
    };
    // Local timing marks let the packaged Windows check observe real
    // playback without launching the game with an autoplay override.
    sound.onended=()=>{
      performance.mark('riviera-pass-end',{detail:{clock:ctx.currentTime,stopped}});
      close();
    };
    const play=()=>{
      if(done||started||!visible||ctx.state!=='running')return;
      const position=Math.max(0,elapsed()/1000);
      if(position>=buffer.duration)return close();
      const offset=position<=.05||position<1&&!navigator.userActivation?.hasBeenActive?0:position;
      const clock=ctx.currentTime;
      // Avoid a click when joining an engine note already in progress.
      if(offset>.05){
        const level=gain.gain.value;
        gain.gain.setValueAtTime(0,clock);
        gain.gain.linearRampToValueAtTime(level,clock+.015);
        sound.start(0,offset);
      }else sound.start();
      started=true;
      performance.mark('riviera-pass-start',{detail:{state:ctx.state,rate:buffer.sampleRate,
        frames:buffer.length,channels:buffer.numberOfChannels,offset,gain:Math.min(1,volume/100),clock}});
    };
    const unlock=()=>{
      if(done||!visible||started)return;
      if(ctx.state==='running')play();
      else ctx.resume().then(play).catch(()=>{if(ctx.state==='closed')close()});
    };
    unlock();
    return {
      unlock,
      get pending(){return !started&&!done},
      visible(on){
        if(done)return;
        visible=on;
        if(!on)ctx.suspend().catch(close);
        else if(started)ctx.resume().catch(close);
        else unlock();
      },
      stop(){
        if(done)return;
        if(!started||ctx.state!=='running')return close();
        stopped=true;
        const now=ctx.currentTime;
        gain.gain.setTargetAtTime(0,now,.012);
        sound.stop(now+.08);
      }
    };
  }catch{
    ctx?.close().catch(()=>{});
  }
}

// Share the renderer and clock with Home. The credit runs on the compositor
// while WebGL warms up, but the reveal waits for a real frame.
export function arrival({wheel,reducedMotion,complete,volume,showCar}){
  const root=document.documentElement,panel=document.getElementById('panel');
  const stage=document.createElement('div');
  stage.id='arrival';
  stage.innerHTML='<div class="blackout"></div><div class="credit">The Josh Johnson Game Studio</div>'+
    '<div class="waiting" role="status">Preparing the car…</div><div class="skip" role="status" hidden>Press any button to skip</div>';
  root.setAttribute('data-arrival','');
  panel.inert=true;
  document.body.append(stage);
  const buttons=new ArrivalButtons(),events=new AbortController(),effects=[];
  const listen=(type,listener,target=window)=>target.addEventListener(type,listener,{capture:true,signal:events.signal});
  let ready=false,closed=false,frame,credit,car,reveal,previous,sound;
  function sample(){
    if(document.hidden||!document.hasFocus())return;
    const native=performance.now()-wheel.received<450?wheel.nativeFrame:null;
    buttons.sample(navigator.getGamepads?.()??[],native);
  }
  const prompt=stage.querySelector('.skip');
  // A live motion opt-out still applies while WebGL is warming up.
  function skip(){
    sound?.stop();
    sound=null;
    stage.classList.add('skipped');
    if(ready)finish();
  }
  function check(){
    if(reducedMotion()||stage.classList.contains('skipped'))return skip();
    if(buttons.count===1)prompt.hidden=false;
    if(buttons.count>=2)skip();
  }
  listen('keydown',e=>{
    if(e.altKey||e.metaKey||e.ctrlKey)return;
    e.stopImmediatePropagation();
    e.preventDefault();
    if(document.hidden)return;
    sample();
    buttons.press(e.code,e.repeat);
    check();
    if(!e.repeat)sound?.unlock();
  });
  listen('keyup',e=>{sample();buttons.release(e.code)});
  const pointer=e=>'pointer'+e.pointerId;
  listen('pointerdown',e=>{
    e.preventDefault();
    if(document.hidden)return;
    sample();
    buttons.press(pointer(e));
    check();
    sound?.unlock();
  });
  // Touch devices can grant activation on release rather than contact.
  listen('pointerup',()=>sound?.unlock());
  for(const event of ['pointerup','pointercancel'])listen(event,e=>buttons.release(pointer(e)));
  listen('contextmenu',e=>e.preventDefault());
  listen('blur',()=>buttons.reset());
  listen('focus',sample);
  listen('pagehide',()=>{sound?.stop();sound=null});
  listen('visibilitychange',()=>{
    buttons.reset();
    previous=undefined;
    sound?.visible(!document.hidden);
    sample();
    for(const effect of effects){
      if(effect.playState==='finished')continue;
      if(document.hidden)effect.pause();else effect.play();
    }
  },document);
  function fade(target,opacity,duration,delay=0,endDelay=0,offset){
    const effect=target.animate({opacity,offset,easing:'ease-in-out'},{duration,delay,endDelay,fill:'both'});
    effects.push(effect);
    if(document.hidden)effect.pause();
    return effect;
  }
  function finish(cancel=false){
    if(closed)return;
    closed=true;
    cancelAnimationFrame(frame);
    events.abort();
    sound?.stop();
    for(const effect of effects)effect.cancel();
    stage.remove();
    root.removeAttribute('data-arrival');
    panel.inert=false;
    if(!cancel)complete(buttons);
  }
  function update(now){
    if(closed)return;
    sample();
    check();
    if(closed)return;
    if(document.hidden||stage.classList.contains('skipped')){
      frame=requestAnimationFrame(update);
      return;
    }
    if(!credit){
      // Sound over black. Two gentle fades around a 3.6 s full-white hold.
      sound=coastSound(volume,()=>credit?.currentTime??0);
      credit=fade(stage.querySelector('.credit'),[0,1,1,0],8300,2500,450,[0,22/83,58/83,1]);
      fade(stage.querySelector('.waiting'),[0,1],500,12100);
    }
    // Never let a pending resume carry over to the car, menu or race.
    if(sound?.pending&&credit.currentTime>=10600){
      sound.stop();
      sound=null;
    }
    // Each reveal follows a presented stage. On a slow first frame the
    // car can take longer than the entire title and button animation.
    if(ready&&credit?.playState==='finished'&&!car){
      stage.classList.add('arriving');
      // Start the shared Home fade as soon as the car is fully visible.
      car=fade(stage.querySelector('.blackout'),[1,0],2750);
    }
    if(car){
      showCar(Math.min(.125,Math.max(0,now-(previous??now))/1000));
      previous=now;
      if(closed)return;
    }
    // One shared opacity keeps the wordmark, choices and footer in step.
    if(car?.playState==='finished'&&!reveal)reveal=fade(panel,[0,1],1750);
    if(reveal?.playState==='finished')return finish();
    frame=requestAnimationFrame(update);
  }
  sample();
  frame=requestAnimationFrame(update);
  return {
    // Prepare during the black lead and credit, never over the first car shot.
    leading:()=>!credit&&!stage.classList.contains('skipped'),
    ready(){ready=true},
    cancel:()=>finish(true)
  };
}
