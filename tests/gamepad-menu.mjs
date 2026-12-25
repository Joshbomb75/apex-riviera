// Use the built stylesheet and art. Drive the real menus from two simulated gamepads.
import {gameHtml,checkDeviceLayout} from './browser-renderer.mjs';
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {activeProfile,graphicsBudget,profiles} from '../src/profile.js';
const road=`
import {createTrack} from './track.js';
import {graphicsBudget} from './profile.js';
export function createGraphics(el,settings){
  const track=createTrack(null,settings.venue);
  track.setLights=()=>{};
  const updateSettings=()=>{window.renderBudget=graphicsBudget(settings)};
  updateSettings();
  return {renderer:{domElement:el},track,draw(){},updateSettings,changeCar(){},dispose(){}};
}
`;
const probe=`
window.checkButtonText=()=>{
  const button=document.createElement('button');
  buttonLabel(button,'<b>Race</b>','race','<strong>7</strong>');
  return [button.textContent,button.querySelectorAll('b,strong').length];
};
window.pollPad=readPad;
window.padArrow=()=>document.hasFocus()?pads.devices.find(d=>d.pad===window.inputs[1])?.arrow:null;
window.driver=()=>({mode,shift,gear:session.player.gear,canShift:!session.player.shiftTime,
  green:mode==='drive'&&settings.manual&&session.countdown<=0});
window.mix=()=>({
  scene:music.current?.scene??'off', fading:music.fading.length,
  volume:audio.output?.gain.value, recorded:recording?.end
});
`;
const html=await gameHtml({probe,road});
const tiers=['Low','Medium','High','Ultra','Ultra+'];
async function checkGraphics(page,index,slot){
  const {label,saved,budget}=await page.evaluate(()=>({
    label:document.querySelector('#choices button.active:focus')?.textContent,
    saved:JSON.parse(localStorage.getItem('riviera-08')).settings,
    budget:window.renderBudget
  }));
  assert.equal(label,'Preset'+tiers[index]);
  assert.deepEqual([saved.preset,saved.goal,saved.shadows,saved.mirrors,saved.reflections,saved.taa],
    slot===6?[6,90,1,1,3,false]:[slot,90,-1,-1,-1,index>=2]);
  assert.equal(activeProfile(saved),profiles[slot]);
  assert.deepEqual(budget,graphicsBudget(saved),'Renderer must receive the saved budget');
}

async function cycleGraphics(page){
  // The older Balanced profile is displayed as High. Viewing it must
  // preserve the individual overrides until the driver changes tiers.
  await checkGraphics(page,2,6);
  for(const side of [-1,1]){
    const key=side<0?'ArrowLeft':'ArrowRight';
    for(let i=1;i<=5;i++){
      await page.keyboard.press(key);
      const tier=(2+side*i+5)%5;
      await checkGraphics(page,tier,[0,1,2,4,8][tier]);
    }
  }
  for(const device of ['D-pad','Stick','Keyboard']){
    // Sample held controls on a 60 Hz clock. Send keyboard repeats much
    // faster than the game should accept them, including at reversal.
    const {taps,changes}=await page.evaluate(device=>{
      const p=window.inputs[1],taps=[],changes=[];
      let now=performance.now(),held='';
      const poll=dir=>{
        now+=1000/60;
        if(device==='Keyboard'){
          const code=dir<0?'ArrowLeft':dir>0?'ArrowRight':'';
          if(held&&held!==code)dispatchEvent(new KeyboardEvent('keyup',{code:held}));
          if(code){
            const event=new KeyboardEvent('keydown',{code,repeat:held===code});
            Object.defineProperty(event,'timeStamp',{value:now});
            dispatchEvent(event);
          }
          held=code;
        }else{
          if(device==='Stick')p.axes=[dir,0,0,0];
          else for(const [n,sign] of [[14,-1],[15,1]])p.buttons[n]={pressed:dir===sign,value:Number(dir===sign)};
          window.pollPad(now);
        }
        return document.querySelector('#choices button.active:focus')?.textContent;
      };
      for(const dir of [-1,1])for(let i=0;i<5;i++){
        taps.push(poll(dir));
        poll(0);
      }
      let last=taps.at(-1);
      // Reverse directly without a neutral frame.
      for(const dir of [-1,1])for(let frame=1;frame<=48;frame++){
        const text=poll(dir);
        if(text!==last)changes.push([frame,text]);
        last=text;
      }
      poll(0);
      return {taps,changes};
    },device);
    assert.deepEqual(taps,[1,0,4,3,2,3,4,0,1,2].map(i=>'Preset'+tiers[i]),device+' taps');
    assert.deepEqual(changes,[1,0,4,3,4,0,1,2].map((v,i)=>[[1,25,35,45][i%4],'Preset'+tiers[v]]),device+' repeat and reversal');
  }
}

