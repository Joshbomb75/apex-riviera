// Use the built stylesheet and art. Drive the real menus from two simulated gamepads.
import {build} from 'esbuild';
import {songNames} from '../src/songs.js';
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
  const shot=async name=>{if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+'/'+name+'.png'})};
  await page.goto('http://localhost/controller');
  await page.waitForSelector('#panel.home');
  const choices=()=>page.locator('#choices button').allTextContents();
  const menu=await choices();
  assert.equal(menu.length,4);
  for(const [i,name] of ['Race','Series','Garage','Settings'].entries())assert.ok(menu[i].startsWith(name));
  await input([0,1]);await input();
  assert.match(await active(),/^Series/);
  await press(13);assert.match(await active(),/^Garage/);
  const before=await active();
  await press(1,[1,0]);assert.equal(await active(),before);
  await click('Settings');await click('Sound & radio');
  await page.waitForFunction(()=>document.querySelector('#trackName').textContent==='Coastal Run');
  await click('Engineer radio');assert.match(await active(),/Off/);
  await click('Engineer radio');assert.match(await active(),/Captions/);
  await click('Menu track');
  for(const song of songNames){
    assert.ok((await active()).includes(song));
    await page.waitForFunction(name=>document.querySelector('#trackName').textContent===name,song);
    if(song==='Coastal Run Arcade'){
      assert.equal(await page.locator('#player').evaluate(e=>e.scrollWidth<=e.clientWidth+1),true);
      await shot('music');
    }
    await input([1,0]);await input();
  }
  assert.match(await active(),/Shuffle/);
  await press(15);
  assert.match(await active(),/Favourites/);
  await press(15);
  assert.match(await active(),/Playlist/);
  await click('Favourite');await input();
  assert.match(await active(),/Saved/);
  await click('Skip track');await input();
  assert.match(await page.textContent('#starState'),/Add/);
  assert.equal(await page.locator('#player').evaluate(e=>e.scrollWidth<=e.clientWidth+1),true);
  await press(1);await page.waitForSelector('#panel.settings');
  await click('Gamepad');
  await input([.38,-.3,.19,.44],[5,7]);
  assert.match(await page.textContent('#padPanel strong'),/Xbox 360 Controller <8BitDo>/);
  assert.equal(await page.locator('#padPanel .lit').count(),2);
  await shot('gamepad');await input();await click('Test vibration');
  assert.equal((await page.evaluate(()=>window.pulse)).index,1);
  await click('Layout');await press(0);await page.waitForSelector('#panel.settings');
  await press(1);await page.waitForSelector('#panel.gamepad');
  await click('Layout');await press(1);await press(1);
  await click('Race');
  const names=['Port Azur','Col du Vent','Sirocco Park','Canyon Flight','Frostfjord','Earthrise','Borealis Sound'];
  const buttons=await choices();
  assert.match(await active(),/^Start/);
  for(const [i,name] of names.entries()){
    assert.ok(buttons[i].startsWith(name));
    assert.equal(await page.textContent('#survey strong'),name);
    assert.ok(await page.locator('#panel').evaluate(el=>getComputedStyle(el,'::before').backgroundImage.includes('data:image/jpeg')));
    if(name==='Frostfjord'||name==='Borealis Sound'){
      await page.evaluate(()=>document.fonts.ready);
      await shot(name==='Frostfjord'?'fjord-menu':'dive-menu');
      await click('Race setup');
      assert.equal(await page.textContent('#heading'),name);
      await click('Guidance');await click('Approach');await click('Approach');
      assert.match(await active(),/Assist/);
      await shot(name==='Frostfjord'?'fjord-event':'dive-event');
      await press(1,[1,0]);
      await page.waitForSelector('#panel.venues');
      assert.equal(await page.textContent('#survey strong'),name);
      assert.match(await active(),/^Race setup/);
    }
    const action=(await active()).match(/^(Start|Race setup)/)[0];
    await input([1,0]);await input();
    assert.ok((await active()).startsWith(action));
  }
  assert.equal(await page.textContent('#survey strong'),'Port Azur');
  // Browsing a different venue and pressing Back must leave the last race intact.
  await press(14);
  assert.equal(await page.textContent('#survey strong'),'Borealis Sound');
  await press(1);await page.waitForSelector('#panel.home');
  assert.match(await active(),/^Race/);
  await press(0);await page.waitForSelector('#panel.venues');
  assert.match(await active(),/^Start/);
  assert.equal(await page.textContent('#survey strong'),'Port Azur');
  await click('Col du Vent');await click('Garage');await click('Chassis');
  await press(1);await page.waitForSelector('#panel.venues');
  assert.equal(await page.textContent('#survey strong'),'Col du Vent');
  await press(1);await click('Garage');await click('Done');
  await page.waitForSelector('#panel.home');
  assert.match(await active(),/^Garage/);
  assert.deepEqual(errors,[]);
  console.log('Dual pads, layouts, vibration, seven previews and event navigation passed.');
}finally{await browser.close()}
