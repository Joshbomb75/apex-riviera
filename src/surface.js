import {weatherAt,rainfall} from './weather.js'
// Grid axes are the lateral offset and the distance along the closed circuit.
// RG8 is mirrored to the GPU without an extra copy. Each of 2048 stations
// stores the water swept away (R) and the rubber laid down (G) across 18 m.
export const columns=128, stations=2048
const dx=columns/18, size=columns*stations
const {floor,min,max,abs}=Math
const clamp=v=>min(1,max(0,v))
const smooth=v=>v*v*(3-2*v)
const side=[-.839,.839,-.801,.801], aft=[-1.63,-1.63,1.855,1.855]
const surveys=new WeakMap()

// A shallow channel at the low side of a bank, plus depressions at several
// scales. The fixed survey is shared by live physics, the renderer and replays.
function drainage(track){
  if(surveys.has(track))return surveys.get(track)
  const basins=new Uint8Array(size)
  let seed=4459
  function terrain(w,h){
    const noise=Float32Array.from({length:w*h},()=>{
      seed=Math.imul(1664525,seed)+1013904223>>>0
      return seed/4294967296-.5
    })
    return (x,y)=>{
      const a=x*w/columns,b=y*h/stations
      const i=floor(a),j=floor(b),k=(i+1)%w,l=(j+1)%h
      const u=smooth(a-i),v=smooth(b-j)
      return (1-v)*((1-u)*noise[j*w+i]+u*noise[j*w+k])+
                v*((1-u)*noise[l*w+i]+u*noise[l*w+k])
    }
  }
  const grade=terrain(5,136),patch=terrain(17,482),chip=terrain(59,1441)
  for(let j=0;j<stations;j++){
    const bank=Math.tanh(120*(track.curvature?.((j+.5)*track.length/stations) || 0))
    for(let i=0;i<columns;i++){
      const x=(i+.5)/dx-9
      const verge=clamp((abs(x)-4.6)*.51)
      const low=verge*(.31+.21*bank*Math.sign(x))
      const depression=.36+low+.88*grade(i,j)+.53*patch(i,j)+.27*chip(i,j)
      basins[i+j*columns]=255*smooth(clamp(depression))
    }
  }
  surveys.set(track,basins)
  return basins
}

// Texel-centred bilinear interpolation, matching GL_LINEAR in the shader.
function sample(data,pitch,a,b,c,d,u,v){
  return ((1-v)*((1-u)*data[pitch*a]+u*data[pitch*b])+
            v*((1-u)*data[pitch*c]+u*data[pitch*d]))/255
}

export class Surface {
  constructor(track,wet){
    this.length=track.length
    this.ds=stations/track.length
    this.wet=wet
    this.time=0
    this.rain=this.rainAt(0)
    this.damp=this.rain
    this.basin=drainage(track)
    this.pixels=new Uint8Array(2*size)
    this.refill=0
    this.count=0
    this.swept=wet?new Uint32Array(size):null
    this.version=0
  }

  enableWeather(weather){
    this.weather=weather
    this.wet=true
    this.swept??=new Uint32Array(size)
  }

  rainAt(seconds){
    if(this.weather)return rainfall(this.weather,seconds)
    // A shower lightens midway through a GP then builds up near the finish.
    return this.wet ? .625+.375*Math.cos(seconds*2*Math.PI/195) : 0
  }

  waterAt(s,x){
    if(!this.wet)return 0
    const u=min(columns-1,max(0,(x+9)*dx-.5)),v=s*this.ds-.5
    const i=floor(u),j=floor(v),right=min(i+1,columns-1)
    const row=(j&(stations-1))*columns,next=((j+1)&(stations-1))*columns
    const a=row+i,b=row+right,c=next+i,d=next+right
    const basin=sample(this.basin,1,a,b,c,d,u-i,v-j)
    const clear=sample(this.pixels,2,a,b,c,d,u-i,v-j)
    // Also used by rainSurface(). Deep puddles retain water for longer.
    return (this.weather?.damp??1)*(.58+.22*this.damp+.20*basin)*(1-clear*(.69-.22*basin))
  }

  // The previous replay slot can be reused without sharing the live pixels.
  snapshot(prior){
    const copy=prior && prior!==this ? prior : Object.create(Surface.prototype)
    copy.length=this.length
    copy.ds=this.ds
    copy.wet=this.wet
    copy.basin=this.basin
    copy.time=this.time
    copy.damp=this.damp
    copy.rain=this.rain
    copy.weather=this.weather?{...this.weather}:undefined
    copy.version=this.version
    copy.pixels??=new Uint8Array(2*size)
    copy.pixels.set(this.pixels)
    return copy
  }

  // Area-weighted tyre print. A contact twice as long leaves roughly twice
  // the trace. This also avoids painting tyres parked on the starting grid.
  print(u,row,patch,clear,rubber){
    const i=floor(u)
    const first=max(0,i-1),last=min(columns-1,i+2)
    for(let k=first;k<=last;k++){
      const q=clamp(1.76-abs(k-u))*patch
      if(q<=0)continue
      const n=2*(row+k)
      if(clear>0){
        const base=this.pixels[n]
        const add=Math.round((255-base)*q*clear)
        if(add){
          if(!base)this.swept[this.count++]=n
          this.pixels[n]=min(255,base+add)
        }
      }
      const g=this.pixels[n+1]
      this.pixels[n+1]=min(255,g+Math.round((255-g)*q*rubber))
    }
  }

  step(cars,dt){
    if(!(dt>0))return
    this.time+=dt
    if(this.weather)weatherAt(this.weather,this.time)
    const rain=this.rain=this.weather?.rain??this.rainAt(this.time)
    if(this.wet){
      if(this.weather)this.damp=this.weather.damp
      else this.damp+=(rain-this.damp)*(1-Math.exp(-dt/22))
      // Only refill displaced texels. A deluge erases the wet tyre trails
      // quickly, while the permanent rubber survives the whole session.
      this.refill+=dt*(.85+8.3*rain*rain)
      if(this.refill>=1){
        const add=floor(this.refill)
        this.refill-=add
        let pending=0
        for(let i=0;i<this.count;i++){
          const n=this.swept[i]
          const v=this.pixels[n]=max(0,this.pixels[n]-add)
          if(v)this.swept[pending++]=n
        }
        if(this.count)this.version++
        this.count=pending
      }
    }
    for(const car of cars){
      const speed=abs(car.speed)
      if(!(speed>.1))continue
      const cs=Math.cos(car.yaw||0),sn=Math.sin(car.yaw||0)
      const distance=min(1,speed*dt*this.ds)
      const clear=this.wet&&(!this.weather||this.damp>.01)?(.106+.114*clamp(speed/42)):0
      const drift=car.gear<0?Math.sin(car.beta||0):car.beta||0
      const scrub=clamp((car.slip||0)*.46+abs(drift)*1.5)
      for(let i=0;i<4;i++){
        const u=(car.x+side[i]*cs-aft[i]*sn+9)*dx-.5
        const v=(car.s-aft[i]*cs-side[i]*sn)*this.ds-.5
        const j=floor(v),f=v-j
        const lock=car.skid?.[i] || 0,spin=car.spinSlip?.[i] || 0
        const rubber=(.014+.74*max(lock,spin,scrub*scrub))*(this.weather?1-.55*this.damp:this.wet?.45:1)
        this.print(u,(j&(stations-1))*columns,(1-f)*distance,clear,rubber)
        this.print(u,((j+1)&(stations-1))*columns,f*distance,clear,rubber)
      }
      this.version++
    }
  }
}
