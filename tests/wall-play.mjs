// Reproduce the two Port Azur wall exploits recorded in the 4.6 playtest.
// For just Turn 1 run node --test --test-name-pattern='65%' tests/wall-play.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import {Session, step} from '../src/session.js'
import {createTrack} from '../src/track.js'
import {Benchmark} from '../src/benchmark.js'

const azur = createTrack(null, 'azur')
const full = {manual:false, throttle:1, brake:0, steer:0, shift:0, assist:true, abs:true, tc:true}

for (const wet of [false, true]) {
  const weather = wet ? 'night rain' : 'dry'
  test('Port Azur, '+weather+' · 65% right from 219 m, manual, no aids or brakes', t => {
    const s = new Session(azur, true, wet)
    s.countdown = 0
    const p = s.player, turn = azur.turns[0]
    const input = {digital:false, manual:true, throttle:1, brake:0, assist:false, abs:false, tc:false}
    const upshift = [0,29,42,53,63,72,80,87,99]
    let entry, start, contact
    for (let i=0; i<20/step && p.s<turn.end; i++) {
      input.steer = p.s>219 ? .65 : 0
      input.shift = p.speed>upshift[p.gear] ? 1 : 0
      if (p.s>turn.start && !entry) {
        entry = p.speed*3.6
        start = s.race.time
      }
      s.tick(input)
      if (p.wallTimer) contact ??= p.s
      assert.equal(p.brake, 0)
    }
    const elapsed = s.race.time-start
    const exit = p.s>=turn.end ? p.speed*3.6 : 0
    t.diagnostic('Entry '+entry?.toFixed(1)+' km/h, contact at '+contact?.toFixed(1)+' m, '+
      (exit ? 'exit '+exit.toFixed(1)+' km/h in '+elapsed.toFixed(2)+' s' : 'no exit within 20 s'))
    assert.ok(Math.abs(entry-(wet ? 247.8 : 259.0))<2, 'match the original approach speed')
    assert.ok(contact>turn.start && contact<turn.end)
    // 4.6 and 4.8.1 exited at 148.5 and 117.9 km/h in 3.14 and 3.60 s.
    assert.ok(exit<(wet ? 112 : 141), 'the barrier must cost exit speed')
    assert.ok(elapsed>(wet ? 3.75 : 3.29), 'the barrier must cost time through the turn')
  })

  for (const digital of [true, false]) {
    const name = 'Port Azur, '+weather+', '+(digital ? 'W' : 'RT')
    test(name+' · throttle alone cannot finish a Grand Prix in ten minutes', t => {
      const s = new Session(azur, false, wet)
      s.countdown = 0
      const p = s.player
      const input = {...full, digital}
      let wall = false, furthest = 0
      for (let i=0; i<600/step && s.finishTime===null; i++) {
        s.tick(input)
        wall ||= p.wallTimer>0
        furthest = Math.max(furthest, p.s)
      }
      t.diagnostic(Math.round(p.s)+' m in '+s.race.time.toFixed(1)+' s, laps '+s.laps.length+
        ', valid '+s.lapValid.filter(Boolean).length+', penalties '+p.penalty+' s')
      assert.ok(wall && p.s>azur.turns[0].start, 'start normally and reach the barrier')
      // Check physical progress independently of penalties or lap validity.
      assert.equal(s.finishTime, null)
      assert.equal(s.laps.length, 0)
      assert.ok(furthest<azur.turns[0].end && p.speed<.05, 'stop at Turn 1 without creeping around it')
      assert.equal(s.results.size, 6, 'all six rivals must pass and finish')
    })

    test(name+' · late steering still frees the car from the barrier', t => {
      const s = new Session(azur, true, wet)
      s.countdown = 0
      const p = s.player
      const input = {...full, digital}
      // Miss the turn, keep pushing against the barrier, then steer away.
      for (let i=0; i<15/step && !p.wallTimer; i++) s.tick(input)
      assert.ok(p.wallTimer)
      for (let i=0; i<4/step; i++) s.tick(input)
      assert.ok(Math.abs(p.x)>azur.width/2-1 && p.speed<.05, 'the car must first come to rest')
      input.steer = -Math.sign(p.x)
      const time = s.race.time, station = p.s
      for (let i=0; i<3/step && Math.abs(p.x)>5.5; i++) s.tick(input)
      t.diagnostic('Back on the road in '+(s.race.time-time).toFixed(2)+' s')
      assert.ok(Math.abs(p.x)<=5.5 && p.s>station && p.speed>5)
    })
  }

  test('Port Azur, '+weather+' · coarse steering with default braking and stability assistance', t => {
    // The existing 4 Hz keyboard benchmark supplies only full throttle and
    // steering. Measure automatic braking and stability separately.
    const s = new Session(azur, false, wet)
    s.countdown = 0
    const p = s.player, pilot = new Benchmark()
    const input = {...full, digital:true}
    let braking = 0, slip = 0, wall = false
    for (let i=0; i<240/step && s.finishTime===null; i++) {
      input.steer = pilot.control(s).steer
      s.tick(input)
      if (p.brake>.1) braking += step
      slip = Math.max(slip, Math.abs(p.beta))
      wall ||= p.wallTimer>0
    }
    t.diagnostic('Race '+s.race.time.toFixed(2)+' s, brake above 10% for '+braking.toFixed(2)+
      ' s, peak sideslip '+(slip*180/Math.PI).toFixed(1)+'°')
    assert.ok(s.finishTime!==null && braking>10 && braking<s.race.time*.4)
    assert.ok(slip<.2 && !wall, 'a steered run should stay stable and clear of the walls')
    assert.deepEqual(s.lapValid, [true, true, true])
  })
}
