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

import {raceMemory,describeCircuit,homeCaption} from '../src/raceMenu.js';
import {courses} from '../src/courseCards.js';
test('only starting a race updates the shortcut, and course-specific modes survive reload',()=>{
  let slot='bad data';
  const storage={getItem:()=>slot,setItem:(_,value)=>{slot=value}};
  const load=()=>raceMemory('summit',storage);
  const recent=load();
  assert.match(homeCaption(recent.last),/First race.*Col du Vent/);
  recent.remember('dune',true);
  for(let i=0;i<courses.length;i++){
    const html=describeCircuit(i,{field:'Solo',conditions:'Sunny day',format:'Time trial',best:'1:23.456'});
    assert.match(html,/km.*(turns|gates).*Solo.*1:23.456.*<svg/);
    assert.doesNotMatch(html,/NaN|undefined/);
  }
  assert.deepEqual(load().last,{course:'dune',trial:true,weekend:false,played:true});
  recent.remember('azur',false,true);
  assert.equal(load().last.weekend,true);
  recent.remember('orbit',true,true);
  assert.deepEqual(load().last,{course:'orbit',trial:false,weekend:false,played:true});
  recent.remember('unknown');
  assert.match(homeCaption(load().last),/Last circuit.*Earthrise/);
  slot='{"course":"unknown"}';
  assert.equal(load().last.played,false);
  const local=raceMemory('azur',null);
  local.remember('dive');
  assert.equal(local.last.course,'dive');
});
