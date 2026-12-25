import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Gamepads,pulse} from '../src/gamepad.js';
import {courses,courseCard} from '../src/courseCards.js';
import {pickerInput,primary,setupRow,formatRow,weatherRow,garageRow,backRow} from '../src/menuFocus.js';
const device=(index,down=[],axes=[0,0])=>({index,id:'controller '+index,axes,mapping:'standard',buttons:Array.from({length:17},(_,i)=>({pressed:down.includes(i)}))});
test('menu follows a second pad, locks in a race and disarms a held button after removal',()=>{
  const game=new Gamepads();
  game.read([device(0),device(1)],true,0);
  const next=game.read([device(0),device(1,[13])],true,20);
  assert.equal(next.pad.index,1);
  assert.equal(next.step,'ArrowDown');
  assert.equal(game.read([device(0,[0]),device(1)],false,30).pad.index,1);
  assert.ok(game.read([device(0,[0])],false,40).disconnected);
  assert.equal(game.read([device(0,[0])],true,50).edges[0],false);
  game.read([device(0),device(1)],true,60);
  game.select(1);
  assert.equal(game.read([device(0),device(1,[0])],true,80).pad.index,0);
});
test('stick ignores drift, repeats deliberately, swaps face buttons by label',()=>{
  const game=new Gamepads();
  const read=(x,y,t,b=[])=>game.read([device(0,b,[x,y])],true,t,true);
  assert.equal(read(.28,.18,0).step,'');
  assert.equal(read(.64,.88,30).step,'ArrowDown');
  assert.equal(read(.1,.48,170).step,'');
  assert.equal(read(0,.86,500).step,'ArrowDown');
  assert.equal(read(0,.86,580).step,'');
  assert.equal(read(0,.86,680).step,'ArrowDown');
  assert.equal(read(-1,0,700).step,'ArrowLeft');
  assert.ok(read(0,0,750,[0]).edges[1]);
  assert.ok(read(0,0,760,[1]).edges[0]);
});
test('pulse acknowledges missing motors, strength and failures',async()=>{
  assert.match(await pulse(device(0),.5),/no dual rumble/);
  const pad={vibrationActuator:{playEffect(){throw Error()}}};
  assert.match(await pulse(pad,.5),/unavailable/);
  assert.match(await pulse(pad,0),/Reduced/);
});
test('all seven mapped circuits have distinct cards and elevation traces',()=>{
  assert.equal(new Set(courses.map(i=>courseCard(i).name)).size,7);
  for(const i of courses){
    const {text}=courseCard(i);
    assert.match(text,/Elevation profile/);
    assert.doesNotMatch(text,/NaN|Infinity|undefined/);
  }
});
test('controller follows visible rows in both directions and never traps focus below the circuits',()=>{
  for(const stick of [false,true]){
    const manager=new Gamepads();
    let selected=primary,browseIndex=0,rightColumn=false,actions=0,now=0;
    const list=Array.from({length:weatherRow+1},()=>['',()=>actions++]);
    const commands={children:list.map(()=>({disabled:false,hidden:false}))};
    const focus=(row,column)=>{
      assert.ok(!commands.children[row].disabled&&!commands.children[row].hidden);
      selected=row;
      if(column!==undefined)rightColumn=column;
      else if([primary,setupRow,garageRow,backRow].includes(row))rightColumn=row===setupRow||row===backRow;
      browseIndex=row<primary?row:0;
    };
    const input=(code,fromPad=true)=>pickerInput(code,{commands,circuitReady:true,browseIndex,rightColumn,selected,list,focus,direct:true,fromPad});
    const poll=(y=0,elapsed=16)=>{
      const sample=manager.read([device(0,stick||!y?[]:[y<0?12:13],stick?[0,y]:[0,0])],true,now+=elapsed);
      if(sample.step)input(sample.step);
      assert.equal(actions,0,'Directional input must only move focus');
      return selected;
    };
    const tap=y=>{const row=poll(y);poll();return row};
    poll();
    assert.deepEqual([tap(-1),tap(-1),tap(-1),tap(-1)],[garageRow,weatherRow,formatRow,primary-1]);
    assert.deepEqual([tap(1),tap(1),tap(1),tap(1),tap(1)],[formatRow,weatherRow,garageRow,primary,0]);
    focus(primary-1);
    assert.deepEqual([poll(1),poll(1,200),poll(1,200),poll(1,165),poll(1,165),poll()],[formatRow,formatRow,weatherRow,garageRow,primary,primary]);
    focus(backRow);
    assert.deepEqual([tap(-1),tap(-1),tap(-1)],[weatherRow,formatRow,primary-1]);
    assert.deepEqual([tap(1),tap(1),tap(1),tap(1)],[formatRow,weatherRow,garageRow,primary]);
    // Enter the right column, skip hidden Conditions and return via Back.
    input('ArrowRight');assert.equal(selected,setupRow);
    assert.equal(tap(1),formatRow);
    commands.children[weatherRow].hidden=true;
    assert.equal(tap(1),backRow);
    assert.equal(tap(1),setupRow);
    assert.deepEqual([tap(-1),tap(-1),tap(-1)],[backRow,formatRow,primary-1]);
    // A browse focus must no longer carry the old right-column intent.
    focus(primary-1);
    assert.deepEqual([tap(1),tap(1),tap(1)],[formatRow,garageRow,primary]);
    assert.deepEqual([tap(-1),tap(-1),tap(-1)],[garageRow,formatRow,primary-1]);
    focus(primary);input('ArrowUp',false);assert.equal(selected,garageRow);
    // Disabled controls are skipped, including in the new path.
    commands.children[garageRow].disabled=true;
    focus(primary-1);
    assert.deepEqual([tap(1),tap(1)],[formatRow,primary]);
    // Keyboard directions follow the same rows, including hidden conditions.
    focus(primary);input('ArrowUp',false);assert.equal(selected,formatRow);
    focus(primary-1);input('ArrowDown',false);assert.equal(selected,formatRow);
  }
});
test('a newcomer can reach every available circuit and action from any row without shortcuts',()=>{
  const directions=['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'];
  const list=Array.from({length:weatherRow+1},(_,i)=>['',()=>assert.fail('activated row '+i)]);
  // Left and Right adjust these values in place. They cannot be escape routes.
  for(const row of [formatRow,weatherRow])list[row]=['',()=>{},null,'value'];
  for(const circuitReady of [false,true])for(const hidden of [false,true]){
    const commands={children:list.map((_,i)=>({
      disabled:!circuitReady&&i>=primary&&i!==garageRow&&i!==backRow,
      hidden:i===weatherRow&&hidden
    }))};
    const rows=list.map((_,i)=>i).filter(i=>!commands.children[i].disabled&&!commands.children[i].hidden);
    for(const start of rows){
      const pending=[[start,start===setupRow||start===backRow]],seen=new Set(),reached=new Set();
      for(const [selected,rightColumn] of pending){
        const state=selected+'-'+rightColumn;
        if(seen.has(state))continue;
        seen.add(state);
        reached.add(selected);
        const focus=(row,column)=>{
          assert.ok(rows.includes(row),'focus landed on unavailable row '+row);
          const paired=[primary,setupRow,garageRow,backRow].includes(row);
          pending.push([row,column??(paired?row===setupRow||row===backRow:rightColumn)]);
        };
        for(const code of directions)pickerInput(code,{commands,circuitReady,browseIndex:0,
          rightColumn,selected,list,focus,direct:true});
      }
      assert.deepEqual(reached,new Set(rows),'unreachable choice from row '+start);
    }
  }
});
test('a diagonal can turn a corner without oscillating between move and adjust',()=>{
  const pad=new Gamepads();
  const move=(x,y,t)=>pad.read([device(0,[],[x,y])],true,t).step;
  assert.equal(move(0,0,0),'');
  assert.equal(move(.69,.71,10),'ArrowDown');
  for(let i=1;i<=20;i++)assert.equal(move(i%2?.71:.69,i%2?.69:.71,10+i*16),'');
  assert.equal(move(.94,.32,350),'ArrowRight');
  assert.equal(move(.71,.69,370),'');
  assert.equal(move(-.71,.69,390),'ArrowLeft');
  assert.equal(move(0,.46,410),'');
  assert.equal(move(0,.68,425),'ArrowDown');
});

