import test from 'node:test'
import assert from 'node:assert/strict'
import {cueBars,barSeconds,score} from '../src/score.js'
import {Music,cueVolume,songNames,RunningOrder,favourites,shuffle,trackChoices} from '../src/music.js'
import {songs,songBar,songLength} from '../src/songs.js'

test('five looped arrangements and one flyover',()=>{
  const openings=new Set()
  for(const [scene,bars] of Object.entries(cueBars)) {
    openings.add(JSON.stringify(score(scene,0)))
    const instruments=new Set()
    for(let bar=0;bar<bars;bar++) {
      const notes=score(scene,bar)
      assert.ok(notes.length>0)
      let previous=0
      for(const {voice,at,key,duration,level,pan} of notes) {
        assert.ok(at>=previous && at<barSeconds)
        assert.ok(key>=24 && key<=96 && Number.isInteger(key))
        assert.ok(duration>0 && duration<=barSeconds && level>0 && level<2)
        assert.ok(Math.abs(pan)<=1)
        previous=at
        instruments.add(voice)
      }
      assert.deepEqual(score(scene,bars+bar),scene==='intro'?[]:notes)
    }
    assert.ok(instruments.size>=6)
  }
  assert.equal(openings.size,6)
  assert.deepEqual(score('drive',0),[])
})

test('music follows master, has an independent fader and is opt-in on replay',()=>{
  const settings={volume:80,music:50}
  assert.equal(cueVolume('menu',settings),.4)
  assert.equal(cueVolume('replay',settings),0)
  const replay=cueVolume('replay',{...settings,replayMusic:true})
  assert.ok(replay>0 && replay<.4)
  assert.equal(cueVolume('circuit',{...settings,music:0}),0)
  assert.equal(cueVolume('garage',{...settings,volume:0}),0)
  assert.equal(cueVolume('benchmark',settings),0)
  assert.equal(cueVolume('off',settings),0)
  const music=new Music()
  music.update('menu',{...settings,music:0})
  music.update('replay',settings)
  music.update('off',settings)
  assert.equal(music.ctx,null)
  music.dispose()
})

test('silent scenes stay idle through focus changes with full volume and saved music',()=>{
  const settings={volume:100,music:100,song:12,favourites:545,replayMusic:true}
  const music=new Music()
  music.update('off',settings)
  music.blur()
  music.update('intro',settings)
  music.focus()
  music.update('off',settings)
  assert.equal(music.ctx,null)
  assert.ok(!music.failed)
  music.dispose()
  music.update('replay',settings)
  assert.equal(music.ctx,null)
})

test('playlist indices, tempos and original Night Ferry opening remain stable',()=>{
  assert.deepEqual(songNames,['Night Ferry','Coastline Radio','Polar Signal','Redline Relay',
    'Glass Harbour','Switchback','Sea of Tranquility','Afterburn','Coastal Run','Coastal Run Arcade'])
  assert.equal(new Set(songs.map(s=>s.bpm)).size,songs.length)
  for(let bar=0;bar<32;bar++)assert.deepEqual(songBar(0,bar),score('menu',bar))
})

test('all ten complete scores have finite parts, a final tonic and no accidental restart',()=>{
  for(const [i,{bpm,bars}] of songs.entries()){
    assert.ok(songLength(i)>=120 && songLength(i)<=180)
    const instruments=new Set()
    for(let bar=0;bar<bars;bar++){
      const notes=songBar(i,bar)
      assert.ok(notes.length>0)
      let last=0
      for(const {voice,key,at,duration,pan,level} of notes){
        assert.ok(key>=24 && key<=96 && Number.isInteger(key))
        assert.ok(at>=last && at<240/bpm)
        assert.ok(duration>0 && duration<=240/bpm)
        assert.ok(level>0 && level<2 && Math.abs(pan)<=1)
        last=at
        instruments.add(voice)
      }
    }
    assert.ok(instruments.size>=10)
    const tonic=[30,33,36,33,38,40,31,37,38,38][i]
    const ending=songBar(i,bars-1)
    assert.ok(ending.some(n=>n.at===0 && n.key===tonic))
    assert.ok(!ending.some(n=>n.voice==='sweep'))
    assert.deepEqual(songBar(i,bars),[])
  }
})

