import test from 'node:test'
import assert from 'node:assert/strict'
import {cueBars,barSeconds,score} from '../src/score.js'
import {Music,cueVolume,songNames} from '../src/music.js'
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


test('playlist indices, tempos and original Night Ferry opening remain stable',()=>{
  assert.deepEqual(songNames,['Night Ferry','Coastline Radio','Polar Signal','Redline Relay'])
  assert.equal(new Set(songs.map(s=>s.bpm)).size,4)
  for(let bar=0;bar<32;bar++)assert.deepEqual(songBar(0,bar),score('menu',bar))
})

test('all four complete scores have finite parts, a final tonic and no accidental restart',()=>{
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
    const tonic=[30,33,36,33][i]
    const ending=songBar(i,bars-1)
    assert.ok(ending.some(n=>n.at===0 && n.key===tonic))
    assert.ok(!ending.some(n=>n.voice==='sweep'))
    assert.deepEqual(songBar(i,bars),[])
  }
})
