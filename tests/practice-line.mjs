import {test} from 'node:test'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {circuits} from '../src/circuits.js'
import {createTrack} from '../src/track.js'
import {Scene} from 'three'
import {activeLine, createLine, racingLines} from '../src/practiceLine.js'
import {linePaint} from '../src/linePaint.js'
import {loadSave, saveRoad} from '../src/saves.js'
import {baseline} from '../src/setup.js'
import {Session} from '../src/session.js'
import {Benchmark} from '../src/benchmark.js'
import {nextCorner} from '../src/coach.js'
import {Trial, LapBook} from '../src/lab/trace.js'

const roads = circuits.map(({id}) => createTrack(null, id))

test('the practice path crosses the geometry and timing seams without a jump', () => {
  for (const track of roads) for (const wet of [false, true]) {
    const line = createLine(track, wet)
    for (const s of [0, 85, track.length, track.length+85]) {
      const before = line.at(s-.001), after = line.at(s+.001)
      assert.ok(Math.abs(before.x-after.x) < .001, track.name+' at '+s)
      assert.ok(Math.abs(before.speed-after.speed) < .01)
      assert.equal(before.action, after.action)
    }
  }
})

test('wet Port Azur markers stay steady as grip varies across a brake threshold', () => {
  const scene = new Scene(), paint = linePaint(scene, roads[0])
  // Same visible tile at 4418.78 m in a flying lap. The wet tyre samples
  // used to flip it from power to brake and back 17 times on approach.
  const stride = roads[0].length / (2*Math.ceil(roads[0].length/16))
  const codes = []
  for (const [s,speed,grip] of [
    [4268.852,25.18,1.00894], [4269.293,25.2,1.00653], [4274.192,25.34,1.00850],
    [4277.336,25.39,1.00774], [4287.737,25.37,1.00962], [4290.002,25.3,1.006]
  ]) {
    paint.show('Full lap', true, {s, speed, grip:[grip]})
    const {geometry} = scene.getObjectByName('Racing line')
    const tile = geometry.drawRange.start/24 + Math.floor(4418.78/stride) - Math.floor(s/stride) + 2
    const code = geometry.attributes.cue.getX(tile*10)
    if (code !== codes.at(-1)) codes.push(code)
  }
  assert.deepEqual(codes, [1,3])
})

test('only explicit racing line preferences survive a save without changing prior records', () => {
  const defaults = {racingLine:'Off', manual:false, assist:true}
  const prefs = 'riviera-08'
  const records = {'summit-wet':95.071}
  let value
  const storage = {
    setItem(key, data) { assert.equal(key, prefs); value = data },
    getItem(key) { return key === prefs ? value : null }
  }
  const load = () => loadSave(storage, prefs, defaults)
  assert.deepEqual(load().settings, defaults)
  for (const valueOnDisk of [undefined,0,true,'full','full lap',['Full lap'],{}, ...racingLines]) {
    const settings = {manual:true, assist:false, racingLine:valueOnDisk}
    value = JSON.stringify({settings, records})
    const data = load()
    assert.equal(data.settings.racingLine, racingLines.includes(valueOnDisk) ? valueOnDisk : 'Off')
    assert.equal(data.settings.manual, true)
    assert.equal(data.settings.assist, false)
    assert.deepEqual(data.records, records)
    saveRoad(storage, prefs, data)
    assert.deepEqual(load(), data)
  }
})

test('race control admits practice, including a championship round, and time trials only', () => {
  assert.deepEqual(racingLines, ['Off', 'Corners', 'Full lap'])
  for (const mode of racingLines) {
    for (const stage of [undefined, 'practice']) {
      assert.equal(activeLine({solo:true,stage}, mode), mode)
      assert.equal(activeLine({solo:true,stage}, mode, true), 'Off')
    }
    assert.equal(activeLine({solo:true,stage:'practice',round:2}, mode), mode)
    assert.equal(activeLine({solo:true,stage:'qualifying'}, mode), 'Off')
    for (const stage of [undefined,'race','cup','world'])
      assert.equal(activeLine({solo:false,stage}, mode), 'Off')
  }
  assert.equal(activeLine({solo:true}, 'Full'), 'Off')
})

test('entries and exits connect forty inside apexes, with legal wheels and smooth speed limits', () => {
  for (const track of roads) for (const wet of [false,true]) {
    const line = createLine(track, wet)
    let previous = line.at(0)
    for (let s=1; s < track.length; s++) {
      const p = line.at(s)
      assert.ok(Math.abs(p.x-previous.x) < .2, track.name+' heading at '+s)
      // Conservative radius about the car centre covers all four wheel
      // centres, including a yawed car crossing from side to side.
      assert.ok(Math.abs(p.x)+2.1 < track.paintEdge)
      assert.ok(p.speed >= 24 && p.speed <= 97)
      assert.ok(Math.abs(p.speed-previous.speed) < 2, track.name+' speed at '+s)
      previous = p
    }
    for (const t of track.turns) {
      const apex = line.at((t.start+t.end)*.5)
      assert.ok(apex.x*t.dir > 1.75)
      assert.ok((apex.x-line.offset(t.start))*t.dir > .5)
      assert.ok((apex.x-line.offset(t.end))*t.dir > .5)
      for (const s of [t.start-50, t.start, t.end, t.end+32]) assert.ok(line.at(s).corner)
    }
    assert.ok(!line.at(track.turns.at(-1).end+72).corner)
  }
})

