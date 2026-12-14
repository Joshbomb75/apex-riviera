// Run with node scripts/canyon-audio.mjs [output.wav]. All cues use film time.
import {writeFileSync} from 'node:fs'
const {sin, cos, exp, sqrt, tanh, PI, min, max} = Math
const rate = 48000, frames = rate * 15, tau = 2 * PI
const buffer = () => new Float32Array(frames)
const left = buffer(), right = buffer()
let seed = 1048573
const noise = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2147483648 - 1
function rise(t, a, b) {
  const x = max(0, min(1, (t-a)/(b-a)))
  return x*x*(3-2*x)
}
const window = (t, a,b,c,d) => rise(t,a,b)*(1-rise(t,c,d))
const bell = (t, center, spread) => exp(-(((t-center)/spread)**2))
const oscillator = () => {
  let phase = 0
  return hz => phase += tau * hz / rate
}
// Constant-power bandpass for turbulence, metal resonance and wheel noise.
function band(hz, q) {
  const w = tau*hz/rate, a = sin(w)/(2*q), k = 1/(1+a)
  const gain = sqrt(3*a*k), b = 2*cos(w)*k, c = (a-1)*k
  let x1=0, x2=0, y1=0, y2=0
  return (x=noise()) => {
    const y = gain*(x-x2) + b*y1 + c*y2
    x2=x1; x1=x; y2=y1; y1=y
    return y
  }
}
function cue(start, seconds, pan, sample) {
  const first = Math.round(start*rate)
  for (let i=first; i<min(frames,first+seconds*rate); i++) {
    const v = sample((i-first)/rate)
    left[i] += (1-pan)*v
    right[i] += (1+pan)*v
  }
}

// Generate individual exhaust pulses. Runner lengths, reflections and
// combustion jitter give each bank a slightly different attack and growl.
const exhaust = buffer()
const impulse = Float32Array.from({length:220}, (_,i) => {
  const t = i/rate
  return (.52*sin(2900*t)+.63*sin(8300*t)+.28*sin(19000*t)+.17*sin(32500*t))*exp(-1070*t)
})
const cut = t => window(t,.89,.905,.938,.986) + window(t,1.99,2.005,2.04,2.088)
const flying = t => window(t,4.8,5.58,12.66,13.32)
const turbine = t => window(t,3.37,6.05,12.35,14.24)
const ignition = [1,.59,.95,.74,1.12,.61]
const delays = [0,3,-1,4,-2,1]
const shaft = oscillator(), gear = oscillator()
let last = -1
for (let i=0; i<frames; i++) {
  const t=i/rate, air=flying(t), off=cut(t)
  const rps = 187 + min(1,t/.91)*47 - 50*rise(t,.904,.965) + 48*rise(t,.948,2.016)
    - 44*rise(t,2.004,2.076) + 47*rise(t,2.06,5) - 102*air - 32*rise(t,12.7,13.3)
    + 38*rise(t,13.35,14.73) + sin(21*t) + 1.3*noise()
  const phase = shaft(rps), pulse = Math.floor(phase*3/tau)
  if (pulse!==last) {
    last=pulse
    const n=pulse%6, at=max(0,i+delays[n]+Math.round(2*noise()))
    const power=ignition[n]*(1+.23*noise())*(1-.87*off)*(1-.72*air)
    for (let j=0; j<impulse.length && at+j<frames; j++) exhaust[at+j]+=impulse[j]*power
  }
  const whine=gear(1090+118*t-1210*air-1170*rise(t,12.7,13.35))
  const body=.147*sin(phase/2)+.118*sin(phase)+.04*sin(whine+.42*sin(phase))
  const v=.53*tanh(exhaust[i]*1.55)+body*(1-.66*air-.62*off)
  const load=1-.19*window(t,1.15,1.35,3.66,4.13)+.13*rise(t,4.18,4.93)
  left[i]=right[i]=v*load*(1-.39*air)
}