// Both layouts can report one press through two receivers or an Enter
// mapping. Check the actual Ready screen and its normal release path.
async function checkSelectOverlap(page,button){
  const ready=page.locator('#panel.venues[data-ready]:not([hidden]) .launch.active:focus');
  for(const step of ['staggered','simultaneous','disconnect','reconnect','pad blur','key blur','key tap','route click']){
    await page.evaluate(({step,button})=>{
      const [one,two]=window.inputs;
      const hold=(pad,pressed=true)=>pad.buttons[button]={pressed,value:Number(pressed)};
      const poll=()=>window.pollPad(performance.now());
      const key=(type,repeat=false)=>dispatchEvent(new KeyboardEvent(type,{code:'Enter',repeat}));
      const refocus=()=>{dispatchEvent(new Event('blur'));dispatchEvent(new Event('focus'))};
      if(step==='key blur'){
        key('keydown');refocus();key('keydown',true);
      }else if(step==='key tap'||step==='route click'){
        // No frame intervenes between confirmation and the A press.
        if(step==='key tap')key('keydown');
        hold(one);
        if(step==='key tap')key('keyup');
        else document.querySelector('button.route.active').click();
        poll();
      }else{
        hold(one);
        if(step==='simultaneous')hold(two);
        poll();
        if(step==='pad blur')refocus();
        else if(step==='reconnect'){
          one.connected=false;poll();one.connected=true;poll();
        }else{
          hold(two);poll();
          if(step==='disconnect')one.connected=false;
          else hold(one,false);
          poll();
        }
      }
    },{step,button});
    assert.equal(await ready.count(),1,step+' confirmation');
    await page.keyboard.press('Space');
    assert.equal(await ready.count(),1,step+' plus Space');
    await page.locator('button.launch').click();
    assert.equal(await ready.count(),1,step+' plus click');
    await page.evaluate(button=>{
      for(const pad of window.inputs){
        pad.connected=true;
        pad.buttons[button]={pressed:false,value:0};
      }
      window.pollPad(performance.now());
      dispatchEvent(new KeyboardEvent('keyup',{code:'Enter'}));
    },button);
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#panel[data-preview] .route.active:focus').count(),1,step+' Back');
    await page.keyboard.press('Enter');
    assert.equal(await ready.count(),1,step+' fresh press');
    await page.keyboard.press('Escape');
  }
  // A mapped Select on Race setup must not also start Grand Prix.
  // Keep the same guard after losing focus while entering setup.
  for(const blur of [false,true]){
    await page.keyboard.press('Enter');
    await page.keyboard.press('ArrowRight');
    await page.evaluate(({button,blur})=>{
      const pad=window.inputs[0];
      const key=type=>dispatchEvent(new KeyboardEvent(type,{code:'Enter'}));
      if(!blur)key('keydown');
      pad.buttons[button]={pressed:true,value:1};
      if(!blur)key('keyup');
      window.pollPad(performance.now());
      if(blur){
        dispatchEvent(new Event('blur'));dispatchEvent(new Event('focus'));
        key('keydown');key('keyup');
      }
      pad.buttons[button]={pressed:false,value:0};
      window.pollPad(performance.now());
    },{button,blur});
    assert.equal(await page.locator('#panel.raceSetup:not([hidden]) button.active:focus').count(),1);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
  }
}

// A keyboard mapping or click can complete before the next pad poll.
// Exercise a real Manual grid and verify the next gear after release.
async function checkResume(page,press){
  for(const nintendo of [false,true]){
    const select=Number(nintendo),back=1-select;
    await page.evaluate(nintendo=>{
      const save=JSON.parse(localStorage.getItem('riviera-08'));
      Object.assign(save.settings,{nintendo,manual:true,assist:false,wet:false,films:true});
      localStorage.setItem('riviera-08',JSON.stringify(save));
    },nintendo);
    await page.reload();
    await page.waitForSelector('#panel.home');
    await page.keyboard.press('Enter');
    await press(15); // Route driving to pad 2 before the grid locks the active controller.
    await page.keyboard.press('Enter');
    assert.equal(await page.locator('#panel[data-ready] .launch.active:focus').count(),1);
    const overlap=(code,button)=>page.evaluate(({code,button})=>{
      const pad=window.inputs[1];
      if(code!=='click')dispatchEvent(new KeyboardEvent('keydown',{code}));
      pad.buttons[button]={pressed:true,value:1};
      if(code==='click')document.querySelector('button.active:focus').click();
      else dispatchEvent(new KeyboardEvent('keyup',{code}));
      window.pollPad(performance.now());
      const {mode,shift}=window.driver();
      pad.buttons[button]={pressed:false,value:0};
      window.pollPad(performance.now());
      return [mode,shift];
    },{code,button});
    assert.deepEqual(await overlap('Enter',select),['film',0],'A duplicate must not skip the opening');
    await page.keyboard.press('Enter');
    await page.waitForFunction(()=>window.driver().green);
    for(const [code,button] of [['Escape',back],['Escape',9],['Enter',select],['click',select]]){
      await page.keyboard.press('Escape');
      assert.equal(await page.locator('#panel.pause:not([hidden]) .active:focus').textContent(),'Resume');
      assert.deepEqual(await overlap(code,button),['drive',0],code+' and '+button);
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      assert.equal(await page.evaluate(()=>window.driver().gear),1);
    }
    // A mirrored Escape arriving after the physical Pause must not resume.
    const paused=await page.evaluate(()=>{
      const pad=window.inputs[1];
      pad.buttons[9]={pressed:true,value:1};
      window.pollPad(performance.now());
      for(const type of ['keydown','keyup'])dispatchEvent(new KeyboardEvent(type,{code:'Escape'}));
      pad.buttons[9]={pressed:false,value:0};
      window.pollPad(performance.now());
      return window.driver().mode;
    });
    assert.equal(paused,'pause');
    await page.keyboard.press('Escape');
    await press(select);
    await page.waitForFunction(()=>window.driver().gear===2&&window.driver().canShift);
    await press(back);
    await page.waitForFunction(()=>window.driver().gear===1);
    // A held B leaves replay just once. A separate menu choice makes
    // subsequent Escape presses deliberate, even before the next poll.
    await page.waitForFunction(()=>window.mix().recorded>.3);
    await page.keyboard.press('Escape');
    for(const resample of [false,true]){
      const trace=await page.evaluate(({back,resample})=>{
        const pad=window.inputs[1],states=[];
        const poll=()=>window.pollPad(performance.now());
        const escape=()=>{
          for(const type of ['keydown','keyup'])dispatchEvent(new KeyboardEvent(type,{code:'Escape'}));
          states.push(window.driver().mode);
        };
        const click=label=>{
          Array.from(document.querySelectorAll('#choices button')).find(b=>b.textContent.startsWith(label)).click();
          if(resample)poll();
        };
        click('Instant replay');
        pad.buttons[back]={pressed:true,value:1};
        poll();
        states.push(window.driver().mode);
        escape();
        if(window.driver().mode==='pause'){
          click('Settings');click('Camera & seat');click('Seat position');
          escape();escape();
        }
        pad.buttons[back]={pressed:false,value:0};
        poll();
        return states;
      },{back,resample});
      assert.deepEqual(trace,['pause','pause','settings','pause'],'Escape after replay and a new choice');
    }
    // Start and B can change in opposite directions in one poll. A
    // release followed by a fresh button needs no extra neutral frame.
    const handoff=await page.evaluate(back=>{
      const pad=window.inputs[1],states=[];
      for(const held of [back,9,-1,9,back]){
        for(const i of [9,back])pad.buttons[i]={pressed:i===held,value:Number(i===held)};
        window.pollPad(performance.now());
        if(held!==-1)states.push([window.driver().mode,window.driver().shift]);
      }
      return states;
    },back);
    assert.deepEqual(handoff,[['drive',0],['pause',0],['drive',0],['drive',-1]]);
  }
}