test('a reconnect or overlapping receiver cannot supply a second Select or Back',()=>{
  for(const face of [0,1,3,9]){
    const pad=new Gamepads();
    const check=(a,b,t)=>pad.read([a,b],true,t);
    check(device(0),device(1),0);
    const a=device(0,[face]),b=device(1,[face]);
    assert.equal(check(a,device(1),10).edges[face],true);
    assert.equal(check(a,b,20).edges[face],false);
    assert.equal(check(null,null,30).disconnected,true);
    assert.equal(check(null,b,40).edges[face],false);
    assert.equal(check(null,b,600).edges[face],false);
    check(null,device(1),610);
    assert.equal(check(null,b,620).edges[face],true);
  }
});

test('a move on a different pad can repeat the same direction, but its parked stick cannot',()=>{
  const game=new Gamepads();
  const down=i=>device(i,[],[0,1]);
  const read=(a,b,t)=>game.read([a,b],true,t).step;
  read(device(0),device(1),0);
  assert.equal(read(down(0),device(1),10),'ArrowDown');
  assert.equal(read(down(0),down(1),20),'ArrowDown');
  assert.equal(read(down(0),null,30),'');
  assert.equal(read(down(0),null,600),'');
  assert.equal(read(device(0),null,610),'');
  assert.equal(read(down(0),null,620),'ArrowDown');
});

test('regaining focus samples all held inputs and keeps the selected controller',()=>{
  for(const manual of [false,true])for(const nintendo of [false,true]){
    const game=new Gamepads();
    const read=(a,b,t)=>game.read([a,b],true,t,nintendo);
    read(device(0),device(1),0);
    if(manual)game.select(-1);
    assert.equal(read(device(0),device(1,[13]),10).pad.index,1);
    const selected=game.manual;
    game.resetEdges();
    const a=device(0,[0,1,9,12]),b=device(1,[0,1,9],[1,0]);
    for(const now of [700,1800]){
      const sample=read(a,b,now);
      assert.equal(sample.pad.index,1);
      assert.equal(game.manual,selected);
      assert.ok(!sample.edges.some(Boolean));
      assert.equal(sample.step,'');
      assert.equal(sample.active,false);
    }
    read(device(0),device(1),1810);
    assert.ok(read(device(0),device(1,[nintendo?1:0]),1820).edges[0]);
    game.resetEdges();
    const removed=read(a,null,2000);
    assert.equal(removed.disconnected,true);
    assert.equal(game.manual,null);
    assert.ok(!removed.edges.some(Boolean));
    assert.equal(removed.step,'');
    read(device(0),null,2010);
    assert.equal(read(a,null,2020).step,'ArrowUp');
  }
});