test('braking comes before turn-in and moves with weather, grip and excess approach speed', () => {
  // Brake lead and midpoint from clean dry/wet wheel laps. T4 at Sirocco
  // already needs braking while still rounding T3.
  const cases = [
    [0, 0, [66,53], [100,42]],
    [1, 2, [79,32], [94,27]],
    [2, 3, [133,32], [169,25]]
  ]
  for (const [i, turn, dry, rain] of cases) {
    const track = roads[i], t = track.turns[turn]
    const [dryLead, wetLead] = [dry, rain].map(([brake, speed], wet) => {
      const line = createLine(track, !!wet)
      function distance(grip, approach) {
        let d = 0
        while (d < 400 && line.at(t.start-d, grip, approach).action === 'brake') d++
        return d
      }
      const grip = wet ? 1 : i ? .94 : .96
      const lead = distance(grip)
      assert.ok(lead > brake+8 && lead < brake+22, track.name+' lead '+lead)
      assert.ok(distance(.8) > lead+10)
      assert.ok(distance(1.03) < distance(.91))
      assert.ok(distance(grip, 97) > lead)
      assert.equal(line.at(t.start+22, grip).action, 'coast')
      assert.equal(line.at(t.end, grip).action, 'accelerate')
      assert.ok(Math.abs(line.at((t.start+t.end)/2, grip).speed-speed) < 1)
      return lead
    })
    assert.ok(wetLead > dryLead+7)
  }
})

test('an unassisted Brake warning takes priority over the next power arrows on corner exit', () => {
  const scene = new Scene(), paint = linePaint(scene, roads[2])
  for (const [wet,s,speed,targetSpeed] of [
    [false,2364.842,31.4391,31.1762], [true,3643.792,27.5935,27.3304]
  ]) {
    const p = {s,speed,targetSpeed,gear:2,brake:0,stability:false,grip:[.95]}
    for (const mode of ['Full lap','Corners']) {
      paint.show(mode,wet,p)
      const geometry = scene.children[0].geometry
      const read = n => geometry.attributes.cue.getX(geometry.index.getX(geometry.drawRange.start+n*24))
      assert.equal(read(2), 3)
      assert.equal(read(3), 3)
      paint.reset()
      paint.show(mode,wet,{...p, speed:targetSpeed})
      assert.equal(read(2), 1)
    }
  }
})

test('clear only a temporary brake warning on the exit after a full refresh', () => {
  const track=roads[2], scene=new Scene(), paint=linePaint(scene,track)
  for(const [wet,s,speed,targetSpeed] of [
    [false,2364.842,31.4391,31.1762], [true,3643.792,27.5935,27.3304]
  ]) for(const mode of ['Full lap','Corners']){
    const p={s,speed:targetSpeed,targetSpeed,gear:2,brake:0,stability:false,grip:[.95],pace:1}
    const draw=(time,change={},limit=80)=>{
      paint.show(mode,wet,{...p,...change},{time,limitFor:()=>limit})
      const {attributes,index,drawRange}=scene.children[0].geometry
      return attributes.cue.getX(index.getX(drawRange.start+72))
    }
    paint.reset()
    assert.equal(draw(0,{speed}),3)
    assert.equal(draw(.01),3)
    assert.equal(draw(.059),3)
    assert.equal(draw(.059),3)
    assert.equal(draw(.06),1)
    // A quick brake reapplication can hide the renewed speed warning
    // between two draws. A held tile must not keep urging acceleration.
    assert.equal(draw(.07,{speed:targetSpeed+.28,brake:.385}),3)
    // The speed alarm can be clear while the corner still needs braking.
    for(const t of [.08,.11,.14])assert.equal(draw(t,{},18),3)
    for(const t of [.15,.19,.23])assert.equal(draw(t,{brake:.36}),3)
    for(const t of [.24,.28,.32])assert.equal(draw(t,{speed:targetSpeed+.1}),3)
    assert.equal(draw(.34),3)
    assert.equal(draw(.395),3)
    assert.equal(draw(.435),3)
    assert.equal(draw(.445),1)
    assert.equal(draw(.46,{speed}),3)
    for(const t of [.47,.51,.55])assert.equal(draw(t,{gear:-1}),3)
    assert.equal(draw(.57),3)
    assert.equal(draw(.61,{s:s-.01}),3)
    assert.equal(draw(.63),3)
    assert.equal(draw(.1),1)
    assert.equal(draw(.11,{speed}),3)
    assert.equal(draw(.12),3)
    assert.equal(draw(.17),3)
    assert.equal(draw(.22),3)
    paint.reset()
    assert.equal(draw(.23),1)
    // A cold start under braking still follows the original signals.
    assert.equal(draw(.25,{speed:targetSpeed+.28,brake:.385}),1)
    assert.equal(draw(.27,{speed}),3)
    assert.equal(draw(.29),3)
    assert.equal(draw(.31),3)
    assert.equal(draw(.34),1)
    assert.equal(draw(.36,{},18),3)
  }
})