async function checkBackgroundSelect(page){
  // The browser can stop polling entirely in a hidden tab. On refocus,
  // the first snapshot is a level, even if it contains a newly held A.
  const failures=await page.evaluate(()=>{
    const a=window.inputs[1].buttons[0],bad=[];
    let hidden=false,focused=true,now=performance.now();
    const poll=(stage,held)=>{
      a.pressed=held;a.value=Number(held);
      window.pollPad(now+=1000/60);
      const button=document.querySelector('#panel.venues[data-ready]:not([hidden]) button.active');
      if(!button?.textContent.startsWith('Start'))bad.push(stage);
    };
    const visibility=value=>{
      hidden=value;
      document.dispatchEvent(new Event('visibilitychange'));
    };
    Object.defineProperties(document,{
      hidden:{configurable:true,get:()=>hidden},
      hasFocus:{configurable:true,value:()=>focused}
    });
    try{
      for(const visibleFirst of [false,true]){
        visibility(true);
        a.pressed=true;a.value=1;
        focused=!visibleFirst;
        visibility(false);
        if(visibleFirst)poll('visible without focus',true);
        focused=true;
        poll('visible again',true);
        poll('held after return',true);
        poll('released after return',false);
      }
      // Chromium can update hasFocus before delivering the window event.
      focused=false;poll('before blur',true);
      window.dispatchEvent(new Event('blur'));
      poll('blurred',false);
      focused=true;poll('before focus',true);
      window.dispatchEvent(new Event('focus'));
      poll('after focus',true);
      poll('released after focus',false);
    }finally{
      delete document.hidden;
      delete document.hasFocus;
      a.pressed=false;a.value=0;
    }
    return bad;
  });
  assert.deepEqual(failures,[],'A held while switching windows must never launch');
}

// A controller can deliver a key and its physical A on separate frames.
// Exercise both orders and a button held over the natural end of the credit.
// The first genuinely new press must still take the driver into Campaign.
async function checkArrivalHandoff(browser){
  const body=await gameHtml({define:{
    RIVIERA_OPENING:'true',RIVIERA_OPEN_ROAD:'true',RIVIERA_SERIES_FIRST:'false'
  }});
  const page=await browser.newPage({reducedMotion:'no-preference'});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  try{
    await page.route('**/*',route=>route.fulfill({contentType:'text/html',body}));
    await page.addInitScript(()=>{
      const buttons=Array.from({length:17},()=>({value:0,pressed:false}));
      const pad={id:'Paired controller',mapping:'standard',connected:true,index:0,axes:[0,0,0,0],buttons};
      const receiver={...pad,id:'Second receiver',index:1,buttons:buttons.slice()};
      Object.defineProperty(navigator,'getGamepads',{value:()=>[pad,receiver]});
      window.confirmButton=([down,index,copy])=>{
        (copy?receiver:pad).buttons[index]={value:Number(down),pressed:down};
      };
    });
    const pad=async (down,index=0,copy=false)=>{
      await page.evaluate(pair=>window.confirmButton(pair),[down,index,copy]);
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
    };
    const released=()=>page.waitForFunction(()=>!document.getElementById('arrival')&&document.getElementById('loading').hidden);
    const atHome=()=>page.evaluate(()=>document.getElementById('panel').className==='home'&&
      document.activeElement.matches('#choices button.active')&&document.activeElement.textContent.includes('Campaign'));
    for(const [first,key,button=0] of [
      ['key','Enter'],['key','Space'],['pad','Enter'],['natural','NumpadEnter'],
      ['key','KeyI'],['key','ArrowDown'],['pad','Enter',2],['pad','ArrowDown',5],
      ['receiver','Enter',4],['fresh','Enter']
    ]){
      await page.goto('http://localhost/arrival');
      await page.waitForSelector('#panel.home',{state:'attached'});
      assert.equal(await page.locator('#arrival .skip').isHidden(),true);
      if(first==='natural')await page.keyboard.down(key);
      else await page.keyboard.press('k');
      await page.waitForSelector('#arrival .skip',{state:'attached'});
      assert.equal(await page.locator('#arrival .skip').evaluate(node=>node.hidden),false);
      if(first==='key')await page.keyboard.down(key);
      if(['pad','receiver','fresh'].includes(first))await pad(true,button);
      await released();
      assert.ok(await atHome(),'Home after '+first+' '+key);
      if(first==='fresh'){
        // Physical release and a genuine key before the next display poll.
        await page.evaluate(()=>{
          window.confirmButton([false,0]);
          for(const type of ['keydown','keyup'])dispatchEvent(new KeyboardEvent(type,{code:'Enter'}));
        });
      }else{
        if(first==='pad')await page.keyboard.down(key);
        else if(first==='receiver')await pad(true,0,true);
        else await pad(true,button);
        assert.ok(await atHome(),'One physical press must not start the race, '+first+' '+key);
        if(first==='receiver')await pad(false,0,true);
        else await page.keyboard.up(key);
        await pad(false,button);
        assert.ok(await atHome());
        await pad(true);
      }
      await page.waitForSelector('#coach',{state:'visible'});
      const cue=await page.locator('#coach').innerText();
      assert.match(cue,/Three turns\s*\/\s*930 m/i);
      assert.doesNotMatch(cue,/Marchi/i);
      assert.deepEqual(errors,[]);
    }
  }finally{await page.close()}
}

