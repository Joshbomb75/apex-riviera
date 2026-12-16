// Use the built stylesheet and art. Drive the real menus from two simulated gamepads.
import {build} from 'esbuild';
import {chromium} from 'playwright-core';
import {readFileSync as file} from 'node:fs';
import assert from 'node:assert/strict';
const js=file('src/main.js','utf8').replace("import {createGraphics} from './graphics.js';", `
import {createTrack} from './track.js';
function createGraphics(el,settings){
  const track=createTrack(null,settings.venue);
  track.setLights=()=>{};
  return {renderer:{domElement:el},track,draw(){},updateSettings(){},changeCar(){},dispose(){}};
}
window.checkButtonText=()=>{
  const button=document.createElement('button');
  buttonLabel(button,'<b>Race</b>','race','<strong>7</strong>');
  return [button.textContent,button.querySelectorAll('b,strong').length];
};
window.mix=()=>({
  scene:music.current?.scene??'off', fading:music.fading.length,
  volume:audio.output?.gain.value, recorded:recording?.end
});
`);
const bundle=await build({stdin:{contents:js,resolveDir:process.cwd()+'/src'},bundle:true,write:false});
const html=file('dist/index.html','utf8').replace(/<meta http-equiv=.*?>/,'')
  .replace(/<script>[\s\S]*<\/script>/,()=>'<script>'+bundle.outputFiles[0].text+'</script>');
const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',args:['--no-sandbox']});
try{
  const page=await browser.newPage({viewport:{width:1280,height:720}});
  page.setDefaultTimeout(30000);
  const errors=[];
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
  await page.route('**/*',r=>r.fulfill({contentType:'text/html',body:html}));
  await page.addInitScript(()=>{
    // Keep the old track selection and a mix of old and new favourites.
    localStorage.setItem('riviera-08',JSON.stringify({settings:{volume:100,music:100,song:12,favourites:545}}));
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
  assert.equal(menu.length,5);
  for(const [i,name] of ['Race','Conditions','Series','Garage','Settings'].entries())assert.ok(menu[i].startsWith(name));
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
  assert.deepEqual([saved.song,saved.favourites,saved.replayMusic],[12,545,true]);
  await shot('sound');
  await press(1);await page.waitForSelector('#panel.settings');
  await click('Gamepad');
  await input([.38,-.3,.19,.44],[5,7]);
  assert.match(await page.textContent('#padPanel strong'),/Xbox 360 Controller <8BitDo>/);
  assert.equal(await page.locator('#padPanel .lit').count(),2);
  await shot('gamepad');await input();await click('Test vibration');
  assert.equal((await page.evaluate(()=>window.pulse)).index,1);
  await click('Layout');await press(0);await page.waitForSelector('#panel.settings');
  // With Nintendo labels the physical west button is Y, south is B.
  await press(0);await page.waitForSelector('#panel.home');
  await click('Race');await press(13);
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
  await press(15);assert.match(await active(),/^Race setup/);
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
    [740,740,740,740,740,1280],'Five countdown tones and lights out');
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
  await press(1);
  await page.waitForSelector('#panel.pause');
  assert.equal(await starts(),paused,'Pause and its submenus stay silent at full volume');
  await click('Instant replay');
  await page.waitForFunction(()=>window.mix().scene==='replay'&&window.mix().volume>.5);
  await page.keyboard.press('Escape');
  await page.waitForSelector('#panel.pause');
  await waitForSilence();
  assert.deepEqual(errors,[]);
  console.log('Silent menus and Pause, saved music choices, dual pads, vibration, previews, intro, lights and replay passed.');
}finally{await browser.close()}