test('a changing grip cannot create a warning on a blank tile or erase a planned stop', () => {
  const track=roads[0], scene=new Scene(), paint=linePaint(scene,track)
  const stride=track.length/(2*Math.ceil(track.length/16))
  // A grip recovery blanks tile 9, leaves 31 coasting and relaxes 109
  // from brake to power. The last draw backs up within one tile.
  for(const [tile,expected] of [[9,[1,1,1,1,1]],[31,[2,3,3,3,3]],[109,[3,3,3,3,3]]]){
    paint.reset()
    const draw=(time,ahead,grip,targetSpeed=32)=>{
      const s=(tile+.5)*stride-ahead
      const p={s,speed:30,targetSpeed,gear:3,brake:0,stability:false,grip:[grip],pace:1}
      paint.show('Corners',false,p,{time,limitFor:()=>98})
      const {attributes,index,drawRange}=scene.children[0].geometry
      const offset=tile-Math.floor(s/stride)+2
      return attributes.cue.getX(index.getX(drawRange.start+offset*24))
    }
    assert.deepEqual([draw(1,15,.96),draw(1.02,14,1,28),draw(1.04,13,1),
      draw(1.09,10,1),draw(1.10,10.01,1)],expected)
  }
})

test('only the visible stretch is drawn and the same mesh survives wraps, retries and weather changes', () => {
  const track = roads[2], scene = new Scene(), paint = linePaint(scene,track)
  const p = {s:0, speed:82, grip:[1]}
  assert.equal(scene.children.length, 0)
  paint.show('Full lap',false,p)
  const [mesh] = scene.children
  const first = mesh.geometry, material = mesh.material
  assert.ok(!material.depthWrite && material.depthTest && !mesh.castShadow)
  let released = 0
  first.addEventListener('dispose', () => released++)
  const codes = new Set()
  for (let i=0; i<3; i++) {
    for (const mode of ['Corners','Full lap']) {
      for (let s=-20; s<track.length+100; s+=23) {
        p.s = s
        paint.show(mode,false,p)
        assert.equal(mesh.geometry, first)
        const {index, attributes, drawRange:{start,count}} = first
        assert.equal(count, 32*24)
        assert.ok(start+count <= index.count)
        for (let j=start; j<start+count; j+=24) {
          const code = attributes.cue.getX(index.getX(j))
          if (mode === 'Full lap') assert.ok(code >= 1 && code <= 3)
          if (mode === 'Corners' && s === -20) assert.equal(code, 0)
          codes.add(code)
        }
        assert.ok(mesh.visible)
        paint.hide()
        assert.ok(!mesh.visible)
      }
    }
    paint.reset()
  }
  assert.deepEqual(codes, new Set([0,1,2,3]))
  assert.equal(released, 0)
  paint.show('Full lap',true,p)
  assert.equal(released, 1)
  assert.equal(scene.children.length, 1)
  assert.equal(scene.children[0], mesh)
  assert.equal(mesh.material, material)
  assert.notEqual(mesh.geometry, first)
})

test('switching the racing line during a wet Sirocco trial leaves exact controls, timing and ghost intact', () => {
  const track = roads[2]
  function drive(switching) {
    const s = new Session(track,true,true), driver = new Benchmark()
    const setup = {...baseline,manual:false,chassis:0,assist:true,abs:true,tc:true,racingLine:'Off'}
    const storage = new Map(), scene = new Scene(), paint = linePaint(scene,track)
    const lab = new Trial(s,setup,new LapBook({getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)}))
    const p = s.player, trajectory = []
    s.countdown = 0
    for (let n=0; n<18000&&!s.completedLaps; n++) {
      if (switching) setup.racingLine = n < 4100 ? 'Full lap' : 'Corners'
      const input = driver.control(s)
      s.tick({...input,setup})
      lab.tick()
      trajectory.push(p.s,p.x,p.speed,p.steer,p.throttle,p.brake,...p.wear)
      if (switching && n%2 === 0) {
        paint.show(activeLine(s,setup.racingLine),true,p,s.race)
        if (nextCorner(track,s.race,p)?.brake) {
          const {index,drawRange,attributes} = scene.children[0].geometry
          const code = attributes.cue.getX(index.getX(drawRange.start+48))
          assert.notEqual(code, 1, 'power arrow contradicts Corner guide at '+p.s)
        }
        paint.hide()
      }
    }
    assert.deepEqual(s.lapValid,[true])
    assert.equal(storage.size,1)
    assert.equal(lab.pair.best.mixed,false)
    const digest = createHash('sha256').update(Float64Array.from(trajectory)).digest('hex')
    return {digest,times:s.laps,splits:lab.pair.best.splits,storage}
  }
  assert.deepEqual(drive(true), drive(false))
})