// The shipped opening enables direct Race selection, unlike the older
// browse-then-confirm fixture below. Drive the actual pad polling path.
async function checkDirectCircuitNavigation(browser){
  const body=await gameHtml({road,probe:probe+`
    window.pickerSnapshot=()=>({mode,course:venueIndex,browse:browseIndex,
      label:document.querySelector('#choices .active:focus')?.textContent,
      ready:circuitReady,last:localStorage.getItem('riviera-last-race')});
  `,define:{RIVIERA_OPENING:'true',RIVIERA_OPEN_ROAD:'true',RIVIERA_SERIES_FIRST:'false'}});
  const page=await browser.newPage({reducedMotion:'reduce',offline:true});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  try{
    await page.route('**/*',route=>route.fulfill({contentType:'text/html',body}));
    await page.addInitScript(()=>{
      localStorage.setItem('riviera-08',JSON.stringify({settings:{volume:0,music:0,profileResolved:true,nintendo:false}}));
      const pad={id:'Navigation controller',mapping:'standard',connected:true,index:0,axes:[0,0,0,0],
        buttons:Array.from({length:17},()=>({value:0,pressed:false}))};
      window.inputs=[pad];
      Object.defineProperty(navigator,'getGamepads',{value:()=>[pad]});
    });
    const click=name=>page.locator('#choices button').filter({hasText:new RegExp('^'+name)}).first().click();
    const snapshot=()=>page.evaluate(()=>window.pickerSnapshot());
    const trace=(device,steps)=>page.evaluate(({device,steps})=>{
      const pad=window.inputs[0];
      let now=performance.now();
      return steps.map(([button,elapsed=16])=>{
        pad.axes=[0,0,0,0];
        for(const b of pad.buttons){b.pressed=false;b.value=0}
        if(device==='Stick'&&(button===12||button===13))pad.axes[1]=button===12?-1:1;
        else if(button>=0)pad.buttons[button]={pressed:true,value:1};
        window.pollPad(now+=elapsed);
        return window.pickerSnapshot();
      });
    },{device,steps});
    await page.goto('http://localhost/direct-circuit-controller');
    await page.waitForSelector('#panel.home:not([hidden])');
    const original=(await snapshot()).last;
    const at=(states,labels,course=0)=>{
      assert.equal(states.length,labels.length);
      for(const [i,state] of states.entries()){
        assert.match(state.label,new RegExp('^'+labels[i]));
        assert.equal(state.mode,'venues');
        assert.equal(state.course,course);
        assert.equal(state.ready,true);
        assert.equal(state.last,original);
      }
    };
    for(const device of ['D-pad','Stick']){
      await click('Race');
      at([await snapshot()],['Start Grand Prix']);
      const path=await trace(device,[[-1],[12],[-1],[12],[-1],[12],[-1],[12],[-1],[13],[-1],[13],[-1],[13],[-1],[13],[-1]]);
      at(path.slice(1).filter((_,i)=>!(i%2)),['Garage','Conditions','Format','Borealis Sound','Format','Conditions','Garage','Start Grand Prix']);
      assert.equal(path[7].browse,6,'Borealis is previewed without replacing the current race');
      assert.equal(path[9].browse,0,'Options describe the current race');
      // Hold Down beyond the initial repeat delay and through the next repeat.
      await page.keyboard.press('Home');await page.locator('button.route').last().focus();
      const repeat=await trace(device,[[-1],[13],[13,200],[13,200],[13,165],[13,165],[-1]]);
      at(repeat.slice(1),['Format','Format','Conditions','Garage','Start Grand Prix','Start Grand Prix']);
      await page.keyboard.press('ArrowUp');at([await snapshot()],['Garage']);
      await page.locator('button.route').last().focus();
      await page.keyboard.press('ArrowDown');at([await snapshot()],['Format']);
      // Confirming a preview with A must update selection only once.
      await page.locator('button.route').last().focus();
      const confirm=await trace(device,[[-1],[0],[0,500],[-1]]);
      at(confirm.slice(1),['Borealis Sound','Borealis Sound','Borealis Sound'],6);
      at(await trace(device,[[15],[-1]]),['Start Grand Prix','Start Grand Prix'],6);
      // Right column still offers Conditions and Back. The selected format
      // can be adjusted by horizontal input and restored without starting.
      at(await trace(device,[[15],[-1],[13],[-1],[13],[-1]]),
        ['Race setup','Race setup','Format','Format','Conditions','Conditions'],6);
      const adjustment=await trace(device,[[12],[-1],[15],[-1],[14],[-1]]);
      at(adjustment,['FormatGrand Prix','FormatGrand Prix','FormatTime trial','FormatTime trial',
        'FormatGrand Prix','FormatGrand Prix'],6);
      await page.keyboard.press('End');
      at(await trace(device,[[12],[-1],[12],[-1],[12],[-1],[12],[-1]]),
        ['Conditions','Conditions','Format','Format','Borealis Sound','Borealis Sound','Earthrise','Earthrise'],6);
      await click('Earthrise');
      at([await snapshot()],['Earthrise'],5);
      at(await trace(device,[[15],[-1]]),['Start Grand Prix','Start Grand Prix'],5);
      assert.ok(await page.locator('#choices button.option').last().isHidden());
      at(await trace(device,[[15],[-1],[13],[-1],[13],[-1]]),
        ['Race setup','Race setup','Format','Format','Back','Back'],5);
      at(await trace(device,[[12],[-1],[12],[-1]]),['Format','Format','Borealis Sound','Borealis Sound'],5);
      await page.keyboard.press('Escape');
      await page.waitForSelector('#panel.home:not([hidden])');
      // With no real race started, the next visit still recalls Port Azur.
      assert.equal((await snapshot()).last,original);
    }
    assert.deepEqual(errors,[]);
    console.log('Direct Choose circuit controller taps, repeat, preview, confirmation and keyboard navigation passed.');
  }finally{await page.close()}
}

