import {test} from 'node:test';
import assert from 'node:assert/strict';
import {venues,venueName,preview,swatches} from '../src/paddock.js';
import {createTrack} from '../src/track.js';
import {Recorder} from '../src/film.js';
import {Session} from '../src/session.js';
import {setupSheet,baseline} from '../src/setup.js';

test('venue cards derive distance, DRS overlays and elevation profiles from the selected track',()=>{
  assert.deepEqual(venues,['azur','summit','dune']);
  for(const id of venues){
    const track=createTrack(null,id),survey=preview(id);
    assert.equal(track.name,venueName(id));
    assert.ok(survey.text.includes(venueName(id)));
    assert.ok(survey.text.includes((track.length/1000).toFixed(2)+' km'));
    assert.ok(survey.text.includes(track.turns.length+' turns'));
    assert.equal(survey.text.match(/<polyline/g).length,3);
    assert.doesNotMatch(survey.text,/NaN|Infinity|undefined/);
    assert.match(survey.text,/Elevation profile/);
    assert.equal(preview(id),survey);
  }
});
test('the selected venue, car and paint appear in the garage',()=>{
  const s={...baseline,chassis:2,livery:3,venue:'summit'};
  assert.match(setupSheet(s),/RX-8.*Col du Vent/);
  assert.match(swatches(s),/Manta.*Lagoon/);
});
test('replays retain pit phases, compound change, hybrid state and wing activation',()=>{
  const {race,player:p}=new Session(createTrack(),false,false);
  const clip=new Recorder(race);
  Object.assign(p,{pitting:true,pitPhase:'service',serviceLeft:1,compound:'Medium',replacement:'Soft',energy:.73});
  race.time=1/30;
  clip.record(race,true);
  Object.assign(p,{pitting:false,pitPhase:'',compound:'Soft',energy:.45,drs:true,deploying:true});
  race.time=2/30;
  clip.record(race,true);
  const a=clip.at(1/30).cars[0];
  assert.equal(a.pitPhase,'service');
  assert.equal(a.compound,'Medium');
  assert.equal(a.replacement,'Soft');
  assert.ok(Math.abs(a.energy-.73)<1e-5);
  const b=clip.at(2/30).cars[0];
  assert.equal(b.compound,'Soft');
  assert.ok(b.drs&&b.deploying&&!b.pitting);
});

import {raceMemory,describeCircuit,homeCaption,roadDetails,formats,weekendFormat,launchLabel,discipline} from '../src/raceMenu.js';
import {courses} from '../src/courseCards.js';
import {pickerInput,primary,setupRow,garageRow,backRow,formatRow,weatherRow} from '../src/menuFocus.js';

test('Browse reaches Garage below the last circuit without confirming or crossing disabled settings',()=>{
  const children=Array.from({length:weatherRow+1},(_,i)=>({
    disabled:[primary,setupRow,formatRow,weatherRow].includes(i)
  }));
  for(const [up,down] of [['ArrowUp','ArrowDown'],['KeyW','KeyS']]){
    let selected=0,browseIndex=0;
    const focus=i=>{
      assert.ok(!children[i].disabled);
      selected=i;
      if(i<primary)browseIndex=i;
    };
    const move=(code,target,preview=target)=>{
      pickerInput(code,{commands:{children},list:[],selected,browseIndex,circuitReady:false,focus});
      assert.deepEqual([selected,browseIndex],[target,preview],code);
    };
    for(let i=1;i<primary;i++)move(down,i);
    move(down,garageRow,primary-1);
    move('ArrowRight',backRow,primary-1);
    move('ArrowLeft',garageRow,primary-1);
    move(up,primary-1);
    move(down,garageRow,primary-1);
    move(down,0);
    move(up,primary-1);
    for(let i=0;i<primary;i++){
      focus(i);
      move('ArrowRight',i);
      focus(garageRow);
      move(up,i);
      focus(backRow);
      move(up,i);
    }
  }
});

test('every discipline starts a Grand Prix independently of pilot guidance',()=>{
  assert.deepEqual(discipline,['Road','Road','Road','Flight','Flight','Zero-G','Dive']);
  for(const [i,id] of courses.entries()){
    const road=venues.includes(id);
    for(const assist of [true,false]){
      const info=road?roadDetails(formats[0],{wet:false}):
        {format:assist?'Assisted':'Direct',conditions:'Day',field:'5 cars'};
      assert.match(describeCircuit(i,info,true),/<header>Preview/);
      assert.match(describeCircuit(i,info),/<header>Grand Prix/);
      assert.equal(launchLabel(info),'Start Grand Prix');
    }
  }
  assert.equal(launchLabel(roadDetails('Time trial',{})),'Start Time trial');
  assert.equal(launchLabel(roadDetails('Race weekend',{})),'Start race');
});

