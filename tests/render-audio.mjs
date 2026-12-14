// Optional integration test and preview. Render the real race and Web Audio
// graph on the same fixed timeline without requiring a hardware sound device.
import { chromium } from 'playwright-core'
import { build } from 'esbuild'
import { writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const bundle = await build({
  stdin: {
    contents: `
      export { RaceAudio } from './src/audio.js'
      export { Session } from './src/session.js'
      export { createTrack } from './src/track.js'
      export { Benchmark } from './src/benchmark.js'`,
    resolveDir: process.cwd()
  },
  write: false, bundle: true, format: 'iife', globalName: 'Riviera'
})
const browser = await chromium.launch({
  executablePath: process.env.CHROME || '/usr/bin/chromium',
  args: ['--no-sandbox']
})
try {
  const page = await browser.newPage()
  await page.setContent('<title>Riviera offline audio test</title>')
  await page.addScriptTag({content: bundle.outputFiles[0].text})
  const capture = await page.evaluate(async () => {
    const seconds = 15, sr = 48000
    const ctx = new OfflineAudioContext(2, sr * seconds, sr)
    const resume = ctx.resume.bind(ctx)
    ctx.resume = () => {}
    window.AudioContext = function () { return ctx }
    const { RaceAudio, Session, createTrack, Benchmark } = Riviera
    const session = new Session(createTrack(), false, true)
    const audio = new RaceAudio(session.track.length), pilot = new Benchmark()
    audio.setWet(true)
    audio.setVolume(.7)
    audio.start()
    const captions = new Set(), shifts = []
    const drive = t => {
      for (let i = 0; i < 2; i++) {
        const input = session.countdown > 0
          ? { throttle: t < .67 ? 0 : t < 1.03 ? .47 : t < 1.4 ? .08 : t < 2 ? .58 : t < 2.43 ? .1 : 1 }
          : pilot.control(session)
        session.tick(input, audio)
      }
      const p = session.player
      if (p.gear !== shifts.at(-1)) shifts.push(p.gear)
      audio.update(1 / 60, p, session.race.cars, session, true)
      if (audio.caption) captions.add(audio.caption)
      if (t >= seconds - .5) audio.setVolume(0)
    }
    drive(0)
    let error = ''
    // Suspend at frame boundaries so gear changes and one-shot transients
    // really occur at their simulation time, including the launch countdown.
    for (let i = 1; i < seconds * 60; i++) {
      ctx.suspend(i / 60).then(() => {
        try { drive(i / 60) } catch (e) { error = e.message }
        return resume()
      })
    }
    const buf = await ctx.startRendering()
    if (error) throw Error(error)
    const L = buf.getChannelData(0), R = buf.getChannelData(1)
    const y = new Int16Array(buf.length * 2)
    let peak = 0, power = 0, side = 0, muted = 0
    for (let i = 0; i < buf.length; i++) {
      peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]))
      power += L[i] ** 2 + R[i] ** 2
      side += (L[i] - R[i]) ** 2
      if (i > sr * (seconds - .1)) muted += L[i] ** 2 + R[i] ** 2
      y[2*i] = Math.round(L[i] * 32767)
      y[2*i+1] = Math.round(R[i] * 32767)
    }
    let bytes = ''
    const arr = new Uint8Array(y.buffer)
    for (let i = 0; i < arr.length; i += 4096)
      bytes += String.fromCharCode(...arr.subarray(i, i + 4096))
    return { rms: Math.sqrt(power / y.length), peak, width: side / power, muted, shifts,
      captions: Array.from(captions), pcm: btoa(bytes) }
  })
  const { pcm, ...stats } = capture
  console.log(stats)
  assert.ok(stats.peak > .12 && stats.peak < .9)
  assert.ok(stats.rms > .02 && stats.rms < .3)
  assert.ok(stats.muted < .0001)
  assert.ok(stats.width > .02)
  assert.ok(stats.shifts.length >= 3 && stats.captions.length > 0)
  // Signed little-endian stereo at 48 kHz.
  if (process.env.PCM) writeFileSync(process.env.PCM, Buffer.from(pcm, 'base64'))
} finally {
  await browser.close()
}