const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',args:['--no-sandbox']});
try{
  await checkDirectCircuitNavigation(browser);
  await checkArrivalHandoff(browser);
  const page=await browser.newPage({viewport:{width:1280,height:720}});
  page.setDefaultTimeout(30000);
  const errors=[];
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
  await page.route('**/*',r=>r.fulfill({contentType:'text/html',body:html}));
  await page.addInitScript(()=>{
    // Keep the old track selection and a mix of old and new favourites.
    const firstOpen=!localStorage.getItem('riviera-08');
    if(firstOpen)localStorage.setItem('riviera-08',JSON.stringify({settings:{
      volume:100,music:100,song:12,favourites:545,
      preset:6,quality:2,goal:90,mirrors:1,shadows:1,reflections:3,taa:false
    }}));
    window.sounds=[];
    for(const prototype of [AudioBufferSourceNode.prototype,OscillatorNode.prototype]){
      const start=prototype.start;
      prototype.start=function(...args){
        window.sounds.push(this.frequency?.value??0);
        return start.apply(this,args);
      };
    }
    const pads=['DualShock','Xbox 360 Controller <8BitDo>'].map((id,index)=>({
      id,index,mapping:'standard',axes:[0,0,0,0],buttons:Array.from({length:17},()=>({value:0,pressed:false})),
      vibrationActuator:{async playEffect(name,v){window.pulse={index,name,v}}}
    }));
    // Simulate connecting with Down held only on the initial document.
    if(firstOpen)pads[1].axes[1]=1;
    window.inputs=pads;
    Object.defineProperty(navigator,'getGamepads',{value:()=>pads});
  });
  const click=name=>page.locator('#choices button').filter({hasText:new RegExp('^'+name)}).first().click();
  const input=(axes=[0,0],buttons=[])=>page.evaluate(async({axes,buttons})=>{
    const p=window.inputs[1];
    p.axes=axes;
    p.buttons.forEach((b,i)=>{b.value=Number(b.pressed=buttons.includes(i))});
    // A single navigation tap must not last through a slow preview decode
    // and reach the menu's held-stick repeat threshold on the next frame.
    await new Promise(done=>requestAnimationFrame(()=>{
      if(!buttons.length)p.axes=[0,0,0,0];
      for(const i of buttons)if(i>=12&&i<=15)p.buttons[i]={pressed:false,value:0};
      requestAnimationFrame(done);
    }));
  },{axes,buttons});
  const press=async(n,axes)=>{await input(axes,[n]);await input()};
  const active=()=>page.locator('#choices button.active').textContent();
  const starts=()=>page.evaluate(()=>window.sounds.length);
  const shot=async name=>{if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+'/'+name+'.png'})};
  await page.goto('http://localhost/controller');
  await page.waitForSelector('#panel.home');
  const choices=()=>page.locator('#choices button').allTextContents();
  assert.deepEqual(await page.evaluate(()=>window.checkButtonText()),['<b>Race</b><strong>7</strong>',0]);
  const menu=await choices();
  assert.equal(menu.length,6);
  for(const [i,name] of ['Race','Conditions','Series','Garage','Settings','First drive'].entries())assert.ok(menu[i].startsWith(name));
  // Home may paint before the first pad poll. Attachment is a level,
  // not a new press. Wait for the actual samples, never a timer or retry.
  await page.waitForFunction(()=>window.padArrow()==='ArrowDown');
  assert.match(await active(),/^Race/);
  await page.evaluate(()=>{window.inputs[1].axes[1]=0});
  await page.waitForFunction(()=>window.padArrow()==='');
  assert.match(await active(),/^Race/);
  await page.keyboard.press('Home');
  await page.locator('#choices button').nth(2).focus();
  await page.locator('#choices button').first().focus();
  await input([0,1]);await input();
  assert.match(await active(),/^Conditions/);
  await press(15);
  await press(14);
  await press(13);assert.match(await active(),/^Series/);
  await press(13);assert.match(await active(),/^Garage/);
  assert.equal(await starts(),0,'Opening the menu, changing options and moving the pad are silent');
  const before=await active();
  await press(1,[1,0]);assert.equal(await active(),before);
  await page.keyboard.press('Tab');
  await page.keyboard.press('Shift+Tab');
  const settings=page.locator('#choices button').filter({hasText:/^Settings/});
  await settings.hover();
  await settings.hover();
  await settings.click();
  assert.equal(await starts(),0,'Keyboard navigation, hover and click are silent');
  await click('Graphics');
  await cycleGraphics(page);
  await press(1);assert.match(await active(),/^Graphics/);
  await click('Driving aids');
  assert.ok(!(await choices()).some(row=>/vibration|stick dead zone/i.test(row)));
  await press(1);await click('Keyboard');
  await press(15);assert.match(await active(),/^Brake/);
  await press(13);assert.match(await active(),/^Steer right/);
  await input([-1,0]);assert.match(await active(),/^Steer left/);
  assert.ok((await choices()).includes('Arrow keysDriving'));
  await click('Arrow keys');
  assert.equal(await active(),'Arrow keysPiloting');
  await press(15);assert.equal(await active(),'Reset keys');
  await press(14);await press(0);
  assert.equal(await active(),'Arrow keysDriving');
  await press(1);assert.match(await active(),/^Keyboard/);
  assert.ok((await choices()).includes('Speed unitskm/h'));
  await click('Speed units');assert.equal(await active(),'Speed unitsmph');
  await press(14);assert.equal(await active(),'Speed unitskm/h');
  await press(15);assert.equal(await active(),'Speed unitsmph');
  await click('Controls');await press(1);assert.equal(await active(),'Controls');
  assert.equal(await starts(),0,'Changing controls and units is silent');
  await click('Sound & radio');
  assert.deepEqual((await choices()).map(text=>text.replace(/(\d+%|Captions|Off|On)$/,'')),
    ['Master volume','Engineer radio','Music volume','Replay music','Back']);
  assert.equal(await page.locator('#player').count(),0);
  await page.keyboard.press('ArrowRight');
  assert.match(await active(),/^Master volume0%/);
  await click('Engineer radio');assert.match(await active(),/Off/);
  await click('Engineer radio');assert.match(await active(),/Captions/);
  await page.keyboard.press('Home');
  await page.keyboard.press('ArrowLeft');
  assert.match(await active(),/^Master volume100%/);
  await page.keyboard.press('ArrowDown');
  await click('Replay music');assert.match(await active(),/On/);
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('riviera-08')).settings);
  assert.deepEqual([saved.speedUnits,saved.pilotArrows],['mph',false]);
  assert.deepEqual([saved.song,saved.favourites,saved.replayMusic],[12,545,true]);
  await shot('sound');
  await press(1);await page.waitForSelector('#panel.settings');
  await click('Gamepad');
  assert.ok((await choices()).some(row=>row.startsWith('Stick dead zone')));
  await input([.38,-.3,.19,.44],[5,7]);
  assert.match(await page.textContent('#padPanel strong'),/Xbox 360 Controller <8BitDo>/);
  assert.equal(await page.locator('#padPanel .lit').count(),2);
  await checkDeviceLayout(page,'#padPanel');
  await shot('gamepad');await input();await click('Test vibration');
  assert.equal((await page.evaluate(()=>window.pulse)).index,1);
  await click('Layout');await press(0);await page.waitForSelector('#panel.settings');
  // With Nintendo labels the physical west button is Y, south is B.
  await press(0);await page.waitForSelector('#panel.home');
  await click('Race');await checkSelectOverlap(page,1);await press(13);
  assert.match(await active(),/^Col du Vent/);
  assert.match(await page.textContent('#footer'),/Y Garage/);
  await press(2);await page.waitForSelector('#panel.car');
  await press(0);assert.match(await active(),/^Col du Vent/);
  assert.ok(await page.locator('button.launch').isDisabled());
  await press(0);await click('Settings');await click('Gamepad');
  await press(0);await page.waitForSelector('#panel.settings');
  await press(1);await page.waitForSelector('#panel.gamepad');
  await click('Layout');await press(1);await press(1);
  await click('Race');
  const names=['Port Azur','Col du Vent','Sirocco Park','Canyon Flight','Frostfjord','Earthrise','Borealis Sound'];
  const buttons=await choices();
  const assertStart=async()=>assert.match(await active(),/^Start/);
  const checkPhase=async(name,ready=false)=>{
    assert.equal(await page.textContent('#survey strong'),name);
    assert.equal(await page.locator('#panel.venues[data-ready]').count(),Number(ready));
    assert.equal(await page.locator('button.route:enabled').count(),ready?0:names.length);
    assert.equal(await page.locator('button[aria-pressed=true]').count(),Number(ready));
    if(ready)assert.ok((await page.textContent('button[aria-pressed=true]')).startsWith(name));
    else assert.ok((await active()).startsWith(name));
    assert.equal(await page.locator('button:enabled:is(.launch,.configure)').count(),ready?2:0);
    assert.ok(await page.locator('button.customize').isEnabled());
  };
  const hold=async button=>{
    // Hold the button and stick over more than one poll of the new screen.
    await input([0,1],[button]);
    await input([0,1],[button]);
    await input([0,1]);
    await input();
  };
  const lastRace=()=>page.evaluate(()=>localStorage.getItem('riviera-last-race'));
  const original=await lastRace();
  // Count writes too. A held direction can cycle weather all the way back
  // to the original value and still have written several unintended saves.
  await page.evaluate(()=>{
    window.writes=[];
    const set=Storage.prototype.setItem;
    Storage.prototype.setItem=function(key,value){
      window.writes.push(key);
      return set.call(this,key,value);
    };
  });
  await checkSelectOverlap(page,0);
  // A pad may send a key at the same time. Until both are released,
  // overlapping Select inputs cannot turn confirmation into a launch.
  for(const order of ['pad first','key first','two keys','pad switch']){
    if(order==='pad first'||order==='pad switch')await input([0,0],[0]);
    if(order==='pad switch'){
      // Take control with the other stick, keeping the original A down.
      await page.evaluate(()=>{
        const p=window.inputs[0];
        p.axes=[-1,0];window.pollPad(performance.now());
        p.axes=[0,0];window.pollPad(performance.now()+16);
      });
    }
    await page.keyboard.down('Enter');
    if(order==='key first')await input([0,0],[0]);
    if(order==='two keys')await page.keyboard.down('Space');
    await checkPhase('Port Azur',true);await assertStart();
    await page.keyboard.up('Enter');
    await page.locator('button.launch').click();
    await checkPhase('Port Azur',true);await assertStart();
    if(order==='two keys')await page.keyboard.up('Space');
    else await input();
    await page.keyboard.press('Escape');await checkPhase('Port Azur');
  }
  // A held Down should reach Garage but never skip past it or confirm.
  // Try both pad controls and keyboard repeats, then reconnect holding A.
  for(const device of ['D-pad','Stick','Keyboard']){
    await page.keyboard.press('End');await checkPhase('Borealis Sound');
    const trace=await page.evaluate(device=>{
      const p=window.inputs[1],rows=[];
      let now=performance.now();
      const poll=(frame,held)=>{
        now+=500;
        if(device==='Keyboard'){
          const e=new KeyboardEvent(held?'keydown':'keyup',{code:'ArrowDown',repeat:held&&frame>0});
          Object.defineProperty(e,'timeStamp',{value:now});
          dispatchEvent(e);
        }else{
          if(device==='Stick')p.axes=held?[.66,.82]:[0,0];
          else p.buttons[13]={value:Number(held),pressed:held};
          window.pollPad(now);
        }
        rows.push(document.querySelector('#panel.venues[data-preview] button.active:focus')?.textContent);
      };
      for(let frame=0;frame<4;frame++)poll(frame,frame<3);
      p.connected=false;
      window.pollPad(now+=16);
      p.connected=true;
      for(const held of [true,true,false]){
        p.buttons[0]={value:Number(held),pressed:held};
        window.pollPad(now+=16);
        rows.push(document.querySelector('#panel.venues[data-preview] button.active:focus')?.textContent);
      }
      return rows;
    },device);
    assert.deepEqual(trace,Array(7).fill('Garage'),device);
    await press(15);assert.equal(await active(),'Back');
    await press(14);assert.equal(await active(),'Garage');
    await hold(0);assert.match(await active(),/^Chassis/);
    await hold(1);assert.equal(await active(),'Garage');
    assert.equal(await page.textContent('#survey strong'),'Borealis Sound');
    assert.ok(await page.locator('button.launch').isDisabled());
    await press(12);await checkPhase('Borealis Sound');
    await press(13);assert.equal(await active(),'Garage');
    await press(13);await checkPhase('Port Azur');
  }
  for(const [i,name] of names.entries()){
    assert.ok(buttons[i].startsWith(name));
    await checkPhase('Port Azur');
    for(let step=0;step<i;step++)await press(13);
    await checkPhase(name);
    assert.equal(await page.locator('#panel.venues[data-live]').count(),i===0?1:0);
    if(i)assert.ok(await page.locator('#panel').evaluate(el=>getComputedStyle(el,'::before').backgroundImage.includes('data:image/jpeg')));
    await hold(3);assert.match(await active(),/^Chassis/);
    await hold(1);await checkPhase(name);
    await hold(0);
    await checkPhase(name,true);
    await assertStart();
    await hold(3);assert.match(await active(),/^Chassis/);
    await hold(1);await checkPhase(name,true);assert.match(await active(),/^Garage/);
    await hold(1);await checkPhase(name);
    await press(1);await page.waitForSelector('#panel.home');
    assert.match(await active(),/^Race/);
    assert.equal(await lastRace(),original);
    await press(0);await page.waitForSelector('#panel.venues');
  }
  // Keep the pad deflected past the repeat delay while another device
  // takes over. Wait for a real game frame even on a slow CI runner.
  const holdRight=async during=>{
    await page.evaluate(async()=>{
      window.inputs[1].axes=[1,0];
      await new Promise(requestAnimationFrame);
    });
    await during();
    await page.evaluate(async()=>{
      const until=performance.now()+450;
      let now=await new Promise(requestAnimationFrame);
      while(now<until)now=await new Promise(requestAnimationFrame);
      window.inputs[1].axes=[0,0];
      await new Promise(requestAnimationFrame);
    });
  };
  // The held stick must not start adjusting the chassis on the new screen.
  await holdRight(()=>page.keyboard.press('g'));
  assert.match(await active(),/^Chassis/);
  await press(1);await checkPhase('Port Azur');
  await holdRight(()=>page.keyboard.press('Enter'));
  await checkPhase('Port Azur',true);await assertStart();
  await holdRight(()=>page.locator('button.option').last().hover());
  assert.match(await active(),/^Conditions/);
  await press(1);await checkPhase('Port Azur');
  await holdRight(()=>click('Port Azur'));await assertStart();
  await holdRight(()=>page.keyboard.press('Home'));await assertStart();
  await checkBackgroundSelect(page);
  await press(15);assert.match(await active(),/^Race setup/);
  await press(0);assert.match(await active(),/^Grand Prix/);
  await press(1);assert.match(await active(),/^Race setup/);
  // Shared adjustments span both columns. A diagonal wobble should neither
  // change the format nor send us down the left column on the next step.
  const column=await page.evaluate(()=>{
    const p=window.inputs[1],rows=[];
    let now=performance.now();
    for(const axes of [[.73,.81],[.82,.76],[.74,.77],[0,0],[0,1],[0,0],[0,1],[0,0],[0,1],[0,0]]){
      p.axes=axes;
      window.pollPad(now+=1000/60);
      rows.push(document.querySelector('#choices .active')?.textContent);
    }
    return rows;
  });
  assert.deepEqual(column.slice(0,4),Array(4).fill('FormatGrand Prix'));
  assert.match(column[4],/^Conditions/);
  assert.match(column[6],/^Back/);
  assert.match(column[8],/^Race setup/);
  await press(1);await checkPhase('Port Azur');
  assert.deepEqual(await page.evaluate(()=>window.writes),[],'Browsing and confirming must never save');
  // Select a different circuit after backing out. Check setup, garage
  // and real pointer movement across disabled controls in each phase.
  for(const [i,name] of names.entries()){
    if(i)await press(13);
    await checkPhase(name);
    await press(15);await checkPhase(name);
    await press(0);await checkPhase(name,true);
    await press(15);assert.match(await active(),/^Race setup/);
    await press(14);await assertStart();
    await press(12);assert.match(await active(),/^Garage/);
    await press(13);await assertStart();
    if(name==='Port Azur'||name==='Canyon Flight'){
      const road=i===0;
      await press(15);await press(0);await press(13);
      assert.match(await page.textContent('#footer'),/D-pad Navigate.*Adjust.*A Select.*B Back/);
      const initial=await active();
      assert.equal(initial,road?'Field7 cars · 6 rivals':'Field5 cars · 4 rivals');
      await press(15);
      assert.equal(await active(),road?'Field2 cars · 1 rival':'FieldSolo');
      await input([-1,0]);await input();assert.equal(await active(),initial);
      if(road){
        await press(13);await press(13);assert.match(await active(),/^Sessions/);
        await press(0);assert.match(await active(),/^Practice/);
        assert.match(await page.textContent('#footer'),/D-pad Navigate.*Adjust.*A Select.*B Back/);
        await press(1);assert.match(await active(),/^Sessions/);
      }
      await press(1);assert.match(await active(),/^Race setup/);
    }
    if(name==='Frostfjord'||name==='Borealis Sound'){
      await page.evaluate(()=>document.fonts.ready);
      await shot(name==='Frostfjord'?'fjord-menu':'dive-menu');
      await click('Race setup');
      assert.equal(await page.textContent('#heading'),name);
      if(name==='Frostfjord'){
        await click('Guidance');await click('Approach');await click('Approach');
        assert.match(await active(),/Assist/);
      }else{
        assert.match(await page.textContent('#choices'),/GuidanceDirectApproachAssist/);
        await page.locator('#choices button').filter({hasText:/^Approach/}).first().focus();
        assert.match(await active(),/Assist/);
      }
      await shot(name==='Frostfjord'?'fjord-event':'dive-event');
      await press(1,[1,0]);
      await page.waitForSelector('#panel.venues');
      assert.equal(await page.textContent('#survey strong'),name);
      assert.match(await active(),/^Race setup/);
    }
    await press(1);await checkPhase(name);
  }
  // A parked cursor over the wrong route cannot steal controller focus.
  await page.locator('button.route').nth(1).hover();
  await press(13);await checkPhase('Sirocco Park');
  await page.keyboard.press('Enter');await checkPhase('Sirocco Park',true);
  await page.locator('button.route').nth(4).hover();
  await checkPhase('Sirocco Park',true);await assertStart();
  await press(1);await input();await checkPhase('Sirocco Park');
  await press(0);await click('Back');await checkPhase('Sirocco Park');
  assert.equal(await lastRace(),original);
  await press(1);await page.waitForSelector('#panel.home');
  assert.match(await active(),/^Race/);
  await press(13);await press(13);await press(0);await press(13);
  assert.match(await active(),/^Championship.*3 or 6 weekends/);
  await press(0);assert.match(await active(),/^Calendar6 rounds/);
  assert.match(await page.textContent('#footer'),/D-pad Navigate.*Adjust.*A Select.*B Back/);
  await press(15);assert.match(await active(),/^Calendar3 rounds/);
  await press(1);assert.match(await active(),/^Championship/);
  await press(1);assert.match(await active(),/^Series/);
  await press(12);await press(12);await press(0);await page.waitForSelector('#panel.venues');
  await checkPhase('Port Azur');
  await click('Col du Vent');await click('Garage');await click('Chassis');
  await press(1);await page.waitForSelector('#panel.venues');
  await checkPhase('Col du Vent',true);assert.match(await active(),/^Garage/);
  await press(1);await checkPhase('Col du Vent');
  await click('Back');await click('Garage');await click('Done');
  await page.waitForSelector('#panel.home');
  assert.match(await active(),/^Garage/);
  assert.equal(await starts(),0,'Browsing all seven circuits and changing settings starts no sounds');

  // Check the same controls with live audio contexts after the flyover.
  await click('Race');
  await press(0);await checkPhase('Port Azur',true);
  await press(0);
  await page.waitForFunction(()=>window.mix().scene==='intro'&&window.mix().volume>.5);
  await page.keyboard.press('Enter');
  await page.waitForFunction(()=>window.mix().recorded>2);
  assert.deepEqual(await page.evaluate(()=>window.sounds.filter(hz=>hz===740||hz===1280)),
    [740,740,740,1280],'Three countdown tones and release');
  const waitForSilence=()=>page.waitForFunction(()=>{
    const {scene,fading,volume}=window.mix();
    return scene==='off'&&!fading&&volume<.001;
  });
  await press(9);
  await page.waitForSelector('#panel.pause');
  await waitForSilence();
  const paused=await starts();
  await press(13);
  await page.keyboard.press('Tab');
  await click('Settings');
  await click('Sound & radio');
  await press(1);
  assert.match(await active(),/^Sound & radio/);
  await click('Graphics');
  await press(15);await press(15);
  await checkGraphics(page,4,8);
  await press(1);assert.match(await active(),/^Graphics/);
  await press(1);
  await page.waitForSelector('#panel.pause');
  assert.match(await active(),/^Settings/);
  assert.equal(await starts(),paused,'Pause and its submenus stay silent at full volume');
  await click('Instant replay');
  await page.waitForFunction(()=>window.mix().scene==='replay'&&window.mix().volume>.5);
  await page.keyboard.press('Escape');
  await page.waitForSelector('#panel.pause');
  await waitForSilence();
  assert.match(await active(),/^Instant replay/);
  await page.reload();
  await page.waitForSelector('#panel.home');
  await click('Settings');await click('Graphics');
  await checkGraphics(page,4,8);
  await checkResume(page,press);
  assert.deepEqual(errors,[]);
  console.log('Silent menus and Pause, saved music choices, dual pads, vibration, previews, intro, lights and replay passed.');
}finally{await browser.close()}
