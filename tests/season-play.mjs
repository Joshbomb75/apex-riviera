// Run node tests/season-play.mjs after building. The browser runs the
// game UI and real 120 Hz practice, qualifying and race sessions. Only the
// 3D renderer is replaced so six full weekends do not require a fast GPU.
import {leaveFromPause} from './pause-exit.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gameScript} from './browser-renderer.mjs';
import {chromium} from 'playwright-core';

const source = name => readFileSync('src/'+name, 'utf8');
const probe = `
// Run only to just before the timing line. The game's normal animation loop
// crosses it and handles personal bests, results, persistence and navigation.
const pilots=new WeakMap();
window.seasonTest={
  nextLine(){
    const s=session;
    if(mode!=='drive'||s.finishTime!==null)throw Error('No live session');
    if(!pilots.has(s))pilots.set(s,new Benchmark());
    const pilot=pilots.get(s),target=s.laps.length+1;
    const line=85+target*s.track.length;
    for(let tick=0;tick<30000;tick++){
      if(s.player.s>=line-1.5)return target;
      s.tick(pilot.control(s),audio);
    }
    throw Error('Time limit reaching lap '+target+' on '+s.track.id);
  },
  laps:()=>session.laps.length,
  inspect(){
    const s=session;
    return {
      stage:s.stage,venue:s.track.id,wet:s.race.wet,distance:s.totalLaps,
      golden:settings.golden,dynamic:!!s.weather,personal:best,
      grid:s.grid,order:s.order.map(c=>c.id),lapTimes:s.laps,valid:s.lapValid,
      times:s.race.cars.map(c=>s.results.get(c)??null),finish:s.finishTime,
      bestLap:Number.isFinite(s.bestLap)?s.bestLap:null,
      penalty:s.player.penalty,stops:s.player.stops
    };
  },
  repeatResults:()=>results()
};
`;
const script = await gameScript({probe});
const html = source('index.html').replace(/<meta http-equiv=.*?>/,'')
  .replace('<!--style-->',()=>readFileSync('dist/index.html','utf8').match(/<style>.*?<\/style>/s)[0])
  .replace('<!--bundle-->',()=>'<script>'+script+'</script>');

const old = {
  settings:{venue:'dune',wet:true,films:false,volume:0,radio:false,distance:3},
  records:{'azur-dry':50.123,'summit-wet':85.456},
  qualifications:{'azur-dry':{time:50.123,grid:[0,1,3,4,2,6,5]}},
  cup:[[2,4,3,1,5,0,6],[0,3,2,1,4,6,5]]
};
const schedule = [
  ['azur',false], ['summit',true], ['dune',false],
  ['summit',false], ['dune',true], ['azur',true]
];

// Calculate points and countback independently of the game's standings code.
const awards = [25,18,15,12,10,8,6];
function classification(results) {
  const rows = awards.map((_,id)=>{
    const positions=results.map(r=>r.order.indexOf(id));
    return {
      id, points:positions.reduce((sum,i)=>sum+awards[i],0),
      counts:awards.map((_,i)=>positions.filter(place=>place===i).length),
      last:positions.at(-1)
    };
  });
  rows.sort((a,b)=>{
    if(a.points!==b.points)return b.points-a.points;
    for(let i=0;i<awards.length;i++)if(a.counts[i]!==b.counts[i])return b.counts[i]-a.counts[i];
    return a.last-b.last;
  });
  return rows.map(({id,points})=>({id,points}));
}