test('only starting a race updates the shortcut, and course-specific modes survive reload',()=>{
  let slot='bad data';
  const storage={getItem:()=>slot,setItem:(_,value)=>{slot=value}};
  const load=()=>raceMemory('summit',storage);
  const recent=load();
  assert.equal(recent.last.course,'summit');
  recent.remember('dune',true);
  for(let i=0;i<courses.length;i++){
    const html=describeCircuit(i,{field:'Solo',conditions:'Sunny day',format:'Time trial',best:'1:23.456'});
    assert.match(html,/km.*(turns|gates).*Solo.*1:23.456.*<svg/);
    assert.doesNotMatch(html,/NaN|undefined/);
  }
  assert.deepEqual(load().last,{course:'dune',trial:true,weekend:false,played:true});
  recent.remember('azur',false,true);
  assert.equal(load().last.weekend,true);
  for(const course of courses){
    recent.remember(course,true);
    assert.deepEqual(load().last,{course,trial:true,weekend:false,played:true});
  }
  recent.remember('orbit',true,true);
  assert.deepEqual(load().last,{course:'orbit',trial:true,weekend:false,played:true});
  recent.remember('unknown');
  assert.equal(load().last.course,'orbit');
  slot='{"course":"unknown"}';
  assert.equal(load().last.played,false);
  const local=raceMemory('azur',null);
  local.remember('dive');
  assert.equal(local.last.course,'dive');
});

test('Grand Prix keeps its road when a special start replaces the shortcut',()=>{
  let slot=null;
  const storage={getItem:()=>slot,setItem:(_,v)=>{slot=v}};
  assert.equal(raceMemory('azur',storage).road,'azur');
  // 4.6 saves do not contain the previous road alongside a special event.
  slot=JSON.stringify({course:'orbit'});
  const recent=raceMemory('summit',storage);
  assert.equal(recent.road,'summit');
  recent.remember('dune');
  recent.remember('orbit');
  const restored=raceMemory('summit',storage);
  assert.equal(restored.last.course,'orbit');
  assert.equal(restored.road,'dune');
  slot=JSON.stringify({course:'dive',road:'orbit'});
  assert.equal(raceMemory('canyon',storage).road,'azur');
});

test('the flag on Home describes the visible road even after a special event',()=>{
  for(const id of venues){
    const road=createTrack(null,id);
    const caption=homeCaption(road);
    assert.ok(caption.includes('tricolor '+id));
    assert.ok(caption.includes(road.name));
    assert.ok(caption.includes(road.turns.length+' turns'));
    assert.ok(caption.includes((road.length/1000).toFixed(2)+' km'));
  }
});
test('preview weather and distance reflect the actual road session',()=>{
  assert.deepEqual(formats,['Grand Prix','Time trial']);
  for(const format of [...formats,weekendFormat]){
    const state={distance:9,dynamic:true,wet:false};
    const info=roadDetails(format,state);
    assert.equal(info.conditions,info.weekend?'Changing':'Sunny day');
    assert.equal(info.lighting,info.weekend?'changing':'dry');
    assert.equal(info.distance,info.trial?'Unlimited':info.weekend?'9 laps':'3 laps');
    assert.equal(info.field,info.trial?'Solo':'7 cars · 6 rivals');
    assert.equal(roadDetails(format,{...state,wet:true}).lighting,'wet');
    assert.equal(roadDetails(format,{...state,dynamic:false,golden:true}).lighting,'golden');
    if(info.weekend)assert.match(describeCircuit(0,info),/Sun → Rain → Sun/);
  }
  const sheet=setupSheet({...baseline,chassis:0,venue:'azur',wet:true},
    {name:'Borealis Sound',conditions:'Aurora',special:true});
  assert.match(sheet,/Borealis Sound.*Aurora/);
  assert.doesNotMatch(sheet,/Port Azur|Wet tyres/);
});

import {roadFields,eventFields,fieldLabel,fieldItem} from '../src/field.js';
import {loadSave} from '../src/saves.js';
test('field selector counts the player and wraps in both directions',()=>{
  assert.deepEqual(roadFields,[2,3,4,5,6,7]);
  assert.deepEqual(eventFields,[1,2,3,4,5]);
  for(const fields of [roadFields,eventFields]){
    for(const [i,n] of fields.entries()){
      let current;
      const [name,change,,value]=fieldItem(fields,n,cars=>current=cars);
      assert.equal(name,'Field');
      assert.equal(value,n===1?'Solo':n===2?'2 cars · 1 rival':n+' cars · '+(n-1)+' rivals');
      change(-1);assert.equal(current,fields.at(i-1));
      change(1);assert.equal(current,fields[(i+1)%fields.length]);
    }
  }
});
test('legacy, valid and malformed road fields affect only standalone Grands Prix',()=>{
  for(const roadCars of [undefined,null,'4',true,1,2,2.1,3,4,5,6,7,8,[2]]){
    const storage={getItem:()=>JSON.stringify({settings:{roadCars}})};
    const {settings}=loadSave(storage,'riviera-08',{roadCars:7});
    assert.equal(settings.roadCars,roadFields.includes(roadCars)?roadCars:7);
    assert.equal(roadDetails('Grand Prix',settings).field,fieldLabel(settings.roadCars));
    assert.equal(roadDetails('Time trial',settings).field,'Solo');
    assert.equal(roadDetails(weekendFormat,settings).field,'7 cars · 6 rivals');
  }
});