function knock(time, power, side=0) {
  const rattle=band(2250,1.4)
  cue(time,.26,side,t=>power*(1-exp(-t*2200))*(
    sin(tau*(60*t+.97*(1-exp(-112*t))))*exp(-26*t)+
    (.52*rattle()+.62*sin(2550*t)+.31*sin(5300*t))*exp(-107*t)))
}
for (const t of [.9,2]) knock(t,.6)
for (const side of [-1,1]) {
  const pan=.55*side
  // Hydraulic release, geared electric drive, latch. Stagger the two
  // mechanisms so the snaps travel across the cockpit.
  for (const [start,length,reverse] of [[1.25,2.63,false],[13.49,1.04,true]]) {
    const at=start+(side>0?.055:0), drive=oscillator(), hiss=band(5600,.78), gears=band(1120,3)
    knock(at,.56,pan)
    cue(at,length+.28,pan,t=>{
      const active=window(t,.018,.225,length-.23,length)*(reverse ? 1 : 1-.53*bell(t,1.12,.14))
      const pitch=reverse ? 432-240*t/length : 185+239*t/length
      const f=drive(92+pitch*active+4*sin(34*t)+2*side)
      const air=window(t,.006,.048,.16,.68)+.81*window(t,length-.12,length,length+.06,length+.27)
      return .091*air*hiss()+.083*active*(sin(f)+.81*sin(3*f+.24*sin(69*t))+.39*sin(5*f)+.84*gears())
    })
    knock(at+length,.73,pan)
    knock(at+length+.041,.31,pan)
  }

  const flow=band(162,.6), rush=band(1250,.63), buffeting=band(60,1.3)
  const tread=band(735,.77), pavement=band(310,1.6), wheel=oscillator()
  const spool=oscillator(), fan=band(470,.99), jet=band(2440,1.5)
  cue(0,15,pan,t=>{
    const air=flying(t), power=turbine(t), road=1-window(t,4.97,5.06,13.30,13.33)
    const thrust=1-.39*bell(t,5.79,.49)-.37*bell(t,9.42,.86)-.32*bell(t,12.99,.33)
    const gust=(.058+.055*air+.14*bell(t,5.08,.225)+.11*bell(t,14.7,.25))*(1+.14*sin(7*t+side)+.11*sin(22*t))
    const wind=gust*(.72*flow()+.46*rush()+.47*buffeting())
    const spin=wheel(28+.94*t-10*air)
    const tyre=road*(.054*tread()+.046*pavement())*(1+.28*sin(spin))
    const rpm=68+power*(60+31*thrust)+7*sin(2.2*t+side*.12)+2*sin(5*t)
    const f=spool(rpm)
    const engine=power*(.092*fan()+.035*jet()+.085*sin(f)+.051*sin(5*f+.49*sin(f))+.026*sin(11*f))
    return thrust*(wind+engine)+tyre
  })

  // Gate struts reflect the exhaust. The path is shortest at the crossing,
  // so both pitch and reflection delay change most rapidly near the car.
  for (const [when,near,speed] of [[7.8,-1,93],[11.5,1,102]]) {
    const gap=side===near ? 4.2 : 8.7, whoosh=band(700,.45), wake=band(115,.72)
    cue(when-.64,1.35,side*.71,u=>{
      const t=u-.64, distance=sqrt(gap*gap+(speed*t)**2)
      const path=2*distance/343, index=(when+t-path)*rate, j=Math.floor(index)
      const echo=exhaust[j]+(index-j)*(exhaust[j+1]-exhaust[j])
      const air=bell(t,0,.35)*sqrt(5/distance)*window(u,0,.1,1.2,1.35)
      const post=sin(tau*(147+6*near)*(t-path*.5))
      return (side===near ? 1.16 : .69)*air*(.39*echo+.21*whoosh()+.29*wake()+.24*post)
    })
  }
  const scrape=band(1190,6), skid=oscillator()
  cue(13.30,.64,pan,t=>{
    const squeal=skid(825+285*exp(-7*t)+11*sin(84*t)+145*noise())
    return window(t,0,.017,.105,.54)*(.144*scrape()+.056*sin(squeal))
  })
}
knock(4.99,.81)
knock(13.30,1.25)
knock(13.35,1.06)
knock(13.48,.42)

// A few distinct early returns from the rock faces, then a diffuse tail.
for (const [channel,other,delay] of [[left,right,.061],[right,left,.083]]) {
  let low=0
  const n=Math.round(delay*rate)
  for(let i=n; i<frames; i++) {
    low+=.26*(channel[i-n]+.72*(other[i-2*n]||0)-low)
    channel[i]+=.23*low
  }
}

const wav=Buffer.alloc(44+4*frames)
wav.write('RIFF'); wav.writeUInt32LE(wav.length-8,4); wav.write('WAVEfmt ',8)
wav.writeUInt32LE(16,16); wav.writeUInt16LE(1,20); wav.writeUInt16LE(2,22)
wav.writeUInt32LE(rate,24); wav.writeUInt32LE(4*rate,28)
wav.writeUInt16LE(4,32); wav.writeUInt16LE(16,34)
wav.write('data',36); wav.writeUInt32LE(frames*4,40)
let dcL=0, dcR=0, level=.1
for(let i=0; i<frames; i++) {
  dcL+=.0036*(left[i]-dcL); dcR+=.0036*(right[i]-dcR)
  const l=left[i]-dcL, r=right[i]-dcR, t=i/rate
  const power=.5*(l*l+r*r)
  level+=.00038*(power-level)
  const gain=.61/(1+1.29*sqrt(level))
  const fade=window(t,0,.16,14.54,14.999)*28600
  wav.writeInt16LE(Math.round(fade*tanh(l*gain)),44+i*4)
  wav.writeInt16LE(Math.round(fade*tanh(r*gain)),46+i*4)
}
writeFileSync(process.argv[2]||'/tmp/canyon.wav',wav)