const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',args:['--no-sandbox']});
try {
  const page=await browser.newPage({viewport:{width:1280,height:720}});
  page.setDefaultTimeout(180000);
  const errors=[];
  page.on('pageerror',err=>{errors.push(err.message);console.error(err.message)});
  await page.route('**/*',r=>r.fulfill({contentType:'text/html',body:html}));
  await page.addInitScript(data=>{
    if(!localStorage.getItem('riviera-07'))localStorage.setItem('riviera-07',JSON.stringify(data));
  },old);
  const saved=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('riviera-08')));
  const season=async()=>(await saved()).season;
  const panel=name=>page.waitForSelector('#panel.'+name,{timeout:30000});
  const click=prefix=>page.evaluate(prefix=>{
    const buttons=[...document.querySelectorAll('#choices button')];
    const button=buttons.find(b=>b.textContent.startsWith(prefix));
    if(!button)throw Error('Missing '+prefix+' among '+buttons.map(b=>b.textContent).join(' / '));
    button.click();
    return document.querySelector('#choices button.active')?.textContent;
  },prefix);
  const go=async(button,id)=>{await click(button);await panel(id)};
  const resume=async()=>{
    const before=await season();
    await page.reload();
    await panel('home');
    await go('Series','series');
    await go('Championship','championship');
    assert.deepEqual(await season(),before,'Reload changed championship state');
  };
  const inspect=()=>page.evaluate(()=>window.seasonTest.inspect());
  const start=async(button,stage)=>{
    await click(button);
    await page.waitForSelector('#hud',{timeout:30000});
    const info=await inspect();
    assert.equal(info.stage,stage);
    return info;
  };
  const lap=async()=>{
    const target=await page.evaluate(()=>window.seasonTest.nextLine());
    await page.waitForFunction(n=>window.seasonTest.laps()===n,target,{timeout:15000});
    return inspect();
  };
  const pauseToHub=async()=>{
    await page.keyboard.press('Escape');
    await panel('pause');
    await leaveFromPause(page,click,'Championship');await panel('championship');
  };
  const focused=()=>page.textContent('#choices button.active');
  const checkRanks=async results=>{
    await go('Standings','standings');
    const rows=await page.locator('#classification .driverLine[data-id]').evaluateAll(nodes=>nodes.map(n=>({
      id:Number(n.dataset.id),points:parseInt(n.querySelector('.driverPoints').textContent,10)
    })));
    assert.deepEqual(rows,classification(results));
    assert.equal(rows.reduce((sum,row)=>sum+row.points,0),94*results.length);
    if(results.length===1){
      // A single result needs neither a one-value selector nor a second
      // route to the parent table.
      await go('Round results','archive');
      assert.deepEqual(await page.locator('#choices button').allTextContents(),['Back']);
      await page.keyboard.press('Escape');await panel('standings');
      assert.equal(await focused(),'Round results');
    }
    await go('Back','championship');
    assert.equal(await focused(),'Standings');
  };

  await page.goto('http://localhost/season-play');
  await panel('home');
  await go('Series','series');
  await go('Championship','championship');
  for(const [name,values] of [
    ['Calendar',[/3/,/6/]],['Race distance',[/9/,/3/]],
    ['Weather',[/Sunny day/i,/Night rain/i,/Mixed/i]]
  ])for(const expected of values)assert.match(await click(name),expected);
  await go('Start season','championship');
  const migrated=await saved();
  assert.equal(migrated.settings.films,false);
  assert.deepEqual(migrated.cup,old.cup);
  assert.deepEqual(migrated.records,old.records);
  assert.deepEqual(migrated.qualifications,old.qualifications);
  assert.deepEqual(migrated.season,{
    version:1,rounds:6,distance:3,weather:'mixed',results:[],practice:null,qualifying:null
  });

  await go('Race weekend','round');
  await start('Practice','practice');
  const practice=await lap();
  assert.equal(practice.valid[0],true);
  assert.ok(practice.lapTimes[0]>0);
  await pauseToHub();
  assert.equal((await season()).practice,practice.lapTimes[0]);
  await resume();

  const completed=[];
  for(const [index,[venue,wet]] of schedule.entries()){
    await go('Race weekend','round');
    let qualifying=null;
    // Qualify once in each condition. The remaining races must not inherit
    // another round's grid or a 0.7 standalone qualifying time.
    if(index<2){
      await start('Qualifying','qualifying');
      const q=await lap();
      await panel('finish');
      assert.deepEqual(q.valid,[true]);
      qualifying={time:q.lapTimes[0],grid:q.grid};
      assert.deepEqual((await season()).qualifying,qualifying);
      await go('Race weekend','round');
      if(index===0){
        await resume();
        await go('Race weekend','round');
        await start('Start race','race');
        await pauseToHub();
        assert.deepEqual((await season()).qualifying,qualifying);
        assert.equal((await season()).results.length,0);
        await go('Race weekend','round');
      }
    }
    const grid=await start('Start race','race');
    assert.deepEqual([grid.venue,grid.wet,grid.distance],[venue,wet,3]);
    if(qualifying)assert.deepEqual(grid.grid,qualifying.grid);
    else assert.equal(grid.grid.at(-1),0);
    assert.deepEqual(grid.order,grid.grid);
    if(index===2)await page.keyboard.press('x'); // Request service on the desert straight.
    let flag;
    for(let lapNo=1;lapNo<=3;lapNo++){
      flag=await lap();
      assert.equal(flag.lapTimes.length,lapNo);
      if(lapNo===1){
        assert.equal(await page.locator('#liveLabel').textContent(),'Live title');
        assert.match(await page.locator('#liveRank').textContent(),/^P[1-7] +\/ +\+\d+ pts$/);
      }
      if(index===4 && lapNo===1)await page.keyboard.press('r'); // Impose a recovery penalty.
    }
    await panel('finish');
    assert.ok(flag.finish>0);
    assert.equal(flag.finish,flag.times[0]);
    if(index===2)assert.equal(flag.stops,1);
    if(index===4)assert.ok(flag.penalty>=5);
    completed.push({
      venue,wet,grid:grid.grid,order:flag.order,times:flag.times,
      practice:index===0?practice.lapTimes[0]:null,qualifying:qualifying?.time??null,
      bestLap:flag.bestLap,penalty:flag.penalty,stops:flag.stops
    });
    const stored=await season();
    assert.deepEqual(stored.results,completed);
    assert.equal(stored.practice,null);
    assert.equal(stored.qualifying,null);
    await page.evaluate(()=>window.seasonTest.repeatResults());
    assert.deepEqual(await season(),stored,'A repeated results panel awarded points twice');
    await go('Championship','championship');
    await checkRanks(completed);
    if(index===2 || index===5)await resume();
    console.log('Round',index+1,venue,wet?'wet':'dry','P'+(flag.order.indexOf(0)+1),flag.finish.toFixed(3)+' s');
  }

  await checkRanks(completed);
  assert.match(await page.locator('#heading').textContent(),/Season complete|Champion/i);
  const table=classification(completed);
  assert.equal(await page.locator('.seasonWinner strong').textContent(),table[0].points+' pts');
  const rank=table.findIndex(r=>!r.id)+1;
  assert.equal(await page.locator('.seasonStats strong').first().textContent(),'P'+rank);
  assert.ok(!(await page.locator('#choices button').allTextContents()).some(b=>b.startsWith('Race weekend')));
  await go('Round results','archive');
  // The compact stylesheet must keep the results alongside the summary.
  // A transformed sheet used to move the table on top of the controls.
  const viewport=page.viewportSize();
  await page.setViewportSize({width:800,height:450});
  await page.evaluate(()=>document.fonts.ready);
  for(const result of completed){
    await click('Round');
    const table=await page.locator('#roundRecord').boundingBox();
    const sheet=await page.locator('.sheet').boundingBox();
    const footer=await page.locator('#footer').boundingBox();
    assert.ok(table.x>sheet.x+sheet.width&&table.x+table.width<=800,'Archive columns overlap or overflow');
    assert.ok(table.y>=0&&table.y+table.height<footer.y,'Archive table clipped or over footer');
    const finish=result.order.indexOf(0);
    const row=page.locator('#roundRecord .resultLine.player');
    assert.equal(await row.locator('strong').first().textContent(),String(finish+1).padStart(2,'0'));
    assert.equal(await row.locator('span').first().textContent(),'P'+(result.grid.indexOf(0)+1));
    assert.equal(await row.locator('strong').last().textContent(),String(awards[finish]));
    assert.ok((await page.locator('#subtitle').textContent()).includes(result.wet?'Night rain':'Sunny day'));
    const details=await page.locator('#extra .row').evaluateAll(nodes=>Object.fromEntries(
      nodes.map(n=>[n.querySelector('span').textContent,n.querySelector('b').textContent])));
    assert.equal(details['Pit stops'],String(result.stops));
    assert.equal(details.Penalty,'+'+result.penalty+' s');
  }
  await page.setViewportSize(viewport);
  await click('Round');
  const selectedRound=await focused();
  await go('Standings','standings');
  assert.deepEqual(await page.locator('#choices button').allTextContents(),['Back']);
  await go('Back','archive');
  assert.equal(await focused(),'Standings');
  assert.equal(await page.textContent('#choices button:first-child'),selectedRound);
  await go('Back','championship');
  assert.equal(await focused(),'Round results');
  await go('New season','championship');
  await go('Start season','replaceSeason');
  await go('Keep season','championship');
  assert.equal(await focused(),'Start season');
  await go('Back','championship');
  assert.equal(await focused(),'New season');
  assert.deepEqual((await season()).results,completed);
  assert.deepEqual((await saved()).cup,old.cup);
  assert.deepEqual((await saved()).qualifications,old.qualifications);
  assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('riviera-07'))),old);
  // A three-round calendar must not replace the weather, field, personal
  // best or qualifying grid used by a standalone shortcut. Cover quitting
  // a round and going straight from Championship to another series.
  const back=()=>page.keyboard.press('Escape');
  for(const sky of ['wet','golden','changing']){
    const wet=sky==='wet',golden=sky==='golden',dynamic=sky==='changing';
    const settings={...old.settings,wet,golden,dynamic,roadCars:2,distance:9};
    const records={'dune-wet':92.345,'dune-dry':91.235,'dune-golden':94.731,'azur-wet':61.205,'azur-dry':50.123};
    const quick={course:'dune',road:'dune',trial:false,weekend:dynamic};
    const fixture={...old,settings,records,cup:[],season:null};
    await page.evaluate(({fixture,quick})=>{
      localStorage.setItem('riviera-08',JSON.stringify(fixture));
      localStorage.setItem('riviera-last-race',JSON.stringify(quick));
    },{fixture,quick});
    const preserved=async()=>{
      const save=await saved(),s=save.settings;
      assert.deepEqual([s.wet,s.golden,s.dynamic,s.distance,s.roadCars],[wet,golden,dynamic,9,2]);
      assert.deepEqual(save.records,records);
      assert.deepEqual(save.qualifications,old.qualifications);
      assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('riviera-last-race'))),quick);
      assert.equal(save.season.rounds,3);
    };
    await page.reload();await panel('home');
    await go('Series','series');await go('Championship','championship');
    await click('Calendar');
    assert.equal(await page.locator('#calendar .calendarEntry').count(),3);
    assert.match(await page.textContent('#calendar'),/Practice → Qualifying → Race.*Port Azur.*Next.*Race points/);
    if(!wet){await click('Weather');await click('Weather')}
    await go('Start season','championship');
    const round=async()=>{
      await go('Race weekend','round');
      const grid=await start('Start race','race');
      assert.deepEqual([grid.order.length,grid.wet,grid.golden,grid.dynamic,grid.personal],
        [7,!wet,false,false,records[wet?'azur-dry':'azur-wet']]);
      await preserved();
    };
    await round();
    await resume();
    for(const series of ['Riviera Cup','World Tour']){
      await round();
      await pauseToHub();await back();await panel('series');
      await click(series);
      if(series==='Riviera Cup'){
        const cup=await start('Race Port Azur','cup');
        assert.deepEqual([cup.order.length,cup.wet,cup.golden,cup.dynamic],[7,wet,golden,false]);
        await back();await leaveFromPause(page,click,'Riviera Cup');await panel('cup');
      }else{
        const tour=await start('Start round','world');
        assert.equal(tour.order.length,5);
        await back();await leaveFromPause(page,click,'World Tour');await panel('worldTour');
      }
      await preserved();
      await back();await panel('series');await go('Championship','championship');
    }
    await go('Main menu','home');
    await click('Settings');await click('Graphics');await click('Performance test');
    await click('Quick sample');await page.waitForSelector('#hud');
    assert.equal((await inspect()).order.length,7);
    await back();await panel('tests');await preserved();
    await page.reload();await panel('home');await click('Race');
    assert.equal(await page.textContent('#survey strong'),'Sirocco Park');
    await click('Sirocco Park');
    const repeat=await start(dynamic?'Start race':'Start Grand Prix',dynamic?'race':undefined);
    assert.deepEqual([repeat.order.length,repeat.wet,repeat.golden,repeat.dynamic,repeat.personal],
      [dynamic?7:2,wet,golden,dynamic,records['dune-'+(dynamic?'dry':sky)]]);
    console.log('Standalone',sky,'preserved through Championship, Cup, Tour, quick sample and reload.');
  }
  assert.deepEqual(errors,[]);
  console.log('Season migration, calendar, practice, qualifying, pause, reload, six classifications, points and archive passed.');
} finally {await browser.close()}