test('each circuit has an original fanfare followed by the circuit loop',()=>{
  const starts=new Set()
  for(const id of ['azur','summit','dune','canyon','fjord','orbit','dive']){
    starts.add(JSON.stringify(score('intro',0,id)))
    for(let bar=0;bar<cueBars.intro;bar++){
      const notes=score('intro',bar,id)
      assert.ok(notes.length)
      let last=0
      for(const {key,at,duration,level,pan} of notes){
        assert.ok(key>=24&&key<=96&&Number.isInteger(key))
        assert.ok(at>=last&&at<barSeconds&&duration>0&&duration<=barSeconds)
        assert.ok(level>0&&level<2&&Math.abs(pan)<=1)
        last=at
      }
      assert.deepEqual(score('circuit',bar,id),notes)
    }
    assert.deepEqual(score('intro',cueBars.intro,id),[])
    for(let bar=0;bar<32;bar++)
      assert.deepEqual(score('circuit',bar+cueBars.intro,id),score('circuit',bar))
  }
  assert.equal(starts.size,7)
  assert.deepEqual(score('intro',0,'unknown'),score('intro',0))
})

test('shuffle draws every track, avoids a repeat on wrap and supports Previous',()=>{
  let seed=0
  const order=new RunningOrder(()=>((seed+=37)%101)/101)
  let song=order.select(shuffle,0,0)
  for(let round=0;round<5;round++){
    const played=[song]
    for(let i=1;i<songs.length;i++){
      const previous=song
      song=order.move(song)
      assert.equal(order.move(song,-1),previous)
      assert.equal(order.select(shuffle,42,song),null)
      played.push(song)
    }
    assert.equal(new Set(played).size,songs.length)
    const next=order.move(song)
    assert.ok(next!==song)
    assert.equal(order.move(next,-1),song)
    assert.equal(order.move(song),next)
    song=next
  }
})

test('favourites mask, repeat, wrap and empty-list fallback',()=>{
  const order=new RunningOrder()
  const mask=1<<1|1<<4|1<<7
  assert.equal(order.select(favourites,mask,6),1)
  assert.equal(order.move(1,-1),7)
  assert.equal(order.move(7),1)
  assert.equal(order.move(1),4)
  assert.equal(order.select(favourites,mask^2,4),null)
  assert.equal(order.move(7),4)
  assert.equal(order.select(favourites,0,7),null)
  assert.equal(order.move(7),8)
  assert.equal(order.select(favourites,1024,2),null)
  assert.equal(order.select(8,0,3),7)
  assert.equal(order.move(7),7)
  assert.equal(order.select(0,0,7),8)
  assert.equal(order.move(0,-1),9)
  assert.equal(order.select(99,0,3),null)
})

test('selection, previous, next and repeat also work with audio off',()=>{
  const music=new Music()
  music.update('menu',{song:8,music:0})
  assert.equal(music.track,7)
  assert.equal(music.skip(),false)
  assert.equal(music.elapsed,0)
  assert.equal(music.duration,0)
  music.update('menu',{song:favourites,favourites:0b10001010,music:0})
  assert.equal(music.skip(),true)
  assert.equal(music.track,1)
  assert.equal(music.skip(-1),true)
  assert.equal(music.track,7)
  music.update('menu',{song:shuffle,volume:0})
  assert.ok(music.track!==7)
  assert.equal(music.ctx,null)
  music.dispose()
})

test('the cinematic and arcade hooks carry through the finish and replay',()=>{
  const melody=(notes,voice,transpose=0)=>notes.filter(n=>n.voice===voice&&Math.abs(n.pan)<.2)
    .map(n=>n.key+transpose)
  for(let bar=0;bar<8;bar++){
    const phrase=melody(songBar(8,bar),'coast')
    assert.ok(phrase.length>=3)
    assert.deepEqual(melody(songBar(9,bar),'pulse'),phrase)
    assert.deepEqual(melody(score('results',bar),'coast'),phrase)
    assert.deepEqual(melody(score('replay',bar),'felt',12),phrase)
  }
})

test('4.2 saved modes retain their IDs and new titles can repeat or join favourites',()=>{
  const music=new Music()
  const select=(song,favourites=0)=>music.update('menu',{song,favourites,music:0})
  select(0)
  assert.equal(music.track,8)
  assert.ok(music.skip())
  assert.equal(music.track,9)
  assert.ok(music.skip())
  assert.equal(music.track,0)
  assert.deepEqual(trackChoices,[1,2,3,4,5,6,7,8,11,12])
  for(const [i,id] of trackChoices.entries()){
    select(id)
    assert.equal(music.track,i)
    assert.equal(music.skip(),false)
  }
  select(9)
  assert.equal(music.order.mode,shuffle)
  assert.equal(new Set(music.order.list).size,10)
  select(10,255)
  assert.deepEqual(music.order.list,[0,1,2,3,4,5,6,7])
  select(10,769)
  assert.deepEqual(music.order.list,[0,8,9])
  select(10,1023)
  assert.equal(music.order.list.length,10)
  select(10,1024)
  assert.equal(music.order.mask,0)
  music.dispose()
})
